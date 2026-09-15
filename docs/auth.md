# Authentication

DGL uses [Clerk](https://clerk.com/) for authentication.

## Flow

1. Frontend authenticates user via Clerk (signup, login, OAuth)
2. Clerk returns a JWT token to frontend
3. Frontend sends token in `Authorization: Bearer <token>` header to API
4. API verifies token using `@clerk/clerk-sdk-node`
5. API attaches `req.auth` and `req.user` to request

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
| `req.user` | User   | MongoDB User document or null |

## Admin Routes

Use `requireAuth` + `requireAdmin`:

```js
import { requireAuth } from "../middleware/requireAuth.js";
import { requireAdmin } from "../middleware/requireAdmin.js";

router.get("/admin-only", requireAuth, requireAdmin, handler);
```

Admin access is granted when `req.user.email` matches an email in `ADMIN_EMAILS` env var.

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
