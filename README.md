# Pocketwise

A personal and family finance manager: accounts and transactions, budgets, bills, subscriptions, debts, savings goals, shared households, expense-splitting groups, receipt scanning and an AI assistant with proactive spending alerts.

The project is in active development. This repository holds the web app and the API it talks to.

## Stack

| Part | Technology |
|---|---|
| Web app (`frontend/`) | Next.js 15, React 19, TypeScript, Tailwind CSS, Radix UI, Recharts |
| API (`backend/`) | Node.js, Express 5, Zod validation, JWT sign-in with optional two-factor |
| Database (`supabase/migrations/`) | PostgreSQL with row-level security. Runs as an embedded PostgreSQL (PGlite) on your computer, or on Supabase when hosted |

## Run it on your computer

You need [Node.js 20 or newer](https://nodejs.org). Nothing else: no database to install and no accounts to create.

1. Open a terminal in this folder.
2. Install the packages (once):
   ```
   npm install
   cd frontend
   npm install
   cd ..
   ```
3. Start everything with one command. Leave this terminal open:
   ```
   npm run app
   ```
   The first start builds the web app (about a minute) and creates the database with a starter account holding about three months of sample activity. After that it starts in a couple of seconds and pages open instantly.
4. Open http://localhost:3000. The quickest way in is the **Demo profile** button on the sign-in and sign-up screens. Or sign in with:
   - Email: `akib@example.com`
   - Password: `pocketwise123`

The database is saved in `backend/.local-data`, so your changes are still there the next time you start. To go back to a fresh start, stop the app and run `npm run reset-local-db`.

## Useful commands

| Command (from this folder) | What it does |
|---|---|
| `npm run app` | API and web app together, fast (production mode) |
| `npm run rebuild` | Same, but rebuilds the web app first. Use after changing frontend code |
| `npm run dev` | API only, on port 5000 |
| `npm run reset-local-db` | Deletes the local database so the next start is fresh |
| `npm test` | Backend tests |
| `cd frontend && npm run dev` | Web app in development mode with live reload (slower: compiles each page on first visit) |
| `cd frontend && npm test` | Web app tests |

## If something goes wrong

| Problem | Fix |
|---|---|
| `npm` is not recognized | Install Node.js, then open a new terminal |
| The page loads but sign-in fails | The API is not running. Start everything with `npm run app` |
| Port 3000 or 5000 is already in use | Close the other program using it, or stop an older copy of this app |
| "Can't reach the Pocketwise server" | The API is not running. Start everything with `npm run app` |
| Receipt upload says processing is unavailable | `OCR_SPACE_API_KEY` is missing from `.env` or not loaded yet. Add it (see Optional features) and restart the app |
| The sample data looks broken | Stop the app, run `npm run reset-local-db`, then `npm run app` again |

## Optional features

Receipt scanning, the AI assistant and email need outside services and their keys. They are off by default and the rest of the app works without them.

To turn them on for the local setup, create a file named `.env` in this folder (next to `package.json`) with the keys you have, then restart with `npm run app`:

```
OCR_SPACE_API_KEY=your-ocr-space-key     # receipt scanning (https://ocr.space/ocrapi)
GROQ_API_KEY=your-groq-key               # AI assistant
GEMINI_API_KEY=your-gemini-key           # AI assistant (optional second provider)
```

- Put real keys only in `.env`. It is listed in `.gitignore`, so it is never committed. `.env.example` is committed and must keep placeholder values only.
- Keys are read when the API starts, so restart the app after changing `.env`.
- In the local setup, scanned receipt images are saved in `backend/.local-data/receipts` and are deleted by `npm run reset-local-db` together with the database.

To run against a hosted Supabase database and storage instead, copy `.env.example` to `.env`, fill in all the values and start the API with `npm run dev:remote`.

## Project layout

```
backend/    Express API: routes, services, repositories, middleware, tests
frontend/   Next.js web app
supabase/   Versioned SQL migrations, including the row-level security policies
```
