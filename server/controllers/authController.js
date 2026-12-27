const asyncHandler = require('express-async-handler');
const User = require('../models/User');
const generateToken = require('../utils/generateToken');
const toUserResponse = require('../utils/userResponse');
const httpError = require('../utils/httpError');

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 6;

/**
 * Emails are stored lowercase. Accounts created before that rule may still have
 * capitals, so an exact match wins over the normalised one.
 */
const findByEmail = async (email) => {
    const exact = email.trim();
    const users = await User.find({ email: { $in: [exact, exact.toLowerCase()] } });
    return users.find((user) => user.email === exact) || users[0] || null;
};

// @desc    Login user & get token
// @route   POST /api/auth/login
// @access  Public
const authUser = asyncHandler(async (req, res) => {
    const { email, password } = req.body;

    // Strings only: an object such as {"$gt": ""} would become a Mongo operator.
    if (typeof email !== 'string' || typeof password !== 'string') {
        throw httpError(400, 'Please provide email and password');
    }

    const user = await findByEmail(email);
    if (!user || !(await user.matchPassword(password))) {
        throw httpError(401, 'Invalid email or password');
    }

    res.json({ ...toUserResponse(user), token: generateToken(user._id) });
});

// @desc    Register new user
// @route   POST /api/auth/register
// @access  Public
const registerUser = asyncHandler(async (req, res) => {
    const { name, email, password } = req.body;

    if (![name, email, password].every((value) => typeof value === 'string' && value.trim())) {
        throw httpError(400, 'Please provide name, email, and password');
    }
    if (!EMAIL_PATTERN.test(email.trim())) {
        throw httpError(400, 'Please provide a valid email address');
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
        throw httpError(400, `Password must be at least ${MIN_PASSWORD_LENGTH} characters`);
    }
    if (await findByEmail(email)) throw httpError(409, 'User already exists');

    const user = await User.create({
        name: name.trim(),
        email: email.trim().toLowerCase(),
        password,
    });

    res.status(201).json({
        token: generateToken(user._id),
        user: {
            id: user._id,
            name: user.name,
            email: user.email,
            onboardingComplete: user.onboardingComplete,
        },
    });
});

module.exports = { authUser, registerUser };
