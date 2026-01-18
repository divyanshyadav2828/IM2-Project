const http = require('http');
const net = require('net');
const { URL } = require('url');
const fs = require('fs');
const path = require('path');
const config = require('../config/config');
const Rule = require('../models/Rule');
const Log = require('../models/Log');
const cache = require('../utils/cache');
const Setting = require('../models/Setting');
const { getProxyUser } = require('../controllers/authController');

const bootstrapDomains = ['cdn.tailwindcss.com', 'unpkg.com'];
let allowedBrowsers = ['Chrome', 'Edg/'];

async function updateAllowedBrowsers() {
    try {
        const setting = await Setting.findOne({ key: 'allowedBrowsers' });
        if (setting && Array.isArray(setting.value) && setting.value.length > 0) {
            allowedBrowsers = setting.value;
        } else {
            await Setting.findOneAndUpdate({ key: 'allowedBrowsers' }, { value: allowedBrowsers }, { upsert: true });
        }
        console.log('[PROXY] Using allowed browsers list:', allowedBrowsers);
    } catch (error) {
        console.error('[PROXY] Error fetching allowed browsers, using default list.', error);
    }
}
updateAllowedBrowsers();
setInterval(updateAllowedBrowsers, 60000);

async function checkAccess({ authHeader, sourceIp, hostname, reqUrl }) {
    let userContext = cache.get(`ip:${sourceIp}`);

    if (!userContext && authHeader) {
        const authCacheKey = `auth:${authHeader}`;
        userContext = cache.get(authCacheKey);
        
        if (!userContext) {
            let user = null;
            if (authHeader.startsWith('Basic ')) {
                const credentials = Buffer.from(authHeader.substring(6), 'base64').toString('utf8');
                const [parsedUser, parsedPass] = credentials.split(':');
                
                user = await getProxyUser(parsedUser, parsedPass);
            }
            
            if (user) {
                userContext = { _id: user._id, username: user.username, groups: user.groups, role: user.role, isAuthenticated: true };
                cache.set(authCacheKey, userContext, 60);
            } else {
                // User provided credentials, but they were wrong. Return 'denied'.
                return { userContext: null, finalAction: 'denied', matchedRule: null };
            }
        }
    }

    if (!userContext) {
        // User has not provided any credentials yet.
        return { userContext: null, finalAction: 'unauthenticated', matchedRule: null };
    }

    const ruleCacheKey = `rules:${userContext._id}:${(userContext.groups || []).join(',')}`;
    let applicableRules = cache.get(ruleCacheKey);
    if (!applicableRules) {
        const query = {
            $or: [{ users: { $size: 0 }, groups: { $size: 0 } }, { users: userContext._id }, { groups: { $in: userContext.groups } }],
            enabled: true
        };
        applicableRules = await Rule.find(query).sort({ priority: -1 }).lean();
        cache.set(ruleCacheKey, applicableRules, 30);
    }

    let finalAction = 'allow';
    let matchedRule = null;
    for (const rule of applicableRules) {
        let isMatch = false;
        const target = rule.target;
        const reqHost = hostname.toLowerCase();
        const reqUrlLower = reqUrl.toLowerCase();

        switch (rule.targetType) {
            case 'domain': if (reqHost.endsWith(target.toLowerCase())) isMatch = true; break;
            case 'keyword': if (reqUrlLower.includes(target.toLowerCase())) isMatch = true; break;
            case 'ip': if (hostname === target) isMatch = true; break;
            case 'youtubeShorts': if (reqUrlLower.includes('/shorts/') || reqHost === 'm.youtube.com' || reqHost === 'youtubei.googleapis.com') isMatch = true; break;
            case 'youtubeChannelId': if (reqUrlLower.includes(`/channel/${target}`)) isMatch = true; break;
            case 'youtubeChannelHandle': if (reqUrlLower.includes(`/${target}`)) isMatch = true; break;
        }

        if (isMatch && isWithinSchedule(rule.schedule)) {
            finalAction = rule.type;
            matchedRule = rule._id;
            break;
        }
    }
    return { userContext, finalAction, matchedRule };
}

async function handleConnectRequest(req, clientSocket, head, io) {
    const { url, headers } = req;
    const [hostname, port] = url.split(':', 2);
    const sourceIp = clientSocket.remoteAddress.split(':').pop();
    const userAgent = headers['user-agent'] || 'Unknown';
    let dataSent = 0;
    let dataReceived = 0;

    clientSocket.on('data', (chunk) => {
        dataSent += chunk.length;
    });

    if (!allowedBrowsers.some(browser => userAgent.includes(browser))) {
        logRequest(io, { action: 'blocked', url: hostname, username: `Guest (${sourceIp})`, browser: userAgent, destination: hostname, sourceIp, timestamp: new Date(), reason: 'Unauthorized Browser', dataSent, dataReceived });
        clientSocket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        clientSocket.destroy();
        return;
    }

    if (bootstrapDomains.some(domain => hostname.endsWith(domain))) {
        const remoteSocket = net.connect(port, hostname, () => {
            clientSocket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
            remoteSocket.write(head);
            remoteSocket.pipe(clientSocket);
            clientSocket.pipe(remoteSocket);
        });
        remoteSocket.on('error', (err) => {
            console.error(`[PROXY] Error connecting to bootstrap domain ${hostname}: ${err.message}`);
            clientSocket.destroy();
        });
        clientSocket.on('error', (err) => {
            console.error(`[PROXY] Client socket error for bootstrap domain ${hostname}: ${err.message}`);
            remoteSocket.destroy();
        });
        return;
    }

    const { userContext, finalAction } = await checkAccess({ authHeader: req.headers['proxy-authorization'], sourceIp, hostname, reqUrl: url });

    if (finalAction === 'denied' || finalAction === 'unauthenticated') {
        clientSocket.write('HTTP/1.1 407 Proxy Authentication Required\r\nProxy-Authenticate: Basic realm="Access to the proxy"\r\n\r\n');
        clientSocket.destroy();
        return;
    }

    const logData = { timestamp: new Date(), sourceIp, destination: hostname, url, username: userContext.username, userId: userContext._id, browser: userAgent };

    if (finalAction === 'block') {
        logRequest(io, { ...logData, action: 'blocked', reason: 'Blocked by rule', dataSent, dataReceived });
        clientSocket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        clientSocket.destroy();
        return;
    }

    const remoteSocket = net.connect(port, hostname, () => {
        clientSocket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
        remoteSocket.write(head);
        remoteSocket.pipe(clientSocket);
        clientSocket.pipe(remoteSocket);
    });
    
    remoteSocket.on('data', (chunk) => {
        dataReceived += chunk.length;
    });

    const onSocketError = (type, err) => {
        console.error(`[PROXY CONNECT ERROR - ${type}] to ${hostname}:${port}: ${err.message}`);
        destroySockets();
    };

    const destroySockets = () => {
        if (!clientSocket.destroyed) {
            clientSocket.destroy();
        }
        if (remoteSocket && !remoteSocket.destroyed) {
            remoteSocket.destroy();
        }
    };

    clientSocket.on('close', () => {
        logRequest(io, { ...logData, action: 'allowed', dataSent, dataReceived });
        destroySockets();
    });
    
    clientSocket.on('error', (err) => onSocketError('CLIENT', err));
    remoteSocket.on('error', (err) => onSocketError('REMOTE', err));
    remoteSocket.on('close', destroySockets);
}

async function handleHttpRequest(req, res, io) {
    const sourceIp = (req.headers['x-forwarded-for'] || req.socket.remoteAddress).split(',')[0].trim();
    const { method, url: reqUrl, headers } = req;
    const adminPanelHost = '192.168.20.62';
    const userAgent = headers['user-agent'] || 'Unknown';
    let dataSent = 0;
    let dataReceived = 0;

    req.on('data', (chunk) => {
        dataSent += chunk.length;
    });

    if (!allowedBrowsers.some(browser => userAgent.includes(browser))) {
        logRequest(io, { action: 'blocked', url: reqUrl, username: `Guest (${sourceIp})`, browser: userAgent, destination: headers.host || 'Unknown', sourceIp, timestamp: new Date(), reason: 'Unauthorized Browser', dataSent, dataReceived });
        res.writeHead(403, { 'Content-Type': 'text/html' }).end('<h1>403 Forbidden</h1><p>This browser is not supported.</p>');
        return;
    }

    let url;
    try {
        url = new URL(reqUrl, `http://${headers.host || ''}`);
    } catch (e) {
        res.writeHead(400, { 'Content-Type': 'text/plain' }).end('Bad Request: Invalid URL');
        return;
    }
    const { hostname, port, pathname, search } = url;

    if (hostname === adminPanelHost && port == config.apiPort) {
        const adminReq = http.request({ hostname: 'localhost', port: config.apiPort, path: pathname + search, method, headers: { ...headers, 'x-forwarded-for': sourceIp } }, (adminRes) => {
            res.writeHead(adminRes.statusCode, adminRes.headers);
            adminRes.pipe(res);
        }).on('error', (err) => {
            console.error(`[PROXY] Error forwarding to admin panel: ${err.message}`);
            res.writeHead(502).end('Bad Gateway');
        });
        req.pipe(adminReq);
        return;
    }

    const { userContext, finalAction } = await checkAccess({ authHeader: req.headers['proxy-authorization'], sourceIp, hostname, reqUrl });

    if (finalAction === 'denied') {
        res.writeHead(407, { 'Proxy-Authenticate': 'Basic realm="Access to the proxy"' }).end();
        return;
    }
    
    if (finalAction === 'unauthenticated') {
        res.writeHead(302, { 'Location': `http://${adminPanelHost}:${config.apiPort}` }).end();
        return;
    }

    const logData = { timestamp: new Date(), sourceIp, destination: hostname, url: reqUrl, username: userContext.username, userId: userContext._id, browser: userAgent };

    if (finalAction === 'block') {
        logRequest(io, { ...logData, action: 'blocked', reason: 'Blocked by rule', dataSent, dataReceived });
        const filePath = path.join(__dirname, '..', 'public', '403.html');
        fs.readFile(filePath, (err, content) => {
            res.writeHead(403, { 'Content-Type': 'text/html' });
            if (err) return res.end(`<h1>Access Denied</h1><p>Access to <strong>${hostname}</strong> is blocked.</p>`);
            res.end(content);
        });
        return;
    }

    const proxyReq = http.request({ hostname, port, path: pathname + search, method, headers: { ...headers, host: hostname } }, (proxyRes) => {
        proxyRes.on('data', (chunk) => {
            dataReceived += chunk.length;
        });
        proxyRes.on('end', () => {
            logRequest(io, { ...logData, action: 'allowed', dataSent, dataReceived });
        });
        if (!res.writableEnded) {
            res.writeHead(proxyRes.statusCode, proxyRes.headers);
            proxyRes.pipe(res);
        }
    }).on('error', (err) => {
        console.error(`[PROXY HTTP ERROR] to ${hostname}:${port}: ${err.message}`);
        if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'text/plain' });
        if (!res.writableEnded) res.end('Bad Gateway');
    });
    req.pipe(proxyReq);
    req.on('error', (err) => {
        console.error(`[PROXY CLIENT REQ ERROR] from ${sourceIp}:`, err.message);
        proxyReq.destroy();
    });
}

function isWithinSchedule(schedule) {
    if (!schedule || (!schedule.days && !schedule.startTime)) return true;

    const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));

    if (schedule.days && schedule.days.length > 0) {
        const dayOfWeek = now.toLocaleDateString('en-US', { weekday: 'long' });
        if (!schedule.days.includes(dayOfWeek)) return false;
    }

    if (schedule.startTime && schedule.endTime) {
        const currentTime = now.getHours() * 100 + now.getMinutes();
        const startTime = parseInt(schedule.startTime.replace(':', ''), 10);
        const endTime = parseInt(schedule.endTime.replace(':', ''), 10);
        if (currentTime < startTime || currentTime > endTime) return false;
    }
    return true;
}

function logRequest(io, data) {
    const logForFrontend = { timestamp: data.timestamp, action: data.action, url: data.url, browser: data.browser, reason: data.reason, user: { username: data.username } };
    io.emit('newLog', logForFrontend);
    Log.create(data).catch(dbError => console.error("Failed to save log to database:", dbError));
    console.log(`[PROXY] ${data.username} | ${data.action.toUpperCase()} | ${data.browser} | ${data.url} | Reason: ${data.reason || 'N/A'}`);
}

module.exports = { handleHttpRequest, handleConnectRequest };