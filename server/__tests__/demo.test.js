const request = require('supertest');
const nock = require('nock');
const app = require('../app');
const User = require('../models/User');
const MealLog = require('../models/MealLog');
const WeightLog = require('../models/WeightLog');
const { startOfDay } = require('../utils/dateHelpers');

const startDemo = () => request(app).post('/api/auth/demo').send({});

describe('Demo account', () => {
  it('signs in to an onboarded account with a full week of data', async () => {
    const demo = await startDemo();
    expect(demo.statusCode).toBe(201);
    expect(demo.body).toMatchObject({ onboardingComplete: true, streak: { count: 7 } });

    const auth = { Authorization: `Bearer ${demo.body.token}` };
    const weekly = await request(app).get('/api/progress/weekly').set(auth);
    expect(weekly.body.dailyData.every((day) => day.mealCount > 0 && day.calories > 0)).toBe(true);

    // Full days should look like someone roughly on track, not random numbers.
    for (const day of weekly.body.dailyData.slice(0, 6)) {
      const ratio = day.calories / weekly.body.targets.calories;
      expect(ratio).toBeGreaterThan(0.75);
      expect(ratio).toBeLessThan(1.15);
    }

    const weights = await request(app).get('/api/progress/weight?days=30').set(auth);
    expect(weights.body.length).toBe(5);
  });

  it('gives every visitor a separate account', async () => {
    const [first, second] = [await startDemo(), await startDemo()];
    expect(first.body._id).not.toBe(second.body._id);
  });

  it('purges expired demo accounts and their data, and nobody else', async () => {
    const { body: old } = await startDemo();
    const real = await User.create({ name: 'Real', email: 'real@test.com', password: 'password123' });
    await MealLog.create({ userId: real._id, date: startOfDay(), mealType: 'lunch', rawInput: 'dal' });
    const twoDaysAgo = new Date(Date.now() - 2 * 86400000);
    await User.collection.updateMany({}, { $set: { createdAt: twoDaysAgo } });

    await startDemo();

    expect(await User.exists({ _id: old._id })).toBeNull();
    expect(await MealLog.countDocuments({ userId: old._id })).toBe(0);
    expect(await WeightLog.countDocuments({ userId: old._id })).toBe(0);
    expect(await User.exists({ _id: real._id })).not.toBeNull();
    expect(await MealLog.countDocuments({ userId: real._id })).toBe(1);
  });
});

describe('Streamed meal logging', () => {
  const stream = async (text) => {
    const { body } = await startDemo();
    nock.cleanAll(); // no AI available, so the curated files answer
    const res = await request(app)
      .post('/api/nutrition/log')
      .set({ Authorization: `Bearer ${body.token}`, Accept: 'application/x-ndjson' })
      .send({ text })
      .buffer(true)
      .parse((response, done) => {
        let raw = '';
        response.on('data', (chunk) => { raw += chunk; });
        response.on('end', () => done(null, raw));
      });
    return { res, events: res.body.trim().split('\n').map((line) => JSON.parse(line)) };
  };

  it('reports each stage, then the saved meal', async () => {
    const { res, events } = await stream('2 roti with dahi');
    expect(res.headers['content-type']).toContain('application/x-ndjson');
    expect(events.map((event) => event.stage)).toEqual(['parsing', 'retrieving', 'calculating', 'done']);
    expect(events[1].foods).toEqual(['roti', 'dahi']);
    expect(events[3].mealLog.totalCalories).toBe(300);
  });

  it('reports a failure in-band with its status', async () => {
    const { events } = await stream('sushi');
    expect(events.at(-1)).toMatchObject({ stage: 'error', status: 503 });
    expect(events.at(-1)).not.toHaveProperty('stack');
  });

  it('rejects bad input with a normal 400 before streaming starts', async () => {
    const { res, events } = await stream('');
    expect(res.statusCode).toBe(400);
    expect(events[0].message).toBe('Food description is required');
  });
});
