const redis = require('redis');
const { withTimeout } = require('../utils/withTimeout');

// Environment variables are loaded once by app.js (dotenv.config()).
// Do not hard-code .env.docker here: it breaks local development and can
// silently point a dev server at production credentials.

let client;

const connectRedis = async () => {
  const redisUrl = process.env.REDIS_URI;

  if (!redisUrl) {
    console.warn('⚠️  REDIS_URI not set — Redis caching disabled.');
    return;
  }

  try {
    client = redis.createClient({
      url: redisUrl,
      // Fail commands immediately while disconnected instead of queueing them
      // forever. Redis is a cache: a miss is always better than a hang.
      disableOfflineQueue: true,
      socket: {
        connectTimeout: 5000,
        // Stop after a short burst instead of reconnecting forever in the
        // background. The app keeps working from MongoDB; the cache can be
        // re-enabled by restarting the service once Redis is healthy.
        reconnectStrategy: (retries) => {
          if (retries > 10) return new Error('Redis reconnect limit reached');
          return Math.min(retries * 200, 5000);
        },
      },
    });

    client.on('error', (err) => console.error('Redis Client Error', err));

    // Never block server startup on a cache that may be spun down.
    await withTimeout(client.connect(), 10000, 'Redis connection');
    console.log('✅ Connected to Redis');
  } catch (error) {
    console.error('❌ Redis connection failed (cache disabled):', error.message);
  }
};

/**
 * Return the client only while it is actually ready to serve commands.
 *
 * Callers treat `null` as "cache unavailable" and fall back to the normal
 * database path, so a paused/unreachable Redis can never break an endpoint.
 */
const getRedisClient = () => (client && client.isReady ? client : null);

module.exports = { connectRedis, getRedisClient };
