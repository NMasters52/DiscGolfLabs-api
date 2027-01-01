# DiscGolfLabs API

Backend for Disc Golf Labs. A disc golf training platform.

## Stack

- Node.js + Express
- MongoDB + Mongoose
- Clerk (auth)
- Stripe (payments)

## Quick Start

```bash
npm install
cp .env.example .env
# Edit .env with your values
npm run dev
```

Server runs at `http://localhost:8000`

## Scripts

| Command        | Description          |
| -------------- | -------------------- |
| `npm run dev`  | Dev server (nodemon) |
| `npm start`    | Production server    |
| `npm run seed` | Seed course data     |

## Environment

See [docs/ENV.md](docs/ENV.md) for required environment variables.

## Documentation

- [API Reference](docs/API_REFERENCE.md)
- [Data Models](docs/DATA_MODELS.md)
- [Authentication](docs/auth.md)
- [Environment Variables](docs/ENV.md)
- [Carlito Dev Test Account](docs/CARLITO.md)

## Project Structure

```
src/
├── controllers/    # Route handlers
├── middleware/     # Auth middleware
├── models/         # Mongoose schemas
├── routes/         # Express routes
├── db.js           # MongoDB connection
└── server.js       # App entry point
```
