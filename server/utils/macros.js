const MACRO_KEYS = ['calories', 'protein', 'carbs', 'fats', 'fibre'];

/** Round to one decimal so summed floats never surface as 13.600000000000001. */
const round1 = (value) => Math.round(value * 10) / 10;

/**
 * Read a non-negative number out of loosely typed LLM output ("250 kcal", 12.5).
 * Returns null when there is no usable number, so callers can tell
 * "zero calories" apart from "the model did not answer".
 */
const toAmount = (value) => {
    const number = typeof value === 'string' ? parseFloat(value) : value;
    return Number.isFinite(number) && number >= 0 ? round1(number) : null;
};

/** Sum the stored totals of several meal logs. */
const sumLogTotals = (logs) => ({
    calories: round1(logs.reduce((sum, log) => sum + log.totalCalories, 0)),
    protein: round1(logs.reduce((sum, log) => sum + log.totalProtein, 0)),
    carbs: round1(logs.reduce((sum, log) => sum + log.totalCarbs, 0)),
    fats: round1(logs.reduce((sum, log) => sum + log.totalFats, 0)),
    fibre: round1(logs.reduce((sum, log) => sum + log.totalFibre, 0)),
});

module.exports = { MACRO_KEYS, round1, toAmount, sumLogTotals };
