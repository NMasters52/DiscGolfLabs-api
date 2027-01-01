# Carlito — dedicated development test account

Carlito is a fixed Clerk **development-instance** account used to reproduce
course-progress and enrollment states (mid-course, completed, unpaid) without
touching real users, the free/paid accounts, or Stripe.

## The account

| Property    | Value                              |
| ----------- | ---------------------------------- |
| Email       | `carlito+clerk_test@example.com`   |
| First name  | `Carlito`                          |
| Username    | `carlito-test` (instance requires one) |
| Password    | none (`skipPasswordRequirement`, a Clerk development-only SDK option) |
| `publicMetadata` | `{ testAccount: true, testAccountName: "carlito" }` |

Sign-in: use the email-code flow on the development instance — the fixed
development OTP is **424242**. (Emails created via the Clerk Backend API on a
dev instance are auto-verified.)

## Commands

Run these commands from `DiscGolfLabs-api/`. After changing state, reload the
app so its cached enrollment is fetched again. `day 3` means days 1 and 2 are
complete, day 3 is available, and later days are locked.

```bash
npm run carlito setup        # create-or-reuse account + active day-1 enrollment
npm run carlito status       # sanitized snapshot (no keys, truncated ids)
npm run carlito day 3        # set progress to "on day 3" (1..totalDays)
npm run carlito completed    # all days complete (currentDay = totalDays + 1)
npm run carlito unpaid       # enrollment status -> refunded (simulated)
npm run carlito reset        # back to active day 1 — the reproduction starting point
npm run carlito seed-stats   # upsert 12 repeatable c1-step-back-v1 sessions (720 putts)
```

`setup` preserves progress on an existing active enrollment. Use `reset` to
start the course over.

`currentDay` follows the app's convention: "the day you're on", so completed
means `currentDay > totalDays` (e.g. 6 of 5).

## Safety model (enforced, not advisory)

- **Test keys only** — the script exits unless `CLERK_SECRET_KEY` starts with
  `sk_test_`. It will never act against production.
- **Fixed target** — every command resolves the user by the exact email above
  **and** the `publicMetadata` test marker. Zero matches, duplicate markers, or
  an email match without the marker all abort before any mutation. The script
  cannot be pointed at an arbitrary user; there is no user-id argument.
- **No Stripe** — purchase is simulated by a Mongo `Enrollment` document with
  `stripePaymentIntentId: "carlito-test-simulated-purchase"`. No Stripe API is
  called, no transaction is created or modified. `unpaid` flips the document to
  `refunded`.
- **`reset` resets progress only** — it sets `status: active, currentDay: 1`.
  It never deletes sessions, game data, the Clerk user, or personal data.
- **Other accounts untouched** — existing free/paid accounts are never read
  for mutation or modified. Verified by `test/carlito.test.js`.

Tests (`node --test test/carlito.test.js`) cover the argument validation and
safety refusals entirely against an in-memory Clerk client and
`mongodb-memory-server` — they never touch real accounts.

## Adding new Carlito seed data or commands

When extending `scripts/carlito.mjs` to seed new features or states for QA:

1. **Match the live query contract (especially slugs).**
   - Course slug is `"putting-course"`.
   - Putting Ladder game sessions **must** use `gameSlug: CARLITO_GAME_SLUG` (`"c1-step-back-v1"`), matching `scripts/seedCourse.js` and frontend `PUTTING_LADDER_GAME_SLUG`. `GET /api/games/:gameSlug/sessions` filters strictly by `gameSlug`; seeding sessions under `"putting-course"` makes them invisible on `/app/my-stats`, `/app/practice`, and lesson-day progress views.
   - Check the controller query filters and model schema before writing seed records so seeded docs match what the frontend actually fetches.
2. **Scope every mutation strictly to Carlito.**
   - Resolve the Clerk user through `findCarlitoUser()` (exact email **and** `publicMetadata` test marker) and scope every Mongo write by `user: mongoUser._id`.
3. **Make seeds idempotent and non-destructive.**
   - Upsert using fixed deterministic ObjectIds (for example `seed-stats` uses `6a0000000000000000000001`–`0012` with `updateOne({ _id, user: mongoUser._id }, ..., { upsert: true })`) so re-running updates existing seed docs in place without duplicating records or wiping sessions recorded manually during QA.
   - Reserve a new hex prefix if adding a separate seed fixture set so ObjectIds cannot collide with `seed-stats`.
4. **Keep `createCarlitoTools()` injectable and covered by tests.**
   - Inject any new Mongoose model via `createCarlitoTools({ ... })` rather than importing it inside tool methods, add coverage in `test/carlito.test.js`, and verify with `node --test test/carlito.test.js`.
5. **Preserve the safety model and CLI docs.**
   - Enforce `assertTestSecretKey()` (`sk_test_` only), keep output sanitized (no keys or full IDs), avoid Stripe calls, and update `printUsage()` plus this document whenever adding a subcommand.

## Environment

Env is resolved from the repo `.env` **relative to the script's own location**
(`scripts/carlito.mjs`), so the commands work from any working directory.
Output is sanitized: no keys, truncated Clerk ids.

## Limitations

- Development instance only. On a production instance `skipPasswordRequirement`
  is not available and the script refuses non-`sk_test_` keys regardless.
- Assumes the seeded course `putting-course` exists (`npm run seed`); other
  courses are never touched.
- The simulated purchase is invisible to Stripe — webhooks, checkout, and
  billing flows are not exercised by this tooling.
- `day <N>` is rejected unless it's a clean integer in `1..totalDays`; there is
  intentionally no "skip ahead past totalDays" except via `completed`.
