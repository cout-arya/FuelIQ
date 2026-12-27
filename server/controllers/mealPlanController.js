const asyncHandler = require('express-async-handler');
const MealPlan = require('../models/MealPlan');
const { buildDayPlan, buildReplacementMeal } = require('../services/mealPlanService');
const { startOfDay, startOfDayOffset } = require('../utils/dateHelpers');
const httpError = require('../utils/httpError');

const NO_REPEAT_DAYS = 3;

const findTodayPlan = (userId) => MealPlan.findOne({ userId, date: startOfDay() });

// @desc    Generate (or replace) today's AI meal plan
// @route   POST /api/mealplan/generate
// @access  Private
const generateMealPlan = asyncHandler(async (req, res) => {
    const { user } = req;
    const isTrainingDay = req.body.isTrainingDay !== false;
    const targets = user.getMacroTargets(isTrainingDay);
    if (!targets) throw httpError(400, 'Please complete your profile first to get accurate meal plans');

    const recentPlans = await MealPlan.find({
        userId: user._id,
        date: { $gte: startOfDayOffset(-NO_REPEAT_DAYS) },
    });

    const meals = await buildDayPlan({
        profile: user.profile,
        targets,
        isTrainingDay,
        recentFoods: recentPlans.flatMap((plan) => plan.meals.map((meal) => meal.foodName)),
    });

    const mealPlan = await MealPlan.findOneAndUpdate(
        { userId: user._id, date: startOfDay() },
        {
            targetCalories: targets.calories,
            targetProtein: targets.protein,
            targetCarbs: targets.carbs,
            targetFats: targets.fats,
            meals,
            isTrainingDay,
            regionalCuisine: user.profile.regionalCuisine,
            budgetTier: user.profile.budgetTier,
        },
        { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true }
    );

    res.json(mealPlan);
});

// @desc    Get today's meal plan (null when none was generated yet)
// @route   GET /api/mealplan/today
// @access  Private
const getTodayPlan = asyncHandler(async (req, res) => {
    res.json({ plan: await findTodayPlan(req.user._id) });
});

// @desc    Regenerate a single meal in today's plan
// @route   POST /api/mealplan/regenerate-meal
// @access  Private
const regenerateMeal = asyncHandler(async (req, res) => {
    const { mealIndex } = req.body;
    const plan = await findTodayPlan(req.user._id);
    const current = Number.isInteger(mealIndex) ? plan?.meals[mealIndex] : null;
    if (!current) throw httpError(400, 'No plan found or invalid meal index');

    const meal = await buildReplacementMeal(current, req.user.profile);
    plan.meals.set(mealIndex, meal);
    await plan.save();

    res.json({ meal, plan });
});

module.exports = { generateMealPlan, getTodayPlan, regenerateMeal };
