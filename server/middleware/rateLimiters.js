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

/** Every AI request costs money, so cap them per user. Must run after `protect`. */
const aiLimiter = createLimiter({
    windowMs: MINUTE_MS,
    limit: 15,
    keyGenerator: (req) => String(req.user._id),
    message: { message: 'You are going a little fast. Please wait a minute and try again.' },
});

module.exports = { authLimiter, aiLimiter };
