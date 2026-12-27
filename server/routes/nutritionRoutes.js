const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/authMiddleware');
const { aiLimiter } = require('../middleware/rateLimiters');
const { cacheRoute } = require('../middleware/cacheMiddleware');
const {
    logMeal,
    getMealLogs,
    deleteMealLog,
    searchDish,
    getDishById,
} = require('../controllers/nutritionController');

router.post('/log', protect, aiLimiter, logMeal);
router.get('/logs', protect, cacheRoute(), getMealLogs);
router.delete('/logs/:id', protect, deleteMealLog);
router.get('/search', searchDish);
router.get('/dish/:id', getDishById);

module.exports = router;
