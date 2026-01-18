const express = require('express');
const router = express.Router();
const ruleController = require('../controllers/ruleController');
const authMiddleware = require('../middleware/authMiddleware');

router.use(authMiddleware);

// @route   POST api/rules
// @desc    Create a rule
// @access  Private (Admin)
router.post('/', ruleController.createRule);

// @route   GET api/rules
// @desc    Get all rules
// @access  Private (Admin)
router.get('/', ruleController.getRules);

// @route   GET api/rules/:id
// @desc    Get rule by ID
// @access  Private (Admin)
router.get('/:id', ruleController.getRuleById);

// @route   PUT api/rules/:id
// @desc    Update a rule
// @access  Private (Admin)
router.put('/:id', ruleController.updateRule);

// @route   DELETE api/rules/:id
// @desc    Delete a rule
// @access  Private (Admin)
router.delete('/:id', ruleController.deleteRule);

module.exports = router;
