const express = require('express');
const router = express.Router();
const groupController = require('../controllers/groupController');
const authMiddleware = require('../middleware/authMiddleware');

router.use(authMiddleware);

// @route   POST api/groups
// @desc    Create a group
// @access  Private (Admin)
router.post('/', groupController.createGroup);

// @route   GET api/groups
// @desc    Get all groups
// @access  Private (Admin)
router.get('/', groupController.getGroups);

// @route   GET api/groups/:id
// @desc    Get group by ID
// @access  Private (Admin)
router.get('/:id', groupController.getGroupById);

// @route   PUT api/groups/:id
// @desc    Update a group
// @access  Private (Admin)
router.put('/:id', groupController.updateGroup);

// @route   DELETE api/groups/:id
// @desc    Delete a group
// @access  Private (Admin)
router.delete('/:id', groupController.deleteGroup);

module.exports = router;
