const { getRedisClient } = require('../config/redis');
const { withTimeout } = require('./withTimeout');

// Invalidation runs inline with writes, so it must finish quickly or be
// abandoned. A stale cache entry is acceptable; a hung save is not.
const CACHE_INVALIDATION_TIMEOUT_MS = 1000;

/**
 * Clear every cached response for a user.
 *
 * Responses overlap (targets, totals and streaks appear in several), so any
 * write drops them all rather than guessing which ones it affected.
 *
 * Uses SCAN instead of KEYS so it stays non-blocking on large Redis instances.
 * Cache invalidation is best-effort: a Redis hiccup must never turn a
 * successful write (e.g. a logged meal) into an error response.
 *
 * @param {string} userId
 * @returns {Promise<number>} number of deleted keys
 */
const clearUserCache = async (userId) => {
    try {
        const redis = getRedisClient();
        if (!redis) return 0;

        const pattern = `cache:${userId}:*`;

        const keys = await withTimeout(
            (async () => {
                const found = [];
                // node-redis v5 yields a page (array) of keys per iteration.
                for await (const page of redis.scanIterator({ MATCH: pattern, COUNT: 100 })) {
                    found.push(...page);
                }
                return found;
            })(),
            CACHE_INVALIDATION_TIMEOUT_MS,
            'Redis SCAN'
        );

        if (keys.length > 0) {
            await withTimeout(
                redis.del(keys),
                CACHE_INVALIDATION_TIMEOUT_MS,
                'Redis DEL'
            );
        }

        return keys.length;
    } catch (error) {
        console.warn(`Cache invalidation failed for user ${userId}:`, error.message);
        return 0;
    }
};

module.exports = { clearUserCache };
