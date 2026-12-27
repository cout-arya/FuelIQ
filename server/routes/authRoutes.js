const express = require('express');
const router = express.Router();
const { authLimiter } = require('../middleware/rateLimiters');
const { authUser, registerUser } = require('../controllers/authController');

router.post('/login', authLimiter, authUser);
router.post('/register', authLimiter, registerUser);

module.exports = router;
