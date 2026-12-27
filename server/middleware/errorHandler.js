/** Map known library errors to the status the client should see. */
const resolveError = (err) => {
    if (err.name === 'ValidationError') return { status: 400, message: err.message };
    if (err.name === 'CastError') return { status: 400, message: `Invalid ${err.path}` };
    if (err.code === 11000) return { status: 409, message: 'That record already exists' };
    return { status: err.status || 500, message: err.message };
};

// Express identifies error handlers by their four arguments.
// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
    const isProduction = process.env.NODE_ENV === 'production';
    const { status, message } = resolveError(err);

    // Never log req.body: it contains passwords on the auth routes.
    if (status >= 500) console.error(`${req.method} ${req.path} → ${status}`, err);

    res.status(status).json({
        message: status === 500 && isProduction ? 'Something went wrong. Please try again.' : message,
        ...(isProduction ? {} : { stack: err.stack }),
    });
};

const notFound = (req, res) => {
    res.status(404).json({ message: `Not Found - ${req.originalUrl}` });
};

module.exports = { errorHandler, notFound };
