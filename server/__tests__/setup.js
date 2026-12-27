const { MongoMemoryServer } = require('mongodb-memory-server');
const os = require('os');
const mongoose = require('mongoose');
const nock = require('nock');

// app.js loads .env. Setting these first keeps real keys out of the tests, and
// blocking the network guarantees no test can reach a live service.
Object.assign(process.env, {
  JWT_SECRET: 'test_secret',
  GEMINI_API_KEY: 'mock_intercepted_by_nock',
  OPENROUTER_API_KEY: '',
  PINECONE_API_KEY: '',
  REDIS_URI: '',
});
nock.disableNetConnect();
nock.enableNetConnect('127.0.0.1');

let mongoServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  const mongoUri = mongoServer.getUri();
  
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  
  // The driver loads `os` with a dynamic import(), which Jest's sandbox rejects.
  // Without it the handshake is empty and MongoDB refuses the connection.
  await mongoose.connect(mongoUri, { runtimeAdapters: { os } });
}, 60000); // the first run on a machine downloads mongod

beforeEach(async () => {
  const collections = mongoose.connection.collections;
  for (const key in collections) {
    await collections[key].deleteMany();
  }
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

beforeEach(() => {
  // Catch both generateContent and embedContent dynamically
  nock('https://generativelanguage.googleapis.com')
    .persist()
    .post(/models\/.*:generateContent/)
    .reply(200, {
      candidates: [{
        content: {
          parts: [{
            text: JSON.stringify({
              foodName: "Mocked Food",
              calories: 300,
              protein: 15,
              carbs: 40,
              fats: 10,
              meals: [
                { mealType: "breakfast", foodName: "Meal 1", calories: 400, protein: 20, carbs: 50, fats: 10 },
                { mealType: "lunch", foodName: "Meal 2", calories: 600, protein: 40, carbs: 60, fats: 15 }
              ]
            })
          }]
        }
      }]
    })
    .post(/models\/.*:embedContent/)
    .reply(200, {
      embedding: { values: Array(3072).fill(0.1) }
    });
});

afterEach(() => {
  nock.cleanAll();
  jest.clearAllMocks();
});
