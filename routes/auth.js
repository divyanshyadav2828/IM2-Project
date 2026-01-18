const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');

// @route   POST api/auth/register
// @desc    Register a new user
// @access  Public (should be restricted to admins in production)
router.post('/register', authController.register);

// @route   POST api/auth/login
// @desc    Authenticate user and get token
// @access  Public
router.post('/login', authController.login);

// @route   POST api/auth/logout
// @desc    Logs user out and clears IP-based cache
// @access  Public
router.post('/logout', authController.logout);

module.exports = router;