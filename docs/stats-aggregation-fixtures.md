# Stats aggregation fixture review

Approved fixture data, now exercised by HTTP/controller/Mongo integration tests. Tests use only isolated temporary MongoDB. Production code and the application database are unchanged.

Freeze the request clock at `2026-08-12T16:00:00.000Z`. All windows use UTC and include their start but exclude their end. The shared current end is `2026-08-13T00:00:00.000Z`.

`test/fixtures/stats-aggregation.json` contains the records, literal memberships, arithmetic totals, and expected response fields. Symbolic user/course keys are placeholders for temporary test ObjectIds. Strip `id`, `userKey`, and `courseKey` when constructing Mongo records. Keep the IDs in test-side lookup data.

## Coverage and real-data reference

A read-only inspection found 22 stored sessions, all with 10/15/20/25/30/35-foot entries. Current game rules finish at 35 feet. Full fixture practices include all six distances: 10, 15, 20, 25, 30, and 35 feet. Five-putt rounds advance with at least three makes; repeated distances have 10 or 15 attempts and totals compatible with failed rounds followed by a passing round. Completion is not a stored flag. The shorter records are synthetic aggregation cases, not sessions submitted by the current completion-only UI. Values are synthetic; no user identifiers or records were copied.

Eight of ten core sessions cover all six distances. S7 has three consecutive distances, 10/15/20 feet. S5 is the only single-distance aggregation record, at 10 feet. Both older comparison sessions cover all six distances, giving 10 of 12 records full practice coverage. By current window the coverage is 4/5 for 7 days, 6/8 for 30 days, and 8/10 for 90 days.

## Sessions

Each distance entry is makes/attempts. `totalPutts` equals attempts across distances. Every core session has an explicit duration. Full practices take 10–15 minutes, based on normal practice rather than rapid-click development runs. S7 takes 5 minutes for three distances; the single-distance S5 takes 90 seconds. Period averages include these shorter sessions, so they can fall below 10 minutes.

| ID | UTC date and time | 10 ft | 15 ft | 20 ft | 25 ft | 30 ft | 35 ft | Seconds |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| S1 | 2026-08-12T10:00:00.000Z | 5/5 | 4/5 | 4/5 | 3/5 | 5/10 | 3/5 | 600 |
| S2 | 2026-08-11T11:00:00.000Z | 5/5 | 4/5 | 5/10 | 3/5 | 6/10 | 5/10 | 900 |
| S3 | 2026-08-09T12:00:00.000Z | 5/5 | 5/5 | 4/5 | 4/5 | 4/5 | 4/5 | 720 |
| S4 | 2026-08-07T13:00:00.000Z | 4/5 | 3/5 | 5/10 | 5/10 | 3/5 | 5/10 | 840 |
| S5 | 2026-08-06T14:00:00.000Z | 1/5 |  |  |  |  |  | 90 |
| S6 | 2026-08-03T10:00:00.000Z | 4/5 | 4/5 | 3/5 | 5/10 | 5/10 | 3/5 | 780 |
| S7 | 2026-07-30T11:00:00.000Z | 5/5 | 4/5 | 2/5 |  |  |  | 300 |
| S8 | 2026-07-14T12:00:00.000Z | 5/5 | 5/5 | 5/5 | 5/5 | 4/5 | 4/5 | 660 |
| S9 | 2026-07-01T13:00:00.000Z | 4/5 | 5/10 | 3/5 | 6/15 | 5/10 | 3/5 | 900 |
| S10 | 2026-05-15T14:00:00.000Z | 3/5 | 5/10 | 5/10 | 3/5 | 5/10 | 3/5 | 810 |
| P1 | 2026-05-01T11:00:00.000Z | 4/5 | 3/5 | 5/10 | 3/5 | 5/10 | 3/5 | 750 |
| P2 | 2026-02-14T12:00:00.000Z | 3/5 | 5/10 | 6/15 | 3/5 | 5/10 | 3/5 | 870 |

S1 through S5 are the five recent sessions. S6 through S8 bring the 30-day count to eight. S9 and S10 bring the 90-day count to ten. P1 and P2 are older comparison sessions, outside all three current windows.

## Window memberships and totals

| Days | Current start | Previous start | Current IDs | Previous IDs |
| --- | --- | --- | --- | --- |
| 7 | 2026-08-06 | 2026-07-30 | S1, S2, S3, S4, S5 | S6, S7 |
| 30 | 2026-07-14 | 2026-06-14 | S1, S2, S3, S4, S5, S6, S7, S8 | S9 |
| 90 | 2026-05-15 | 2026-02-14 | S1, S2, S3, S4, S5, S6, S7, S8, S9, S10 | P1, P2 |

Previous end equals current start. S6 and S7 count in both previous 7 and current 30/90. S9 counts in both previous 30 and current 90. S8 is too old for previous 7; S10 is too old for previous 30. Adding comparison records inside current 90 would break the agreed ten-session count, so previous 30 deliberately uses S9 alone.

| Days | Makes/attempts | Weighted rate | Duration sum / count | Average seconds | Previous makes/attempts | Previous rate | Relative change |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 7 | 104/160 | 65.0% | 3150 / 5 | 630 | 35/55 | 63.6% | 2.2% |
| 30 | 167/245 | 68.2% | 4890 / 8 | 611 | 26/50 | 52.0% | 31.2% |
| 90 | 217/340 | 63.8% | 6600 / 10 | 660 | 48/90 | 53.3% | 19.7% |

Make rate divides total makes by total attempts, then rounds to one decimal. It does not average session percentages. Comparison uses the rounded period rates, matching the existing contract. Average duration rounds total seconds divided by session count to the nearest whole second.

## Distances and highlights

| Days | Distance | Makes/attempts | Rate |
| --- | --- | --- | --- |
| 7 | 10 ft | 20/25 | 80.0% |
| 7 | 15 ft | 16/20 | 80.0% |
| 7 | 20 ft | 18/30 | 60.0% |
| 7 | 25 ft | 15/25 | 60.0% |
| 7 | 30 ft | 18/30 | 60.0% |
| 7 | 35 ft | 17/30 | 56.7% |
| 30 | 10 ft | 34/40 | 85.0% |
| 30 | 15 ft | 29/35 | 82.9% |
| 30 | 20 ft | 28/45 | 62.2% |
| 30 | 25 ft | 25/40 | 62.5% |
| 30 | 30 ft | 27/45 | 60.0% |
| 30 | 35 ft | 24/40 | 60.0% |
| 90 | 10 ft | 41/50 | 82.0% |
| 90 | 15 ft | 39/55 | 70.9% |
| 90 | 20 ft | 36/60 | 60.0% |
| 90 | 25 ft | 34/60 | 56.7% |
| 90 | 30 ft | 37/65 | 56.9% |
| 90 | 35 ft | 30/50 | 60.0% |

Highlights are calculated in the JSON expectations for each window. There are no winning session or distance ties.
For 7 days, best distance is 10 ft, weakest is 35 ft, and best session is 2026-08-09 at 86.7%, reaching 35 ft.
For 30 days, best distance is 10 ft, weakest is 30 ft, and best session is 2026-07-14 at 93.3%, reaching 35 ft.
For 90 days, best distance is 10 ft, weakest is 25 ft, and best session is 2026-07-14 at 93.3%, reaching 35 ft.

## Separate boundary scenarios

`test/fixtures/stats-boundaries.json` has one independent scenario for each of 7, 30, and 90 days. Each has records one millisecond before previous start, at previous start, one millisecond before current start, at current start, one millisecond before current end, at current end, after current end, and another user at current start. Each scenario expects two current and two previous sessions. Never append these records to the aggregation dataset.

Error cases, missing optional fields, and all-history streak expectations remain separate. No corrupt-record policy is proposed.

## Integration verification

`test/stats-http.test.js` freezes Date at the fixture clock and asserts every period-governed response field against the reviewed JSON for GET /api/stats?days=7, 30, and 90. Separate boundary tests cover each period. Streak calculations remain outside these expectations. The test Express app injects identity, so this does not cover production authentication.

Run `npm test` from DiscGolfLabs-api. All 10 tests passed. Run `python review-map/verification/check-stats-cleanup.py` from the parent workspace to verify cleanup after assertion failure, setup failure, and disconnect rejection. All three probes passed, including stopped MongoDB processes and removed temporary database directories.
