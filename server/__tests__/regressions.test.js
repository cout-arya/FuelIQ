const request = require('supertest');
const jwt = require('jsonwebtoken');
const nock = require('nock');
const app = require('../app');
const User = require('../models/User');
const MealLog = require('../models/MealLog');
const vectorStore = require('../utils/vectorStore');
const { extractJSON } = require('../services/llmService');
const { parseWithoutAI } = require('../services/foodAnalysisService');
const { matchDish, mentionsFood } = require('../utils/dishSearch');
const { startOfDay, startOfDayOffset } = require('../utils/dateHelpers');

const signIn = async (fields = {}) => {
  const user = await User.create({ name: 'Asha', email: 'asha@test.com', password: 'password123', ...fields });
  const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET);
  return { user, auth: { Authorization: `Bearer ${token}` } };
};

/** Queue Gemini replies in order. An Error makes that call fail. */
const mockGemini = (...replies) => {
  nock.cleanAll();
  const gemini = nock('https://generativelanguage.googleapis.com');
  for (const reply of replies) {
    gemini.post(/generateContent/).reply(...(reply instanceof Error
      ? [503, { error: { message: reply.message } }]
      : [200, { candidates: [{ content: { parts: [{ text: JSON.stringify(reply) }] } }] }]));
  }
};
const DOWN = new Error('overloaded');

const logMeal = (auth, body) => request(app).post('/api/nutrition/log').set(auth).send(body);

afterEach(() => jest.restoreAllMocks());

describe('Auth hardening', () => {
  it('rejects a Mongo operator in place of an email', async () => {
    await signIn();
    const res = await request(app).post('/api/auth/login').send({ email: { $gt: '' }, password: 'password123' });
    expect(res.statusCode).toBe(400);
  });

  it('returns 400, not 500, when the password is missing', async () => {
    await signIn();
    const res = await request(app).post('/api/auth/login').send({ email: 'asha@test.com' });
    expect(res.statusCode).toBe(400);
  });

  it('treats emails as case-insensitive', async () => {
    await request(app).post('/api/auth/register').send({ name: 'A', email: 'Asha@Test.com', password: 'password123' });

    const duplicate = await request(app).post('/api/auth/register').send({ name: 'B', email: 'asha@test.com', password: 'password123' });
    expect(duplicate.statusCode).toBe(409);

    const login = await request(app).post('/api/auth/login').send({ email: 'ASHA@test.com', password: 'password123' });
    expect(login.statusCode).toBe(200);
  });

  it('still signs in accounts stored with capitals before emails were normalised', async () => {
    await signIn({ email: 'Legacy@Test.com' });
    const res = await request(app).post('/api/auth/login').send({ email: 'Legacy@Test.com', password: 'password123' });
    expect(res.statusCode).toBe(200);
  });

  it('enforces the password length on the server', async () => {
    const res = await request(app).post('/api/auth/register').send({ name: 'A', email: 'a@test.com', password: '123' });
    expect(res.statusCode).toBe(400);
  });

  it('never writes a request body to the logs', async () => {
    const spies = ['log', 'warn', 'error'].map((level) => jest.spyOn(console, level).mockImplementation(() => {}));
    jest.spyOn(User, 'find').mockRejectedValue(new Error('mongo down'));

    const res = await request(app).post('/api/auth/login').send({ email: 'asha@test.com', password: 'hunter2-secret' });

    expect(res.statusCode).toBe(500);
    expect(JSON.stringify(spies.flatMap((spy) => spy.mock.calls))).not.toContain('hunter2-secret');
  });

  it('does not sign users out when the database fails', async () => {
    const { auth } = await signIn();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(User, 'findById').mockReturnValue({ select: () => Promise.reject(new Error('mongo down')) });

    const res = await request(app).get('/api/progress/weekly').set(auth);
    expect(res.statusCode).toBe(500);
  });

  it('locks out repeated failed logins for one account only', async () => {
    await signIn();
    const attempt = (email) => request(app).post('/api/auth/login').send({ email, password: 'wrong-password' });

    let last;
    for (let i = 0; i < 11; i++) last = await attempt('target@test.com');
    expect(last.statusCode).toBe(429);
    expect((await attempt('someone-else@test.com')).statusCode).toBe(401);
  });
});

describe('Bad input is a 400, not a 500', () => {
  it.each([
    ['delete', '/api/nutrition/logs/not-an-id', {}],
    ['get', '/api/nutrition/logs?date=not-a-date', {}],
    ['post', '/api/progress/weight', { weight: 'abc' }],
    ['put', '/api/users/profile', { profile: { goal: 'not-a-goal' } }],
    ['put', '/api/users/profile', { profile: { age: 0 } }],
    ['post', '/api/users/complete-onboarding', { profile: { age: 25 } }],
    ['post', '/api/nutrition/log', { text: 'roti', mealType: 'brunch' }],
    ['post', '/api/nutrition/log', { text: 'x'.repeat(501) }],
    ['post', '/api/nutrition/log', { text: { $gt: '' } }],
  ])('%s %s', async (method, url, body) => {
    const { auth } = await signIn();
    const res = await request(app)[method](url).set(auth).send(body);
    expect(res.statusCode).toBe(400);
  });
});

describe('Food logging', () => {
  const parsed = [{ foodName: 'Roti', quantity: '2 rotis', quantityGrams: 80, portionTier: 'home' }];

  it('stores what the AI returned, with rounded totals', async () => {
    const { auth } = await signIn();
    mockGemini(
      [...parsed, { foodName: 'Dal', quantity: '1 bowl', quantityGrams: 200, portionTier: 'home' }],
      [{ calories: 240.1, protein: 7.1, carbs: 44, fats: 4 }, { calories: 160.2, protein: 9.2, carbs: 22, fats: 4 }]
    );

    const res = await logMeal(auth, { text: '2 roti with dal' });
    expect(res.statusCode).toBe(201);
    expect(res.body.mealLog.totalCalories).toBe(400.3);
    expect(res.body.mealLog.totalProtein).toBe(16.3);
  });

  it('tolerates sloppy AI fields instead of failing schema validation', async () => {
    const { auth } = await signIn();
    mockGemini([{ ...parsed[0], quantityGrams: '80g', portionTier: 'home-cooked' }], [{ calories: '240 kcal', protein: null }]);

    const res = await logMeal(auth, { text: '2 roti' });
    expect(res.statusCode).toBe(201);
    expect(res.body.mealLog.parsedItems[0]).toMatchObject({ quantityGrams: 80, portionTier: 'generic', calories: 240 });
  });

  it('uses the curated food database when every AI provider is down', async () => {
    const { auth } = await signIn();
    mockGemini(DOWN, DOWN);

    const res = await logMeal(auth, { text: '2 aloo paratha' });
    const paratha = matchDish('aloo paratha');
    expect(res.statusCode).toBe(201);
    expect(res.body.mealLog.totalCalories).toBe(paratha.calories * 2);
  });

  it('refuses to save a silent 0 kcal meal when nothing can estimate it', async () => {
    const { auth } = await signIn();
    mockGemini(DOWN, DOWN);

    const res = await logMeal(auth, { text: 'sushi' });
    expect(res.statusCode).toBe(503);
    expect(res.body.message).toContain('sushi');
    expect(await MealLog.countDocuments()).toBe(0);
  });

  it('rejects text with no food in it', async () => {
    const { auth } = await signIn();
    mockGemini([]);
    expect((await logMeal(auth, { text: 'hello there' })).statusCode).toBe(422);
  });

  it('only marks a food as verified when the retrieved text names it', async () => {
    const { auth } = await signIn();
    jest.spyOn(vectorStore, 'retrieveContext').mockResolvedValue([{ id: 'chunk_1', score: 0.66, text: 'Jackfruit Biryani (1 plate)\nCal: 350' }]);
    mockGemini([{ foodName: 'Jackfruit Biryani' }, { foodName: 'Sushi' }], [{ calories: 350 }, { calories: 300 }]);

    const res = await logMeal(auth, { text: 'jackfruit biryani and sushi' });
    const [biryani, sushi] = res.body.mealLog.parsedItems;
    expect(biryani.ragSourceId).toBe('chunk_1');
    expect(sushi.ragSourceId).toBeUndefined();
    expect(res.body.estimatedItems).toEqual(['Sushi']);
  });
});

describe('Retrieval', () => {
  it('skips vector search for foods the curated files name exactly', async () => {
    const { auth } = await signIn();
    const vectorSearch = jest.spyOn(vectorStore, 'retrieveContext');
    mockGemini([{ foodName: 'Curd', quantity: '1 bowl' }], [{ calories: 60 }]);

    const res = await logMeal(auth, { text: 'dahi' });
    expect(res.body.mealLog.parsedItems[0].ragSourceId).toBe(matchDish('dahi').id);
    expect(vectorSearch).not.toHaveBeenCalled();
  });
});

describe('Streak', () => {
  const streakOf = async (auth) => (await request(app).get('/api/progress/weekly').set(auth)).body.streak.count;

  it('reads as 0 after a missed day, and survives until the end of today', async () => {
    const { user, auth } = await signIn({ streak: { count: 9, lastLogDate: startOfDayOffset(-1) } });
    expect(await streakOf(auth)).toBe(9);

    await User.updateOne({ _id: user._id }, { 'streak.lastLogDate': startOfDayOffset(-2) });
    expect(await streakOf(auth)).toBe(0);
  });

  it.each([[-1, 10], [0, 9], [-4, 1]])('last log %i days ago → %i after logging', async (offset, expected) => {
    const { user } = await signIn({ streak: { count: 9, lastLogDate: startOfDayOffset(offset) } });
    await user.extendStreak();
    expect((await User.findById(user._id)).streak.count).toBe(expected);
  });
});

describe('Deleting meals', () => {
  it('only takes today off the streak once no meal is left today', async () => {
    const { user, auth } = await signIn({ streak: { count: 5, lastLogDate: startOfDay() } });
    const create = () => MealLog.create({ userId: user._id, date: startOfDay(), mealType: 'lunch', rawInput: 'dal' });
    const [first, second] = [await create(), await create()];
    const remove = (log) => request(app).delete(`/api/nutrition/logs/${log._id}`).set(auth);
    const streak = async () => (await User.findById(user._id)).getCurrentStreak().count;

    await remove(first);
    expect(await streak()).toBe(5);
    await remove(second);
    expect(await streak()).toBe(4);
  });
});

describe('CSV export', () => {
  it('escapes quotes and neutralises spreadsheet formulas', async () => {
    const { user, auth } = await signIn();
    const log = (rawInput) => MealLog.create({ userId: user._id, date: startOfDay(), mealType: 'lunch', rawInput });
    await log('=HYPERLINK("http://evil")');
    await log('dal, "home" style');

    const { text } = await request(app).get('/api/export/csv').set(auth);
    expect(text).toContain(`"'=HYPERLINK(""http://evil"")"`);
    expect(text).toContain('"dal, ""home"" style"');
  });
});

describe('Parsing helpers', () => {
  it.each([
    ['[{"a":1}]', [{ a: 1 }]],
    ['```json\n[{"a":1},{"a":2}]\n```', [{ a: 1 }, { a: 2 }]],
    ['Sure! {"meals":[1,2]} Enjoy.', { meals: [1, 2] }],
    ['no json here', null],
    ['', null],
  ])('extractJSON(%j)', (input, expected) => expect(extractJSON(input)).toEqual(expected));

  it('splits Hinglish input without an LLM', () => {
    const items = parseWithoutAI('2 roti with dal, ek bowl dahi aur 200g paneer');
    expect(items.map(({ foodName, quantity }) => [foodName, quantity])).toEqual([
      ['roti', '2'], ['dal', '1 serving'], ['bowl dahi', '1'], ['200g paneer', '1 serving'],
    ]);
  });

  it('matches foods by whole words', () => {
    expect(mentionsFood('Boiled Egg (1 large)', 'boiled eggs')).toBe(true);
    expect(mentionsFood('Calories and total fats', 'tacos al pastor')).toBe(false);
    expect(matchDish('sushi')).toBeNull();
  });
});
