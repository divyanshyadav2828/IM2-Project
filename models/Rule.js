const mongoose = require('mongoose');

const RuleSchema = new mongoose.Schema({
    type: {
        type: String,
        enum: ['allow', 'block'],
        required: true
    },
    target: {
        type: String,
        required: true,
        trim: true
    },
    targetType: {
        type: String,
        enum: ['domain', 'keyword', 'ip', 'youtubeChannelId', 'youtubeChannelHandle', 'youtubeShorts'],
        default: 'domain'
    },
    users: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    }],
    groups: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Group'
    }],
    schedule: {
        startTime: { type: String }, // Format HH:mm
        endTime: { type: String }, // Format HH:mm
        days: [String] // e.g., ['Monday', 'Tuesday']
    },
    enabled: {
        type: Boolean,
        default: true
    },
    createdAt: {
        type: Date,
        default: Date.now
    },
    priority: { // Higher priority rules are checked first
        type: Number,
        default: 0
    }
});

// Add compound index for faster rule lookups during proxying
RuleSchema.index({ enabled: 1, users: 1, groups: 1 });

module.exports = mongoose.model('Rule', RuleSchema);
