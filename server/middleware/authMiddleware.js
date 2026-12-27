const jwt = require('jsonwebtoken');
const asyncHandler = require('express-async-handler');
const User = require('../models/User');
const httpError = require('../utils/httpError');

const verifyToken = (token) => {
    try {
        return jwt.verify(token, process.env.JWT_SECRET);
    } catch (error) {
        throw httpError(401, error.name === 'TokenExpiredError' ? 'Token expired' : 'Not authorized, token failed');
    }
};

/**
 * Require a valid JWT and load the user as `req.user`.
 *
 * Only token problems produce a 401. The client signs the user out on 401, so
 * a database error here has to surface as a 500 instead.
 */
const protect = asyncHandler(async (req, res, next) => {
    const [scheme, token] = (req.headers.authorization || '').split(' ');
    if (scheme !== 'Bearer' || !token) throw httpError(401, 'No token provided');

    const { id } = verifyToken(token);
    req.user = await User.findById(id).select('-password');
    if (!req.user) throw httpError(401, 'Not authorized, user not found');

    next();
});

module.exports = { protect };
