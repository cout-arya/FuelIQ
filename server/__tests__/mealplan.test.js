const request = require('supertest');
const jwt = require('jsonwebtoken');
const app = require('../app');
const User = require('../models/User');
const MealPlan = require('../models/MealPlan');
const { FALLBACK_MEALS } = require('../services/mealPlanService');

describe('MealPlan Endpoints', () => {
  let userToken, userId;

  beforeEach(async () => {
    const user = await User.create({ 
      name: 'User 1', 
      email: 'u1@test.com', 
      password: 'password123',
      profile: {
        gender: 'Male',
        age: 25,
        height: 175,
        weight: 70,
        activityLevel: 'moderately_active',
        goal: 'maintenance'
      }
    });
    user.tdee = 2500;
    await user.save();
    userId = user._id;
    userToken = jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: '30d' });
  });

  it('POST /api/mealplan/generate → saves a plan for the user', async () => {
    const res = await request(app)
      .post('/api/mealplan/generate')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ isTrainingDay: true });
      
    expect(res.statusCode).toBe(200);
    const plans = await MealPlan.find({ userId });
    expect(plans.length).toBe(1);
    expect(plans[0].userId.toString()).toBe(userId.toString());
    expect(plans[0]).toHaveProperty('targetCalories');
    expect(Array.isArray(plans[0].meals)).toBe(true);
  });

  it('GET /api/mealplan/today → null before generating, then the generated plan', async () => {
    const today = () => request(app).get('/api/mealplan/today').set('Authorization', `Bearer ${userToken}`);

    expect((await today()).body.plan).toBeNull();

    await request(app)
      .post('/api/mealplan/generate')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ isTrainingDay: true });

    expect((await today()).body.plan.userId).toBe(userId.toString());
  });

  it('POST /api/mealplan/regenerate-meal → replaces only the target meal', async () => {
    const { body: original } = await request(app)
      .post('/api/mealplan/generate')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ isTrainingDay: true });

    const res = await request(app)
      .post('/api/mealplan/regenerate-meal')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ mealIndex: 0 });

    expect(res.statusCode).toBe(200);
    expect(res.body.plan.meals[0].foodName).not.toBe(original.meals[0].foodName);
    expect(res.body.plan.meals[0].regenerateCount).toBe(1);
    expect(res.body.plan.meals[1].foodName).toBe(original.meals[1].foodName);
  });

  it.each([-1, 9, 'length', undefined])('POST /api/mealplan/regenerate-meal with index %p → 400', async (mealIndex) => {
    const res = await request(app)
      .post('/api/mealplan/regenerate-meal')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ mealIndex });

    expect(res.statusCode).toBe(400);
  });

  it('fills in meals the AI left out, so a plan always has all four', async () => {
    // The default mock only returns breakfast and lunch.
    const res = await request(app)
      .post('/api/mealplan/generate')
      .set('Authorization', `Bearer ${userToken}`)
      .send({});

    expect(res.body.meals.map((meal) => meal.mealType)).toEqual(['breakfast', 'lunch', 'snack', 'dinner']);
  });

  it('keeps plans long enough for the 3-day anti-repetition rule', async () => {
    const res = await request(app)
      .post('/api/mealplan/generate')
      .set('Authorization', `Bearer ${userToken}`)
      .send({});

    const daysKept = (new Date(res.body.expiresAt) - Date.now()) / 86400000;
    expect(daysKept).toBeGreaterThan(3);
  });
});

describe('Fallback meals respect the diet', () => {
  const FORBIDDEN = {
    vegan: /\begg|omelette|chicken|fish|mutton|paneer|curd|raita|milk|whey|ghee/i,
    vegetarian: /\begg|omelette|chicken|fish|mutton/i,
    eggetarian: /chicken|fish|mutton/i,
  };

  it.each(Object.entries(FORBIDDEN))('%s', (diet, forbidden) => {
    const names = Object.values(FALLBACK_MEALS[diet]).flat();
    expect(names.filter((name) => forbidden.test(name))).toEqual([]);
  });
});
