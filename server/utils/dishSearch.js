const fs = require('fs');
const path = require('path');

/**
 * Simple keyword search over the curated Indian food knowledge base.
 *
 * The knowledge files are plain text in two formats:
 *
 *   PARATHA (Plain, home-cooked)
 *   Calories: 230 kcal | Protein: 4.5g | Carbs: 30g | Fat: 10g | Fibre: 2g
 *
 *   Aloo Paratha (1 piece):
 *   Cal: 280 | P: 5g | C: 36g | F: 12g | Fibre: 2.5g
 *
 * This is intentionally not an embedding search: the RAG pipeline (Pinecone)
 * handles fuzzy matching for the logging flow, while these public endpoints
 * provide a cheap, deterministic lookup that never fabricates macros.
 */
const DATA_DIRS = [
    path.join(__dirname, '../data'),
    path.join(__dirname, '../../knowledge/nutrition'),
];

const MACRO_PATTERN =
    /(?:Calories|Cal)\s*:\s*(\d+(?:\.\d+)?)\s*(?:kcal)?\s*\|\s*(?:Protein|P)\s*:\s*(\d+(?:\.\d+)?)g?\s*\|\s*(?:Carbs|C)\s*:\s*(\d+(?:\.\d+)?)g?\s*\|\s*(?:Fat|F)\s*:\s*(\d+(?:\.\d+)?)g?(?:\s*\|\s*(?:Fibre|Fiber)\s*:\s*(\d+(?:\.\d+)?)g?)?/i;

const STOP_WORDS = new Set([
    'a', 'an', 'and', 'with', 'of', 'the', 'for', 'from', 'in', 'on',
    'ka', 'ki', 'ke', 'mein', 'me', 'ek', 'one', 'two', 'three',
]);

// Describe how a food was made, not which food it is.
const DESCRIPTORS = new Set([
    'plain', 'homemade', 'home', 'cooked', 'fresh', 'indian', 'style', 'restaurant', 'dhaba',
    'bowl', 'cup', 'glass', 'katori', 'piece', 'plate', 'serving',
]);

let cachedDishes = null;

const slugify = (value) =>
    value
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'dish';

const titleCase = (value) =>
    value
        .toLowerCase()
        .replace(/\b[a-z]/g, (char) => char.toUpperCase());

const stripPortion = (header) => header.replace(/\s*\([^)]*\)\s*:?\s*$/, '').trim();

const readTextFiles = (directory) => {
    try {
        return fs
            .readdirSync(directory)
            .filter((file) => file.endsWith('.txt'))
            .map((file) => ({
                file,
                content: fs.readFileSync(path.join(directory, file), 'utf-8'),
            }));
    } catch {
        return [];
    }
};

const parseBlocks = (content) => content.split(/\r?\n\s*\r?\n/);

function parseDishes() {
    const seen = new Set();
    const dishes = [];

    for (const directory of DATA_DIRS) {
        for (const { file, content } of readTextFiles(directory)) {
            for (const block of parseBlocks(content)) {
                const match = block.match(MACRO_PATTERN);
                if (!match) continue;

                const lines = block
                    .split(/\r?\n/)
                    .map((line) => line.trim())
                    .filter(Boolean);

                const header = lines.find(
                    (line) => !/^(Notes?|Calories?|Cal|Format|Per\b)/i.test(line)
                );
                if (!header) continue;

                const name = stripPortion(header);
                if (!name || name.length > 80) continue;

                const portionMatch = header.match(/\(([^)]+)\)/);
                const notes = lines
                    .filter((line) => /^Notes?:/i.test(line))
                    .join(' ')
                    .replace(/^Notes?:\s*/i, '')
                    .trim();

                const calories = Number(match[1]);
                const key = `${name.toLowerCase()}|${portionMatch?.[1] || ''}|${calories}`;
                if (seen.has(key)) continue;
                seen.add(key);

                dishes.push({
                    foodName: titleCase(name),
                    portion: portionMatch?.[1] || null,
                    calories,
                    protein: Number(match[2]),
                    carbs: Number(match[3]),
                    fat: Number(match[4]),
                    fibre: match[5] ? Number(match[5]) : 0,
                    notes,
                    source: file,
                    text: block.trim(),
                    searchText: `${name} ${portionMatch?.[1] || ''} ${notes}`.toLowerCase(),
                });
            }
        }
    }

    // Stable, human readable ids; add a suffix only when two entries share a name.
    const usedIds = new Map();
    for (const dish of dishes) {
        const base = slugify(dish.foodName);
        const count = (usedIds.get(base) || 0) + 1;
        usedIds.set(base, count);
        dish.id = count === 1 ? base : `${base}-${count}`;
    }

    return dishes;
}

function allDishes() {
    if (!cachedDishes) cachedDishes = parseDishes();
    return cachedDishes;
}

const tokenize = (text) =>
    String(text)
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((token) => token && !STOP_WORDS.has(token));

/**
 * @param {string} query
 * @param {number} limit
 * @returns {Array} matching dishes, best match first
 */
function searchDishes(query, limit = 10) {
    const tokens = tokenize(query);
    if (tokens.length === 0) return [];

    const scored = [];
    for (const dish of allDishes()) {
        const name = dish.foodName.toLowerCase();
        let score = 0;
        let matches = 0;

        for (const token of tokens) {
            if (name.includes(token)) {
                score += name.startsWith(token) ? 4 : 3;
                matches += 1;
            } else if (dish.searchText.includes(token)) {
                score += 1;
                matches += 1;
            }
        }

        if (matches > 0) scored.push({ dish, score });
    }

    return scored
        .sort((a, b) => b.score - a.score || a.dish.foodName.localeCompare(b.dish.foodName))
        .slice(0, limit)
        .map(({ dish }) => dish);
}

/** Words that identify a food, without plurals or cooking descriptors. */
const foodWords = (text) =>
    tokenize(text)
        .filter((word) => (word.length > 2 || /^\d{2}$/.test(word)) && !DESCRIPTORS.has(word))
        .map((word) => (word.length > 3 ? word.replace(/s$/, '') : word));

/** Does this knowledge-base text actually talk about the food? */
function mentionsFood(text, foodName) {
    const wanted = foodWords(foodName);
    if (wanted.length === 0) return false;
    const present = new Set(foodWords(text || ''));
    return wanted.filter((word) => present.has(word)).length / wanted.length > 0.6;
}

/**
 * The dish with exactly this name ("Roti / Chapati" answers to either one).
 * Deliberately strict: it supplies macros when the AI is down, and no answer
 * is better than logging egg curry for "eggs".
 */
function matchDish(foodName) {
    const wanted = foodWords(foodName);
    if (wanted.length === 0) return null;

    return allDishes().find((dish) =>
        dish.foodName.split('/').some((name) => {
            const words = foodWords(name);
            return words.length === wanted.length && wanted.every((word) => words.includes(word));
        })) || null;
}

function findDishById(id) {
    return allDishes().find((dish) => dish.id === id) || null;
}

/** Strip internal fields before sending an entry to a client. */
function toPublicDish(dish) {
    if (!dish) return null;
    const { searchText, text, ...publicDish } = dish;
    return publicDish;
}

module.exports = { searchDishes, findDishById, toPublicDish, matchDish, mentionsFood };
