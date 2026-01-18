const mongoose = require('mongoose');
const readline = require('readline');
const path = require('path'); // Added to handle file paths robustly
const User = require(path.resolve(__dirname, '../models/User'));
const config = require(path.resolve(__dirname, '../config/config'));

// Create interface for command line input
const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

// Function to connect to MongoDB
const connectDB = async () => {
    try {
        await mongoose.connect(config.mongoURI);
        console.log('MongoDB Connected...');
    } catch (err) {
        console.error('Database connection error:', err.message);
        process.exit(1);
    }
};

// Main function to create the admin user
const createAdminUser = async () => {
    await connectDB();

    try {
        // 1. Check if an admin user already exists
        const adminExists = await User.findOne({ role: 'admin' });
        if (adminExists) {
            console.log('An admin user already exists.');
            mongoose.connection.close();
            return;
        }

        // 2. Prompt for credentials
        rl.question('Enter username for the new admin: ', (username) => {
            rl.question('Enter password for the new admin: ', async (password) => {
                if (!username.trim() || !password.trim()) {
                    console.log('Username and password cannot be empty.');
                    rl.close();
                    mongoose.connection.close();
                    return;
                }

                // 3. Create and save the new admin user
                try {
                    const adminUser = new User({
                        username,
                        password, // The password will be hashed by the pre-save hook in the User model
                        role: 'admin'
                    });

                    await adminUser.save();
                    console.log(`Successfully created admin user: '${username}'`);

                } catch (error) {
                    if (error.code === 11000) { // Duplicate key error
                         console.error(`Error: The username '${username}' is already taken.`);
                    } else {
                        console.error('Failed to create admin user:', error.message);
                    }
                } finally {
                    rl.close();
                    mongoose.connection.close();
                }
            });
        });

    } catch (error) {
        console.error('An unexpected error occurred:', error.message);
        mongoose.connection.close();
        process.exit(1);
    }
};

// Run the script
createAdminUser();

