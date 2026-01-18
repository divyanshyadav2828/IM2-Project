const { EventEmitter } = require('events');

// Create a singleton instance of EventEmitter to be shared across the application.
// This allows the proxy server and the main web server to communicate.
const logEmitter = new EventEmitter();

module.exports = logEmitter;
