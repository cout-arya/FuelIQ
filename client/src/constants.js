export const MEAL_ICONS = {
    breakfast: '🌅',
    lunch: '☀️',
    snack: '🍎',
    dinner: '🌙',
    other: '🍽️',
};

// AI routes chain several model calls, so they outlast the default timeout.
export const AI_REQUEST = { timeout: 90000 };
