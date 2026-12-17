/**
 * Resolve with `promise`, or reject after `ms` milliseconds.
 *
 * Optional infrastructure (Redis) must never be able to hold an HTTP request
 * open. Wrapping the call keeps a dead/slow cache from turning into a hung
 * API request.
 *
 * @param {Promise<unknown>} promise
 * @param {number} ms
 * @param {string} label - used in the timeout error message
 * @returns {Promise<unknown>}
 */
const withTimeout = (promise, ms, label = 'operation') => {
    let timer;

    const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => {
            reject(new Error(`${label} timed out after ${ms}ms`));
        }, ms);
        // Don't keep the process alive just for the timeout guard.
        if (typeof timer.unref === 'function') timer.unref();
    });

    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
};

module.exports = { withTimeout };
