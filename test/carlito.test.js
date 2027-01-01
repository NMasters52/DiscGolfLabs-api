import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

import {
  CARLITO_EMAIL,
  CARLITO_FIRST_NAME,
  CARLITO_GAME_SLUG,
  CARLITO_PUBLIC_METADATA,
  CarlitoError,
  classifyClerkMatches,
  parseDayArg,
  validateDay,
  createCarlitoTools,
} from "../scripts/carlito.mjs";
import { User } from "../src/models/User.js";
import { Enrollment } from "../src/models/Enrollment.js";
import { Course } from "../src/models/Course.js";
import { GameSession } from "../src/models/GameSessionPuttingCourse.js";

/* ---------- pure argument/safety helpers ---------- */

test("parseDayArg accepts only clean positive integers", () => {
  assert.equal(parseDayArg("1"), 1);
  assert.equal(parseDayArg("5"), 5);
  assert.equal(parseDayArg("0"), 0, "0 parses; validateDay rejects the range");
  for (const bad of ["", "-1", "1.5", "7abc", " 7", "7 ", "NaN", "+3", null, undefined, 7]) {
    assert.equal(parseDayArg(bad), null, `expected null for ${JSON.stringify(bad)}`);
  }
});

test("validateDay enforces 1..totalDays integer range", () => {
  assert.equal(validateDay(1, 5).ok, true);
  assert.equal(validateDay(5, 5).ok, true);
  for (const day of [0, -1, 6, 2.5, NaN, "3", null]) {
    assert.equal(validateDay(day, 5).ok, false, `expected invalid for ${day}`);
  }
  assert.match(validateDay(6, 5).error, /between 1 and 5/);
});

test("classifyClerkMatches demands exactly one email match WITH the marker", () => {
  const marked = (overrides = {}) => ({
    id: "user_marked",
    emailAddresses: [{ emailAddress: CARLITO_EMAIL }],
    publicMetadata: { ...CARLITO_PUBLIC_METADATA },
    ...overrides,
  });

  assert.equal(classifyClerkMatches([marked()]).ok, true);

  assert.equal(classifyClerkMatches([]).ok, false);
  assert.equal(classifyClerkMatches([]).reason, "not_found");

  // Real user with same email but no marker → refuse
  const unmarked = {
    id: "user_other",
    emailAddresses: [{ emailAddress: CARLITO_EMAIL }],
    publicMetadata: {},
  };
  assert.equal(classifyClerkMatches([unmarked]).ok, false);
  assert.equal(classifyClerkMatches([unmarked]).reason, "email_without_marker");
  assert.equal(classifyClerkMatches([marked(), unmarked]).ok, true);

  // Two marked users → refuse, never guess
  assert.equal(classifyClerkMatches([marked(), marked()]).ok, false);
  assert.equal(classifyClerkMatches([marked(), marked()]).reason, "ambiguous");

  // Unrelated users are ignored entirely
  const unrelated = {
    id: "user_someone_else",
    emailAddresses: [{ emailAddress: "someone@example.com" }],
    publicMetadata: {},
  };
  assert.equal(classifyClerkMatches([unrelated, marked()]).ok, true);
  assert.equal(classifyClerkMatches([unrelated]).ok, false);
});

/* ---------- tool behavior against in-memory Clerk + Mongo ---------- */

/** In-memory Clerk client; createUser mirrors the real dev-instance behavior. */
function makeFakeClerk() {
  const users = [];
  return {
    users: {
      async getUserList({ emailAddress }) {
        return users.filter((u) =>
          u.emailAddresses.some((e) => emailAddress.includes(e.emailAddress)),
        );
      },
      async createUser(params) {
        const emails = Array.isArray(params.emailAddress)
          ? params.emailAddress
          : [params.emailAddress];
        users.push({
          id: `user_fake_${users.length + 1}`,
          firstName: params.firstName ?? null,
          emailAddresses: emails.map((emailAddress) => ({ emailAddress })),
          publicMetadata: params.publicMetadata ?? {},
        });
        return users[users.length - 1];
      },
    },
    _users: users,
  };
}

const COURSE = {
  slug: "putting-course",
  title: "Putting",
  priceInCents: 6000,
  days: Array.from({ length: 5 }, (_, i) => ({
    dayNumber: i + 1,
    title: `Day ${i + 1}`,
  })),
};

let mongo;
let clerk;
let tools;

beforeEach(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Course.create(COURSE);
  clerk = makeFakeClerk();
  tools = createCarlitoTools({
    clerk,
    User,
    Enrollment,
    Course,
    GameSession,
    secretKey: "sk_test_fake",
  });
});

afterEach(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

function makeToolsWithSecret(secretKey) {
  return createCarlitoTools({ clerk, User, Enrollment, Course, secretKey });
}

async function carlitoEnrollment() {
  const user = await User.findOne({ email: CARLITO_EMAIL });
  return Enrollment.findOne({ user: user._id }).lean();
}

test("setup refuses non-test Clerk secret keys", async () => {
  await assert.rejects(
    () => makeToolsWithSecret("sk_live_realkey").setup(),
    (err) => err instanceof CarlitoError && err.reason === "bad_secret_key",
  );
  await assert.rejects(
    () => makeToolsWithSecret(undefined).setup(),
    (err) => err.reason === "bad_secret_key",
  );
  // Nothing was created anywhere
  assert.equal(clerk._users.length, 0);
  assert.equal(await User.countDocuments(), 0);
});

test("setup creates the dedicated account once and is idempotent", async () => {
  await tools.setup();
  assert.equal(clerk._users.length, 1);
  const u = clerk._users[0];
  assert.equal(u.emailAddresses[0].emailAddress, CARLITO_EMAIL);
  assert.equal(u.firstName, CARLITO_FIRST_NAME);
  assert.deepEqual(u.publicMetadata, CARLITO_PUBLIC_METADATA);

  let enrollment = await carlitoEnrollment();
  assert.equal(enrollment.status, "active");
  assert.equal(enrollment.currentDay, 1);
  assert.equal(enrollment.stripePaymentIntentId, "carlito-test-simulated-purchase");

  const again = await tools.setup();
  assert.equal(clerk._users.length, 1, "no duplicate Clerk user");
  assert.equal(again.clerkUser.id, u.id);
  enrollment = await carlitoEnrollment();
  assert.equal(enrollment.status, "active");
  // Idempotent setup must not clobber progress mid-reproduction
  assert.equal(enrollment.currentDay, 1);
});

test("setup reuses a pre-existing marked account and repairs its enrollment", async () => {
  clerk._users.push({
    id: "user_preexisting",
    firstName: CARLITO_FIRST_NAME,
    emailAddresses: [{ emailAddress: CARLITO_EMAIL }],
    publicMetadata: { ...CARLITO_PUBLIC_METADATA },
  });
  await User.create({ clerkUserId: "user_preexisting", email: CARLITO_EMAIL });
  await tools.setup();
  assert.equal(clerk._users.length, 1, "no second Clerk user created");
  const enrollment = await carlitoEnrollment();
  assert.equal(enrollment.status, "active");
});

test("mutations refuse an email match that lacks the test marker", async () => {
  clerk._users.push({
    id: "user_nomarker",
    firstName: "Someone",
    emailAddresses: [{ emailAddress: CARLITO_EMAIL }],
    publicMetadata: {},
  });
  const nomarkerMongo = await User.create({
    clerkUserId: "user_nomarker",
    email: CARLITO_EMAIL,
  });
  const realEnrollment = await Enrollment.create({
    user: nomarkerMongo._id,
    course: (await Course.findOne({ slug: COURSE.slug }))._id,
    status: "active",
    currentDay: 4,
  });

  for (const op of [
    () => tools.setDay(2),
    () => tools.markCompleted(),
    () => tools.setUnpaid(),
    () => tools.reset(),
    () => tools.status(),
  ]) {
    await assert.rejects(op, (err) => err.reason === "email_without_marker");
  }
  // The unmarked account's enrollment was never touched
  const after = await Enrollment.findById(realEnrollment._id).lean();
  assert.equal(after.currentDay, 4);
  assert.equal(after.status, "active");
});

test("mutations refuse when two accounts share the Carlito email", async () => {
  for (const id of ["user_dup1", "user_dup2"]) {
    clerk._users.push({
      id,
      emailAddresses: [{ emailAddress: CARLITO_EMAIL }],
      publicMetadata: { ...CARLITO_PUBLIC_METADATA },
    });
  }
  await assert.rejects(() => tools.reset(), (err) => err.reason === "ambiguous");
});

test("day/completed/unpaid/reset drive enrollment state as documented", async () => {
  await tools.setup();

  assert.deepEqual(await tools.setDay("3"), { currentDay: 3, totalDays: 5 });
  assert.equal((await carlitoEnrollment()).currentDay, 3);

  const done = await tools.markCompleted();
  assert.deepEqual(done, { currentDay: 6, totalDays: 5, complete: true });
  assert.equal((await carlitoEnrollment()).currentDay, 6);

  assert.deepEqual(await tools.setUnpaid(), {
    enrollmentStatus: "refunded",
    alreadyUnpaid: false,
  });
  const refunded = await carlitoEnrollment();
  assert.equal(refunded.status, "refunded");
  assert.equal(refunded.currentDay, 6, "progress preserved through unpaid");

  const reset = await tools.reset();
  assert.deepEqual(reset, { enrollmentStatus: "active", currentDay: 1 });
  const afterReset = await carlitoEnrollment();
  assert.equal(afterReset.status, "active");
  assert.equal(afterReset.currentDay, 1);
});

test("setDay validates before any mutation and setup is required for progress", async () => {
  await tools.setup();
  // Invalid days fail before reading/mutating enrollment
  for (const bad of ["0", "6", "abc", "2.5"]) {
    await assert.rejects(() => tools.setDay(bad), (err) => err.reason === "invalid_day");
  }
  assert.equal((await carlitoEnrollment()).currentDay, 1);

  // Progress requires an active enrollment
  await tools.setUnpaid();
  await assert.rejects(() => tools.setDay(2), (err) => err.reason === "not_enrolled");
  await assert.rejects(() => tools.markCompleted(), (err) => err.reason === "not_enrolled");

  // reset without an enrollment document
  await Enrollment.deleteMany({});
  await assert.rejects(() => tools.reset(), (err) => err.reason === "no_enrollment");
});

test("reset only touches enrollment — user and other users' data untouched", async () => {
  await tools.setup();
  const otherMongo = await User.create({ clerkUserId: "user_someone_else", email: "someone@example.com" });
  const otherEnrollment = await Enrollment.create({
    user: otherMongo._id,
    course: (await Course.findOne({ slug: COURSE.slug }))._id,
    status: "active",
    currentDay: 5,
  });

  await tools.setDay(3);
  await tools.reset();

  const carlito = await User.findOne({ email: CARLITO_EMAIL }).lean();
  assert.equal(carlito.email, CARLITO_EMAIL, "Carlito user preserved");
  const other = await Enrollment.findById(otherEnrollment._id).lean();
  assert.equal(other.currentDay, 5, "another user's progress untouched");
  assert.equal(other.status, "active");
});

test("seedStats upserts repeatable c1-step-back-v1 sessions for Carlito only", async () => {
  await tools.setup();
  const otherUser = await User.create({
    clerkUserId: "user_other_stats",
    email: "other@example.com",
  });
  await GameSession.create({
    user: otherUser._id,
    gameSlug: CARLITO_GAME_SLUG,
    totalPutts: 30,
    maxDistanceFt: 35,
    madeByDistance: { 10: { made: 5, attempted: 5 } },
  });

  const first = await tools.seedStats();
  assert.equal(first.sessions, 12);
  assert.equal(first.totalAttempts, 720);

  // Re-running is idempotent (same fixed _ids updated in place, no duplicates).
  await tools.seedStats();

  const carlito = await User.findOne({ email: CARLITO_EMAIL }).lean();
  const carlitoSessions = await GameSession.find({ user: carlito._id }).lean();
  assert.equal(carlitoSessions.length, 12);
  assert.ok(
    carlitoSessions.every((s) => s.gameSlug === CARLITO_GAME_SLUG),
    `all seeded Carlito sessions must use gameSlug "${CARLITO_GAME_SLUG}" so /api/games/${CARLITO_GAME_SLUG}/sessions returns them`,
  );

  // No seeded session sits in the future, and two sessions share a UTC day
  // (30 min apart around 12:00 UTC) to exercise same-day streak deduplication.
  const nowMs = Date.now();
  const utcDays = new Set(
    carlitoSessions.map((s) => new Date(s.createdAt).toISOString().slice(0, 10)),
  );
  assert.ok(
    carlitoSessions.every((s) => new Date(s.createdAt).getTime() <= nowMs),
    "seeded Carlito sessions must not be in the future",
  );
  assert.equal(
    utcDays.size,
    11,
    "12 sessions across 11 distinct days so same-day deduplication is exercised",
  );

  // Other user's session is untouched.
  const otherSessions = await GameSession.find({ user: otherUser._id }).lean();
  assert.equal(otherSessions.length, 1);
});
