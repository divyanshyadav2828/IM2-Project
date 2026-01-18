const jwt = require('jsonwebtoken');
const config = require('../config/config');

module.exports = function(req, res, next) {
    // Get the full Authorization header
    const authHeader = req.header('Authorization');

    // Check if the header exists
    if (!authHeader) {
        return res.status(401).json({ message: 'No token, authorization denied.' });
    }

    // Check if the header is in the correct "Bearer <token>" format
    if (!authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ message: 'Token format is invalid. It must be "Bearer <token>".' });
    }

    // Extract the token from the header (by removing "Bearer ")
    const token = authHeader.substring(7);

    // Verify the token
    try {
        const decoded = jwt.verify(token, config.jwtSecret);
        
        // Attach the user payload from the token to the request object
        req.user = decoded; 
        
        next(); // Proceed to the next middleware or route handler
    } catch (err) {
        // This will catch invalid or expired tokens
        res.status(401).json({ message: 'Token is not valid.' });
    }
};

