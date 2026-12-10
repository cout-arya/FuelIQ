const request = require('supertest');
const jwt = require('jsonwebtoken');
const app = require('../app');
const User = require('../models/User');
const { formatDateKey, startOfDay, lastNDaysStart } = require('../utils/dateHelpers');

describe('User model regressions', () => {
  it('does not re-hash the password on unrelated saves and stays loginable', async () => {
    const user = await User.create({
      name: 'Profile User',
      email: 'profile@test.com',
      password: 'password123',
    });

    const originalHash = user.password;

    // Simulate onboarding / settings saving profile fields through .save().
    user.profile = {
      age: 25,
      gender: 'Male',
      height: 175,
      weight: 70,
      activityLevel: 'moderately_active',
      goal: 'maintenance',
    };
    user.markModified('profile');
    await user.save();

    const reloaded = await User.findById(user._id);
    expect(reloaded.password).toBe(originalHash);

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'profile@test.com', password: 'password123' });

    expect(res.statusCode).toBe(200);
    expect(res.body).toHaveProperty('token');
  });

  it('completes onboarding with a nested training schedule', async () => {
    process.env.JWT_SECRET = 'test_secret';
    const user = await User.create({
      name: 'Onboarding User',
      email: 'onboarding@test.com',
      password: 'password123',
    });
    const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: '30d' });

    const res = await request(app)
      .post('/api/users/complete-onboarding')
      .set('Authorization', `Bearer ${token}`)
      .send({
        profile: {
          age: 28,
          gender: 'Male',
          height: 178,
          weight: 74,
          activityLevel: 'moderately_active',
          goal: 'maintenance',
          dietaryProfile: 'vegetarian',
          regionalCuisine: 'north_indian',
          budgetTier: '300',
          trainingSchedule: { daysPerWeek: 4, timing: 'evening' },
        },
      });

    expect(res.statusCode).toBe(200);
    expect(res.body.onboardingComplete).toBe(true);
    expect(res.body.profile.trainingSchedule.daysPerWeek).toBe(4);
    expect(res.body.tdee).toBeGreaterThan(1500);
  });

  it('allocates the full calorie target across protein, carbs and fats', () => {
    const user = new User({
      name: 'Macro User',
      email: 'macro@test.com',
      password: 'password123',
      profile: {
        age: 25,
        gender: 'Male',
        height: 175,
        weight: 70,
        activityLevel: 'moderately_active',
        goal: 'maintenance',
      },
    });

    const targets = user.getMacroTargets(true);
    const macroCalories = targets.protein * 4 + targets.carbs * 4 + targets.fats * 9;

    // Allow for per-macro rounding.
    expect(Math.abs(macroCalories - targets.calories)).toBeLessThanOrEqual(15);
  });
});

describe('IST date helpers', () => {
  it('uses the Indian calendar day regardless of UTC time', () => {
    // 20:00 UTC on Dec 9 is 01:30 IST on Dec 10.
    const lateUtc = new Date('2026-12-09T20:00:00Z');

    expect(formatDateKey(lateUtc)).toBe('2026-12-10');
    expect(formatDateKey(startOfDay(lateUtc))).toBe('2026-12-10');
    expect(formatDateKey(lastNDaysStart(7, lateUtc))).toBe('2026-12-04');
  });
});
