import { test, before, after, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import express from "express";
import request from "supertest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { GameSession } from "../src/models/GameSessionPuttingCourse.js";
import { getGameStats } from "../src/controllers/puttingGameController.js";
const aggregation = JSON.parse(readFileSync(new URL("./fixtures/stats-aggregation.json", import.meta.url)));
const boundaries = JSON.parse(readFileSync(new URL("./fixtures/stats-boundaries.json", import.meta.url)));
const owners = { player: new mongoose.Types.ObjectId(), "other-player": new mongoose.Types.ObjectId() };
const courses = { "practice-course": new mongoose.Types.ObjectId() };

function sessionDocument({ id, userKey, courseKey, expectedMembership, ...session }) {
  return {
    ...session,
    user: owners[userKey],
    course: courses[courseKey],
    createdAt: new Date(session.createdAt),
  };
}

let mongo;
const user = owners.player;
const app = express();
app.get("/api/stats", (req, res, next) => { req.user = { _id: user }; next(); }, getGameStats);
before(async () => {
  mongo = new MongoMemoryServer();
  await mongo.start();
  await mongoose.connect(mongo.getUri());
});
beforeEach((t) => {
  // Mock Date only; MongoDB and HTTP keep their real asynchronous timers.
  t.mock.timers.enable({ apis: ["Date"], now: new Date(aggregation.now) });
});
afterEach(async () => {
  // Run even after a failed assertion so fixtures cannot leak into the next test.
  if (mongoose.connection.readyState === 1) await GameSession.deleteMany({});
});
after(async () => {
  try {
    await mongoose.disconnect();
  } finally {
    // Stop the isolated process and remove its temporary data even if disconnect fails.
    await mongo?.stop({ doCleanup: true, force: true });
  }
});

for (const days of [7, 30, 90]) {
  test(`HTTP aggregates approved ${days}-day practices and previous-period comparisons`, async () => {
    await GameSession.collection.insertMany(aggregation.sessions.map(sessionDocument));
    const { body } = await request(app).get(`/api/stats?days=${days}`).expect(200);
    const { streaks, ...periodStats } = body;
    // Literal reviewed expectations, calculated independently of the controller.
    assert.deepEqual(periodStats, aggregation.expected[days].response);
    // Streak semantics are all-history and outside this period contract.
    assert.ok(streaks);
  });
}

for (const scenario of boundaries.scenarios) {
  test(`HTTP ${scenario.days}-day boundaries include starts, exclude ends and isolate users`, async () => {
    assert.equal(boundaries.now, aggregation.now);
    await GameSession.collection.insertMany(scenario.sessions.map((session) =>
      sessionDocument({ ...boundaries.sessionDefaults, ...session }),
    ));
    const { body } = await request(app).get(`/api/stats?days=${scenario.days}`).expect(200);
    const expected = aggregation.expected[scenario.days].response;
    assert.deepEqual(body.period, expected.period);
    assert.equal(body.overall.sessionCount, scenario.expectedCurrentSessions);
    assert.equal(body.overall.makeRate, 60);
    assert.deepEqual(body.comparison.previousPeriod, {
      start: expected.comparison.previousPeriod.start,
      end: expected.period.start,
      makeRate: 60,
      sessions: scenario.expectedPreviousSessions,
    });
    assert.equal(body.comparison.currentPeriod.sessions, scenario.expectedCurrentSessions);
  });
}

test("empty stats retain metadata and missing days defaults to 30", async () => {
  const { body } = await request(app).get("/api/stats").expect(200);
  const period = aggregation.expected[30].response.period;
  // Pure UTC arithmetic mirrors the contract: the previous window ends at the
  // current start and has equal length.
  const previousStart = new Date(
    new Date(period.start).getTime() - 30 * 86_400_000,
  ).toISOString();
  assert.deepEqual(body, {
    period,
    overall: {
      makeRate: 0,
      totalPuttsMade: 0,
      totalPuttsAttempted: 0,
      sessionCount: 0,
      avgSessionDuration: 0,
    },
    comparison: {
      currentPeriod: { makeRate: 0, sessions: 0 },
      previousPeriod: { start: previousStart, end: period.start, makeRate: 0, sessions: 0 },
      changePercentage: 0,
    },
    distanceBreakdown: [],
    highlights: {
      bestDistance: { distance: 0, percentage: 0 },
      weakestDistance: { distance: 0, percentage: 0 },
      bestSession: null,
    },
    streaks: { currentStreak: 0, longestStreak: 0, lastPracticeDate: null },
  });
});

test("empty current period keeps all-history streaks from older sessions", async () => {
  // Two sessions on consecutive UTC days far outside the 7-day current and
  // previous windows. Midday timestamps keep the legacy local-day bucketing
  // consecutive for every real UTC offset.
  await GameSession.collection.insertMany([
    sessionDocument({
      id: "old-1",
      userKey: "player",
      courseKey: "practice-course",
      gameSlug: "putting-course",
      createdAt: "2026-02-14T12:00:00.000Z",
      durationSeconds: 870,
      totalPutts: 50,
      maxDistanceFt: 35,
      madeByDistance: { "10": { made: 5, attempted: 10 } },
    }),
    sessionDocument({
      id: "old-2",
      userKey: "player",
      courseKey: "practice-course",
      gameSlug: "putting-course",
      createdAt: "2026-02-15T12:00:00.000Z",
      durationSeconds: 870,
      totalPutts: 50,
      maxDistanceFt: 35,
      madeByDistance: { "10": { made: 5, attempted: 10 } },
    }),
  ]);
  const { body } = await request(app).get("/api/stats?days=7").expect(200);
  assert.deepEqual(body.period, aggregation.expected[7].response.period);
  assert.equal(body.overall.sessionCount, 0);
  assert.deepEqual(body.distanceBreakdown, []);
  assert.equal(body.highlights.bestSession, null);
  assert.deepEqual(body.comparison.previousPeriod, {
    start: aggregation.expected[7].response.comparison.previousPeriod.start,
    end: aggregation.expected[7].response.period.start,
    makeRate: 0,
    sessions: 0,
  });
  // Streaks still span all history: longestStreak could only be 2 if the
  // older consecutive sessions were counted. currentStreak staying 1 is the
  // pre-existing legacy loop behavior, outside this period contract.
  assert.deepEqual(body.streaks, {
    currentStreak: 1,
    longestStreak: 2,
    lastPracticeDate: "2026-02-15",
  });
});

test("invalid days return the documented 400 error envelope", async () => {
  for (const value of ["0", "366", "-1", "7abc", "1.5", ""]) {
    const { body } = await request(app).get(`/api/stats?days=${value}`).expect(400);
    assert.deepEqual(body, { error: "days must be an integer from 1 through 365" });
  }
  // Repeated parameters arrive as an array, which is not a valid string value.
  const repeated = await request(app).get("/api/stats?days=7&days=30").expect(400);
  assert.deepEqual(repeated.body, { error: "days must be an integer from 1 through 365" });
});
