import { defineConfig, devices } from '@playwright/test';

// Not the dev ports, so tests can run next to `npm run dev`.
const API_PORT = 5101;
const WEB_PORT = 3100;
const OUT_DIR = 'node_modules/.e2e-dist';
const isCI = Boolean(process.env.CI);

export default defineConfig({
    testDir: './e2e',
    fullyParallel: true,
    forbidOnly: isCI,
    retries: isCI ? 1 : 0,
    workers: isCI ? 2 : 4,
    reporter: isCI ? [['list'], ['html', { open: 'never' }]] : 'list',
    expect: { timeout: 10000 },
    use: {
        baseURL: `http://localhost:${WEB_PORT}`,
        trace: 'retain-on-failure',
    },
    projects: [{
        name: 'chrome',
        // Locally, use the installed Chrome instead of downloading a browser.
        use: { ...devices['Desktop Chrome'], channel: isCI ? undefined : 'chrome' },
    }],
    webServer: [
        {
            command: 'node scripts/e2eServer.js',
            cwd: '../server',
            env: { PORT: String(API_PORT) },
            url: `http://127.0.0.1:${API_PORT}/api/health`,
            timeout: 120000, // the first run on a machine downloads mongod
        },
        {
            // The production build: no compile-on-first-visit delays, and it is
            // what users get. Built apart from dist/ so a real build is kept.
            command: `npx vite build --outDir ${OUT_DIR} && npx vite preview --outDir ${OUT_DIR} --port ${WEB_PORT} --strictPort`,
            // '/api' overrides .env.production, which points at the live API.
            env: { VITE_API_URL: '/api', API_PROXY_TARGET: `http://127.0.0.1:${API_PORT}` },
            url: `http://localhost:${WEB_PORT}`,
        },
    ],
});
