# Stats period contract

`GET /api/stats` aggregates putting sessions for a selected UTC calendar period and compares it with the immediately preceding period of equal length.

## Request and windows

`days` accepts an integer from 1 through 365. If omitted, it defaults to 30. Invalid, fractional, repeated, zero, negative, or out-of-range values return `400 { "error": "days must be an integer from 1 through 365" }`. The UI offers 7, 30, and 90 days.

The server captures one request time and uses UTC calendar days. The current window includes today and has inclusive `start`, exclusive `end` (`[start, end)`). The previous window has the same duration and ends exactly at the current start. Both queries apply `$gte` and `$lt`. Late US-evening sessions can fall on the next UTC date; the user model has no timezone setting. The end at tomorrow midnight excludes timestamps at or beyond that boundary, but does not exclude a future timestamp later today.

For `days=30` at `2026-08-12T16:00:00.000Z`:

```json
{
  "period": {
    "days": 30,
    "start": "2026-07-14T00:00:00.000Z",
    "end": "2026-08-13T00:00:00.000Z"
  },
  "comparison": {
    "currentPeriod": { "makeRate": 68.2, "sessions": 8 },
    "previousPeriod": {
      "start": "2026-06-14T00:00:00.000Z",
      "end": "2026-07-14T00:00:00.000Z",
      "makeRate": 52.0,
      "sessions": 1
    },
    "changePercentage": 31.2
  }
}
```

## Response semantics

`period` describes `overall`, `distanceBreakdown`, `highlights`, and `comparison.currentPeriod`. `comparison.previousPeriod` includes its own boundaries. Existing metric names are retained. An empty current period returns the same metadata and response structure: totals and session count are zero, average duration and make rate are zero, `distanceBreakdown` is `[]`, `highlights.bestSession` is `null`, and both distance highlights are `{ "distance": 0, "percentage": 0 }`; streaks still describe all history. Comparison rates are rounded period make rates, and change percentage is calculated from those rounded rates. Make rate is weighted (total makes divided by total attempts), rounded to one decimal; it is not an average of session percentages. Relative change is `((currentRate - previousRate) / previousRate) * 100`, rounded to one decimal, or zero when the previous rate is zero. Average session duration is total recorded seconds divided by all current sessions, rounded to whole seconds; missing durations still contribute to the session count.

Streaks (`currentStreak`, `longestStreak`, `lastPracticeDate`) use all sessions and are outside the selected-period contract. Their day bucketing remains implementation-defined legacy behavior; period metadata does not limit streak history.

## Implementation and verification

`src/stats/period.js` validates the parameter and computes pure UTC windows. The stats controller applies the bounds, includes period metadata for populated and empty results, and separately loads all-history sessions for streaks. The session schema defines a `{ user: 1, createdAt: 1 }` index; confirm it is installed in each deployment database.

The synthetic fixture set contains 10 core practices plus two older comparison sessions. Eight core sessions include all six 10/15/20/25/30/35-foot distances; one covers three consecutive distances and one covers only 10 feet. Full practices last 10–15 minutes. Tests freeze time at `2026-08-12T16:00:00.000Z`, exercise 7/30/90-day totals and comparisons, and separately test exact boundaries and user isolation. Pure period tests cover 1/7/30/90/365 days, UTC date transitions, and invalid input. HTTP/controller tests inject identity and use temporary MongoDB; they verify session aggregation, not Clerk authentication. See [fixture review](stats-aggregation-fixtures.md).

The earlier implementation used a rolling lower-bound query. This is historical context; the current contract uses bounded UTC calendar windows. The frontend should use API-provided dates, display the last inclusive day as the day before exclusive `end`, and may retain a fallback label while metadata is unavailable.
