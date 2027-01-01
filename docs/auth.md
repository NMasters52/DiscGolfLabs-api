# Authentication

DGL uses [Clerk](https://clerk.com/) for authentication.

## Flow

1. Frontend authenticates user via Clerk (signup, login, OAuth)
2. Clerk returns a JWT token to frontend
3. Frontend sends token in `Authorization: Bearer <token>` header to API
4. API verifies token using `@clerk/clerk-sdk-node`
5. `requireAuth` resolves the MongoDB `User` via `ensureUser(clerkUserId)`, lazily creating the document from Clerk's verified primary email and name on first authenticated request
6. API attaches `req.auth` and the non-null `req.user` to the request

Token verification failures return `401`. Transient Clerk JWKS or MongoDB/Clerk provisioning outages return `503` rather than `401`.

## Protecting a Route

Use the `requireAuth` middleware:

```js
import { requireAuth } from "../middleware/requireAuth.js";

router.get("/protected-route", requireAuth, (req, res) => {
  const { clerkUserId } = req.auth;
  const user = req.user;
  // ...
});
```

## Request Object

After `requireAuth`:

| Property   | Type   | Description                   |
| ---------- | ------ | ----------------------------- |
| `req.auth` | object | `{ clerkUserId: string }`     |
| `req.user` | User   | MongoDB User document (provisioned lazily on first request) |

## Admin Routes

Use `requireAuth` + `requireAdmin`:

```js
import { requireAuth } from "../middleware/requireAuth.js";
import { requireAdmin } from "../middleware/requireAdmin.js";

router.get("/admin-only", requireAuth, requireAdmin, handler);
```

Admin access is granted only after `requireAdmin` fetches the user's Clerk record for `req.auth.clerkUserId`, resolves their verified primary email address, and confirms it matches an entry in the `ADMIN_EMAILS` env var (case-insensitive). Missing auth context returns `401`, unverified or non-allowlisted emails return `403`, and Clerk lookup failures return `503`.

## Auth-Protected Endpoints

| Endpoint                               | Protection   |
| -------------------------------------- | ------------ |
| `GET /api/me`                          | Auth         |
| `GET /api/enrollments/check/:courseId` | Auth         |
| `PATCH /api/:courseId/complete-day`    | Auth         |
| `POST /api/checkout`                   | Auth         |
| `POST /api/games/:gameSlug/session`    | Auth         |
| `GET /api/games/:gameSlug/sessions`    | Auth         |
| `GET /api/stats`                       | Auth         |
| `GET /api/waitlist/export`             | Auth + Admin |

## Public Endpoints

- `GET /api/courses`
- `GET /api/courses/:slug`
- `POST /api/waitlist/join`
- `GET /api/waitlist/count`
- `GET /health`
- `POST /api/webhooks/stripe`

## To document

- Key handling for JWT verification (which Clerk SDK call, where keys live).
- Failure responses (401 vs 403) and their shapes.
- How `models/User.js` records relate to Clerk identities.
