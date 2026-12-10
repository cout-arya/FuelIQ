/**
 * Date helpers for a product whose users live in India.
 *
 * MongoDB stores dates in UTC, but "today", "this week" and the streak
 * boundary should mean the user's day in IST (UTC+05:30), regardless of the
 * timezone the server happens to run in (Docker defaults to UTC).
 *
 * Everything here is offset based, so it does not depend on the host TZ.
 */
const IST_OFFSET_MINUTES = 330; // UTC+05:30
const DAY_MS = 24 * 60 * 60 * 1000;

/** Shift a UTC instant into "IST wall clock" time (still a Date object). */
const toIST = (date = new Date()) =>
    new Date(new Date(date).getTime() + IST_OFFSET_MINUTES * 60 * 1000);

/** Shift an IST wall clock Date back to the matching UTC instant. */
const fromIST = (date) =>
    new Date(date.getTime() - IST_OFFSET_MINUTES * 60 * 1000);

/** UTC instant representing midnight at the start of the IST day. */
function startOfDay(date = new Date()) {
    const ist = toIST(date);
    ist.setUTCHours(0, 0, 0, 0);
    return fromIST(ist);
}

/** Add a number of whole days to a Date. */
function addDays(date, days) {
    return new Date(date.getTime() + days * DAY_MS);
}

/** Start of the IST day `days` days away from `from`. */
function startOfDayOffset(days, from = new Date()) {
    return addDays(startOfDay(from), days);
}

/** Start of the IST day that begins an inclusive N-day window ending today. */
function lastNDaysStart(days, from = new Date()) {
    return startOfDayOffset(-(days - 1), from);
}

/** YYYY-MM-DD for the IST calendar day containing `date`. */
function formatDateKey(date) {
    return toIST(date).toISOString().slice(0, 10);
}

/** Hour of day (0-23) in IST. */
function currentHourIST(date = new Date()) {
    return toIST(date).getUTCHours();
}

/** Whole calendar-day difference (a - b) in IST. */
function differenceInDays(a, b) {
    return Math.round((startOfDay(a) - startOfDay(b)) / DAY_MS);
}

module.exports = {
    IST_OFFSET_MINUTES,
    DAY_MS,
    toIST,
    fromIST,
    startOfDay,
    addDays,
    startOfDayOffset,
    lastNDaysStart,
    formatDateKey,
    currentHourIST,
    differenceInDays,
};
