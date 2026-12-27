/**
 * The real API for browser tests: in-memory MongoDB, no Redis, no AI keys.
 *
 * With no model available, food logging uses the curated data and meal plans
 * use the standard suggestions, so results are deterministic and cost nothing.
 */
const { MongoMemoryServer } = require('mongodb-memory-server');

// npx sets this to the client folder, which hides the mongod that `npm install`
// already downloaded here and triggers a second 800 MB download.
delete process.env.INIT_CWD;

// Set before app.js loads .env, which never overrides existing variables.
Object.assign(process.env, {
    JWT_SECRET: 'e2e-only',
    GEMINI_API_KEY: '',
    gemini_key: '',
    OPENROUTER_API_KEY: '',
    PINECONE_API_KEY: '',
    REDIS_URI: '',
    NODE_ENV: 'test',
});

// Fail like an outage would, but slowly enough for the progress text to be seen.
require('../services/llmService').generateJSON = () =>
    new Promise((resolve) => setTimeout(resolve, 600, null));

MongoMemoryServer.create().then((mongo) => {
    process.env.MONGO_URI = mongo.getUri('fueliq');
    require('../index');
});
