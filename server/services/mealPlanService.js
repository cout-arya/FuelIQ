const vectorStore = require('../utils/vectorStore');
const { toAmount } = require('../utils/macros');
const { generateJSON } = require('./llmService');

const CUISINES = {
    north_indian: 'North Indian (Punjabi, Delhi-style)',
    south_indian: 'South Indian (Tamil, Kerala, Karnataka)',
    bengali: 'Bengali',
    gujarati: 'Gujarati',
    no_preference: 'Pan-Indian',
};

const BUDGETS = {
    150: 'Rs 150/day (very budget — dal, rice, eggs, seasonal vegetables)',
    300: 'Rs 300/day (moderate — paneer, chicken, variety)',
    500: 'Rs 500/day (comfortable — variety proteins, fruits)',
    no_constraint: 'No budget constraint',
};

const DIETS = {
    vegan: 'VEGAN — strictly no meat, fish, eggs, dairy, paneer, curd, ghee, whey or honey',
    vegetarian: 'VEGETARIAN — strictly no meat, fish or eggs; dairy is fine',
    eggetarian: 'EGGETARIAN — no meat or fish; eggs and dairy are fine',
    non_vegetarian: 'Non-vegetarian — anything goes',
};

// Share of the daily target each meal should carry.
const MEAL_SHARES = { breakfast: 0.25, lunch: 0.35, snack: 0.15, dinner: 0.25 };

// Used when no AI provider answers. Every entry must respect its diet.
const FALLBACK_MEALS = {
    vegan: {
        breakfast: ['Besan Chilla with Green Chutney', 'Poha with Peanuts & Veggies'],
        lunch: ['Rajma Chawal with Kachumber', 'Chole with Jeera Rice'],
        snack: ['Roasted Chana & Banana', 'Peanut Chaat'],
        dinner: ['Tofu Bhurji with Roti', 'Soya Chunk Curry with Roti'],
    },
    vegetarian: {
        breakfast: ['Moong Dal Chilla with Curd', 'Poha with Peanuts & Veggies'],
        lunch: ['Paneer Curry with Rice & Dal', 'Rajma Chawal with Raita'],
        snack: ['Curd with Fruit & Almonds', 'Roasted Makhana & Milk'],
        dinner: ['Palak Paneer with Roti', 'Soya Chunk Curry with Roti'],
    },
    eggetarian: {
        breakfast: ['Masala Omelette with Toast', 'Moong Dal Chilla with Curd'],
        lunch: ['Egg Curry with Rice', 'Rajma Chawal with Raita'],
        snack: ['Curd with Fruit & Almonds', 'Boiled Eggs & Fruit'],
        dinner: ['Egg Bhurji with Roti', 'Palak Paneer with Roti'],
    },
    non_vegetarian: {
        breakfast: ['Masala Omelette with Toast', 'Moong Dal Chilla with Curd'],
        lunch: ['Chicken Curry with Rice', 'Rajma Chawal with Raita'],
        snack: ['Curd with Fruit & Almonds', 'Boiled Eggs & Fruit'],
        dinner: ['Egg Bhurji with Roti', 'Tandoori Chicken with Roti & Salad'],
    },
};

const FALLBACK_NOTE = 'Standard suggestion because the AI was unavailable. Adjust the portion to match these macros.';

const fallbackMeal = (mealType, macros, diet, avoidName) => {
    const options = (FALLBACK_MEALS[diet] || FALLBACK_MEALS.non_vegetarian)[mealType];
    return {
        mealType,
        foodName: options.find((name) => name !== avoidName),
        description: FALLBACK_NOTE,
        ...macros,
    };
};

/** Return a schema-safe meal, or null when the LLM reply is unusable. */
const readMeal = (meal, mealType) => {
    const calories = toAmount(meal?.calories);
    if (!meal?.foodName || !calories) return null;
    return {
        mealType,
        foodName: String(meal.foodName),
        description: meal.description ? String(meal.description) : '',
        calories,
        protein: toAmount(meal.protein) ?? 0,
        carbs: toAmount(meal.carbs) ?? 0,
        fats: toAmount(meal.fats) ?? 0,
    };
};

/** Build a full day: always exactly one breakfast, lunch, snack and dinner. */
const buildDayPlan = async ({ profile, targets, isTrainingDay, recentFoods }) => {
    const diet = profile.dietaryProfile || 'non_vegetarian';
    const cuisine = profile.regionalCuisine || 'no_preference';
    const dayType = isTrainingDay ? 'Training day (higher carbs)' : 'Rest day (lower carbs)';

    const docs = await vectorStore.retrieveContext(`${cuisine} ${diet} meals high protein Indian food`, 5);
    const context = vectorStore.formatContextForPrompt(docs);

    const systemPrompt = `You are FuelIQ's meal plan engine for Indian food.
${context ? `\nVERIFIED NUTRITIONAL REFERENCE DATA:\n${context}\n` : ''}
Create a 4-meal daily plan (breakfast, lunch, snack, dinner).

CONSTRAINTS:
- Daily totals: ~${targets.calories} kcal, ~${targets.protein}g protein, ~${targets.carbs}g carbs, ~${targets.fats}g fats
- Diet: ${DIETS[diet]}
- Cuisine: ${CUISINES[cuisine]}
- Budget: ${BUDGETS[profile.budgetTier] || BUDGETS[300]}
- Training: ${dayType}
${recentFoods.length > 0 ? `- AVOID repeating: ${recentFoods.join(', ')}` : ''}

RULES:
- Use real Indian foods people actually eat, not obscure health foods
- Include practical cooking suggestions
- Each meal must have realistic macro counts
- Distribute protein across all 4 meals (minimum 15g per meal)

Return ONLY valid JSON:
{
  "meals": [
    { "mealType": "breakfast|lunch|snack|dinner", "foodName": "name", "description": "detailed suggestion with quantities", "calories": 0, "protein": 0, "carbs": 0, "fats": 0 }
  ]
}`;

    const userPrompt = `Generate a meal plan for a ${profile.age}yo ${profile.gender || 'person'}, ${profile.height}cm, ${profile.weight}kg. Goal: ${profile.goal || 'maintenance'}.`;

    const reply = await generateJSON(systemPrompt, userPrompt);
    const meals = Array.isArray(reply?.meals) ? reply.meals : [];

    return Object.entries(MEAL_SHARES).map(([mealType, share]) => {
        const macros = {
            calories: Math.round(targets.calories * share),
            protein: Math.round(targets.protein * share),
            carbs: Math.round(targets.carbs * share),
            fats: Math.round(targets.fats * share),
        };
        return readMeal(meals.find((meal) => meal?.mealType === mealType), mealType)
            || fallbackMeal(mealType, macros, diet);
    });
};

/** Swap one meal for a different one within ±50 kcal / ±5g protein. */
const buildReplacementMeal = async (current, profile) => {
    const diet = profile.dietaryProfile || 'non_vegetarian';
    const { mealType, foodName, calories, protein, carbs, fats } = current;

    const systemPrompt = `Regenerate a single ${mealType} meal for an Indian nutrition plan.

CONSTRAINTS:
- Must be DIFFERENT from: ${foodName}
- Calories: ${calories - 50} to ${calories + 50} kcal
- Protein: ${Math.max(0, protein - 5)} to ${protein + 5}g
- Diet: ${DIETS[diet]}
- Cuisine: ${CUISINES[profile.regionalCuisine] || CUISINES.no_preference}
- Budget: ${BUDGETS[profile.budgetTier] || BUDGETS[300]}

Return ONLY valid JSON:
{ "foodName": "name", "description": "detailed suggestion", "calories": 0, "protein": 0, "carbs": 0, "fats": 0 }`;

    const reply = await generateJSON(systemPrompt, `Generate a new ${mealType} different from ${foodName}`);
    const meal = readMeal(reply, mealType)
        || fallbackMeal(mealType, { calories, protein, carbs, fats }, diet, foodName);

    return { ...meal, regenerateCount: (current.regenerateCount || 0) + 1 };
};

module.exports = { buildDayPlan, buildReplacementMeal, FALLBACK_MEALS };
