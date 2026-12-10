const asyncHandler = require('express-async-handler');
const WeightLog = require('../models/WeightLog');
const MealLog = require('../models/MealLog');
const User = require('../models/User');
const { clearUserCache } = require('../utils/cacheHelpers');
const {
    startOfDay,
    startOfDayOffset,
    addDays,
    lastNDaysStart,
    formatDateKey,
} = require('../utils/dateHelpers');

// @desc    Log weight
// @route   POST /api/progress/weight
// @access  Private
const logWeight = asyncHandler(async (req, res) => {
    const { weight } = req.body;

    if (!weight || weight < 20 || weight > 300) {
        res.status(400);
        throw new Error('Please provide a valid weight (20-300 kg)');
    }

    const today = startOfDay();

    // Upsert — one entry per day
    const log = await WeightLog.findOneAndUpdate(
        { userId: req.user._id, date: today },
        { userId: req.user._id, date: today, weight },
        { upsert: true, new: true }
    );

    // Update the profile through the document so the TDEE pre-save hook runs
    // (findByIdAndUpdate would leave the cached tdee stale).
    const user = await User.findById(req.user._id);
    if (user) {
        user.profile.weight = weight;
        user.markModified('profile');
        await user.save();
    }

    await clearUserCache(req.user._id, '/api/progress');
    await clearUserCache(req.user._id, '/api/users/profile');

    res.json(log);
});

// @desc    Get weight history (last 30 days)
// @route   GET /api/progress/weight
// @access  Private
const getWeightHistory = asyncHandler(async (req, res) => {
    const days = Math.max(1, parseInt(req.query.days, 10) || 30);
    const startDate = startOfDayOffset(-days);

    const logs = await WeightLog.find({
        userId: req.user._id,
        date: { $gte: startDate }
    }).sort({ date: 1 });

    res.json(logs);
});

// @desc    Get weekly macro adherence
// @route   GET /api/progress/weekly
// @access  Private
const getWeeklyProgress = asyncHandler(async (req, res) => {
    // Inclusive 7-day window ending today (IST)
    const windowStart = lastNDaysStart(7);
    const windowEnd = addDays(windowStart, 7);

    const mealLogs = await MealLog.find({
        userId: req.user._id,
        date: { $gte: windowStart, $lt: windowEnd }
    });

    // Group by day
    const dailyData = [];
    for (let i = 0; i < 7; i++) {
        const d = addDays(windowStart, i);
        const dateKey = formatDateKey(d);

        const dayLogs = mealLogs.filter(
            (log) => formatDateKey(log.date) === dateKey
        );

        dailyData.push({
            date: dateKey,
            dayName: d.toLocaleDateString('en-IN', { weekday: 'short', timeZone: 'Asia/Kolkata' }),
            calories: dayLogs.reduce((s, l) => s + l.totalCalories, 0),
            protein: dayLogs.reduce((s, l) => s + l.totalProtein, 0),
            carbs: dayLogs.reduce((s, l) => s + l.totalCarbs, 0),
            fats: dayLogs.reduce((s, l) => s + l.totalFats, 0),
            mealCount: dayLogs.length
        });
    }

    const user = await User.findById(req.user._id);
    const targets = user?.getMacroTargets(true) || null;

    res.json({ dailyData, targets, streak: user?.streak });
});

// @desc    Get streak data
// @route   GET /api/progress/streak
// @access  Private
const getStreak = asyncHandler(async (req, res) => {
    const user = await User.findById(req.user._id);
    res.json({
        count: user?.streak?.count || 0,
        lastLogDate: user?.streak?.lastLogDate || null
    });
});

// @desc    Get progress summary
// @route   GET /api/progress/summary
// @access  Private
const getSummary = asyncHandler(async (req, res) => {
    const userId = req.user._id;
    const user = await User.findById(userId);

    const windowStart = lastNDaysStart(7);
    const windowEnd = addDays(windowStart, 7);

    const [weekLogs, weightLogs] = await Promise.all([
        MealLog.find({
            userId,
            date: { $gte: windowStart, $lt: windowEnd }
        }),
        WeightLog.find({ userId }).sort({ date: 1 })
    ]);

    // Weekly adherence: average of each logged day's closeness to the calorie
    // target (100% = exactly on target). Days with no logs are ignored so a
    // single logged day does not report a misleading 14% adherence.
    const targets = user?.getMacroTargets(true);
    const daysWithLogs = new Map();
    weekLogs.forEach((log) => {
        const key = formatDateKey(log.date);
        daysWithLogs.set(key, (daysWithLogs.get(key) || 0) + log.totalCalories);
    });

    let weeklyAdherence = 0;
    if (targets?.calories && daysWithLogs.size > 0) {
        const scores = [...daysWithLogs.values()].map((actual) => {
            const deviation = Math.abs(actual - targets.calories) / targets.calories;
            return Math.max(0, 1 - deviation);
        });
        weeklyAdherence = Math.round(
            (scores.reduce((sum, score) => sum + score, 0) / scores.length) * 100
        );
    }

    // Weight trend across the available history (kg, latest - earliest).
    const weightTrend = weightLogs.length > 1
        ? Number((weightLogs[weightLogs.length - 1].weight - weightLogs[0].weight).toFixed(1))
        : 0;

    // The persisted streak is authoritative, but a fresh account with logs and
    // no streak update yet should still report a streak of 1.
    const currentStreak = user?.streak?.count || (weekLogs.length > 0 ? 1 : 0);

    res.json({
        weeklyAdherence,
        weightTrend,
        currentStreak
    });
});

module.exports = { logWeight, getWeightHistory, getWeeklyProgress, getStreak, getSummary };
