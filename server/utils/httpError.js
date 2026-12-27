/** Build an error that errorHandler turns into the given HTTP status. */
const httpError = (status, message) => Object.assign(new Error(message), { status });

module.exports = httpError;
