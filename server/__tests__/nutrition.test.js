const request = require('supertest');
const app = require('../app');

describe('Nutrition Endpoints', () => {
  it('GET /api/nutrition/search?q=aloo+paratha → real knowledge-base results with macros', async () => {
    const res = await request(app).get('/api/nutrition/search?q=aloo+paratha');
    expect(res.statusCode).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThan(0);

    const best = res.body[0];
    expect(best.foodName.toLowerCase()).toContain('paratha');
    expect(best).toHaveProperty('calories');
    expect(best).toHaveProperty('protein');
    expect(best).toHaveProperty('carbs');
    expect(best).toHaveProperty('fat');
    expect(best.calories).toBeGreaterThan(0);
  });

  it('GET /api/nutrition/search?q=randomdish999 → empty array (not 404)', async () => {
    const res = await request(app).get('/api/nutrition/search?q=randomdish999');
    expect(res.statusCode).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBe(0);
  });

  it('GET /api/nutrition/search without q param → 400 with validation error', async () => {
    const res = await request(app).get('/api/nutrition/search');
    expect(res.statusCode).toBe(400);
    expect(res.body.message).toBe('Query parameter q is required');
  });

  it('GET /api/nutrition/dish/:id → full macro breakdown for a real entry', async () => {
    const search = await request(app).get('/api/nutrition/search?q=aloo+paratha');
    const dishId = search.body[0].id;

    const res = await request(app).get(`/api/nutrition/dish/${dishId}`);
    expect(res.statusCode).toBe(200);
    expect(res.body.id).toBe(dishId);
    expect(res.body).toHaveProperty('calories');
    expect(res.body).toHaveProperty('protein');
    expect(res.body).toHaveProperty('carbs');
    expect(res.body).toHaveProperty('fat');
  });

  it('GET /api/nutrition/dish/:id with unknown id → 404', async () => {
    const res = await request(app).get('/api/nutrition/dish/not-a-real-dish');
    expect(res.statusCode).toBe(404);
  });
});
