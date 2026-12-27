const express = require('express');
const dotenv = require('dotenv');
const cors = require('cors');
const compression = require('compression');
const helmet = require('helmet');
const mongoose = require('mongoose');
const httpError = require('./utils/httpError');
const { notFound, errorHandler } = require('./middleware/errorHandler');

dotenv.config();

const app = express();

// Render and nginx each put one proxy in front of the app. Trusting it gives
// the rate limiter the real client IP.
if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);

app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(compression());

const allowedOrigins = [
    'http://localhost:5173',
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://127.0.0.1:5173',
    // Deployed frontend. Kept as a default so a fresh Render deploy works
    // without extra configuration; extend with CLIENT_URL / ALLOWED_ORIGINS.
    'https://fueliq-1.onrender.com',
    process.env.CLIENT_URL,
    ...(process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(',') : [])
].filter(Boolean).map((origin) => origin.trim().replace(/\/+$/, ''));

app.use(cors({
    origin: function (origin, callback) {
        // Allow requests with no origin (like mobile apps or curl requests)
        if (!origin) return callback(null, true);
        if (allowedOrigins.includes(origin) || process.env.NODE_ENV !== 'production') {
            callback(null, true);
        } else {
            callback(httpError(403, 'Not allowed by CORS'));
        }
    },
    credentials: true
}));

// After CORS, so the browser can read a "malformed body" error too.
app.use(express.json());

// Health check
app.get('/', (req, res) => {
    res.json({ app: 'FuelIQ', status: 'running', version: '1.0.0' });
});

app.get('/api/health', (req, res) => {
    const dbStatus = mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';
    res.json({
        status: 'ok',
        uptime: process.uptime(),
        timestamp: new Date().toISOString(),
        database: dbStatus
    });
});

// API Routes
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/users', require('./routes/userRoutes'));
app.use('/api/nutrition', require('./routes/nutritionRoutes'));
app.use('/api/mealplan', require('./routes/mealPlanRoutes'));
app.use('/api/progress', require('./routes/progressRoutes'));
app.use('/api/export', require('./routes/exportRoutes'));

// Error handling
app.use(notFound);
app.use(errorHandler);

module.exports = app;
