const Setting = require('../models/Setting');

exports.getSettings = async (req, res) => {
    try {
        const settings = await Setting.find();
        const settingsMap = settings.reduce((acc, setting) => {
            acc[setting.key] = setting.value;
            return acc;
        }, {});
        res.json(settingsMap);
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server Error');
    }
};

exports.updateSettings = async (req, res) => {
    try {
        const { allowedBrowsers } = req.body;
        if (allowedBrowsers && Array.isArray(allowedBrowsers)) {
            await Setting.findOneAndUpdate(
                { key: 'allowedBrowsers' },
                { value: allowedBrowsers },
                { upsert: true, new: true }
            );
        }
        res.status(200).json({ msg: 'Settings updated successfully' });
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server Error');
    }
};
