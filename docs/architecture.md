# Architecture — API

> Status: **stub** — fill in as we build. Captures what's known from the codebase today.

## High level
Single Express app (`src/server.js`) that connects to MongoDB (`src/db.js`) and mounts routers under `/api`. Layering: **routes → controllers → models**.

## Request flow
1. Express receives the request.
2. Route-level middleware runs: `requireAuth` (verify Clerk JWT), and optionally `requireAdmin` (`ADMIN_EMAILS`).
3. The route handler delegates to a **controller** for business logic.
4. The controller reads/writes via **Mongoose models** and returns JSON.

## Layers
| Folder | Responsibility |
|---|---|
| `src/routes/` | thin route definitions, mount middleware, call controllers |
| `src/controllers/` | business logic per resource |
| `src/stats/` | pure stats helpers shared by controllers: `days` parameter validation/default and UTC period-window computation (`src/stats/period.js`, contract in `docs/stats-period-contract.md`) |
| `src/models/` | Mongoose schemas: Course, Enrollment, GameSessionPuttingCourse, User, Waitlist |
| `src/middleware/` | `requireAuth`, `requireAdmin` |
| `src/db.js` | mongoose connection |
| `scripts/` | ops scripts (e.g. `seedCourse.js`) |

## Integrations
- **Clerk** — auth identity; JWTs verified server-side.
- **Stripe** — Checkout sessions (`routes/checkout.js`) + webhooks (`routes/webhook.js`).
- **MongoDB** — primary datastore.

## Open questions to document
- Error / response shape conventions (status codes, error envelope).
- How are Stripe webhooks verified and kept idempotent?
- Validation strategy (per-route vs middleware).
