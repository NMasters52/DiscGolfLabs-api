# Backend Patterns

> Status: **stub** — conventions to follow when building API features here.

## Layering
- **Routes** (`src/routes/`): define the endpoint, attach middleware, call the controller. Keep thin.
- **Controllers** (`src/controllers/`): business logic. Return JSON; don't import route libs.
- **Models** (`src/models/`): Mongoose schemas + indexes. Persistence only.

## Conventions
- ESM (`import`/`export`) — the package is `"type": "module"`.
- Auth: protected routes use `requireAuth`; admin-only routes also add `requireAdmin`.
- Async handlers: `try/catch`, return `res.status().json()`; don't throw uncaught into Express.
- IDs: use Mongo `ObjectId` / strings consistently.

## To codify (from codebase)
- Error envelope / status-code conventions.
- Request validation approach.
- Naming conventions for routes / controllers / models.
