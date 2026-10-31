# API Reference

Base URL: `http://localhost:8000/api`

## Auth

All protected routes require `Authorization: Bearer <clerk_token>` header.

---

## Courses

### GET /courses

List all courses (public).

**Response 200**

```json
[
  {
    "_id": "abc123",
    "title": "Putting Fundamentals",
    "slug": "putting-fundamentals",
    "description": "Master the basics",
    "priceInCents": 4900,
    "totalDays": 7
  }
]
```

---

### GET /courses/:slug

Get course by slug (public). Video URLs not included.

**Response 200**

```json
{
  "_id": "abc123",
  "title": "Putting Fundamentals",
  "slug": "putting-fundamentals",
  "description": "Master the basics",
  "priceInCents": 4900,
  "totalDays": 7,
  "days": [{ "dayNumber": 1, "title": "Grip", "description": "..." }]
}
```

**Errors:** `404` course not found · `500` server error

---

## User

### GET /me

Get or create current user profile.

**Auth:** Required

**Response 200**

```json
{
  "clerkUserId": "user_2abc",
  "email": "user@example.com",
  "name": "John Doe",
  "createdAt": "2025-01-15T10:00:00.000Z",
  "updatedAt": "2025-01-15T10:00:00.000Z"
}
```

**Errors:** `401` unauthorized · `500` server error

---

## Enrollment

### GET /enrollments/check/:courseId

Check if authenticated user is enrolled in a course.

**Auth:** Required

**Response 200 (enrolled)**

```json
{
  "enrolled": true,
  "currentDay": 3,
  "totalDays": 7,
  "enrolledAt": "2025-01-15T10:00:00.000Z",
  "purchaseType": "lifetime"
}
```

**Response 200 (not enrolled)**

```json
{ "enrolled": false }
```

**Errors:** `500` server error

---

### PATCH /:courseId/complete-day

Advance user to next day in course.

**Auth:** Required

| Field | Type   | Required | Description             |
| ----- | ------ | -------- | ----------------------- |
| day   | number | **yes**  | Current day to complete |

**Response 200**

```json
{ "currentDay": 4 }
```

**Errors:** `400` invalid day or cannot complete · `500` server error

---

## Checkout

### POST /checkout

Create a Stripe checkout session.

**Auth:** Required

| Field      | Type   | Required | Description             |
| ---------- | ------ | -------- | ----------------------- |
| courseSlug | string | **yes**  | Course slug to purchase |

**Response 200**

```json
{ "url": "https://checkout.stripe.com/..." }
```

**Errors:** `404` course not found · `500` checkout failed

---

## Webhooks

### POST /webhooks/stripe

Handle Stripe webhook events. Uses raw body for signature verification.

**Auth:** None (verified via Stripe signature)

**Handled Events:**

- `checkout.session.completed` — Creates enrollment

**Response 200**

```json
{ "received": true }
```

**Errors:** `400` invalid signature

---

## Games

### POST /games/:gameSlug/session

Create a new game session.

**Auth:** Required

| Field           | Type   | Required | Description                       |
| --------------- | ------ | -------- | --------------------------------- |
| courseId        | string | no       | MongoDB ObjectId                  |
| dayNumber       | number | no       | Course day number                 |
| durationSeconds | number | no       | Session duration                  |
| totalPutts      | number | **yes**  | Total putts attempted             |
| maxDistanceFt   | number | **yes**  | Max distance (10-35)              |
| madeByDistance  | object | **yes**  | Map of distance to made/attempted |

**Response 201**

```json
{ "id": "session123" }
```

**Errors:** `400` missing/invalid fields · `500` server error

---

### GET /games/:gameSlug/sessions

Get user's game sessions.

**Auth:** Required

| Query Param | Type   | Description         |
| ----------- | ------ | ------------------- |
| courseId    | string | Filter by course ID |

**Response 200**

```json
[
  {
    "id": "session123",
    "dayNumber": 1,
    "maxDistanceFt": 25,
    "durationSeconds": 300,
    "createdAt": "2025-01-15T10:00:00.000Z",
    "distanceStats": {
      "10": { "made": 5, "attempted": 6, "percentage": 83.3 },
      "15": { "made": 4, "attempted": 6, "percentage": 66.7 }
    },
    "overall": { "made": 9, "attempted": 12, "percentage": 75.0 }
  }
]
```

**Errors:** `500` server error

---

### GET /stats

Get aggregated putting statistics for the authenticated user. Mounted at `/api/stats`.

**Auth:** Required

`days` accepts a whole integer from 1 through 365 and defaults to 30 only when omitted. The UI offers 7, 30, and 90 days. Invalid or repeated values return 400.

Windows use UTC calendar days, include today, include `start`, and exclude `end`. The previous period has the same length and ends at the current start. Streaks use all session history.

**Response 200**

Example for a 30-day request on August 12, 2026 UTC. Period metrics match the reviewed fixture; streak values illustrate the separate all-history fields.

```json
{
  "period": {
    "days": 30,
    "start": "2026-07-14T00:00:00.000Z",
    "end": "2026-08-13T00:00:00.000Z"
  },
  "overall": {
    "makeRate": 68.2,
    "totalPuttsMade": 167,
    "totalPuttsAttempted": 245,
    "sessionCount": 8,
    "avgSessionDuration": 611
  },
  "comparison": {
    "currentPeriod": {
      "makeRate": 68.2,
      "sessions": 8
    },
    "previousPeriod": {
      "start": "2026-06-14T00:00:00.000Z",
      "end": "2026-07-14T00:00:00.000Z",
      "makeRate": 52.0,
      "sessions": 1
    },
    "changePercentage": 31.2
  },
  "distanceBreakdown": [
    {
      "distance": 10,
      "made": 34,
      "attempted": 40,
      "percentage": 85.0
    },
    {
      "distance": 15,
      "made": 29,
      "attempted": 35,
      "percentage": 82.9
    },
    {
      "distance": 20,
      "made": 28,
      "attempted": 45,
      "percentage": 62.2
    },
    {
      "distance": 25,
      "made": 25,
      "attempted": 40,
      "percentage": 62.5
    },
    {
      "distance": 30,
      "made": 27,
      "attempted": 45,
      "percentage": 60.0
    },
    {
      "distance": 35,
      "made": 24,
      "attempted": 40,
      "percentage": 60.0
    }
  ],
  "highlights": {
    "bestDistance": {
      "distance": 10,
      "made": 34,
      "attempted": 40,
      "percentage": 85.0
    },
    "weakestDistance": {
      "distance": 30,
      "made": 27,
      "attempted": 45,
      "percentage": 60.0
    },
    "bestSession": {
      "date": "2026-07-14",
      "makeRate": 93.3,
      "maxDistance": 35
    }
  },
  "streaks": {
    "currentStreak": 1,
    "longestStreak": 2,
    "lastPracticeDate": "2026-08-12"
  }
}
```

Make rate is total makes divided by total attempts, rounded to one decimal. `changePercentage` is the relative change between rounded period rates, rounded to one decimal; it is zero when the previous rate is zero. `avgSessionDuration` is total recorded seconds divided by the session count, rounded to whole seconds. Sessions without duration still count in that denominator.

An empty current period retains metadata and comparison fields. Overall metrics are zero, `distanceBreakdown` is `[]`, `bestSession` is `null`, and both `bestDistance` and `weakestDistance` are `{ "distance": 0, "percentage": 0 }`. Previous-period metrics and all-history streaks may still be populated.

**Errors:** `400 { "error": "days must be an integer from 1 through 365" }` for invalid `days`; `500 { "error": "Server error" }` for server errors.

---

## Waitlist

### POST /waitlist/join

Add email to waitlist (public).

| Field  | Type   | Required | Description                 |
| ------ | ------ | -------- | --------------------------- |
| email  | string | **yes**  | Valid email address         |
| source | string | no       | `hero` \| `cta` \| `footer` |

**Response 201**

```json
{ "message": "Joined waitlist successfully", "alreadyJoined": false }
```

**Response 200 (already joined)**

```json
{ "message": "Already on waitlist", "alreadyJoined": true }
```

**Errors:** `400` invalid email · `500` server error

---

### GET /waitlist/count

Get total waitlist count (public).

**Response 200**

```json
{ "count": 1234 }
```

**Errors:** `500` server error

---

### GET /waitlist/export

Export full waitlist.

**Auth:** Required + Admin

**Response 200**

```json
{
  "total": 50,
  "emails": "user1@example.com, user2@example.com",
  "entries": [
    { "email": "user1@example.com", "source": "hero", "createdAt": "..." }
  ]
}
```

**Errors:** `401` not authenticated · `403` not admin · `500` server error

---

## Health

### GET /health

Health check endpoint.

**Response 200**

```json
{ "ok": true }
```


## Stats period metadata

`GET /api/stats?days=30` accepts integer days from 1–365, defaults to 30 when omitted, and returns 400 `{ error: string }` for invalid input.

`period: { days, start, end }` uses UTC calendar days, including today, with inclusive start and exclusive end. `comparison.previousPeriod` includes adjacent start/end dates. Existing metrics retain their field names; streaks remain all-history.

The move from a rolling lower bound to calendar days can change make-rate values at release. See [the stats contract](stats-period-contract.md) for examples, tests, and index deployment requirements.
