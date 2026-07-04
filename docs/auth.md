# Auth — API

> Status: **stub**.

- **Identity:** Clerk. The frontend sends a Clerk JWT; `src/middleware/requireAuth.js` verifies it.
- **Admin:** `src/middleware/requireAdmin.js` checks the caller's email against `ADMIN_EMAILS` in `.env` (comma-separated). Example: admin-only waitlist export at `/api/waitlist/export`.

## To document
- Exact JWT verification flow (which Clerk SDK call, key handling).
- Failure responses (401 vs 403) and their shapes.
- How `models/User.js` records relate to Clerk identities.
