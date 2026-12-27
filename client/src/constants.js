export const MEAL_ICONS = {
    breakfast: '🌅',
    lunch: '☀️',
    snack: '🍎',
    dinner: '🌙',
    other: '🍽️',
};

// AI routes chain several model calls, so they outlast the default timeout.
export const AI_REQUEST = { timeout: 90000 };

// The free API host sleeps when idle and takes about 30s to wake up.
export const COLD_START_REQUEST = { timeout: 75000 };
