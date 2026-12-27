const express = require('express');
const request = require('supertest');

jest.mock('../config/redis', () => ({
  getRedisClient: jest.fn(),
}));

const { getRedisClient } = require('../config/redis');
const { cacheRoute } = require('../middleware/cacheMiddleware');
const { clearUserCache } = require('../utils/cacheHelpers');

const buildApp = () => {
  const app = express();

  // The real app runs `protect` before `cacheRoute`; stub the authenticated user.
  app.use((req, _res, next) => {
    req.user = { _id: 'user-1' };
    next();
  });

  app.get('/cached', cacheRoute(60), (_req, res) => res.json({ ok: true }));

  return app;
};

describe('Redis cache degrades gracefully', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('serves the route when a cache read hangs', async () => {
    getRedisClient.mockReturnValue({
      get: () => new Promise(() => {}),
      setEx: jest.fn().mockResolvedValue('OK'),
    });

    const res = await request(buildApp())
      .get('/cached')
      .timeout({ response: 5000 });

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });

  it('serves the route when Redis is unavailable', async () => {
    getRedisClient.mockReturnValue(null);

    const res = await request(buildApp()).get('/cached');

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });

  it('does not let a hanging SCAN block a write', async () => {
    getRedisClient.mockReturnValue({
      scanIterator: () => ({
        [Symbol.asyncIterator]: () => ({
          next: () => new Promise(() => {}),
        }),
      }),
      del: jest.fn(),
    });

    const startedAt = Date.now();
    const deleted = await clearUserCache('user-1');

    expect(deleted).toBe(0);
    expect(Date.now() - startedAt).toBeLessThan(3000);
  });

  it('deletes every key across scan pages (node-redis v5 yields arrays)', async () => {
    const del = jest.fn().mockResolvedValue(2);
    getRedisClient.mockReturnValue({
      scanIterator: async function* () {
        yield ['cache:user-1:a', 'cache:user-1:b'];
        yield [];
        yield ['cache:user-1:c'];
      },
      del,
    });

    const deleted = await clearUserCache('user-1');

    expect(deleted).toBe(3);
    expect(del).toHaveBeenCalledWith(['cache:user-1:a', 'cache:user-1:b', 'cache:user-1:c']);
  });

  it('does not replay yesterday\'s response after IST midnight', async () => {
    const get = jest.fn().mockResolvedValue(null);
    getRedisClient.mockReturnValue({ get, setEx: jest.fn().mockResolvedValue('OK') });
    const app = buildApp();

    // 23:55 and 00:05 IST.
    for (const instant of ['2026-12-09T18:25:00Z', '2026-12-09T18:35:00Z']) {
      jest.useFakeTimers({ now: new Date(instant), doNotFake: ['nextTick', 'setImmediate', 'setTimeout', 'clearTimeout'] });
      await request(app).get('/cached');
      jest.useRealTimers();
    }

    const [[before], [after]] = get.mock.calls;
    expect(before).not.toBe(after);
  });
});
