import axios from 'axios';
import { AI_REQUEST } from '../constants';

const parseLines = (text) => text.split('\n').filter(Boolean).map((line) => JSON.parse(line));

/**
 * Log a meal, calling `onProgress` with each stage the server reports
 * ({stage: 'parsing' | 'retrieving' | 'calculating', foods?}).
 *
 * The server streams newline-delimited JSON. Going through axios rather than
 * fetch keeps the shared base URL, auth header, timeout and 401 handling.
 */
export const logMeal = async (text, onProgress) => {
    let seen = 0;

    const { data } = await axios.post('/nutrition/log', { text }, {
        ...AI_REQUEST,
        headers: { Accept: 'application/x-ndjson' },
        responseType: 'text',
        // axios would otherwise JSON.parse the body, and error bodies are JSON.
        transformResponse: [(body, headers) =>
            (String(headers['content-type']).includes('application/json') ? JSON.parse(body) : body)],
        onDownloadProgress: ({ event }) => {
            const { responseText, status } = event.target;
            if (status !== 200) return;
            // The last line may still be arriving, so stop at the final newline.
            const complete = responseText.slice(0, responseText.lastIndexOf('\n') + 1);
            const events = parseLines(complete);
            events.slice(seen).forEach(onProgress);
            seen = events.length;
        },
    });

    // An API deployed before streaming existed answers with plain JSON.
    if (typeof data !== 'string') return data;

    const result = parseLines(data).at(-1);
    if (result?.stage !== 'done') {
        // Same shape as an axios error, so callers handle one kind of failure.
        throw Object.assign(new Error(result?.message || 'Logging was interrupted'), {
            response: { status: result?.status || 500, data: { message: result?.message } },
        });
    }
    return result;
};
