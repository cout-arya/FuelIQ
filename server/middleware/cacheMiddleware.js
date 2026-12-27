const { getRedisClient } = require('../config/redis');
const { withTimeout } = require('../utils/withTimeout');
const { formatDateKey } = require('../utils/dateHelpers');

// A cache read should be effectively instant. If Redis is slow or the
// connection is half-open, skip it and let the route hit MongoDB instead.
const CACHE_READ_TIMEOUT_MS = 500;

/**
 * Cache successful GET responses in Redis.
 *
 * Only 2xx responses are stored, and explicit no-store responses are skipped.
 * Without those guards a transient 4xx/5xx error (or a user-specific error
 * payload) could be replayed to every subsequent request for an hour.
 *
 * @param {number} duration - cache duration in seconds (default 3600)
 */
const cacheRoute = (duration = 3600) => {
    return async (req, res, next) => {
        if (req.method !== 'GET') return next();

        try {
            const redis = getRedisClient();
            if (!redis || !req.user?._id) return next();

            // Responses describe "today", so an entry must not survive IST midnight.
            const key = `cache:${req.user._id}:${formatDateKey(new Date())}:${req.originalUrl}`;
            const cachedData = await withTimeout(
                redis.get(key),
                CACHE_READ_TIMEOUT_MS,
                'Redis GET'
            );

            if (cachedData) {
                return res.json(JSON.parse(cachedData));
            }

            const originalJson = res.json;
            res.json = function (body) {
                const isSuccess = res.statusCode >= 200 && res.statusCode < 300;
                const isCacheable = !String(res.getHeader('Cache-Control') || '').includes('no-store');

                if (isSuccess && isCacheable) {
                    redis.setEx(key, duration, JSON.stringify(body)).catch((err) => {
                        console.error('Redis Set Error:', err);
                    });
                }

                return originalJson.call(this, body);
            };

            next();
        } catch (error) {
            console.error('Cache Middleware Error:', error);
            // Fall back to running the route normally if Redis fails.
            next();
        }
    };
};

module.exports = { cacheRoute };
