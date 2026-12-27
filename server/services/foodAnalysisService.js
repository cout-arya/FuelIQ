const vectorStore = require('../utils/vectorStore');
const { matchDish, mentionsFood } = require('../utils/dishSearch');
const { MACRO_KEYS, round1, toAmount } = require('../utils/macros');
const httpError = require('../utils/httpError');
const { generateJSON } = require('./llmService');

const PORTION_TIERS = ['home', 'restaurant', 'dhaba', 'street', 'dabba', 'generic'];

const PARSE_PROMPT = `You are an Indian food NLP parser. Parse this food input into structured data.
Handle Hinglish (Hindi-English mix), common misspellings, and Indian food names.

RULES:
- Identify each distinct food item
- Extract quantity (default to 1 serving if not specified)
- Detect portion context: "ghar ka" = home, "restaurant" = restaurant, "dhaba" = dhaba, "dabba" = dabba/tiffin
- Handle transliteration variants: dal/daal/dhal, roti/chapati/chapatti, etc.
- If quantity is vague ("thoda", "half bowl"), estimate in grams
- If the input contains no food, return []

Return ONLY valid JSON array:
[
  {
    "foodName": "standardized food name in English",
    "quantity": "human readable quantity",
    "quantityGrams": estimated_weight_in_grams,
    "portionTier": "${PORTION_TIERS.join('|')}"
  }
]`;

const buildMacroPrompt = (contexts) => `You are an Indian nutrition expert. Calculate accurate macros for these food items.
${contexts.length > 0 ? `
CRITICAL INSTRUCTION: You MUST prioritize and use the exact nutritional values from the VERIFIED NUTRITIONAL DATA below if the food matches. Do NOT invent your own macros if the data is provided. Scale the macros proportionally to the user's quantity.

VERIFIED NUTRITIONAL DATA:
${contexts.join('\n---\n')}
` : ''}
If an item is NOT in the verified data, use ICMR/NIN Indian nutritional guidelines. Account for Indian cooking methods (oil, ghee, tempering).

Return exactly one entry per item, in the same order. Give the total for the stated quantity, in grams, as plain numbers.
Return ONLY valid JSON array:
[
  { "foodName": "name", "calories": 0, "protein": 0, "carbs": 0, "fats": 0, "fibre": 0 }
]`;

const NUMBER_WORDS = { half: 0.5, aadha: 0.5, ek: 1, one: 1, do: 2, two: 2, teen: 3, three: 3, char: 4, four: 4 };

/** Split "2 roti with dal and dahi" into items without an LLM. */
const parseWithoutAI = (text) =>
    text
        .split(/\s*(?:,|\+|&|\b(?:and|with|aur)\b)\s*/i)
        .map((part) => part.trim())
        .filter(Boolean)
        .map((part) => {
            const [first, ...rest] = part.split(/\s+/);
            const count = NUMBER_WORDS[first.toLowerCase()] ?? (/^\d+(\.\d+)?$/.test(first) ? Number(first) : null);
            const hasCount = count !== null && rest.length > 0;
            return {
                foodName: hasCount ? rest.join(' ') : part,
                quantity: hasCount ? String(count) : '1 serving',
                portionTier: 'generic',
            };
        });

/** The schema rejects unknown tiers and non-numeric weights, so clean LLM output first. */
const normalizeItem = (item) => ({
    foodName: String(item.foodName).trim(),
    quantity: item.quantity ? String(item.quantity) : '1 serving',
    quantityGrams: toAmount(item.quantityGrams) ?? undefined,
    portionTier: PORTION_TIERS.includes(item.portionTier) ? item.portionTier : 'generic',
});

const parseFoodText = async (text) => {
    const parsed = await generateJSON(PARSE_PROMPT, `Parse this: "${text}"`);
    const items = Array.isArray(parsed) ? parsed : parseWithoutAI(text);
    return items.filter((item) => item?.foodName).map(normalizeItem);
};

/**
 * Find the knowledge-base text that covers this food.
 *
 * An exact name match is instant and certain, so it goes first; vector search
 * (an embedding call plus a Pinecone query) handles everything else.
 *
 * Vector search always returns a nearest neighbour, and scores for foods we
 * have (dahi 0.66) overlap foods we do not (sushi 0.66). A chunk only counts
 * as a source when it actually names the food.
 */
const findSource = async (foodName) => {
    const dish = matchDish(foodName);
    if (dish) return { id: dish.id, text: dish.text, score: 1 };

    const matches = await vectorStore.retrieveContext(foodName, 3);
    return matches.find((match) => mentionsFood(match.text, foodName)) || null;
};

/** Ask the LLM for macros, grounded in `sources`. One entry per item, null when missing. */
const estimateMacros = async (items, sources) => {
    const contexts = [...new Set(sources.filter(Boolean).map((source) => source.text))];
    const request = items
        .map((item) => {
            const grams = item.quantityGrams ? `, ~${item.quantityGrams}g` : '';
            return `${item.quantity} ${item.foodName} (${item.portionTier} portion${grams})`;
        })
        .join('; ');
    const reply = await generateJSON(buildMacroPrompt(contexts), `Calculate macros for: ${request}`);

    // Positions only line up when the model answered for every item.
    const isAligned = Array.isArray(reply) && reply.length === items.length;
    return items.map((_, index) => (isAligned ? readMacros(reply[index]) : null));
};

const readMacros = (entry) => {
    const calories = toAmount(entry?.calories);
    if (calories === null) return null;
    return Object.fromEntries(MACRO_KEYS.map((key) => [key, toAmount(entry[key]) ?? 0]));
};

const leadingNumber = (text) => Number(/^\s*(\d+(?:\.\d+)?)(?!\s*(?:g|gm|grams?|ml|kg)\b)/i.exec(text || '')?.[1]) || 1;

/** Deterministic macros from the curated food files, used when the LLM is down. */
const macrosFromKnowledgeBase = (item) => {
    const dish = matchDish(item.foodName);
    if (!dish) return null;

    const servings = leadingNumber(item.quantity) / leadingNumber(dish.portion);
    return {
        ragSourceId: dish.id,
        confidenceScore: 1,
        calories: round1(dish.calories * servings),
        protein: round1(dish.protein * servings),
        carbs: round1(dish.carbs * servings),
        fats: round1(dish.fat * servings),
        fibre: round1(dish.fibre * servings),
    };
};

/**
 * Turn free-text food input into items with macros.
 *
 * parse → retrieve verified data per item → calculate macros from that data.
 * Throws instead of returning zeros when an item cannot be estimated: a
 * silent 0 kcal entry corrupts the user's day.
 *
 * `onProgress` hears about each stage as it starts, so the UI can show it.
 */
const analyzeMeal = async (text, onProgress = () => {}) => {
    onProgress({ stage: 'parsing' });
    const items = await parseFoodText(text);
    if (items.length === 0) {
        throw httpError(422, "We couldn't find any food in that. Try something like \"2 roti with dal\".");
    }

    onProgress({ stage: 'retrieving', foods: items.map((item) => item.foodName) });
    const sources = await Promise.all(items.map((item) => findSource(item.foodName)));

    onProgress({ stage: 'calculating' });
    const macros = await estimateMacros(items, sources);

    return items.map((item, index) => {
        const fromAI = macros[index];
        if (fromAI) {
            const source = sources[index];
            return {
                ...item,
                ...fromAI,
                ragSourceId: source?.id,
                confidenceScore: Math.min(1, Math.max(0, source?.score || 0)),
            };
        }

        const fromKnowledgeBase = macrosFromKnowledgeBase(item);
        if (!fromKnowledgeBase) {
            throw httpError(503, `Couldn't estimate nutrition for "${item.foodName}" right now. Please try again in a minute.`);
        }
        return { ...item, ...fromKnowledgeBase };
    });
};

module.exports = { analyzeMeal, parseWithoutAI, parseFoodText, findSource, estimateMacros };
