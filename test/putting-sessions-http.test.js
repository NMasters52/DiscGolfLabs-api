import { test, before, after, afterEach } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import request from "supertest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { Course } from "../src/models/Course.js";
import { GameSession } from "../src/models/GameSessionPuttingCourse.js";
import {
  createGameSession,
  getGameSessions,
  getGameStats,
} from "../src/controllers/puttingGameController.js";
import coursesRouter from "../src/routes/courses.js";

const GAME_SLUG = "putting-ladder-v1";
const playerId = new mongoose.Types.ObjectId();
const otherPlayerId = new mongoose.Types.ObjectId();
const phantomCourseId = new mongoose.Types.ObjectId();

let currentUserId = playerId;
let seededCourse;
let mongo;

const app = express();
app.use(express.json());
app.use("/api", coursesRouter);
app.use((req, _res, next) => {
  req.user = { _id: currentUserId };
  next();
});
app.post("/api/games/:gameSlug/session", createGameSession);
app.get("/api/games/:gameSlug/sessions", getGameSessions);
app.get("/api/stats", getGameStats);

const basePayload = {
  durationSeconds: 95,
  totalPutts: 30,
  maxDistanceFt: 35,
  madeByDistance: {
    10: { made: 5, attempted: 5 },
    15: { made: 5, attempted: 5 },
    20: { made: 4, attempted: 5 },
    25: { made: 4, attempted: 5 },
    30: { made: 3, attempted: 5 },
    35: { made: 3, attempted: 5 },
  },
};

before(async () => {
  mongo = new MongoMemoryServer();
  await mongo.start();
  await mongoose.connect(mongo.getUri());
  seededCourse = await Course.create({
    slug: "putting-course",
    title: "Putting",
    description: "5-day putting course",
    priceInCents: 6000,
    days: [
      {
        dayNumber: 1,
        title: "Day 1",
        description: "Intro",
        gameSlug: GAME_SLUG,
      },
      {
        dayNumber: 2,
        title: "Day 2",
        description: "Alignment",
        gameSlug: GAME_SLUG,
      },
    ],
  });
});

afterEach(async () => {
  currentUserId = playerId;
  if (mongoose.connection.readyState === 1) {
    await GameSession.deleteMany({});
  }
});

after(async () => {
  try {
    await mongoose.disconnect();
  } finally {
    await mongo?.stop({ doCleanup: true, force: true });
  }
});

test("GET /api/courses/:slug includes gameSlug on each day", async () => {
  const res = await request(app).get("/api/courses/putting-course").expect(200);
  assert.deepEqual(
    res.body.days.map((day) => ({
      dayNumber: day.dayNumber,
      gameSlug: day.gameSlug,
    })),
    [
      { dayNumber: 1, gameSlug: GAME_SLUG },
      { dayNumber: 2, gameSlug: GAME_SLUG },
    ],
  );
});

test("POST creates a standalone session without courseId or dayNumber", async () => {
  const created = await request(app)
    .post(`/api/games/${GAME_SLUG}/session`)
    .send(basePayload)
    .expect(201);

  assert.ok(created.body.id);

  const stored = await GameSession.findById(created.body.id).lean();
  assert.equal(stored.course, undefined);
  assert.equal(stored.dayNumber, undefined);
  assert.equal(stored.gameSlug, GAME_SLUG);
  assert.equal(stored.totalPutts, 30);

  const listed = await request(app)
    .get(`/api/games/${GAME_SLUG}/sessions`)
    .expect(200);

  assert.equal(listed.body.length, 1);
  assert.equal(listed.body[0].courseId, null);
  assert.equal(listed.body[0].dayNumber, null);
  assert.deepEqual(listed.body[0].overall, {
    made: 24,
    attempted: 30,
    percentage: 80,
  });
});

test("POST enforces paired courseId and dayNumber and verifies course and day exist", async () => {
  // Half-paired payloads are rejected in both directions.
  await request(app)
    .post(`/api/games/${GAME_SLUG}/session`)
    .send({ ...basePayload, dayNumber: 1 })
    .expect(400)
    .expect({ error: "courseId and dayNumber must be provided together" });

  await request(app)
    .post(`/api/games/${GAME_SLUG}/session`)
    .send({ ...basePayload, courseId: String(seededCourse._id) })
    .expect(400)
    .expect({ error: "courseId and dayNumber must be provided together" });

  // Malformed or unknown courseId is rejected.
  await request(app)
    .post(`/api/games/${GAME_SLUG}/session`)
    .send({ ...basePayload, courseId: "not-an-object-id", dayNumber: 1 })
    .expect(400)
    .expect({ error: "Invalid courseId" });

  await request(app)
    .post(`/api/games/${GAME_SLUG}/session`)
    .send({ ...basePayload, courseId: String(phantomCourseId), dayNumber: 1 })
    .expect(400)
    .expect({ error: "Course not found" });

  // Invalid or out-of-range dayNumber for the course is rejected.
  await request(app)
    .post(`/api/games/${GAME_SLUG}/session`)
    .send({ ...basePayload, courseId: String(seededCourse._id), dayNumber: 0 })
    .expect(400)
    .expect({ error: "Invalid dayNumber" });

  await request(app)
    .post(`/api/games/${GAME_SLUG}/session`)
    .send({ ...basePayload, courseId: String(seededCourse._id), dayNumber: 99 })
    .expect(400)
    .expect({ error: "Invalid dayNumber for course" });
});

test("POST rejects invalid madeByDistance keys and values", async () => {
  for (const madeByDistance of [
    {},
    { banana: { made: 1, attempted: 1 } },
    { "5": { made: 1, attempted: 1 } },
    { "40": { made: 1, attempted: 1 } },
    { "10.5": { made: 1, attempted: 1 } },
    { "10": { made: 1.5, attempted: 5 } },
  ]) {
    await request(app)
      .post(`/api/games/${GAME_SLUG}/session`)
      .send({ ...basePayload, madeByDistance })
      .expect(400)
      .expect({ error: "Invalid madeByDistance structure" });
  }
});

test("GET sessions mixes course and standalone rounds by default and filters when courseId is given", async () => {
  await request(app)
    .post(`/api/games/${GAME_SLUG}/session`)
    .send({ ...basePayload, courseId: String(seededCourse._id), dayNumber: 2 })
    .expect(201);

  await request(app)
    .post(`/api/games/${GAME_SLUG}/session`)
    .send(basePayload)
    .expect(201);

  currentUserId = otherPlayerId;
  await request(app)
    .post(`/api/games/${GAME_SLUG}/session`)
    .send(basePayload)
    .expect(201);

  currentUserId = playerId;

  const all = await request(app)
    .get(`/api/games/${GAME_SLUG}/sessions`)
    .expect(200);
  assert.equal(all.body.length, 2);
  assert.equal(all.body[0].courseId, String(seededCourse._id));
  assert.equal(all.body[0].dayNumber, 2);
  assert.equal(all.body[1].courseId, null);
  assert.equal(all.body[1].dayNumber, null);

  const courseOnly = await request(app)
    .get(`/api/games/${GAME_SLUG}/sessions?courseId=${seededCourse._id}`)
    .expect(200);
  assert.equal(courseOnly.body.length, 1);
  assert.equal(courseOnly.body[0].courseId, String(seededCourse._id));
  assert.equal(courseOnly.body[0].dayNumber, 2);

  await request(app)
    .get(`/api/games/${GAME_SLUG}/sessions?courseId=bad-id`)
    .expect(400)
    .expect({ error: "Invalid courseId" });
});

test("GET /api/stats mixes standalone and course sessions together", async () => {
  await request(app)
    .post(`/api/games/${GAME_SLUG}/session`)
    .send({
      durationSeconds: 60,
      totalPutts: 10,
      maxDistanceFt: 15,
      courseId: String(seededCourse._id),
      dayNumber: 1,
      madeByDistance: {
        10: { made: 5, attempted: 5 },
        15: { made: 5, attempted: 5 },
      },
    })
    .expect(201);

  await request(app)
    .post(`/api/games/${GAME_SLUG}/session`)
    .send({
      durationSeconds: 120,
      totalPutts: 10,
      maxDistanceFt: 15,
      madeByDistance: {
        10: { made: 3, attempted: 5 },
        15: { made: 3, attempted: 5 },
      },
    })
    .expect(201);

  const { body } = await request(app).get("/api/stats?days=30").expect(200);
  assert.equal(body.overall.sessionCount, 2);
  assert.equal(body.overall.totalPuttsMade, 16);
  assert.equal(body.overall.totalPuttsAttempted, 20);
  assert.equal(body.overall.makeRate, 80);
});
