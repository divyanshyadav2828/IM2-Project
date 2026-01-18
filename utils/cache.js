const cache = new Map();

/**
 * Gets a value from the cache.
 * @param {string} key The key to retrieve.
 * @returns {any | undefined} The cached value or undefined if not found or expired.
 */
function get(key) {
    const item = cache.get(key);
    if (!item) return undefined;

    // Check if the item has expired
    if (item.expiry && Date.now() > item.expiry) {
        cache.delete(key);
        return undefined;
    }

    return item.value;
}

/**
 * Sets a value in the cache with an optional TTL (Time To Live).
 * @param {string} key The key to set.
 * @param {any} value The value to store.
 * @param {number} [ttlSeconds] Optional time to live in seconds.
 */
function set(key, value, ttlSeconds) {
    const item = { value };
    if (ttlSeconds) {
        item.expiry = Date.now() + ttlSeconds * 1000;
    }
    cache.set(key, item);
}

/**
 * Deletes a value from the cache.
 * @param {string} key The key to delete.
 */
function del(key) {
    cache.delete(key);
}

/**
 * Clears the entire cache.
 */
function flushAll() {
    cache.clear();
}

module.exports = {
    get,
    set,
    del,
    flushAll
};
