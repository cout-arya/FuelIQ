/**
 * How close are the logged calories to published values, and does retrieval help?
 *
 *   npm run eval
 *
 * Every meal in meals.json is parsed once, then its macros are estimated with
 * and without the retrieved data. Sharing the parse means retrieval is the only
 * difference between the two. Uses the real Gemini and Pinecone keys from .env.
 *
 * Takes about 11 minutes: 150 calls, paced for the free tier's 15 per minute.
 * With a paid key, set EVAL_CALLS_PER_MINUTE higher.
 */
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
process.env.OPENROUTER_API_KEY = ''; // one model only, so results are comparable

const { parseFoodText, findSource, estimateMacros } = require('../services/foodAnalysisService');
const { meals, per100g } = require('./meals.json');

const CALLS_PER_MINUTE = Number(process.env.EVAL_CALLS_PER_MINUTE) || 14;
const CONCURRENCY = 8;
const ATTEMPTS = 4;

const sum = (values) => values.reduce((total, value) => total + value, 0);
const mean = (values) => sum(values) / values.length;
const median = (values) => {
    const sorted = [...values].sort((a, b) => a - b);
    return (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.ceil((sorted.length - 1) / 2)]) / 2;
};
const round = (value) => Math.round(value * 10) / 10;

let nextSlot = Date.now();
/** Space model calls evenly so the run stays inside the rate limit. */
const waitForSlot = () => {
    const slot = Math.max(nextSlot, Date.now());
    nextSlot = slot + 60000 / CALLS_PER_MINUTE;
    return new Promise((resolve) => setTimeout(resolve, slot - Date.now()));
};

/** Providers fail under load; retry so an outage is not scored as an error. */
const callModel = async (task, isUsable) => {
    for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
        await waitForSlot();
        const result = await task();
        if (isUsable(result)) return result;
    }
    return null;
};

const estimate = async (items, sources) => {
    const macros = await callModel(() => estimateMacros(items, sources), (reply) => reply.every(Boolean));
    if (!macros) return null;
    return { calories: round(sum(macros.map((m) => m.calories))), protein: round(sum(macros.map((m) => m.protein))) };
};

const evaluate = async ({ text, grams }) => {
    const reference = (key) => sum(Object.entries(grams).map(([code, g]) => (per100g[code][key] * g) / 100));
    const expectedItems = Object.keys(grams).length;

    // Every meal states grams, so a missing weight means the offline parser
    // stepped in for a failed model call.
    const items = await callModel(
        () => parseFoodText(text),
        (parsed) => parsed.length === expectedItems && parsed.every((item) => item.quantityGrams)
    );
    if (!items) return { text, failed: 'parse' };

    const sources = await Promise.all(items.map((item) => findSource(item.foodName)));
    const [withRetrieval, withoutRetrieval] = await Promise.all([estimate(items, sources), estimate(items, [])]);
    if (!withRetrieval || !withoutRetrieval) return { text, failed: 'estimate' };

    return {
        text,
        reference: { calories: round(reference('calories')), protein: round(reference('protein')) },
        withRetrieval,
        withoutRetrieval,
        itemsWithSource: sources.filter(Boolean).length,
        items: items.length,
    };
};

const errorsOf = (results, mode, key) =>
    results.map((r) => (Math.abs(r[mode][key] - r.reference[key]) / r.reference[key]) * 100);

const summarise = (results, mode) => {
    const calories = errorsOf(results, mode, 'calories');
    return {
        calorieErrorMedianPct: round(median(calories)),
        calorieErrorMeanPct: round(mean(calories)),
        within20Pct: round((calories.filter((error) => error <= 20).length / calories.length) * 100),
        calorieBiasPct: round(mean(results.map((r) => (r[mode].calories / r.reference.calories - 1) * 100))),
        proteinErrorMedianPct: round(median(errorsOf(results, mode, 'protein'))),
    };
};

/** 95% interval for the paired difference in mean calorie error (percentage points). */
const bootstrapDifference = (results) => {
    const without = errorsOf(results, 'withoutRetrieval', 'calories');
    const differences = errorsOf(results, 'withRetrieval', 'calories').map((error, i) => error - without[i]);
    const samples = Array.from({ length: 5000 }, () =>
        mean(differences.map(() => differences[Math.floor(Math.random() * differences.length)]))).sort((a, b) => a - b);
    return { mean: round(mean(differences)), low: round(samples[125]), high: round(samples[4874]) };
};

const main = async () => {
    const queue = meals.map((meal, index) => ({ meal, index }));
    const results = [];
    await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
        for (let next = queue.shift(); next; next = queue.shift()) {
            results[next.index] = await evaluate(next.meal);
            console.log(`${results.filter(Boolean).length}/${meals.length} ${next.meal.text}`);
        }
    }));

    const scored = results.filter((result) => !result.failed);
    const report = {
        date: new Date().toISOString().slice(0, 10),
        model: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
        meals: meals.length,
        scored: scored.length,
        failed: results.filter((result) => result.failed),
        itemsWithSourcePct: round((sum(scored.map((r) => r.itemsWithSource)) / sum(scored.map((r) => r.items))) * 100),
        withRetrieval: summarise(scored, 'withRetrieval'),
        withoutRetrieval: summarise(scored, 'withoutRetrieval'),
        retrievalEffect: bootstrapDifference(scored),
        results: scored,
    };
    fs.writeFileSync(path.join(__dirname, 'results.json'), `${JSON.stringify(report, null, 2)}\n`);

    const { results: _, ...summary } = report;
    console.log(JSON.stringify(summary, null, 2));
};

main().then(() => process.exit(0), (error) => {
    console.error(error);
    process.exit(1);
});
