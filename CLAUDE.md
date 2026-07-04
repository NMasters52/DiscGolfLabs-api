# Disc Golf Labs — API

Entry point for AI-assisted work on this repo. Concise by design — points into `docs/` instead of duplicating detail.

## What this is
Node/Express + MongoDB backend for the Disc Golf Labs platform: auth, users, courses, enrollments, putting-game sessions, the launch waitlist, and Stripe payments. The frontend (`DiscGolfLabs-Frontend`) talks to this API (default `http://localhost:8000`, via the frontend's `VITE_API_URL`).

## Stack
- **Express 4** + **Mongoose 9** (MongoDB), ESM (`"type": "module"`)
- **Clerk** (`@clerk/clerk-sdk-node`) for auth — verify Clerk JWTs in `requireAuth`
- **Stripe** for checkout + webhooks
- **dotenv**, **cors**

## Commands
```bash
npm run dev    # nodemon src/server.js
npm run start  # node src/server.js (production)
npm run seed   # node scripts/seedCourse.js
```

## Layout (see docs/architecture.md for detail)
```
src/
  server.js                       # app entry; mounts routes
  db.js                           # mongoose connection
  routes/      checkout, courses, enrollment, me, puttingGame, waitlist, webhook
  controllers/ matching business logic
  models/      Course, Enrollment, GameSessionPuttingCourse, User, Waitlist
  middleware/  requireAuth (Clerk JWT), requireAdmin (ADMIN_EMAILS)
scripts/seedCourse.js
```
Convention: routes are thin; logic lives in controllers; persistence in Mongoose models.

## Before you start work, read
1. This file.
2. The relevant feature file in `features/active/` (or copy `features/_template.md` to start one).
3. The `docs/` that apply — especially:
   - `docs/architecture.md` — layering & request flow
   - `docs/backend-patterns.md` — conventions to follow
   - `docs/routes.md` — API endpoint map
   - `docs/auth.md` — Clerk + admin pattern
4. Feature-specific notes like `WAITLIST_SYSTEM.md`.

## How we work here
One feature at a time. Each feature is a Markdown work order in `features/` that travels **Draft → Active → Completed**; the completed file becomes the historical record. See `features/_template.md`.
