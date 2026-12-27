const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/authMiddleware');
const { aiLimiter } = require('../middleware/rateLimiters');
const { generateMealPlan, getTodayPlan, regenerateMeal } = require('../controllers/mealPlanController');

router.post('/generate', protect, aiLimiter, generateMealPlan);
router.get('/today', protect, getTodayPlan);
router.post('/regenerate-meal', protect, aiLimiter, regenerateMeal);

module.exports = router;
