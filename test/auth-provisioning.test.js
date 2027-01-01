import { test, before, after, afterEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import express from "express";
import request from "supertest";
import mongoose from "mongoose";
import Stripe from "stripe";
import { verifyToken as clerkVerifyToken } from "@clerk/clerk-sdk-node";
import { MongoMemoryServer } from "mongodb-memory-server";

import { User } from "../src/models/User.js";
import { Course } from "../src/models/Course.js";
import { GameSession } from "../src/models/GameSessionPuttingCourse.js";
import { Enrollment } from "../src/models/Enrollment.js";
import { Waitlist } from "../src/models/Waitlist.js";
import {
  createUserProvisioner,
  extractClerkProfile,
  extractVerifiedPrimaryEmail,
} from "../src/services/userProvisioning.js";
import { createRequireAuth } from "../src/middleware/requireAuth.js";
import { createRequireAdmin } from "../src/middleware/requireAdmin.js";
import { errorHandler } from "../src/middleware/errorHandler.js";
import { createPuttingGameRouter } from "../src/routes/puttingGame.js";
import { createEnrollmentRouter } from "../src/routes/enrollment.js";
import { createMeRouter } from "../src/routes/me.js";
import { createWaitlistRouter } from "../src/routes/waitlist.js";
import webhookRoutes from "../src/routes/webhook.js";

const GAME_SLUG = "c1-step-back-v1";
let mongo;
let course;

function makeClerkUser(id, overrides = {}) {
  return {
    id,
    firstName: "Nick",
    lastName: "Masters",
    primaryEmailAddressId: "em_primary",
    emailAddresses: [
      {
        id: "em_secondary",
        emailAddress: "secondary@example.com",
        verification: { status: "verified" },
      },
      {
        id: "em_primary",
        emailAddress: "nick@example.com",
        verification: { status: "verified" },
      },
    ],
    ...overrides,
  };
}

function makeFakeJwt({ kid = "kid_test", sub = "user_jwt_test" } = {}) {
  const b64u = (obj) => Buffer.from(JSON.stringify(obj)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const header = b64u({ alg: "RS256", typ: "JWT", kid });
  const payload = b64u({ sub, iat: now - 60, nbf: now - 60, exp: now + 3600 });
  const signature = Buffer.from("fake-signature").toString("base64url");
  return `${header}.${payload}.${signature}`;
}

function buildTestApp({
  verifyToken,
  ensureUser,
  getSecretKey = () => "sk_test_fake",
  getClerkUser = async () => {
    throw new Error("Unexpected unstubbed getClerkUser call in test");
  },
  getAdminEmails = () => [],
} = {}) {
  const requireAuth = createRequireAuth({
    ...(verifyToken !== undefined ? { verifyToken } : {}),
    ensureUser,
    getSecretKey,
  });
  const requireAdmin = createRequireAdmin({
    getClerkUser,
    getAdminEmails,
  });

  const app = express();

  // Mount Stripe webhook before express.json(), matching src/server.js.
  app.use("/api/webhooks/stripe", webhookRoutes);

  app.use(express.json());

  app.use("/api", createMeRouter({ requireAuth, getClerkUser }));
  app.use("/api", createEnrollmentRouter({ requireAuth }));
  app.use("/api", createPuttingGameRouter({ requireAuth }));
  app.use("/api", createWaitlistRouter({ requireAuth, requireAdmin }));

  app.use(errorHandler);
  return app;
}

before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await User.init();
  course = await Course.create({
    slug: "putting-course",
    title: "Putting",
    priceInCents: 6000,
    days: [{ dayNumber: 1, title: "Day 1", gameSlug: GAME_SLUG }],
  });
});

after(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

afterEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    GameSession.deleteMany({}),
    Enrollment.deleteMany({}),
    Waitlist.deleteMany({}),
  ]);
});

test("extractClerkProfile prefers verified primaryEmailAddressId and drops unverified emails", () => {
  const verifiedPrimary = extractClerkProfile(makeClerkUser("user_1"));
  assert.deepEqual(verifiedPrimary, {
    email: "nick@example.com",
    name: "Nick Masters",
  });

  const unverified = extractClerkProfile(
    makeClerkUser("user_2", {
      primaryEmailAddressId: "em_unverified",
      emailAddresses: [
        {
          id: "em_unverified",
          emailAddress: "admin@example.com",
          verification: { status: "unverified" },
        },
      ],
    }),
  );
  assert.equal(unverified.email, null);

  const missingFields = extractClerkProfile({
    id: "user_3",
    emailAddresses: [],
  });
  assert.deepEqual(missingFields, { email: null, name: null });

  // extractClerkProfile still falls back to verified addresses[0] when primaryEmailAddressId is missing/dangling.
  const fallbackMissingPrimary = extractClerkProfile(
    makeClerkUser("user_4", {
      primaryEmailAddressId: undefined,
      emailAddresses: [
        {
          id: "em_fallback",
          emailAddress: "fallback@example.com",
          verification: { status: "verified" },
        },
      ],
    }),
  );
  assert.equal(fallbackMissingPrimary.email, "fallback@example.com");

  // extractVerifiedPrimaryEmail strictly requires a non-empty primaryEmailAddressId matching a verified address.
  assert.equal(
    extractVerifiedPrimaryEmail(makeClerkUser("user_5")),
    "nick@example.com",
  );
  assert.equal(
    extractVerifiedPrimaryEmail(
      makeClerkUser("user_6", { primaryEmailAddressId: undefined }),
    ),
    null,
  );
  assert.equal(
    extractVerifiedPrimaryEmail(
      makeClerkUser("user_7", { primaryEmailAddressId: "em_deleted" }),
    ),
    null,
  );
  assert.equal(
    extractVerifiedPrimaryEmail(
      makeClerkUser("user_8", {
        primaryEmailAddressId: "em_unverified",
        emailAddresses: [
          {
            id: "em_unverified",
            emailAddress: "admin@example.com",
            verification: { status: "unverified" },
          },
        ],
      }),
    ),
    null,
  );
});

test("first authenticated visit lazily provisions Mongo user and serves sessions, stats, and enrollment", async () => {
  let clerkCalls = 0;
  const ensureUser = createUserProvisioner({
    UserModel: User,
    getClerkUser: async (id) => {
      clerkCalls += 1;
      return makeClerkUser(id);
    },
  });
  const app = buildTestApp({
    verifyToken: async () => ({ sub: "user_first_visit" }),
    ensureUser,
  });

  const sessionsRes = await request(app)
    .get(`/api/games/${GAME_SLUG}/sessions`)
    .set("Authorization", "Bearer valid-token");
  assert.equal(sessionsRes.status, 200);
  assert.deepEqual(sessionsRes.body, []);

  const statsRes = await request(app)
    .get("/api/stats?days=30")
    .set("Authorization", "Bearer valid-token");
  assert.equal(statsRes.status, 200);

  const enrollRes = await request(app)
    .get(`/api/enrollments/check/${course._id}`)
    .set("Authorization", "Bearer valid-token");
  assert.equal(enrollRes.status, 200);
  assert.deepEqual(enrollRes.body, { enrolled: false });

  assert.equal(
    clerkCalls,
    1,
    "subsequent requests hit Mongo directly without Clerk",
  );
  const users = await User.find({ clerkUserId: "user_first_visit" }).lean();
  assert.equal(users.length, 1);
  assert.equal(users[0].email, "nick@example.com");
  assert.equal(users[0].name, "Nick Masters");
});

test("real enrollment router returns full production fields for an active enrollment", async () => {
  const user = await User.create({
    clerkUserId: "user_enrolled",
    email: "enrolled@example.com",
    name: "Enrolled Player",
  });
  const enrollment = await Enrollment.create({
    user: user._id,
    course: course._id,
    status: "active",
    currentDay: 3,
    purchaseType: "lifetime",
  });

  const ensureUser = createUserProvisioner({
    UserModel: User,
    getClerkUser: async () => {
      throw new Error("should not call Clerk for existing user");
    },
  });
  const app = buildTestApp({
    verifyToken: async () => ({ sub: "user_enrolled" }),
    ensureUser,
  });

  const res = await request(app)
    .get(`/api/enrollments/check/${course._id}`)
    .set("Authorization", "Bearer valid-token");

  assert.equal(res.status, 200);
  assert.deepEqual(res.body, {
    enrolled: true,
    currentDay: 3,
    totalDays: 1,
    enrolledAt: enrollment.createdAt.toISOString(),
    purchaseType: "lifetime",
  });
});

test("parallel first-visit requests coalesce to one Clerk fetch and one Mongo user", async () => {
  let clerkCalls = 0;
  const ensureUser = createUserProvisioner({
    UserModel: User,
    getClerkUser: async (id) => {
      clerkCalls += 1;
      await new Promise((r) => setTimeout(r, 40));
      return makeClerkUser(id);
    },
  });
  const app = buildTestApp({
    verifyToken: async () => ({ sub: "user_parallel" }),
    ensureUser,
  });

  const [sessionsRes, statsRes, enrollRes] = await Promise.all([
    request(app)
      .get(`/api/games/${GAME_SLUG}/sessions`)
      .set("Authorization", "Bearer valid-token"),
    request(app)
      .get("/api/stats?days=30")
      .set("Authorization", "Bearer valid-token"),
    request(app)
      .get(`/api/enrollments/check/${course._id}`)
      .set("Authorization", "Bearer valid-token"),
  ]);

  assert.equal(sessionsRes.status, 200);
  assert.equal(statsRes.status, 200);
  assert.equal(enrollRes.status, 200);
  assert.equal(clerkCalls, 1);
  assert.equal(await User.countDocuments({ clerkUserId: "user_parallel" }), 1);
});

test("delayed-lookup concurrent ensureUser calls coalesce before Mongo lookup completes", async () => {
  let findOneCount = 0;
  let clerkCalls = 0;

  const delayedModel = {
    async findOne(query) {
      findOneCount += 1;
      await new Promise((r) => setTimeout(r, 30));
      return User.findOne(query);
    },
    findOneAndUpdate(filter, update, options) {
      return User.findOneAndUpdate(filter, update, options);
    },
  };

  const ensureUser = createUserProvisioner({
    UserModel: delayedModel,
    getClerkUser: async (id) => {
      clerkCalls += 1;
      if (clerkCalls > 1) {
        throw new Error("Duplicate getClerkUser call for coalesced user");
      }
      return makeClerkUser(id);
    },
  });

  const [first, second] = await Promise.all([
    ensureUser("user_delayed_coalesce"),
    ensureUser("user_delayed_coalesce"),
  ]);

  assert.equal(String(first._id), String(second._id));
  assert.equal(findOneCount, 1);
  assert.equal(clerkCalls, 1);
  assert.equal(
    await User.countDocuments({ clerkUserId: "user_delayed_coalesce" }),
    1,
  );
});

test("cross-process E11000 duplicate key race recovers the winning Mongo user", async () => {
  const existing = await User.create({
    clerkUserId: "user_race",
    email: "winner@example.com",
    name: "Winner",
    stripeCustomerId: "cus_keep_me",
  });

  let findOneCount = 0;
  const racingModel = {
    async findOne(query) {
      findOneCount += 1;
      // First lookup simulates not yet seeing the concurrent insert.
      if (findOneCount === 1) return null;
      return User.findOne(query);
    },
    async findOneAndUpdate() {
      const dupErr = new Error(
        "E11000 duplicate key error collection: users index: clerkUserId_1",
      );
      dupErr.code = 11000;
      dupErr.keyPattern = { clerkUserId: 1 };
      throw dupErr;
    },
  };

  const ensureUser = createUserProvisioner({
    UserModel: racingModel,
    getClerkUser: async (id) => makeClerkUser(id),
  });

  const resolved = await ensureUser("user_race");
  assert.equal(String(resolved._id), String(existing._id));
  assert.equal(resolved.stripeCustomerId, "cus_keep_me");
});

test("first standalone POST session provisions user and persists round", async () => {
  const ensureUser = createUserProvisioner({
    UserModel: User,
    getClerkUser: async (id) => makeClerkUser(id),
  });
  const app = buildTestApp({
    verifyToken: async () => ({ sub: "user_first_post" }),
    ensureUser,
  });

  const postRes = await request(app)
    .post(`/api/games/${GAME_SLUG}/session`)
    .set("Authorization", "Bearer valid-token")
    .send({
      durationSeconds: 75,
      totalPutts: 30,
      maxDistanceFt: 35,
      madeByDistance: {
        10: { made: 5, attempted: 5 },
        15: { made: 5, attempted: 5 },
        20: { made: 5, attempted: 5 },
        25: { made: 5, attempted: 5 },
        30: { made: 5, attempted: 5 },
        35: { made: 5, attempted: 5 },
      },
    });

  assert.equal(postRes.status, 201);
  assert.ok(postRes.body.id);

  const listRes = await request(app)
    .get(`/api/games/${GAME_SLUG}/sessions`)
    .set("Authorization", "Bearer valid-token");
  assert.equal(listRes.status, 200);
  assert.equal(listRes.body.length, 1);
  assert.equal(String(listRes.body[0].id), String(postRes.body.id));
});

test("existing user incurs zero Clerk fetches and preserves _id and stripeCustomerId", async () => {
  const existing = await User.create({
    clerkUserId: "user_existing",
    email: "existing@example.com",
    stripeCustomerId: "cus_existing_123",
  });

  let clerkCalls = 0;
  const ensureUser = createUserProvisioner({
    UserModel: User,
    getClerkUser: async () => {
      clerkCalls += 1;
      throw new Error("should not call Clerk for existing user");
    },
  });
  const app = buildTestApp({
    verifyToken: async () => ({ sub: "user_existing" }),
    ensureUser,
  });

  const res = await request(app)
    .get(`/api/games/${GAME_SLUG}/sessions`)
    .set("Authorization", "Bearer valid-token");
  assert.equal(res.status, 200);
  assert.equal(clerkCalls, 0);

  const after = await User.findById(existing._id).lean();
  assert.equal(after.stripeCustomerId, "cus_existing_123");
});

test("invalid or missing tokens return 401 without writing to Mongo", async () => {
  const ensureUser = createUserProvisioner({
    UserModel: User,
    getClerkUser: async (id) => makeClerkUser(id),
  });
  const app = buildTestApp({
    verifyToken: async () => {
      const err = new Error("Token expired");
      err.reason = "token-expired";
      throw err;
    },
    ensureUser,
  });

  const missing = await request(app).get(`/api/games/${GAME_SLUG}/sessions`);
  assert.equal(missing.status, 401);

  const invalid = await request(app)
    .get(`/api/games/${GAME_SLUG}/sessions`)
    .set("Authorization", "Bearer bad-token");
  assert.equal(invalid.status, 401);

  assert.equal(await User.countDocuments(), 0);
});

test("JWKS outage and Clerk provisioning failures return 503 and recover on retry", async () => {
  const jwksApp = buildTestApp({
    verifyToken: async () => {
      const err = new Error("Failed to load JWKS");
      err.reason = "jwk-remote-failed-to-load";
      throw err;
    },
    ensureUser: async () => {
      throw new Error("should not reach ensureUser");
    },
  });

  const jwksRes = await request(jwksApp)
    .get(`/api/games/${GAME_SLUG}/sessions`)
    .set("Authorization", "Bearer valid-token");
  assert.equal(jwksRes.status, 503);

  let failOnce = true;
  const ensureUser = createUserProvisioner({
    UserModel: User,
    getClerkUser: async (id) => {
      if (failOnce) {
        failOnce = false;
        throw new Error("Clerk backend timeout");
      }
      return makeClerkUser(id);
    },
  });
  const retryApp = buildTestApp({
    verifyToken: async () => ({ sub: "user_retry" }),
    ensureUser,
  });

  const failedRes = await request(retryApp)
    .get(`/api/games/${GAME_SLUG}/sessions`)
    .set("Authorization", "Bearer valid-token");
  assert.equal(failedRes.status, 503);

  // Subsequent retry must succeed (proving failed in-flight promise was cleared).
  const okRes = await request(retryApp)
    .get(`/api/games/${GAME_SLUG}/sessions`)
    .set("Authorization", "Bearer valid-token");
  assert.equal(okRes.status, 200);
  assert.deepEqual(okRes.body, []);
});

test("real puttingGame router catches async GameSession.find rejection without unhandledRejection", async () => {
  const ensureUser = createUserProvisioner({
    UserModel: User,
    getClerkUser: async (id) => makeClerkUser(id),
  });
  const app = buildTestApp({
    verifyToken: async () => ({ sub: "user_crash_guard" }),
    ensureUser,
  });

  const unhandledRejections = [];
  const onUnhandled = (reason) => unhandledRejections.push(reason);
  process.on("unhandledRejection", onUnhandled);

  const originalFind = GameSession.find;
  GameSession.find = () => ({
    sort: () => ({
      lean: () => Promise.reject(new Error("Simulated Mongo find failure")),
    }),
  });

  let errRes;
  try {
    errRes = await request(app)
      .get(`/api/games/${GAME_SLUG}/sessions`)
      .set("Authorization", "Bearer valid-token");
  } finally {
    GameSession.find = originalFind;
    // Flush microtasks so any unhandledRejection fires before detaching listener.
    await new Promise((r) => setImmediate(r));
    process.off("unhandledRejection", onUnhandled);
  }

  assert.equal(errRes.status, 500);
  assert.deepEqual(errRes.body, { error: "Internal server error" });
  assert.equal(unhandledRejections.length, 0);

  // App remains alive and serves the next request cleanly.
  const followUp = await request(app)
    .get(`/api/games/${GAME_SLUG}/sessions`)
    .set("Authorization", "Bearer valid-token");
  assert.equal(followUp.status, 200);
  assert.deepEqual(followUp.body, []);
});

test("requireAdmin rejects legacy unverified admin email, allows verified admin, and returns 503 on Clerk outage", async () => {
  // Seed a legacy Mongo User with the allowlisted email stored pre-patch.
  await User.create({
    clerkUserId: "user_legacy_admin",
    email: "admin@example.com",
    name: "Legacy Admin",
  });
  await Waitlist.create({ email: "early@example.com", source: "hero" });

  let clerkBehavior = "unverified";
  const getClerkUser = async (id) => {
    if (clerkBehavior === "outage") {
      throw new Error("Clerk API unavailable");
    }
    if (clerkBehavior === "verified") {
      return makeClerkUser(id, {
        primaryEmailAddressId: "em_admin",
        emailAddresses: [
          {
            id: "em_admin",
            emailAddress: "admin@example.com",
            verification: { status: "verified" },
          },
        ],
      });
    }
    return makeClerkUser(id, {
      primaryEmailAddressId: "em_admin",
      emailAddresses: [
        {
          id: "em_admin",
          emailAddress: "admin@example.com",
          verification: { status: "unverified" },
        },
      ],
    });
  };

  const ensureUser = createUserProvisioner({
    UserModel: User,
    getClerkUser,
  });
  const app = buildTestApp({
    verifyToken: async () => ({ sub: "user_legacy_admin" }),
    ensureUser,
    getClerkUser,
    getAdminEmails: () => ["admin@example.com"],
  });

  // Legacy Mongo email is ignored; Clerk says unverified -> 403.
  const unverifiedRes = await request(app)
    .get("/api/waitlist/export")
    .set("Authorization", "Bearer valid-token");
  assert.equal(unverifiedRes.status, 403);

  // Verified allowlisted email from Clerk -> 200.
  clerkBehavior = "verified";
  const verifiedRes = await request(app)
    .get("/api/waitlist/export")
    .set("Authorization", "Bearer valid-token");
  assert.equal(verifiedRes.status, 200);
  assert.equal(verifiedRes.body.total, 1);
  assert.equal(verifiedRes.body.emails, "early@example.com");

  // Clerk outage during requireAdmin -> 503.
  clerkBehavior = "outage";
  const outageRes = await request(app)
    .get("/api/waitlist/export")
    .set("Authorization", "Bearer valid-token");
  assert.equal(outageRes.status, 503);
});

test("requireAdmin returns 403 when primaryEmailAddressId is missing or dangling even if emailAddresses[0] is a verified allowlisted admin email", async () => {
  await User.create({
    clerkUserId: "user_nonprimary_admin",
    email: "admin@example.com",
    name: "Non-primary Admin",
  });
  await Waitlist.create({ email: "early@example.com", source: "hero" });

  let primaryEmailAddressId = undefined;
  const getClerkUser = async (id) =>
    makeClerkUser(id, {
      primaryEmailAddressId,
      emailAddresses: [
        {
          id: "em_secondary_admin",
          emailAddress: "admin@example.com",
          verification: { status: "verified" },
        },
      ],
    });

  const ensureUser = createUserProvisioner({
    UserModel: User,
    getClerkUser,
  });
  const app = buildTestApp({
    verifyToken: async () => ({ sub: "user_nonprimary_admin" }),
    ensureUser,
    getClerkUser,
    getAdminEmails: () => ["admin@example.com"],
  });

  // Missing primaryEmailAddressId -> 403 even though emailAddresses[0] is verified + allowlisted.
  const missingPrimaryRes = await request(app)
    .get("/api/waitlist/export")
    .set("Authorization", "Bearer valid-token");
  assert.equal(missingPrimaryRes.status, 403);

  // Dangling primaryEmailAddressId (not in emailAddresses) -> 403 even though emailAddresses[0] is verified + allowlisted.
  primaryEmailAddressId = "em_deleted_primary";
  const danglingPrimaryRes = await request(app)
    .get("/api/waitlist/export")
    .set("Authorization", "Bearer valid-token");
  assert.equal(danglingPrimaryRes.status, 403);
});

test("real Stripe webhook rejects invalid signatures with 400 and catches DB rejections with 500", async () => {
  const originalSecretKey = process.env.STRIPE_SECRET_KEY;
  const originalWebhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  const testWebhookSecret = "whsec_test_regression_secret";

  process.env.STRIPE_SECRET_KEY = "sk_test_regression_secret";
  process.env.STRIPE_WEBHOOK_SECRET = testWebhookSecret;

  const unhandledRejections = [];
  const onUnhandled = (reason) => unhandledRejections.push(reason);
  process.on("unhandledRejection", onUnhandled);

  const originalFindOne = Enrollment.findOne;

  try {
    const app = buildTestApp({
      verifyToken: async () => ({ sub: "unused" }),
      ensureUser: async () => {
        throw new Error("webhook does not use requireAuth");
      },
    });

    // Invalid signature -> 400.
    const invalidSigRes = await request(app)
      .post("/api/webhooks/stripe")
      .set("Content-Type", "application/json")
      .set("stripe-signature", "t=123,v1=bad_signature")
      .send(JSON.stringify({ id: "evt_bad", type: "checkout.session.completed" }));
    assert.equal(invalidSigRes.status, 400);

    // Valid Stripe-signed checkout.session.completed with Enrollment.findOne rejecting -> 500.
    const payload = JSON.stringify({
      id: "evt_test_db_fail",
      object: "event",
      type: "checkout.session.completed",
      data: {
        object: {
          id: "cs_test_123",
          payment_intent: "pi_test_123",
          metadata: {
            userId: String(new mongoose.Types.ObjectId()),
            courseId: String(course._id),
          },
        },
      },
    });
    const signature = Stripe.webhooks.generateTestHeaderString({
      payload,
      secret: testWebhookSecret,
    });

    Enrollment.findOne = () =>
      Promise.reject(new Error("Simulated MongoDB outage in Stripe webhook"));

    const dbFailRes = await request(app)
      .post("/api/webhooks/stripe")
      .set("Content-Type", "application/json")
      .set("stripe-signature", signature)
      .send(payload);

    assert.equal(dbFailRes.status, 500);
    assert.deepEqual(dbFailRes.body, { error: "Internal server error" });
  } finally {
    Enrollment.findOne = originalFindOne;
    if (originalSecretKey === undefined) {
      delete process.env.STRIPE_SECRET_KEY;
    } else {
      process.env.STRIPE_SECRET_KEY = originalSecretKey;
    }
    if (originalWebhookSecret === undefined) {
      delete process.env.STRIPE_WEBHOOK_SECRET;
    } else {
      process.env.STRIPE_WEBHOOK_SECRET = originalWebhookSecret;
    }
    await new Promise((r) => setImmediate(r));
    process.off("unhandledRejection", onUnhandled);
  }

  assert.equal(unhandledRejections.length, 0);
});

test("real Clerk verifyToken maps JWKS transport & 503 outages to 503 and malformed JWTs to 401", async () => {
  const hitsByAuth = new Map();
  // Local loopback JWKS server exercises real @clerk/clerk-sdk-node verifyToken +
  // node-fetch-native with zero external network calls.
  const jwksServer = http.createServer((req, res) => {
    const auth = req.headers.authorization || "";
    hitsByAuth.set(auth, (hitsByAuth.get(auth) || 0) + 1);

    if (auth === "Bearer sk_test_transport_fail") {
      req.socket.destroy();
      return;
    }
    if (auth === "Bearer sk_test_text_503") {
      res.writeHead(503, { "Content-Type": "text/plain" });
      res.end("Service Unavailable");
      return;
    }
    if (auth === "Bearer sk_test_json_503") {
      res.writeHead(503, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ errors: [{ message: "Clerk unavailable" }] }));
      return;
    }
    res.writeHead(500, { "Content-Type": "text/plain" });
    res.end("Unexpected test mode");
  });

  await new Promise((resolve) => jwksServer.listen(0, "127.0.0.1", resolve));
  const { port } = jwksServer.address();
  const apiUrl = `http://127.0.0.1:${port}`;

  const makeRealVerifyApp = (secretKey) =>
    buildTestApp({
      verifyToken: (token, opts) =>
        clerkVerifyToken(token, { ...opts, apiUrl, skipJwksCache: true }),
      getSecretKey: () => secretKey,
      ensureUser: async () => {
        throw new Error("should not reach ensureUser when verifyToken fails");
      },
    });

  try {
    const transportApp = makeRealVerifyApp("sk_test_transport_fail");
    const text503App = makeRealVerifyApp("sk_test_text_503");
    const json503App = makeRealVerifyApp("sk_test_json_503");
    const malformedApp = makeRealVerifyApp("sk_test_malformed");

    // Malformed token & corrupt JSON JWT header fail in decodeJwt before JWKS fetch -> 401.
    const corruptHeaderJwt = `${Buffer.from("{corrupt-json").toString("base64url")}.${Buffer.from("{}").toString("base64url")}.sig`;

    const [
      transportRes,
      text503Res,
      json503Res,
      malformedRes,
      corruptHeaderRes,
    ] = await Promise.all([
      request(transportApp)
        .get(`/api/games/${GAME_SLUG}/sessions`)
        .set(
          "Authorization",
          `Bearer ${makeFakeJwt({ kid: "kid_f03_transport" })}`,
        ),
      request(text503App)
        .get(`/api/games/${GAME_SLUG}/sessions`)
        .set(
          "Authorization",
          `Bearer ${makeFakeJwt({ kid: "kid_f03_text503" })}`,
        ),
      request(json503App)
        .get(`/api/games/${GAME_SLUG}/sessions`)
        .set(
          "Authorization",
          `Bearer ${makeFakeJwt({ kid: "kid_f03_json503" })}`,
        ),
      request(malformedApp)
        .get(`/api/games/${GAME_SLUG}/sessions`)
        .set("Authorization", "Bearer not-a-valid-jwt"),
      request(malformedApp)
        .get(`/api/games/${GAME_SLUG}/sessions`)
        .set("Authorization", `Bearer ${corruptHeaderJwt}`),
    ]);

    assert.equal(transportRes.status, 503);
    assert.equal(text503Res.status, 503);
    assert.equal(json503Res.status, 503);
    assert.equal(malformedRes.status, 401);
    assert.equal(corruptHeaderRes.status, 401);

    // Prove the three 503 cases hit the local JWKS server and malformed JWTs never did.
    assert.ok((hitsByAuth.get("Bearer sk_test_transport_fail") || 0) >= 1);
    assert.ok((hitsByAuth.get("Bearer sk_test_text_503") || 0) >= 1);
    assert.ok((hitsByAuth.get("Bearer sk_test_json_503") || 0) >= 1);
    assert.equal(hitsByAuth.get("Bearer sk_test_malformed") || 0, 0);

    // Also verify a bare TypeError("fetch failed") (no .cause) maps to 503.
    const bareFetchFailApp = buildTestApp({
      verifyToken: async () => {
        throw new TypeError("fetch failed");
      },
      ensureUser: async () => {
        throw new Error("should not reach ensureUser");
      },
    });
    const bareFetchFailRes = await request(bareFetchFailApp)
      .get(`/api/games/${GAME_SLUG}/sessions`)
      .set(
        "Authorization",
        `Bearer ${makeFakeJwt({ kid: "kid_f03_bare_fetch" })}`,
      );
    assert.equal(bareFetchFailRes.status, 503);
  } finally {
    await new Promise((resolve) => jwksServer.close(resolve));
  }
});

test("first GET /api/me performs single Clerk fetch, and second visit refreshes while preserving stripeCustomerId", async () => {
  let clerkCalls = 0;
  let currentClerkProfile = makeClerkUser("user_me_first");
  const getClerkUser = async (id) => {
    clerkCalls += 1;
    assert.equal(id, "user_me_first");
    return currentClerkProfile;
  };

  const ensureUser = createUserProvisioner({
    UserModel: User,
    getClerkUser,
  });
  const app = buildTestApp({
    verifyToken: async () => ({ sub: "user_me_first" }),
    ensureUser,
    getClerkUser,
  });

  // First visit: requireAuth provisions the user; /api/me reuses req.user without a second Clerk fetch.
  const firstRes = await request(app)
    .get("/api/me")
    .set("Authorization", "Bearer valid-token");

  assert.equal(firstRes.status, 200);
  assert.deepEqual(Object.keys(firstRes.body).sort(), [
    "clerkUserId",
    "createdAt",
    "email",
    "name",
    "updatedAt",
  ]);
  assert.equal(firstRes.body.clerkUserId, "user_me_first");
  assert.equal(firstRes.body.email, "nick@example.com");
  assert.equal(firstRes.body.name, "Nick Masters");
  assert.equal(typeof firstRes.body.createdAt, "string");
  assert.equal(typeof firstRes.body.updatedAt, "string");
  assert.equal(clerkCalls, 1);

  // Attach stripeCustomerId and update Clerk profile; second /api/me refreshes and preserves stripeCustomerId.
  await User.updateOne(
    { clerkUserId: "user_me_first" },
    { $set: { stripeCustomerId: "cus_me_preserve" } },
  );
  currentClerkProfile = makeClerkUser("user_me_first", {
    firstName: "Nicholas",
    lastName: "Masters",
    emailAddresses: [
      {
        id: "em_primary",
        emailAddress: "nicholas@example.com",
        verification: { status: "verified" },
      },
    ],
  });

  const secondRes = await request(app)
    .get("/api/me")
    .set("Authorization", "Bearer valid-token");

  assert.equal(secondRes.status, 200);
  assert.equal(secondRes.body.email, "nicholas@example.com");
  assert.equal(secondRes.body.name, "Nicholas Masters");
  assert.equal(clerkCalls, 2);

  const stored = await User.findOne({ clerkUserId: "user_me_first" }).lean();
  assert.equal(stored.stripeCustomerId, "cus_me_preserve");
  assert.equal(stored.email, "nicholas@example.com");
  assert.equal(stored.name, "Nicholas Masters");
});

test("errorHandler preserves 400 on malformed JSON and 413 on oversized JSON payloads", async () => {
  const app = buildTestApp({
    verifyToken: async () => ({ sub: "unused" }),
    ensureUser: async () => {
      throw new Error("public waitlist route does not use requireAuth");
    },
  });

  const malformedRes = await request(app)
    .post("/api/waitlist/join")
    .set("Content-Type", "application/json")
    .send("{bad");
  assert.equal(malformedRes.status, 400);
  assert.deepEqual(malformedRes.body, { error: "Invalid JSON payload" });

  const oversizedPayload = JSON.stringify({
    email: "big@example.com",
    padding: "x".repeat(120 * 1024),
  });
  const oversizedRes = await request(app)
    .post("/api/waitlist/join")
    .set("Content-Type", "application/json")
    .send(oversizedPayload);
  assert.equal(oversizedRes.status, 413);
  assert.deepEqual(oversizedRes.body, { error: "Request payload too large" });
});
