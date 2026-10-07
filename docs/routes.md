# Routes — API

> Status: **stub** — map of API endpoints. Mounted under `/api` in `src/server.js`.

## Resource routers (`src/routes/`)
- `me.js` — current user
- `courses.js` — course content
- `enrollment.js` — enrollments + progress
- `puttingGame.js` — game sessions
- `waitlist.js` — join / count / export
- `checkout.js` — Stripe checkout
- `webhook.js` — Stripe webhooks

## Known endpoints (from `WAITLIST_SYSTEM.md`)
| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/api/waitlist/join` | public | add email |
| GET | `/api/waitlist/count` | public | count |
| GET | `/api/waitlist/export` | admin | CSV export |

## To document
- Full endpoint map (method, path, auth level, controller) for every router.
