const express = require('express');
const router = express.Router();
const { authLimiter, demoLimiter } = require('../middleware/rateLimiters');
const { authUser, registerUser } = require('../controllers/authController');
const { startDemo } = require('../controllers/demoController');

router.post('/login', authLimiter, authUser);
router.post('/register', authLimiter, registerUser);
router.post('/demo', demoLimiter, startDemo);

module.exports = router;
