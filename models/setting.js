const mongoose = require('mongoose');

const SettingSchema = new mongoose.Schema({
    key: {
        type: String,
        required: true,
        unique: true,
        trim: true
    },
    value: {
        type: mongoose.Schema.Types.Mixed, // Using Mixed allows storing arrays (like allowedBrowsers) or strings
        required: true
    }
});

module.exports = mongoose.model('Setting', SettingSchema);