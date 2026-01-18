const mongoose = require('mongoose');

const LogSchema = new mongoose.Schema({
    timestamp: {
        type: Date,
        default: Date.now
    },
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: false
    },
    username: {
        type: String,
        default: 'N/A'
    },
    sourceIp: {
        type: String,
        required: true
    },
    destination: {
        type: String,
        required: true
    },
    url: {
        type: String,
        required: true
    },
    action: {
        type: String,
        enum: ['allowed', 'blocked', 'error'],
        required: true
    },
    ruleId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Rule'
    },
    browser: {
        type: String,
        default: 'Unknown'
    },
    reason: {
        type: String,
        default: ''
    },
    dataSent: {
        type: Number,
        default: 0
    },
    dataReceived: {
        type: Number,
        default: 0
    }
});

module.exports = mongoose.model('Log', LogSchema);