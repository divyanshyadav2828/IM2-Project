const express = require('express');
const http = require('http');
const mongoose = require('mongoose');
const bodyParser = require('body-parser');
const cors = require('cors');
const socketIo = require('socket.io');
const jwt = require('jsonwebtoken');
const config = require('./config/config');
// Import the refactored handlers
const { handleHttpRequest, handleConnectRequest } = require('./proxy/proxyServer');
const cache = require('./utils/cache');

// Import models and routes
const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/users');
const groupRoutes = require('./routes/groups');
const ruleRoutes = require('./routes/rules');
const settingRoutes = require('./routes/settings'); // <-- Added for browser settings
const logRoutes = require('./routes/logs');

const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
    cors: {
        origin: "*",
    }
});

app.set('trust proxy', true);

// Middleware
app.use(cors());
app.use(bodyParser.json());
app.use(express.static('public'));

const clearCacheMiddleware = (req, res, next) => {
    res.on('finish', () => {
        if (res.statusCode >= 200 && res.statusCode < 300 && req.method !== 'GET') {
            console.log(`[CACHE] Cleared all caches due to ${req.method} request to ${req.originalUrl}`);
            cache.flushAll();
        }
    });
    next();
};

mongoose.connect(config.mongoURI)
    .then(() => {
        console.log('MongoDB Connected');
    })
    .catch(err => console.error('MongoDB Connection Error:', err));

// Use Routes
app.use('/api/auth', authRoutes);
app.use('/api/users', clearCacheMiddleware, userRoutes);
app.use('/api/groups', clearCacheMiddleware, groupRoutes);
app.use('/api/rules', clearCacheMiddleware, ruleRoutes);
app.use('/api/settings', clearCacheMiddleware, settingRoutes); // <-- Added for browser settings
app.use('/api/logs', logRoutes);

app.set('socketio', io);

io.use((socket, next) => {
    const token = socket.handshake.auth.token;
    if (!token) {
        return next(new Error('Authentication error'));
    }
    jwt.verify(token, config.jwtSecret, (err, decoded) => {
        if (err) return next(new Error('Authentication error'));
        socket.user = decoded.user;
        next();
    });
});

io.on('connection', (socket) => {
    console.log(`An admin connected: ${socket.user.username}`);
    socket.on('disconnect', () => {
        console.log(`Admin disconnected: ${socket.user.username}`);
    });
});

// Create the proxy server and attach the request handler for HTTP
const proxyHttpServer = http.createServer((req, res) => {
    handleHttpRequest(req, res, io);
});

// Attach the 'connect' event listener, which is the proper way to handle HTTPS tunnels
proxyHttpServer.on('connect', (req, clientSocket, head) => {
    handleConnectRequest(req, clientSocket, head, io);
});


const API_PORT = process.env.API_PORT || 4000;
server.listen(API_PORT, '0.0.0.0', () => {
    console.log(`Admin Panel Server is running on port ${API_PORT}`);
});

const PROXY_PORT = process.env.PROXY_PORT || 8080;
proxyHttpServer.listen(PROXY_PORT, '0.0.0.0', () => {
    console.log(`Proxy Server is running on port ${PROXY_PORT}`);
});

module.exports = { app, server, io };

