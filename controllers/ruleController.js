const Rule = require('../models/Rule');

// Helper for validation
const validateRuleTarget = (targetType, target) => {
    if (targetType === 'youtubeChannelId' && !target.startsWith('UC')) {
        return 'YouTube Channel ID must start with "UC".';
    }
    if (targetType === 'youtubeChannelHandle' && !target.startsWith('@')) {
        return 'YouTube Channel Handle must start with "@".';
    }
    if (targetType === 'youtubeShorts' && target !== 'shorts') {
        return 'Target for youtubeShorts must be "shorts".';
    }
    return null;
};


exports.createRule = async (req, res) => {
    const { targetType, target } = req.body;
    const validationError = validateRuleTarget(targetType, target);
    if (validationError) {
        return res.status(400).json({ msg: validationError });
    }

    try {
        const newRule = new Rule(req.body);
        const rule = await newRule.save();
        res.json(rule);
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server Error');
    }
};

exports.getRules = async (req, res) => {
    try {
        const rules = await Rule.find().populate('users', 'username').populate('groups', 'name');
        res.json(rules);
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server Error');
    }
};

exports.getRuleById = async (req, res) => {
    try {
        const rule = await Rule.findById(req.params.id);
        if(!rule){
            return res.status(404).json({msg: 'Rule not found'});
        }
        res.json(rule);
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server Error');
    }
};


exports.updateRule = async (req, res) => {
    const { targetType, target } = req.body;
    const validationError = validateRuleTarget(targetType, target);
    if (validationError) {
        return res.status(400).json({ msg: validationError });
    }

    try {
        const rule = await Rule.findByIdAndUpdate(req.params.id, req.body, { new: true });
        if(!rule){
            return res.status(404).json({msg: 'Rule not found'});
        }
        res.json(rule);
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server Error');
    }
};

exports.deleteRule = async (req, res) => {
    try {
        const rule = await Rule.findByIdAndDelete(req.params.id);
        if(!rule){
            return res.status(404).json({msg: 'Rule not found'});
        }
        res.json({ msg: 'Rule removed' });
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server Error');
    }
};
