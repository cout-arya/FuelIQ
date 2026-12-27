/** Map known library errors to the status the client should see. */
const resolveError = (err) => {
    if (err.name === 'ValidationError') return { status: 400, message: err.message };
    if (err.name === 'CastError') return { status: 400, message: `Invalid ${err.path}` };
    if (err.code === 11000) return { status: 409, message: 'That record already exists' };
    return { status: err.status || 500, message: err.message };
};

/** Log server faults and return the status and message that are safe to send. */
const describeError = (err, req) => {
    const { status, message } = resolveError(err);

    // Never log req.body: it contains passwords on the auth routes.
    if (status >= 500) console.error(`${req.method} ${req.path} → ${status}`, err);

    const isHidden = status === 500 && process.env.NODE_ENV === 'production';
    return { status, message: isHidden ? 'Something went wrong. Please try again.' : message };
};

// Express identifies error handlers by their four arguments.
// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
    const { status, message } = describeError(err, req);

    res.status(status).json({
        message,
        ...(process.env.NODE_ENV === 'production' ? {} : { stack: err.stack }),
    });
};

const notFound = (req, res) => {
    res.status(404).json({ message: `Not Found - ${req.originalUrl}` });
};

module.exports = { errorHandler, notFound, describeError };
