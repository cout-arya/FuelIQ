const { rateLimit, ipKeyGenerator } = require('express-rate-limit');

const MINUTE_MS = 60 * 1000;

const createLimiter = (options) => rateLimit({
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    ...options,
});

/** Slow down password guessing. Only failed attempts count, per IP + account. */
const authLimiter = createLimiter({
    windowMs: 15 * MINUTE_MS,
    limit: 10,
    skipSuccessfulRequests: true,
    keyGenerator: (req) => `${ipKeyGenerator(req.ip)}:${String(req.body?.email).toLowerCase()}`,
    message: { message: 'Too many attempts. Please try again in 15 minutes.' },
});

/** Each demo visit writes an account and a week of logs. */
const demoLimiter = createLimiter({
    windowMs: 60 * MINUTE_MS,
    limit: 10,
    message: { message: 'Too many demo accounts from this network. Please try again later.' },
});

/** Every AI request costs money, so cap them per user. Must run after `protect`. */
const aiLimiter = createLimiter({
    windowMs: MINUTE_MS,
    limit: 15,
    // Demo accounts are free to create, so they all share one allowance.
    keyGenerator: (req) => (req.user.isDemo ? 'demo' : String(req.user._id)),
    message: { message: 'You are going a little fast. Please wait a minute and try again.' },
});

module.exports = { authLimiter, aiLimiter, demoLimiter };
