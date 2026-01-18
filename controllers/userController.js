const User = require('../models/User');

exports.getUsers = async (req, res) => {
    try {
        const users = await User.find().select('-password');
        res.json(users);
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server Error');
    }
};

exports.getUserById = async (req, res) => {
    try {
        const user = await User.findById(req.params.id).select('-password');
        if (!user) {
            return res.status(404).json({ msg: 'User not found' });
        }
        res.json(user);
    } catch (err) {
        console.error(err.message);
        if (err.kind === 'ObjectId') {
            return res.status(404).json({ msg: 'User not found' });
        }
        res.status(500).send('Server Error');
    }
};

exports.updateUser = async (req, res) => {
    const { username, role, groups, password } = req.body;
    const userFields = {};
    if (username) userFields.username = username;
    if (role) userFields.role = role;
    if (groups) userFields.groups = groups;
    if (password) userFields.password = password; // Password will be hashed by pre-save hook

    try {
        let user = await User.findById(req.params.id);
        if (!user) return res.status(404).json({ msg: 'User not found' });

        // If password is being updated, it needs to be re-hashed
        if (password) {
            user.password = password;
        }
        user.username = username || user.username;
        user.role = role || user.role;
        user.groups = groups || user.groups;

        await user.save();
        
        // Exclude password from the returned object
        const userToReturn = user.toObject();
        delete userToReturn.password;

        res.json(userToReturn);
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server Error');
    }
};

exports.deleteUser = async (req, res) => {
    try {
        const user = await User.findByIdAndDelete(req.params.id);
        if (!user) {
            return res.status(404).json({ msg: 'User not found' });
        }
        
        res.json({ msg: 'User removed' });

    } catch (err) {
        console.error(err.message);
        if (err.kind === 'ObjectId') {
            return res.status(404).json({ msg: 'User not found' });
        }
        res.status(500).send('Server Error');
    }
};

