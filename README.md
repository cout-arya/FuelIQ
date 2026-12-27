# FuelIQ 🔥

**India's culturally-aware AI nutrition coach.**

**[Live demo](https://fueliq-1.onrender.com)** — press **Try the Demo**, no sign-up
needed. The API runs on a free host that sleeps when idle, so the first visit can
take about 30 seconds.

![Landing page](.github/screenshots/landing.png)

| Log food in Hinglish | Track the week |
|---|---|
| ![Home](.github/screenshots/home.png) | ![Progress](.github/screenshots/progress.png) |

FuelIQ turns natural Hinglish food descriptions ("2 roti with dal and dahi") into
tracked macros, generates Indian meal plans, and shows progress without social
noise or paywalls.

## Why

Generic nutrition apps have millions of foods but still return conflicting,
Western-centric results for everyday Indian meals. FuelIQ is built around a
curated Indian food knowledge base, retrieval-augmented generation (RAG), and
ICMR/NIN-style nutrition data so "aloo paratha" means one sensible answer, not
four guesses.

## Features

- 🗣️ **Hinglish food logging** — parse mixed Hindi/English input into food items
- 🧠 **Hybrid retrieval** — exact lookup in the curated food files first, then Gemini embeddings + Pinecone; an item is only marked ✓ when the retrieved text actually names that food
- 🛟 **Degrades honestly** — if every AI provider is down, known foods use the curated data and unknown ones return an error instead of a silent 0 kcal
- ⏱️ **Live progress** — logging streams each stage (reading, looking up, calculating) as it happens
- 🍽️ **AI meal plans** — 4-meal plans based on goal, cuisine, diet, budget, and training day
- 🔄 **Per-meal regeneration** — swap one meal within ±50 kcal / ±5g protein
- 📊 **Progress tracking** — weekly macros, weight trend, streaks, 7-day chart
- 📥 **Free export** — full JSON and meal-log CSV, no paywall
- 🚫 **No social features** — no feeds, followers, or engagement bait

## Tech Stack

| Layer | Technology |
|-------|------------|
| Frontend | React 19, Vite, Tailwind CSS v4, Framer Motion, React Router |
| Backend | Node.js, Express, Mongoose |
| Database | MongoDB |
| AI | Gemini 3.5 Flash-Lite with an OpenRouter fallback (parsing/plans), `gemini-embedding-001` (3072-dim) |
| Retrieval | Pinecone vector index |
| Cache | Redis (optional; disabled automatically when `REDIS_URI` is unset) |
| Auth | JWT + bcryptjs |
| Security | Helmet, CORS allowlist, per-user AI and per-account login rate limits |
| Tests / CI | Jest + Supertest + mongodb-memory-server + nock, GitHub Actions |

## Architecture

```
client (React 19 + Vite + Tailwind v4)
  Landing / Login / Register / Onboarding
  Home (food logging) / Meal Plan / Progress / Settings
        │  axios /api (Vite proxy in dev, nginx proxy in Docker)
        ▼
server (Express)
  /api/auth      JWT login + register, throwaway demo accounts
  /api/users     profile, onboarding, account deletion
  /api/nutrition Hinglish parse → retrieval → macros → MealLog
  /api/mealplan  generate, today, per-meal regenerate
  /api/progress  weight, weekly macros + streak, summary
  /api/export    JSON / CSV
        │
        ├── MongoDB (User, MealLog, MealPlan, WeightLog)
        ├── Redis (GET response cache, invalidated on writes)
        └── Pinecone + Gemini embeddings (knowledge retrieval)
```

**Food logging flow:** parse Hinglish with Gemini → find each item in the curated
files, or embed it and search Pinecone → ask Gemini for macros constrained by
that context → save the log with `ragSourceId` / confidence per item → update
streak → invalidate the user's cached responses.

## Getting Started

### Prerequisites

- Node.js 22+ (20.19 is the minimum Mongoose 9 supports)
- MongoDB (local or Atlas)
- A Gemini API key
- A Pinecone API key + index (optional for UI-only development; RAG degrades gracefully)
- Redis (optional)

### Local development

```bash
# 1. Backend
cd server
npm install
cp .env.example .env        # fill in the values
npm run dev                 # http://127.0.0.1:5001

# 2. Frontend (separate terminal)
cd client
npm install
cp .env.example .env
npm run dev                 # http://localhost:3000
```

The Vite dev server proxies `/api` to `http://127.0.0.1:5001`.

### Docker

```bash
cp .env.docker.example .env.docker   # fill in the values
docker compose up --build
# client: http://localhost:3000
# server: http://localhost:5001
```

### Knowledge base / vector index

```bash
cd server
npm run embed             # build server/data/vectors/nutrition_embeddings.json
npm run pinecone:migrate  # create/refresh the Pinecone index
npm run pinecone:check    # verify dimensions + run a sample query
```

The embedding model and dimension live in `server/config/embeddings.js`.
Indexing and querying must use the same model (`gemini-embedding-001`, 3072-dim);
otherwise Pinecone rejects every query.

## Environment Variables

### Server (`server/.env`)

| Variable | Required | Purpose |
|----------|----------|---------|
| `PORT` | no | API port (default `5001`) |
| `MONGO_URI` | yes | MongoDB connection string |
| `JWT_SECRET` | yes | JWT signing secret |
| `GEMINI_API_KEY` | yes | Gemini parsing/plans/embeddings (`gemini_key` is also accepted for backwards compatibility) |
| `GEMINI_MODEL` | no | Gemini model (default `gemini-3.5-flash-lite`) |
| `OPENROUTER_API_KEY` | no | Fallback LLM provider |
| `OPENROUTER_MODEL` | no | Fallback model (default `meta-llama/llama-3.3-70b-instruct`) |
| `PINECONE_API_KEY` | no | Enables RAG retrieval |
| `PINECONE_INDEX_NAME` | no | Index name (default `fueliq-nutrition`) |
| `REDIS_URI` | no | Optional response cache. If unreachable, requests fall back to MongoDB. |
| `CLIENT_URL` | no | Extra allowed CORS origin |
| `ALLOWED_ORIGINS` | no | Comma-separated extra CORS origins |
| `NODE_ENV` | no | `development` / `production` |

### Client (`client/.env`)

| Variable | Required | Purpose |
|----------|----------|---------|
| `VITE_API_URL` | no | API origin for static hosting. Leave empty to use the local Vite/nginx `/api` proxy. |

On a static host (Render Static Site, Netlify, Vercel), `/api` is **not** proxied.
`client/.env.production` sets the Render API origin for production builds; override
it with a `VITE_API_URL` environment variable if the API moves or uses a custom
domain (e.g. `VITE_API_URL=https://your-api.onrender.com`).

## Testing

```bash
cd server
npm test              # Jest + Supertest (in-memory MongoDB, no network access)
npm run test:coverage

cd ../client
npm run test:e2e      # Playwright: real UI + API, in-memory MongoDB, no AI keys
```

The browser tests use your installed Chrome locally and Chromium in CI.

CI runs the same suite on Node 22 and 24, lints and builds the client, runs
the browser tests, and builds both Docker images.

## Accuracy

`npm run eval` (in `server/`) logs 50 Hinglish meals through the real pipeline and
compares the calories with published values from the
[Indian Nutrient Databank](https://doi.org/10.1016/j.cdnut.2024.103790), a source
independent of both this project's food files and the model. Each meal is parsed
once and then estimated with and without the retrieved data.

| 50 meals, `gemini-3.5-flash-lite`, 27 Dec 2026 | With retrieval | Model alone |
|---|---|---|
| Median calorie error | **20.7%** | 23.8% |
| Mean calorie error | **31.9%** | 38.0% |
| Meals within 20% | **50%** | 40% |
| Average bias (overestimate) | **+15.1%** | +27.5% |
| Median protein error | 27.1% | 27.8% |

Retrieval cut the mean calorie error by 6.1 points, but the 95% interval runs from
15.1 better to 2.3 worse, so 50 meals are not enough to call that conclusive.
82% of the foods had a matching source.

What this does not measure: every meal states grams, so guessing portion sizes is
not tested; deep-fried dishes are left out because the reference counts all of the
frying oil; and each estimate was run once. Recipes also genuinely differ, so some
of the error is disagreement between sources. Per-meal numbers are in
[`server/eval/results.json`](server/eval/results.json).

## Project Structure

```
├── client/
│   ├── src/
│   │   ├── components/   BottomNav, FoodInput, FoodLogEntry, MacroRing, MealCard, AuthLayout, ...
│   │   ├── context/      AuthContext
│   │   ├── layouts/      MainLayout
│   │   ├── pages/        Landing, Login, Register, Onboarding, Home, MealPlan, Progress, Settings
│   │   └── main.jsx / App.jsx
│   └── vite.config.js
├── server/
│   ├── config/           db, redis, embeddings
│   ├── controllers/      auth, user, nutrition, mealPlan, progress, export
│   ├── data/             Indian food knowledge base text files
│   ├── eval/             accuracy benchmark: labelled meals, runner, latest results
│   ├── services/         llm (providers), foodAnalysis (parse → retrieve → macros), mealPlan
│   ├── middleware/       auth, cache, rate limits, error handling
│   ├── models/           User, MealLog, MealPlan, WeightLog
│   ├── routes/           auth, users, nutrition, mealplan, progress, export
│   ├── scripts/          embed_knowledge, migrateToPinecone, checkPinecone
│   ├── utils/            vectorStore, dishSearch, dateHelpers (IST), cacheHelpers, generateToken
│   └── __tests__/
├── knowledge/nutrition/  Supporting nutrition notes
├── docker-compose.yml
├── Dockerfile.server / Dockerfile.client / nginx.conf
└── PROGRESS.md
```

## Known Limitations

- The public `/api/nutrition/search` and `/api/nutrition/dish/:id` endpoints do
  keyword matching over the curated text knowledge base (no embeddings); fuzzy
  retrieval happens in the logging/meal-plan RAG flow instead.
- Plans are kept for 30 days (MongoDB TTL index) for anti-repetition and export.
- A meal log takes roughly 2-6 seconds because it chains two model calls.
- Gemini's free tier allows 15 requests a minute across all users (about 7 meal
  logs). Beyond that, requests go to OpenRouter, then to the curated data.
- The rate limiter keeps its counters in memory, so limits are per server instance.

## Security

Never commit real credentials. `.env`, `.env.docker`, and local variants are
gitignored; use the provided `*.example` files as templates. If a real key was
ever committed, rotate it in the provider dashboard.

## License

Private — not for redistribution.
