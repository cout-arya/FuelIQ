const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/authMiddleware');
const { cacheRoute } = require('../middleware/cacheMiddleware');
const {
    logWeight,
    getWeightHistory,
    getWeeklyProgress,
    getSummary,
} = require('../controllers/progressController');

router.post('/weight', protect, logWeight);
router.get('/weight', protect, cacheRoute(), getWeightHistory);
router.get('/weekly', protect, cacheRoute(), getWeeklyProgress);
router.get('/summary', protect, cacheRoute(), getSummary);

module.exports = router;
