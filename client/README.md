# FuelIQ Client

React 19 + Vite frontend for FuelIQ.

## Development

```bash
npm install
cp .env.example .env   # optional; defaults to the /api proxy
npm run dev            # http://localhost:3000
```

The dev server proxies `/api` to the backend at `http://127.0.0.1:5001`
(see `vite.config.js`). In Docker, nginx serves the built assets and proxies
`/api` to the server container.

## Scripts

| Command | Purpose |
|---------|---------|
| `npm run dev` | Start Vite with HMR |
| `npm run build` | Production build to `dist/` |
| `npm run preview` | Preview the production build |
| `npm run lint` | Run ESLint |
| `npm run test:e2e` | Browser tests (needs `npm install` in `server/` too) |

## Routes

- `/` landing
- `/login`, `/register`
- `/onboarding` (after signup)
- `/home` food logging and removal
- `/plan` AI meal plan
- `/progress` weekly macros, weight, streak
- `/settings` profile, export, account deletion
