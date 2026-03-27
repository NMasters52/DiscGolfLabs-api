# Data Models

## User

| Field              | Type     | Required | Notes                     |
| ------------------ | -------- | -------- | ------------------------- |
| `_id`              | ObjectId | auto     |                           |
| `clerkUserId`      | String   | **yes**  | Unique, indexed           |
| `email`            | String   | no       |                           |
| `name`             | String   | no       |                           |
| `stripeCustomerId` | String   | no       | Created on first checkout |
| `createdAt`        | Date     | auto     |                           |
| `updatedAt`        | Date     | auto     |                           |

---

## Course

| Field           | Type     | Required | Notes              |
| --------------- | -------- | -------- | ------------------ |
| `_id`           | ObjectId | auto     |                    |
| `slug`          | String   | **yes**  | Unique             |
| `title`         | String   | **yes**  |                    |
| `description`   | String   | no       |                    |
| `priceInCents`  | Number   | **yes**  |                    |
| `stripePriceId` | String   | no       | Stripe price ID    |
| `days`          | Array    | no       | Embedded documents |
| `createdAt`     | Date     | auto     |                    |
| `updatedAt`     | Date     | auto     |                    |

### Embedded `days[]`

| Field         | Type   | Required |
| ------------- | ------ | -------- |
| `dayNumber`   | Number | no       |
| `title`       | String | no       |
| `videoUrl`    | String | no       |
| `description` | String | no       |

---

## Enrollment

| Field                   | Type     | Required | Notes                                              |
| ----------------------- | -------- | -------- | -------------------------------------------------- |
| `_id`                   | ObjectId | auto     |                                                    |
| `user`                  | ObjectId | **yes**  | ref: User, indexed                                 |
| `course`                | ObjectId | **yes**  | ref: Course, indexed                               |
| `stripePaymentIntentId` | String   | no       |                                                    |
| `status`                | String   | no       | `active` \| `refunded` (default: `active`)         |
| `purchaseType`          | String   | no       | `lifetime` \| `subscription` (default: `lifetime`) |
| `currentDay`            | Number   | no       | default: 1                                         |
| `createdAt`             | Date     | auto     |                                                    |
| `updatedAt`             | Date     | auto     |                                                    |

**Compound Index:** `{ user: 1, course: 1, createdAt: 1 }`

---

## GameSession

| Field             | Type     | Required | Notes                               |
| ----------------- | -------- | -------- | ----------------------------------- |
| `_id`             | ObjectId | auto     |                                     |
| `user`            | ObjectId | **yes**  | ref: User, indexed                  |
| `gameSlug`        | String   | **yes**  | indexed                             |
| `course`          | ObjectId | no       | ref: Course, indexed                |
| `dayNumber`       | Number   | no       |                                     |
| `durationSeconds` | Number   | no       |                                     |
| `totalPutts`      | Number   | **yes**  |                                     |
| `maxDistanceFt`   | Number   | **yes**  | min: 10, max: 35                    |
| `madeByDistance`  | Map      | no       | `{ distance: { made, attempted } }` |
| `createdAt`       | Date     | auto     |                                     |
| `updatedAt`       | Date     | auto     |                                     |

**Indexes:** `{ user: 1 }`, `{ gameSlug: 1 }`, `{ course: 1 }`, `{ user: 1, course: 1, createdAt: 1 }`

### `madeByDistance` Structure

```js
{
  "10": { made: 5, attempted: 6 },
  "15": { made: 4, attempted: 6 },
  "20": { made: 3, attempted: 6 }
}
```

---

## Waitlist

| Field       | Type     | Required | Notes                                         |
| ----------- | -------- | -------- | --------------------------------------------- |
| `_id`       | ObjectId | auto     |                                               |
| `email`     | String   | **yes**  | Unique, lowercase, trimmed, indexed           |
| `source`    | String   | no       | `hero` \| `cta` \| `footer` (default: `hero`) |
| `createdAt` | Date     | auto     |                                               |
| `updatedAt` | Date     | auto     |                                               |
