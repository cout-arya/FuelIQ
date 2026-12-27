const axios = require('axios');
const { GoogleGenerativeAI } = require('@google/generative-ai');

const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const OPENROUTER_MODEL = process.env.OPENROUTER_MODEL || 'meta-llama/llama-3.3-70b-instruct';

// A hung provider must not hold the request open. Two sequential calls with a
// fallback each still finish inside the client's 90s timeout.
const REQUEST_TIMEOUT_MS = 20000;

const callGemini = async (systemPrompt, userPrompt) => {
    const apiKey = process.env.GEMINI_API_KEY || process.env.gemini_key;
    if (!apiKey) throw new Error('GEMINI_API_KEY not configured');

    const model = new GoogleGenerativeAI(apiKey).getGenerativeModel({
        model: GEMINI_MODEL,
        systemInstruction: systemPrompt,
        generationConfig: {
            maxOutputTokens: 8192,
            responseMimeType: 'application/json',
            thinkingConfig: { thinkingLevel: 'low' },
        },
    }, { timeout: REQUEST_TIMEOUT_MS });

    const result = await model.generateContent(userPrompt);
    return result.response.text();
};

const callOpenRouter = async (systemPrompt, userPrompt) => {
    const apiKey = process.env.OPENROUTER_API_KEY;
    if (!apiKey) throw new Error('OPENROUTER_API_KEY not configured');

    const { data } = await axios.post('https://openrouter.ai/api/v1/chat/completions', {
        model: OPENROUTER_MODEL,
        messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
        ],
    }, {
        headers: { Authorization: `Bearer ${apiKey}`, 'X-Title': 'FuelIQ' },
        timeout: REQUEST_TIMEOUT_MS,
    });
    return data?.choices?.[0]?.message?.content;
};

const tryParse = (text) => {
    try { return JSON.parse(text); } catch { return null; }
};

/** Parse JSON that may be wrapped in prose or a markdown fence. */
const extractJSON = (content) => {
    if (!content) return null;

    const direct = tryParse(content);
    if (direct !== null) return direct;

    // Try whichever bracket opens first, so an array of objects is not
    // mistaken for its first object.
    return [['[', ']'], ['{', '}']]
        .map(([open, close]) => ({ start: content.indexOf(open), end: content.lastIndexOf(close) }))
        .filter(({ start, end }) => start !== -1 && end > start)
        .sort((a, b) => a.start - b.start)
        .reduce((parsed, { start, end }) => parsed ?? tryParse(content.slice(start, end + 1)), null);
};

/**
 * Ask each provider in turn and return the first reply that parses as JSON.
 * Returns null when every provider fails; callers own the fallback.
 */
const generateJSON = async (systemPrompt, userPrompt) => {
    const providers = [['Gemini', callGemini], ['OpenRouter', callOpenRouter]];

    for (const [name, call] of providers) {
        try {
            const parsed = extractJSON(await call(systemPrompt, userPrompt));
            if (parsed !== null) return parsed;
            console.warn(`[AI] ${name} returned no usable JSON`);
        } catch (error) {
            // Quota errors carry a page of JSON; the start says what went wrong.
            console.warn(`[AI] ${name} failed: ${error.message.slice(0, 200)}`);
        }
    }
    return null;
};

module.exports = { generateJSON, extractJSON };
