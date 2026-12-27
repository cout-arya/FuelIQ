/** Turn an axios error into something worth showing the user. */
export const errorMessage = (error, fallback) => {
    if (!error.response) return 'Cannot reach the server. Please try again in a moment.';

    // A rejected token, as opposed to a wrong password on the login form.
    const wasSignedIn = Boolean(error.config?.headers?.Authorization);
    if (error.response.status === 401 && wasSignedIn) return 'Your session has expired. Please sign in again.';

    return error.response.data?.message || fallback;
};
