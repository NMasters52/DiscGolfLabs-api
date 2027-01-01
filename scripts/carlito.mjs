#!/usr/bin/env node
/**
 * Carlito — dedicated DEVELOPMENT test account tooling.
 *
 * Manages a single, fixed Clerk dev account (carlito+clerk_test@example.com,
 * firstName Carlito, publicMetadata test marker) and its Mongo enrollment state
 * so course-day reproductions can be reset deterministically.
 *
 * Safety invariants (enforced, not advisory):
 *   - Refuses to run unless CLERK_SECRET_KEY is a sk_test_ key.
 *   - Every mutation resolves the Carlito user by exact email AND publicMetadata
 *     marker; any other user (0, 2+, or email-match-without-marker) aborts.
 *   - No Stripe calls: purchase is simulated with an active Enrollment document.
 *   - reset only touches enrollment status/currentDay; never sessions or
 *     personal data, and never deletes the account.
 *
 * Commands:
 *   setup              create-or-reuse Clerk user + Mongo user + active enrollment
 *   status             sanitized state snapshot (no secrets)
 *   day <N>            set currentDay = N (on day N), 1..totalDays
 *   completed          set currentDay = totalDays + 1 (all days complete)
 *   unpaid             set enrollment status = refunded (no Stripe transaction)
 *   reset              status = active, currentDay = 1 (fresh course start)
 *   seed-stats         upsert a rich, deterministic putting history for stats QA
 */

import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import dotenv from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Resolve env relative to this script (repo .env), independent of CWD.
dotenv.config({ path: path.resolve(__dirname, "../.env") });

export const CARLITO_EMAIL = "carlito+clerk_test@example.com";
export const CARLITO_FIRST_NAME = "Carlito";
// This Clerk instance's user settings require a username.
export const CARLITO_USERNAME = "carlito-test";
export const CARLITO_PUBLIC_METADATA = Object.freeze({
  testAccount: true,
  testAccountName: "carlito",
});
export const COURSE_SLUG = "putting-course";
/**
 * Putting Ladder gameSlug queried by GET /api/games/:gameSlug/sessions
 * (matches scripts/seedCourse.js and frontend PUTTING_LADDER_GAME_SLUG).
 * Distinct from COURSE_SLUG ("putting-course").
 */
export const CARLITO_GAME_SLUG = "c1-step-back-v1";

const STATS_SESSIONS = [
  // day offset, duration, six distance counts (10, 15, 20, 25, 30, 35 ft)
  [-35, 690, [[9,10],[8,10],[7,10],[6,10],[5,10],[4,10]]],
  [-28, 840, [[10,10],[8,10],[7,10],[6,10],[5,10],[4,10]]],
  [-21, 760, [[10,10],[9,10],[7,10],[7,10],[6,10],[4,10]]],
  [-14, 920, [[10,10],[9,10],[8,10],[7,10],[6,10],[5,10]]],
  [-10, 630, [[9,10],[8,10],[8,10],[6,10],[6,10],[5,10]]],
  // Two sessions on day -7 exercise same-day streak de-duplication.
  [-7, 870, [[10,10],[9,10],[8,10],[8,10],[6,10],[5,10]]],
  [-7, 540, [[9,10],[8,10],[7,10],[6,10],[5,10],[4,10]]],
  [-4, 810, [[10,10],[9,10],[8,10],[8,10],[7,10],[5,10]]],
  [-3, 720, [[10,10],[9,10],[9,10],[8,10],[7,10],[5,10]]],
  [-2, 990, [[10,10],[10,10],[8,10],[8,10],[7,10],[6,10]]],
  [-1, 660, [[10,10],[9,10],[9,10],[8,10],[7,10],[6,10]]],
  [0, 780, [[10,10],[10,10],[9,10],[8,10],[8,10],[6,10]]],
];

function statsSessionData(now = new Date()) {
  const distances = [10, 15, 20, 25, 30, 35];
  const anchorNoonUtc = new Date(now);
  anchorNoonUtc.setUTCHours(12, 0, 0, 0);
  const seenOffsets = new Map();

  return STATS_SESSIONS.map(([dayOffset, durationSeconds, counts], index) => {
    const duplicateCount = seenOffsets.get(dayOffset) ?? 0;
    seenOffsets.set(dayOffset, duplicateCount + 1);

    let createdAt;
    if (dayOffset === 0) {
      // Anchor today's session slightly in the past so seeding never produces
      // a future timestamp regardless of local time zone or time of day.
      createdAt = new Date(now.getTime() - (5 + duplicateCount * 30) * 60_000);
    } else {
      // 12:00 UTC and 12:30 UTC land on the same local calendar day across
      // standard time zones (UTC-12..UTC+14), exercising same-day dedupe.
      createdAt = new Date(anchorNoonUtc);
      createdAt.setUTCDate(createdAt.getUTCDate() + dayOffset);
      createdAt.setUTCMinutes(duplicateCount * 30);
    }

    const madeByDistance = Object.fromEntries(
      distances.map((distance, distanceIndex) => [
        String(distance),
        { made: counts[distanceIndex][0], attempted: counts[distanceIndex][1] },
      ]),
    );
    return {
      _id: `6a000000000000000000${String(index + 1).padStart(4, "0")}`,
      gameSlug: CARLITO_GAME_SLUG,
      durationSeconds,
      totalPutts: counts.reduce((sum, [_, attempted]) => sum + attempted, 0),
      maxDistanceFt: 35,
      madeByDistance,
      createdAt,
      updatedAt: createdAt,
    };
  });
}

export class CarlitoError extends Error {
  constructor(reason, message) {
    super(message);
    this.reason = reason;
  }
}

/**
 * Strict integer parsing for the `day <N>` argument. No coercion, no trailing
 * junk: returns the integer, or null.
 */
export function parseDayArg(raw) {
  if (typeof raw !== "string" || raw.trim() !== raw || raw === "") return null;
  return /^\d+$/.test(raw) ? Number(raw) : null;
}

/**
 * Validate a day BEFORE any mutation happens: must be an integer in
 * 1..totalDays ("on day N"). Returns { ok, day } or { ok: false, error }.
 */
export function validateDay(day, totalDays) {
  if (!Number.isInteger(day) || day < 1 || day > totalDays) {
    return {
      ok: false,
      error: `Invalid day: must be an integer between 1 and ${totalDays}`,
    };
  }
  return { ok: true, day };
}

function hasCarlitoMarker(publicMetadata) {
  return (
    publicMetadata?.testAccount === true &&
    publicMetadata?.testAccountName === "carlito"
  );
}

function clerkEmails(clerkUser) {
  return (clerkUser?.emailAddresses ?? []).map((e) =>
    (e?.emailAddress ?? "").toLowerCase(),
  );
}

/**
 * Classify Clerk users matching the fixed Carlito email. This is the only way
 * a target user is ever resolved — the CLI cannot be pointed at another user.
 */
export function classifyClerkMatches(clerkUsers) {
  const emailMatches = (clerkUsers ?? []).filter((u) =>
    clerkEmails(u).includes(CARLITO_EMAIL),
  );
  const marked = emailMatches.filter((u) =>
    hasCarlitoMarker(u.publicMetadata),
  );
  if (marked.length === 1) return { ok: true, user: marked[0] };
  if (marked.length > 1) {
    return {
      ok: false,
      reason: "ambiguous",
      message:
        "Multiple Clerk users carry the Carlito test marker; refusing to guess. Clean up duplicates in the Clerk dashboard first.",
    };
  }
  if (emailMatches.length > 0) {
    return {
      ok: false,
      reason: "email_without_marker",
      message:
        "A Clerk user with the Carlito email exists but lacks the test marker — refusing to treat it as the test account.",
    };
  }
  return { ok: false, reason: "not_found", message: "No Carlito user found." };
}

function requireTestSecretKey(secretKey) {
  if (!secretKey || !secretKey.startsWith("sk_test_")) {
    throw new CarlitoError(
      "bad_secret_key",
      "CLERK_SECRET_KEY must be a sk_test_ key; refusing to touch anything else.",
    );
  }
}

export function assertTestSecretKey(secretKey) {
  requireTestSecretKey(secretKey);
}

function truncateClerkId(id) {
  if (!id) return "(none)";
  return id.length > 18 ? `${id.slice(0, 14)}…` : id;
}

/**
 * Build the Carlito tool set. All data access is injected so tests can run
 * against an in-memory Clerk + Mongo and never a real account.
 */
export function createCarlitoTools({
  clerk, // { users: { getUserList, createUser } }
  User,
  Enrollment,
  Course,
  GameSession,
  secretKey,
}) {
  async function findCarlitoUser() {
    requireTestSecretKey(secretKey);
    const res = await clerk.users.getUserList({ emailAddress: [CARLITO_EMAIL] });
    const list = Array.isArray(res)
      ? res
      : (res?.data ?? []);
    const match = classifyClerkMatches(list);
    if (!match.ok) throw new CarlitoError(match.reason, match.message);
    return match.user;
  }

  async function findOrCreateClerkUser() {
    try {
      return await findCarlitoUser();
    } catch (err) {
      if (!(err instanceof CarlitoError && err.reason === "not_found")) {
        throw err;
      }
      return clerk.users.createUser({
        emailAddress: [CARLITO_EMAIL],
        firstName: CARLITO_FIRST_NAME,
        username: CARLITO_USERNAME,
        skipPasswordRequirement: true,
        publicMetadata: { ...CARLITO_PUBLIC_METADATA },
      });
    }
  }

  /** Mongo User doc bound to the Carlito clerkUserId only. */
  async function findOrCreateMongoUser(clerkUserId) {
    let user = await User.findOne({ clerkUserId });
    if (!user) {
      user = await User.create({
        clerkUserId,
        email: CARLITO_EMAIL,
        name: CARLITO_FIRST_NAME,
      });
    }
    return user;
  }

  async function findCourse() {
    const course = await Course.findOne({ slug: COURSE_SLUG });
    if (!course) {
      throw new CarlitoError(
        "course_missing",
        `Course "${COURSE_SLUG}" not found — run \`npm run seed\` first.`,
      );
    }
    return course;
  }

  /** The only enrollment this script ever touches: Carlito's, fixed course. */
  async function findEnrollment(userId) {
    return Enrollment.findOne({
      user: userId,
      course: (await findCourse())._id,
    });
  }

  async function currentStatus() {
    const clerkUser = await findCarlitoUser();
    const mongoUser = await User.findOne({
      clerkUserId: clerkUser.id,
    });
    const course = await findCourse();
    const enrollment = mongoUser
      ? await findEnrollment(mongoUser._id)
      : null;
    const totalDays = course.days?.length ?? 0;
    const currentDay = enrollment?.currentDay ?? null;
    return {
      clerkUser,
      mongoUser,
      enrollment,
      totalDays,
      currentDay,
      isComplete:
        enrollment?.status === "active" &&
        currentDay != null &&
        currentDay > totalDays,
    };
  }

  return {
    /** Create/reuse an active enrollment; new enrollments start on day 1. */
    async setup() {
      const clerkUser = await findOrCreateClerkUser();
      const mongoUser = await findOrCreateMongoUser(clerkUser.id);
      const course = await findCourse();
      let enrollment = await findEnrollment(mongoUser._id);
      if (!enrollment) {
        enrollment = await Enrollment.create({
          user: mongoUser._id,
          course: course._id,
          status: "active",
          purchaseType: "lifetime",
          currentDay: 1,
          // Simulated purchase: a marker value, NOT a real Stripe object, and
          // no Stripe API call is ever made.
          stripePaymentIntentId: "carlito-test-simulated-purchase",
        });
      } else if (enrollment.status !== "active") {
        enrollment.status = "active";
        await enrollment.save();
      }
      return { clerkUser, mongoUser, enrollment, totalDays: course.days.length };
    },

    /** sanitized snapshot — no keys, no full ids. */
    async status() {
      const s = await currentStatus();
      return {
        email: CARLITO_EMAIL,
        clerkUserId: truncateClerkId(s.clerkUser.id),
        firstName: s.clerkUser.firstName,
        testMarker: hasCarlitoMarker(s.clerkUser.publicMetadata),
        mongoUser: s.mongoUser ? "present" : "missing",
        enrollmentStatus: s.enrollment?.status ?? "(none)",
        currentDay: s.currentDay,
        totalDays: s.totalDays,
        courseComplete: s.isComplete,
        purchase: s.enrollment
          ? "simulated (no Stripe transaction)"
          : "none",
      };
    },

    /** Set currentDay = N ("on day N") after validating against course days. */
    async setDay(rawDay) {
      const day = typeof rawDay === "string" ? parseDayArg(rawDay) : rawDay;
      const course = await findCourse();
      const { ok, error } = validateDay(day, course.days.length);
      if (!ok) throw new CarlitoError("invalid_day", error);
      const s = await currentStatus();
      if (!s.enrollment || s.enrollment.status !== "active") {
        throw new CarlitoError(
          "not_enrolled",
          "Carlito has no active enrollment — run `carlito setup` to simulate the purchase first.",
        );
      }
      s.enrollment.currentDay = day;
      await s.enrollment.save();
      return { currentDay: day, totalDays: course.days.length };
    },

    /** All days complete: currentDay = totalDays + 1 (frontend convention). */
    async markCompleted() {
      const s = await currentStatus();
      if (!s.enrollment || s.enrollment.status !== "active") {
        throw new CarlitoError(
          "not_enrolled",
          "Carlito has no active enrollment — run `carlito setup` first.",
        );
      }
      const target = s.totalDays + 1;
      s.enrollment.currentDay = target;
      await s.enrollment.save();
      return { currentDay: target, totalDays: s.totalDays, complete: true };
    },

    /** Simulate the purchase being undone: refunded. No Stripe calls. */
    async setUnpaid() {
      const s = await currentStatus();
      if (!s.enrollment) {
        return { enrollmentStatus: "(none)", alreadyUnpaid: true };
      }
      s.enrollment.status = "refunded";
      await s.enrollment.save();
      return { enrollmentStatus: "refunded", alreadyUnpaid: false };
    },

    /** Reset progress only: active, day 1. Sessions/personal data untouched. */
    async reset() {
      const s = await currentStatus();
      if (!s.enrollment) {
        throw new CarlitoError(
          "no_enrollment",
          "No enrollment document to reset — run `carlito setup` first.",
        );
      }
      s.enrollment.status = "active";
      s.enrollment.currentDay = 1;
      await s.enrollment.save();
      return { enrollmentStatus: "active", currentDay: 1 };
    },

    /** Upsert only this command's fixed session ids for Carlito stats QA. */
    async seedStats() {
      const clerkUser = await findCarlitoUser();
      const mongoUser = await User.findOne({ clerkUserId: clerkUser.id });
      if (!mongoUser) {
        throw new CarlitoError("user_missing", "Carlito has no Mongo user — run `carlito setup` first.");
      }
      const sessions = statsSessionData();
      for (const session of sessions) {
        const { _id, ...fields } = session;
        await GameSession.updateOne(
          { _id, user: mongoUser._id },
          { $set: { ...fields, user: mongoUser._id } },
          { upsert: true, timestamps: false },
        );
      }
      return { sessions: sessions.length, totalAttempts: sessions.reduce((n, s) => n + s.totalPutts, 0) };
    },
  };
}

function printUsage() {
  console.log(`Usage: node scripts/carlito.mjs <command>

Commands:
  setup        create/reuse the Carlito dev account + active enrollment (day 1)
  status       sanitized state snapshot
  day <N>      set progress to "on day N" (1..totalDays)
  completed    mark every course day complete
  unpaid       flip enrollment to refunded (simulated — no Stripe)
  reset        reset progress to active day 1 (keeps account + sessions)`);
  console.log("  seed-stats   upsert repeatable stats history (keeps other sessions)");
}

async function runCli() {
  const [command, ...rest] = process.argv.slice(2);

  if (!command || rest.length > 1 || (command !== "day" && rest.length > 0)) {
    printUsage();
    process.exit(command ? 2 : 0);
  }

  try {
    assertTestSecretKey(process.env.CLERK_SECRET_KEY);
  } catch (err) {
    console.error(`refusing: ${err.message}`);
    process.exit(1);
  }

  // Imported after dotenv so the Clerk client is built with the loaded key.
  const { clerkClient } = await import("@clerk/clerk-sdk-node");
  const { User } = await import("../src/models/User.js");
  const { Enrollment } = await import("../src/models/Enrollment.js");
  const { Course } = await import("../src/models/Course.js");
  const { GameSession } = await import("../src/models/GameSessionPuttingCourse.js");
  const mongoose = (await import("mongoose")).default;

  const tools = createCarlitoTools({
    clerk: clerkClient,
    User,
    Enrollment,
    Course,
    GameSession,
    secretKey: process.env.CLERK_SECRET_KEY,
  });

  try {
    await mongoose.connect(process.env.MONGODB_URI);

    switch (command) {
      case "setup": {
        const r = await tools.setup();
        console.log(
          `✅ Carlito ready — ${CARLITO_EMAIL} (Clerk ${truncateClerkId(r.clerkUser.id)})\n` +
            `   enrollment: active, on day ${r.enrollment.currentDay} of ${r.totalDays} (simulated purchase, no Stripe transaction)`,
        );
        break;
      }
      case "status": {
        console.log(JSON.stringify(await tools.status(), null, 2));
        break;
      }
      case "day": {
        const r = await tools.setDay(rest[0]);
        console.log(
          `✅ Carlito is now on day ${r.currentDay} of ${r.totalDays}`,
        );
        break;
      }
      case "completed": {
        const r = await tools.markCompleted();
        console.log(
          `✅ Carlito completed all ${r.totalDays} days (currentDay ${r.currentDay})`,
        );
        break;
      }
      case "unpaid": {
        const r = await tools.setUnpaid();
        console.log(
          r.alreadyUnpaid
            ? "ℹ️  Carlito has no enrollment document — already unpaid."
            : `✅ Enrollment is now ${r.enrollmentStatus} (no Stripe transaction was created or modified)`,
        );
        break;
      }
      case "reset": {
        const r = await tools.reset();
        console.log(
          `✅ Reset: enrollment ${r.enrollmentStatus}, on day ${r.currentDay}. Sessions and personal data untouched.`,
        );
        break;
      }
      case "seed-stats": {
        const r = await tools.seedStats();
        console.log(`✅ Seeded ${r.sessions} Carlito putting sessions (${r.totalAttempts} attempts).`);
        break;
      }
      default:
        printUsage();
        process.exit(2);
    }
  } catch (err) {
    if (err instanceof CarlitoError) {
      console.error(`refusing (${err.reason}): ${err.message}`);
    } else {
      console.error("carlito error:", err.message);
      if (process.env.CARLITO_DEBUG) console.error(err);
    }
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect().catch(() => {});
  }
}

const invokedDirectly =
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (invokedDirectly) {
  runCli();
}
