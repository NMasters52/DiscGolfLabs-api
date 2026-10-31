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


## Stats period metadata

`GET /api/stats?days=30` accepts integer days from 1–365, defaults to 30 when omitted, and returns 400 `{ error: string }` for invalid input.

`period: { days, start, end }` uses UTC calendar days, including today, with inclusive start and exclusive end. `comparison.previousPeriod` includes adjacent start/end dates. Existing metrics retain their field names; streaks remain all-history.

The move from a rolling lower bound to calendar days can change make-rate values at release. See [the stats contract](stats-period-contract.md) for examples, tests, and index deployment requirements.
