const asyncHandler = require('express-async-handler');
const User = require('../models/User');
const MealLog = require('../models/MealLog');
const MealPlan = require('../models/MealPlan');
const WeightLog = require('../models/WeightLog');
const { clearUserCache } = require('../utils/cacheHelpers');
const toUserResponse = require('../utils/userResponse');
const httpError = require('../utils/httpError');

// Outside these ranges the TDEE formula produces nonsense targets.
const BODY_METRICS = {
    age: [10, 100],
    height: [100, 250],
    weight: [20, 300],
};
const PREFERENCES = ['gender', 'activityLevel', 'dietaryProfile', 'regionalCuisine', 'goal', 'budgetTier'];

/** Merge the provided profile fields. Enum values are validated by the schema. */
const applyProfile = (user, profile) => {
    for (const [field, [min, max]] of Object.entries(BODY_METRICS)) {
        if (profile[field] === undefined) continue;
        const value = Number(profile[field]);
        if (!(value >= min && value <= max)) {
            throw httpError(400, `Please enter a valid ${field} (${min}-${max})`);
        }
        user.profile[field] = value;
    }

    for (const field of PREFERENCES) {
        if (profile[field] !== undefined) user.profile[field] = profile[field];
    }

    const { daysPerWeek, timing } = profile.trainingSchedule || {};
    if (daysPerWeek !== undefined) user.profile.trainingSchedule.daysPerWeek = daysPerWeek;
    if (timing !== undefined) user.profile.trainingSchedule.timing = timing;
};

// @desc    Get user profile
// @route   GET /api/users/profile
// @access  Private
const getUserProfile = asyncHandler(async (req, res) => {
    res.json(toUserResponse(req.user));
});

// @desc    Update user profile (body metrics, dietary prefs, etc.)
// @route   PUT /api/users/profile
// @access  Private
const updateUserProfile = asyncHandler(async (req, res) => {
    const { user } = req;
    const { name, profile } = req.body;

    if (name) user.name = name;
    if (profile) applyProfile(user, profile);
    await user.save();

    await clearUserCache(user._id);
    res.json(toUserResponse(user));
});

// @desc    Complete onboarding
// @route   POST /api/users/complete-onboarding
// @access  Private
const completeOnboarding = asyncHandler(async (req, res) => {
    const { user } = req;

    applyProfile(user, req.body.profile || {});
    if (Object.keys(BODY_METRICS).some((field) => !user.profile[field])) {
        throw httpError(400, 'Age, height and weight are required');
    }
    user.onboardingComplete = true;
    await user.save();

    await clearUserCache(user._id);
    res.json(toUserResponse(user));
});

// @desc    Delete account (full data purge)
// @route   DELETE /api/users/account
// @access  Private
const deleteAccount = asyncHandler(async (req, res) => {
    const userId = req.user._id;

    await Promise.all([
        MealLog.deleteMany({ userId }),
        MealPlan.deleteMany({ userId }),
        WeightLog.deleteMany({ userId }),
    ]);
    // Last, so a failure above leaves an account that can retry the deletion.
    await User.findByIdAndDelete(userId);
    await clearUserCache(userId);

    res.json({ message: 'Account and all data permanently deleted' });
});

module.exports = { getUserProfile, updateUserProfile, completeOnboarding, deleteAccount };
