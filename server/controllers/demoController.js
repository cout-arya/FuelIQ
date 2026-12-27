const crypto = require('crypto');
const asyncHandler = require('express-async-handler');
const User = require('../models/User');
const MealLog = require('../models/MealLog');
const WeightLog = require('../models/WeightLog');
const { deleteUsers } = require('../services/accountService');
const { matchDish } = require('../utils/dishSearch');
const { addDays, startOfDay, startOfDayOffset } = require('../utils/dateHelpers');
const generateToken = require('../utils/generateToken');
const toUserResponse = require('../utils/userResponse');

const DEMO_LIFETIME_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

const DEMO_PROFILE = {
    age: 26,
    gender: 'Other',
    height: 172,
    weight: 71.2,
    activityLevel: 'moderately_active',
    dietaryProfile: 'vegetarian',
    regionalCuisine: 'north_indian',
    goal: 'muscle_gain',
    budgetTier: '300',
};

// [meal, hour, text, [dish in the curated files, servings]...]. Days alternate.
const BREAKFAST = [
    ['breakfast', 8, '2 aloo paratha with dahi', ['Aloo Paratha', 2], ['Dahi', 2]],
    ['breakfast', 9, '4 idli with sambar', ['Idli', 4], ['Sambar', 2]],
];
const LATER_MEALS = [
    [
        ['lunch', 13, 'rajma chawal and dahi', ['Rajma Chawal', 1.5], ['Dahi', 1]],
        ['snack', 17, '2 bananas', ['Banana', 2]],
        ['dinner', 20, '3 roti with dal tadka and paneer', ['Roti', 3], ['Dal Tadka', 2], ['Paneer', 1]],
    ],
    [
        ['lunch', 13, '4 roti with dal tadka and rice', ['Roti', 4], ['Dal Tadka', 2], ['Rice', 1]],
        ['snack', 17, 'plate of poha', ['Poha', 1]],
        ['dinner', 20, '2 masala dosa with sambar', ['Masala Dosa', 2], ['Sambar', 2]],
    ],
];
const WEIGHTS = [70.1, 70.4, 70.3, 70.8, 71.2]; // weekly, ending today

const toLog = (userId, date, [mealType, hour, rawInput, ...foods]) => {
    const createdAt = new Date(date.getTime() + hour * HOUR_MS);
    return {
        userId,
        date,
        mealType,
        rawInput,
        createdAt,
        updatedAt: createdAt,
        parsedItems: foods.map(([name, servings]) => {
            const dish = matchDish(name);
            return {
                foodName: name,
                quantity: String(servings),
                portionTier: 'home',
                ragSourceId: dish.id,
                confidenceScore: 1,
                calories: dish.calories * servings,
                protein: dish.protein * servings,
                carbs: dish.carbs * servings,
                fats: dish.fat * servings,
                fibre: dish.fibre * servings,
            };
        }),
    };
};

/** Six full days, plus breakfast today so there is something left to log. */
const buildLogs = (userId) => {
    const past = [6, 5, 4, 3, 2, 1].flatMap((daysAgo) =>
        [BREAKFAST[daysAgo % 2], ...LATER_MEALS[daysAgo % 2]]
            .map((meal) => toLog(userId, startOfDayOffset(-daysAgo), meal)));

    const today = toLog(userId, startOfDay(), BREAKFAST[0]);
    today.createdAt = new Date(Math.min(today.createdAt, Date.now()));
    return [...past, today];
};

// @desc    Create a throwaway account with a week of sample data and sign in
// @route   POST /api/auth/demo
// @access  Public
const startDemo = asyncHandler(async (req, res) => {
    // Visitors get separate accounts, so nobody sees or breaks another's data.
    const expired = await User.find({
        isDemo: true,
        createdAt: { $lt: new Date(Date.now() - DEMO_LIFETIME_MS) },
    }).distinct('_id');
    if (expired.length > 0) await deleteUsers(expired);

    const user = await User.create({
        name: 'Demo User',
        email: `demo-${crypto.randomUUID()}@demo.invalid`,
        password: crypto.randomBytes(24).toString('hex'),
        profile: DEMO_PROFILE,
        onboardingComplete: true,
        isDemo: true,
        streak: { count: 7, lastLogDate: startOfDay() },
    });

    await Promise.all([
        MealLog.create(buildLogs(user._id)),
        WeightLog.insertMany(WEIGHTS.map((weight, week) => ({
            userId: user._id,
            weight,
            date: addDays(startOfDay(), (week - WEIGHTS.length + 1) * 7),
        }))),
    ]);

    res.status(201).json({ ...toUserResponse(user), token: generateToken(user._id) });
});

module.exports = { startDemo };
