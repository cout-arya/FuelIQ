const app = require('./app');
const connectDB = require('./config/db');
const { connectRedis } = require('./config/redis');

async function start() {
    // Fail at boot, not on the first login.
    const missing = ['MONGO_URI', 'JWT_SECRET'].filter((name) => !process.env[name]);
    if (missing.length > 0) throw new Error(`Missing environment variables: ${missing.join(', ')}`);

    // Connect before accepting traffic so the first requests see a ready DB
    // and cache instead of racing the connection.
    await connectDB();
    await connectRedis();

    console.log('═══════════════════════════════════════');
    console.log('  FuelIQ Server Starting...');
    console.log('═══════════════════════════════════════');
    console.log('NODE_ENV:', process.env.NODE_ENV || 'development');
    console.log('PORT:', process.env.PORT || 5001);
    console.log('GEMINI_API_KEY:', (process.env.GEMINI_API_KEY || process.env.gemini_key) ? '✓ Set' : '✗ Not Set');
    console.log('OPENROUTER_API_KEY:', process.env.OPENROUTER_API_KEY ? '✓ Set' : '✗ Not Set');
    console.log('PINECONE_API_KEY:', process.env.PINECONE_API_KEY ? '✓ Set' : '✗ Not Set (RAG disabled)');
    console.log('REDIS_URI:', process.env.REDIS_URI ? '✓ Set' : '✗ Not Set (cache disabled)');
    console.log('═══════════════════════════════════════');

    const PORT = process.env.PORT || 5001;
    const HOST = process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1';

    const server = app.listen(PORT, HOST, () => {
        console.log(`FuelIQ server running on ${HOST}:${PORT}`);
    });

    const shutdown = (signal) => {
        console.log(`\n${signal} received — shutting down gracefully...`);
        server.close(() => process.exit(0));
        // Do not hang forever if a connection keeps the event loop alive.
        setTimeout(() => process.exit(1), 10000).unref();
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
}

start().catch((error) => {
    console.error('Failed to start FuelIQ:', error);
    process.exit(1);
});
