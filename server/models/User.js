const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { startOfDay, startOfDayOffset, differenceInDays } = require('../utils/dateHelpers');

const UserSchema = new mongoose.Schema({
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    password: { type: String, required: true },

    // FuelIQ Nutrition Profile
    profile: {
        age: Number,
        gender: { type: String, enum: ['Male', 'Female', 'Other'] },
        height: Number, // cm
        weight: Number, // kg
        activityLevel: {
            type: String,
            enum: ['sedentary', 'lightly_active', 'moderately_active', 'very_active'],
            default: 'moderately_active'
        },
        trainingSchedule: {
            daysPerWeek: { type: Number, default: 4, min: 0, max: 7 },
            timing: { type: String, enum: ['morning', 'evening', 'varies'], default: 'evening' }
        },
        dietaryProfile: {
            type: String,
            enum: ['vegetarian', 'non_vegetarian', 'eggetarian', 'vegan'],
            default: 'non_vegetarian'
        },
        regionalCuisine: {
            type: String,
            enum: ['north_indian', 'south_indian', 'bengali', 'gujarati', 'no_preference'],
            default: 'no_preference'
        },
        goal: {
            type: String,
            enum: ['muscle_gain', 'fat_loss', 'maintenance', 'endurance'],
            default: 'maintenance'
        },
        budgetTier: {
            type: String,
            enum: ['150', '300', '500', 'no_constraint'],
            default: '300'
        }
    },

    // Streak tracking — single streak, never notification-pushed
    streak: {
        count: { type: Number, default: 0 },
        lastLogDate: { type: Date }
    },

    // Onboarding state
    onboardingComplete: { type: Boolean, default: false },

    // Throwaway account from "Try the demo"; purged after a day
    isDemo: { type: Boolean, default: false },

    // Cached TDEE for quick macro target access
    tdee: { type: Number }
}, { timestamps: true });

/**
 * Calculate TDEE (Total Daily Energy Expenditure) using Mifflin-St Jeor
 * This is the gold standard equation used by actual dietitians
 */
UserSchema.methods.calculateTDEE = function () {
    const { age, gender, height, weight, activityLevel } = this.profile || {};
    if (!age || !height || !weight) return null;

    // Mifflin-St Jeor BMR
    let bmr;
    if (gender === 'Female') {
        bmr = (10 * weight) + (6.25 * height) - (5 * age) - 161;
    } else {
        bmr = (10 * weight) + (6.25 * height) - (5 * age) + 5;
    }

    // Activity multipliers
    const multipliers = {
        sedentary: 1.2,
        lightly_active: 1.375,
        moderately_active: 1.55,
        very_active: 1.725
    };

    const multiplier = multipliers[activityLevel] || 1.55;
    return Math.round(bmr * multiplier);
};

/**
 * Get macro targets based on goal
 * Returns { calories, protein, carbs, fats } in grams
 */
UserSchema.methods.getMacroTargets = function (isTrainingDay = true) {
    const tdee = this.calculateTDEE();
    if (!tdee) return null;

    const { goal } = this.profile || {};
    const weight = this.profile?.weight || 70;

    let calories, proteinPerKg, carbPercent, fatPercent;

    switch (goal) {
        case 'muscle_gain':
            calories = tdee + 300; // Slight surplus
            proteinPerKg = 2.0;
            carbPercent = 0.45;
            fatPercent = 0.25;
            break;
        case 'fat_loss':
            calories = tdee - 400; // Moderate deficit
            proteinPerKg = 2.2; // Higher protein to preserve muscle
            carbPercent = 0.35;
            fatPercent = 0.30;
            break;
        case 'endurance':
            calories = tdee + 200;
            proteinPerKg = 1.6;
            carbPercent = 0.55;
            fatPercent = 0.20;
            break;
        default: // maintenance
            calories = tdee;
            proteinPerKg = 1.8;
            carbPercent = 0.40;
            fatPercent = 0.30;
    }

    // Rest days: slightly fewer calories, fewer carbs and a little more fat
    if (!isTrainingDay) {
        calories -= 150;
        carbPercent -= 0.05;
        fatPercent += 0.05;
    }

    const protein = Math.round(weight * proteinPerKg);
    const proteinCalories = protein * 4;
    const remainingCalories = calories - proteinCalories;

    // carbPercent/fatPercent describe how the *remaining* calories are split.
    // Normalise them so the split always adds up to 100% (previously only ~70%
    // of the remaining calories were allocated, so targets were too low).
    const splitTotal = carbPercent + fatPercent;
    const carbs = Math.round((remainingCalories * (carbPercent / splitTotal)) / 4);
    const fats = Math.round((remainingCalories * (fatPercent / splitTotal)) / 9);

    return {
        calories: Math.round(calories),
        protein,
        carbs,
        fats
    };
};

/**
 * The streak as of today. The stored count only changes when a meal is logged,
 * so it must read as 0 once a full day has been missed.
 */
UserSchema.methods.getCurrentStreak = function () {
    const { count = 0, lastLogDate } = this.streak || {};
    const isAlive = lastLogDate && differenceInDays(new Date(), lastLogDate) <= 1;
    return { count: isAlive ? count : 0, lastLogDate: lastLogDate || null };
};

/** Count today towards the streak. Logging again on the same day is a no-op. */
UserSchema.methods.extendStreak = async function () {
    const today = startOfDay();
    const { count, lastLogDate } = this.getCurrentStreak();
    if (lastLogDate && differenceInDays(today, lastLogDate) === 0) return;

    this.streak = { count: count + 1, lastLogDate: today };
    await this.save();
};

/** Take today back out of the streak, for when its last meal is deleted. */
UserSchema.methods.removeTodayFromStreak = async function () {
    const { count, lastLogDate } = this.getCurrentStreak();
    if (!lastLogDate || differenceInDays(new Date(), lastLogDate) !== 0) return;

    this.streak = count > 1
        ? { count: count - 1, lastLogDate: startOfDayOffset(-1) }
        : { count: 0, lastLogDate: null };
    await this.save();
};

UserSchema.methods.matchPassword = function (enteredPassword) {
    return bcrypt.compare(enteredPassword, this.password);
};

// Only hash a password that changed. Hashing on every save would re-hash the
// existing hash and lock the user out.
UserSchema.pre('save', async function () {
    if (this.isModified('password')) {
        this.password = await bcrypt.hash(this.password, 10);
    }
});

// Keep the cached TDEE in step with the profile.
UserSchema.pre('save', function () {
    if (this.isModified('profile')) {
        this.tdee = this.calculateTDEE();
    }
});

module.exports = mongoose.model('User', UserSchema);
