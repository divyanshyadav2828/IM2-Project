const Log = require('../models/Log');

exports.getLogs = async (req, res) => {
    try {
        const { user, action, startDate, endDate, page = 1, limit = 20 } = req.query;
        const query = {};

        if (user) query.username = new RegExp(user, 'i');
        if (action) query.action = action;
        if (startDate || endDate) {
            query.timestamp = {};
            if (startDate) query.timestamp.$gte = new Date(startDate);
            if (endDate) query.timestamp.$lte = new Date(endDate);
        }

        const logs = await Log.find(query)
            .sort({ timestamp: -1 })
            .skip((page - 1) * limit)
            .limit(parseInt(limit));
            
        const count = await Log.countDocuments(query);

        res.json({
            logs,
            totalPages: Math.ceil(count / limit),
            currentPage: parseInt(page)
        });
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server Error');
    }
};

exports.getDataUsage = async (req, res) => {
    try {
        const { startDate, endDate } = req.query;
        const matchStage = {};

        if (startDate || endDate) {
            matchStage.timestamp = {};
            if (startDate) matchStage.timestamp.$gte = new Date(startDate);
            if (endDate) matchStage.timestamp.$lte = new Date(endDate);
        }

        const dataUsage = await Log.aggregate([
            { $match: matchStage },
            {
                $group: {
                    _id: "$username",
                    totalDataSent: { $sum: "$dataSent" },
                    totalDataReceived: { $sum: "$dataReceived" }
                }
            },
            {
                $project: {
                    _id: 0,
                    username: "$_id",
                    totalDataSent: 1,
                    totalDataReceived: 1
                }
            }
        ]);

        res.json(dataUsage);
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server Error');
    }
};