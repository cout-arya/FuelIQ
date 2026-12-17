const request = require('supertest');
const app = require('../app');

describe('CORS in production', () => {
  const originalEnv = process.env.NODE_ENV;

  afterEach(() => {
    process.env.NODE_ENV = originalEnv;
  });

  it('allows the deployed frontend origin by default', async () => {
    process.env.NODE_ENV = 'production';

    const res = await request(app)
      .get('/api/health')
      .set('Origin', 'https://fueliq-1.onrender.com');

    expect(res.statusCode).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe('https://fueliq-1.onrender.com');
  });

  it('rejects unknown origins in production', async () => {
    process.env.NODE_ENV = 'production';

    const res = await request(app)
      .get('/api/health')
      .set('Origin', 'https://not-fueliq.example');

    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
});
