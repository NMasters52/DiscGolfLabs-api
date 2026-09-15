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

Get aggregated putting game statistics.

**Auth:** Required

| Query Param | Type   | Description                  |
| ----------- | ------ | ---------------------------- |
| days        | number | Period in days (default: 30) |

**Response 200**

```json
{
  "overall": {
    "makeRate": 72.5,
    "totalPuttsMade": 145,
    "totalPuttsAttempted": 200,
    "sessionCount": 5,
    "avgSessionDuration": 180
  },
  "comparison": {
    "currentPeriod": { "makeRate": 72.5, "sessions": 5 },
    "previousPeriod": { "makeRate": 65.0, "sessions": 4 },
    "changePercentage": 11.5
  },
  "distanceBreakdown": [
    { "distance": 10, "made": 30, "attempted": 35, "percentage": 85.7 },
    { "distance": 15, "made": 25, "attempted": 35, "percentage": 71.4 }
  ],
  "highlights": {
    "bestDistance": { "distance": 10, "percentage": 85.7 },
    "weakestDistance": { "distance": 20, "percentage": 60.0 },
    "bestSession": { "date": "2025-01-15", "makeRate": 85.0, "maxDistance": 25 }
  },
  "streaks": {
    "currentStreak": 3,
    "longestStreak": 7,
    "lastPracticeDate": "2025-01-15"
  }
}
```

**Errors:** `500` server error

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
