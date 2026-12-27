const asyncHandler = require('express-async-handler');
const MealLog = require('../models/MealLog');
const { analyzeMeal } = require('../services/foodAnalysisService');
const { clearUserCache } = require('../utils/cacheHelpers');
const { searchDishes, findDishById, toPublicDish } = require('../utils/dishSearch');
const { startOfDay, addDays, formatDateKey, currentHourIST } = require('../utils/dateHelpers');
const { sumLogTotals } = require('../utils/macros');
const httpError = require('../utils/httpError');

const MEAL_TYPES = MealLog.schema.path('mealType').enumValues;
const MAX_INPUT_LENGTH = 500;

/** Infer the meal from the user's local (IST) time. */
const inferMealType = () => {
    const hour = currentHourIST();
    if (hour >= 5 && hour < 11) return 'breakfast';
    if (hour >= 11 && hour < 15) return 'lunch';
    if (hour >= 15 && hour < 18) return 'snack';
    return 'dinner';
};

// @desc    Parse natural language food input & log meal
// @route   POST /api/nutrition/log
// @access  Private
const logMeal = asyncHandler(async (req, res) => {
    const { text, mealType } = req.body;

    // Validate everything before spending money on AI calls.
    if (typeof text !== 'string' || !text.trim()) throw httpError(400, 'Food description is required');
    if (text.length > MAX_INPUT_LENGTH) {
        throw httpError(400, `Please keep the description under ${MAX_INPUT_LENGTH} characters`);
    }
    if (mealType && !MEAL_TYPES.includes(mealType)) throw httpError(400, 'Invalid meal type');

    const parsedItems = await analyzeMeal(text.trim());

    const mealLog = await MealLog.create({
        userId: req.user._id,
        date: startOfDay(),
        mealType: mealType || inferMealType(),
        rawInput: text.trim(),
        parsedItems,
    });

    await req.user.extendStreak();
    await clearUserCache(req.user._id);

    res.status(201).json({
        mealLog,
        // Foods we have no verified data for, so the client can say so.
        estimatedItems: parsedItems.filter((item) => !item.ragSourceId).map((item) => item.foodName),
    });
});

// @desc    Get meal logs, totals and targets for a day (defaults to today, IST)
// @route   GET /api/nutrition/logs?date=YYYY-MM-DD
// @access  Private
const getMealLogs = asyncHandler(async (req, res) => {
    const requested = req.query.date ? new Date(req.query.date) : new Date();
    if (Number.isNaN(requested.getTime())) throw httpError(400, 'Invalid date, expected YYYY-MM-DD');

    const date = startOfDay(requested);
    const logs = await MealLog.find({
        userId: req.user._id,
        date: { $gte: date, $lt: addDays(date, 1) },
    }).sort({ createdAt: -1 });

    res.json({
        date: formatDateKey(date),
        logs,
        dailyTotals: sumLogTotals(logs),
        targets: req.user.getMacroTargets(),
        streak: req.user.getCurrentStreak(),
    });
});

// @desc    Delete a meal log
// @route   DELETE /api/nutrition/logs/:id
// @access  Private
const deleteMealLog = asyncHandler(async (req, res) => {
    const log = await MealLog.findOneAndDelete({ _id: req.params.id, userId: req.user._id });
    if (!log) throw httpError(404, 'Meal log not found');

    const loggedToday = await MealLog.exists({ userId: req.user._id, date: { $gte: startOfDay() } });
    if (!loggedToday) await req.user.removeTodayFromStreak();

    await clearUserCache(req.user._id);
    res.json({ message: 'Meal log deleted' });
});

// @desc    Search the curated Indian food knowledge base
// @route   GET /api/nutrition/search?q=
// @access  Public
const searchDish = asyncHandler(async (req, res) => {
    const { q } = req.query;
    if (!q || !String(q).trim()) throw httpError(400, 'Query parameter q is required');

    res.json(searchDishes(q, 10).map(toPublicDish));
});

// @desc    Get a dish from the curated knowledge base by id
// @route   GET /api/nutrition/dish/:id
// @access  Public
const getDishById = asyncHandler(async (req, res) => {
    const dish = findDishById(req.params.id);
    if (!dish) throw httpError(404, 'Dish not found');

    res.json(toPublicDish(dish));
});

module.exports = { logMeal, getMealLogs, deleteMealLog, searchDish, getDishById };
