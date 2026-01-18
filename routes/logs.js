const express = require('express');
const router = express.Router();
const logController = require('../controllers/logController');
const authMiddleware = require('../middleware/authMiddleware');

router.use(authMiddleware);

// @route   GET api/logs
// @desc    Get all logs with filtering
// @access  Private (Admin)
router.get('/', logController.getLogs);

// @route   GET api/logs/data-usage
// @desc    Get data usage statistics
// @access  Private (Admin)
router.get('/data-usage', logController.getDataUsage);

module.exports = router;