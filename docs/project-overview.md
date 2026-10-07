# Project Overview — API

> Part of **Disc Golf Labs**. Backend repo. Serves the frontend (`DiscGolfLabs-Frontend`).

## Product
A disc golf **putting improvement** platform. This API owns durable data and business logic: users, courses, enrollments, putting-game sessions, the launch waitlist, and Stripe payments.

## Core capabilities (backend side)
- **Auth** — Clerk-issued JWTs verified per request (`requireAuth`); admin gate via `ADMIN_EMAILS` (`requireAdmin`).
- **Users & enrollments** — track a player's course enrollment and progress.
- **Courses** — multi-day structured course content (seedable via `scripts/seedCourse.js`).
- **Putting-game sessions** — persist game sessions/results for analytics.
- **Waitlist** — email capture with source tracking + admin CSV export (see `WAITLIST_SYSTEM.md`).
- **Payments** — Stripe Checkout + webhook handling.

## Where this repo fits
This is the source of truth for data. The frontend calls it (default `http://localhost:8000`, configurable via the frontend's `VITE_API_URL`). Layering: **routes → controllers → models (Mongoose)**.

## Tech at a glance
Express 4 · Mongoose 9 (MongoDB) · Clerk SDK · Stripe · ESM.

See also: `architecture.md`, `backend-patterns.md`, `routes.md`, `auth.md`.
