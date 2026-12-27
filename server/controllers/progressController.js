const asyncHandler = require('express-async-handler');
const WeightLog = require('../models/WeightLog');
const MealLog = require('../models/MealLog');
const { clearUserCache } = require('../utils/cacheHelpers');
const { sumLogTotals } = require('../utils/macros');
const httpError = require('../utils/httpError');
const {
    startOfDay,
    startOfDayOffset,
    addDays,
    lastNDaysStart,
    formatDateKey,
} = require('../utils/dateHelpers');

const MAX_HISTORY_DAYS = 365;

/** Meal logs from the inclusive 7-day window ending today (IST), grouped by day. */
const getWeekByDay = async (userId) => {
    const windowStart = lastNDaysStart(7);
    const logs = await MealLog.find({
        userId,
        date: { $gte: windowStart, $lt: addDays(windowStart, 7) },
    });

    return Array.from({ length: 7 }, (_, i) => {
        const day = addDays(windowStart, i);
        const date = formatDateKey(day);
        return { day, date, logs: logs.filter((log) => formatDateKey(log.date) === date) };
    });
};

// @desc    Log weight (one entry per day)
// @route   POST /api/progress/weight
// @access  Private
const logWeight = asyncHandler(async (req, res) => {
    const { user } = req;
    const weight = Number(req.body.weight);
    if (!(weight >= 20 && weight <= 300)) {
        throw httpError(400, 'Please provide a valid weight (20-300 kg)');
    }

    const log = await WeightLog.findOneAndUpdate(
        { userId: user._id, date: startOfDay() },
        { weight },
        { upsert: true, returnDocument: 'after' }
    );

    // Save through the document so the TDEE pre-save hook runs.
    user.profile.weight = weight;
    await user.save();

    await clearUserCache(user._id);
    res.json(log);
});

// @desc    Get weight history (last 30 days by default)
// @route   GET /api/progress/weight?days=30
// @access  Private
const getWeightHistory = asyncHandler(async (req, res) => {
    const requested = parseInt(req.query.days, 10) || 30;
    const days = Math.min(Math.max(requested, 1), MAX_HISTORY_DAYS);

    const logs = await WeightLog.find({
        userId: req.user._id,
        date: { $gte: startOfDayOffset(-days) },
    }).sort({ date: 1 });

    res.json(logs);
});

// @desc    Get per-day macros for the last 7 days
// @route   GET /api/progress/weekly
// @access  Private
const getWeeklyProgress = asyncHandler(async (req, res) => {
    const week = await getWeekByDay(req.user._id);

    res.json({
        dailyData: week.map(({ day, date, logs }) => ({
            date,
            dayName: day.toLocaleDateString('en-IN', { weekday: 'short', timeZone: 'Asia/Kolkata' }),
            ...sumLogTotals(logs),
            mealCount: logs.length,
        })),
        targets: req.user.getMacroTargets(),
        streak: req.user.getCurrentStreak(),
    });
});

// @desc    Get progress summary
// @route   GET /api/progress/summary
// @access  Private
const getSummary = asyncHandler(async (req, res) => {
    const { user } = req;
    const [week, weightLogs] = await Promise.all([
        getWeekByDay(user._id),
        WeightLog.find({ userId: user._id }).sort({ date: 1 }),
    ]);

    // Average closeness to the calorie target (100% = exactly on target).
    // Days without logs are ignored so one logged day does not read as 14%.
    const target = user.getMacroTargets()?.calories;
    const loggedDays = week.filter(({ logs }) => logs.length > 0);
    let weeklyAdherence = 0;
    if (target && loggedDays.length > 0) {
        const scores = loggedDays.map(({ logs }) =>
            Math.max(0, 1 - Math.abs(sumLogTotals(logs).calories - target) / target));
        weeklyAdherence = Math.round((scores.reduce((sum, score) => sum + score, 0) / scores.length) * 100);
    }

    // Weight trend across the available history (kg, latest - earliest).
    const weightTrend = weightLogs.length > 1
        ? Number((weightLogs.at(-1).weight - weightLogs[0].weight).toFixed(1))
        : 0;

    res.json({ weeklyAdherence, weightTrend, currentStreak: user.getCurrentStreak().count });
});

module.exports = { logWeight, getWeightHistory, getWeeklyProgress, getSummary };
