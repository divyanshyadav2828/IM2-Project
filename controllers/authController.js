const User = require('../models/User');
const jwt = require('jsonwebtoken');
const config = require('../config/config');
const cache = require('../utils/cache');
const { Client } = require('ldapts');

async function authenticateWithLdap(username, password) {
    if (!config.ldap.enabled || !username || !password) {
        return false;
    }
    const sanitizedUsername = username.replace(/[()*\\]/g, '');
    const client = new Client({
        url: config.ldap.url,
        tlsOptions: { rejectUnauthorized: false }
    });

    try {
        await client.bind(sanitizedUsername, password);
        console.log(`[LDAP] Successfully authenticated user: ${sanitizedUsername}`);
        return true;
    } catch (err) {
        console.log(`[LDAP] Failed to authenticate user ${sanitizedUsername}: ${err.message}`);
        return false;
    } finally {
        await client.unbind();
    }
}

async function getProxyUser(username, password) {
    try {
        if (username.includes('@vidyagyan.in')) {
            console.log(`[AUTH] Attempting LDAP authentication for: ${username}`);
            const isLdapAuthenticated = await authenticateWithLdap(username, password);

            if (isLdapAuthenticated) {
                let user = await User.findOne({ username });
                if (!user) {
                    console.log(`[AUTH] First login for AD user ${username}. Creating local profile.`);
                    user = new User({
                        username,
                        password: 'ManagedByAD',
                        role: 'student'
                    });
                    await user.save();
                }
                return user.toObject();
            } else {
                console.log(`[AUTH] LDAP authentication failed for: ${username}`);
                return null;
            }
        } else {
            console.log(`[AUTH] Attempting local authentication for: ${username}`);
            const localUser = await User.findOne({ username });

            if (localUser && localUser.password !== 'ManagedByAD') {
                const isMatch = await localUser.comparePassword(password);
                if (isMatch) {
                    console.log(`[AUTH] Authenticated local user: ${username}`);
                    return localUser.toObject();
                }
            }
            
            console.log(`[AUTH] Local authentication failed for: ${username}`);
            return null;
        }
    } catch (error) {
        console.error("[AUTH] Critical error in getProxyUser:", error);
        return null;
    }
}

// --- UPDATED: This function now works for both Admins and Students ---
exports.login = async (req, res) => {
    const { username, password } = req.body;

    try {
        const user = await getProxyUser(username, password);

        if (!user) {
            return res.status(401).json({ msg: 'Invalid credentials' });
        }

        // --- THIS IS THE KEY FIX ---
        // Always cache the IP address for any successful login.
        const sourceIp = (req.headers['x-forwarded-for'] || req.ip || req.socket.remoteAddress).split(',')[0].trim();
        const userContext = { _id: user._id, username: user.username, groups: user.groups, role: user.role, isAuthenticated: true };
        cache.set(`ip:${sourceIp}`, userContext, 300); // Cache for 5 minutes
        
        console.log(`[AUTH] Web portal login successful for ${username}. IP cached.`);

        // Only generate a JWT token if the user is an admin.
        if (user.role === 'admin') {
            const payload = { user: { id: user._id, role: user.role, username: user.username } };
            jwt.sign(payload, config.jwtSecret, { expiresIn: '5h' }, (err, token) => {
                if (err) throw err;
                // Return token for admin UI
                res.json({ token, user: { id: user._id, username: user.username, role: user.role } });
            });
        } else {
            // For students, just confirm success. No token needed.
            res.json({ user: { id: user._id, username: user.username, role: user.role } });
        }

    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server error');
    }
};
// --- END UPDATE ---

exports.getProxyUser = getProxyUser;

exports.register = async (req, res) => {
    const { username, password, role } = req.body;

    try {
        if (username.includes('@vidyagyan.in')) {
            return res.status(400).json({ msg: 'Usernames with @vidyagyan.in are reserved for LDAP authentication.' });
        }

        let user = await User.findOne({ username });
        if (user) {
            return res.status(400).json({ msg: 'User already exists' });
        }

        user = new User({ username, password, role });
        await user.save();
        
        res.status(201).json({ msg: 'Local user registered successfully.'});

    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server error');
    }
};

exports.logout = async (req, res) => {
    try {
        const sourceIp = (req.headers['x-forwarded-for'] || req.ip || req.socket.remoteAddress).split(',')[0].trim();
        cache.del(`ip:${sourceIp}`);
        console.log(`[AUTH] User at ${sourceIp} logged out and cache was cleared.`);
        res.status(200).json({ msg: 'Logged out successfully' });
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server error');
    }
};

