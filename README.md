# FuelIQ 🔥

**India's culturally-aware AI nutrition coach.**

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
- 🧠 **RAG nutrition engine** — Gemini embeddings + Pinecone retrieve verified Indian food context before macros are calculated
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
| AI | Gemini 2.5 Flash (parsing/plans), `gemini-embedding-001` (3072-dim) |
| Retrieval | Pinecone vector index |
| Cache | Redis (optional; disabled automatically when `REDIS_URI` is unset) |
| Auth | JWT + bcryptjs |
| Tests / CI | Jest + Supertest + mongodb-memory-server + nock, GitHub Actions |

## Architecture

```
client (React 19 + Vite + Tailwind v4)
  Landing / Login / Register / Onboarding
  Home (food logging) / Meal Plan / Progress / Settings
        │  axios /api (Vite proxy in dev, nginx proxy in Docker)
        ▼
server (Express)
  /api/auth      JWT login + register
  /api/users     profile, onboarding, account deletion
  /api/nutrition Hinglish parse → RAG → macros → MealLog
  /api/mealplan  generate, today, per-meal regenerate
  /api/progress  weight, weekly adherence, streak, summary
  /api/export    JSON / CSV
        │
        ├── MongoDB (User, MealLog, MealPlan, WeightLog)
        ├── Redis (GET response cache, invalidated on writes)
        └── Pinecone + Gemini embeddings (knowledge retrieval)
```

**Food logging flow:** parse Hinglish with Gemini → embed each item → search
Pinecone for verified context → ask Gemini for macros constrained by that
context → save the log with `ragSourceId` / confidence per item → update streak
→ invalidate cached progress responses.

## Getting Started

### Prerequisites

- Node.js 20+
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
| `OPENROUTER_API_KEY` | no | Fallback LLM provider |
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
npm test              # Jest + Supertest (in-memory MongoDB, Gemini mocked)
npm run test:coverage
```

CI runs the same suite on Node 20 and 22 and builds both Docker images.

## Project Structure

```
├── client/
│   ├── src/
│   │   ├── components/   BottomNav, FoodInput, FoodLogEntry, MacroRing, MealCard, ...
│   │   ├── context/      AuthContext
│   │   ├── layouts/      MainLayout
│   │   ├── pages/        Landing, Login, Register, Onboarding, Home, MealPlan, Progress, Settings
│   │   └── main.jsx / App.jsx
│   └── vite.config.js
├── server/
│   ├── config/           db, redis, embeddings
│   ├── controllers/      auth, user, ai (nutrition + plans), progress, export
│   ├── data/             Indian food knowledge base text files
│   ├── middleware/       auth, cache, error handling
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
- Meal plans are cached per day with a 24-hour TTL.
- AI calls fall back to OpenRouter, but an outage can still degrade macro
  quality; the app is designed to keep working rather than block logging.

## Security

Never commit real credentials. `.env`, `.env.docker`, and local variants are
gitignored; use the provided `*.example` files as templates. If a real key was
ever committed, rotate it in the provider dashboard.

## License

Private — not for redistribution.
