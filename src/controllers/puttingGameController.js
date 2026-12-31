import {
  INVALID_PERIOD_DAYS_MESSAGE,
  computePeriodWindows,
  parseStatsDays,
} from "../stats/period.js";
import { Course } from "../models/Course.js";
import { GameSession } from "../models/GameSessionPuttingCourse.js";
import mongoose from "mongoose";

const MIN_LADDER_DISTANCE_FT = 10;
const MAX_LADDER_DISTANCE_FT = 35;

//POST to make game session
export async function createGameSession(req, res) {
  const { gameSlug } = req.params;

  const {
    courseId,
    dayNumber,
    durationSeconds,
    totalPutts,
    maxDistanceFt,
    madeByDistance,
  } = req.body;

  if (!totalPutts || !maxDistanceFt || !madeByDistance) {
    return res.status(400).json({ error: "Missing required fields" });
  }

  const hasCourseId =
    courseId !== undefined && courseId !== null && courseId !== "";
  const hasDayNumber = dayNumber !== undefined && dayNumber !== null;

  // Course rounds always belong to a specific course day; standalone rounds
  // carry neither field. Reject half-paired payloads so database and UI
  // classification can never drift.
  if (hasCourseId !== hasDayNumber) {
    return res
      .status(400)
      .json({ error: "courseId and dayNumber must be provided together" });
  }

  if (hasCourseId) {
    if (!mongoose.Types.ObjectId.isValid(courseId)) {
      return res.status(400).json({ error: "Invalid courseId" });
    }

    if (!Number.isInteger(dayNumber) || dayNumber < 1) {
      return res.status(400).json({ error: "Invalid dayNumber" });
    }

    const course = await Course.findById(courseId)
      .select("days.dayNumber")
      .lean();
    if (!course) {
      return res.status(400).json({ error: "Course not found" });
    }

    const hasMatchingDay =
      Array.isArray(course.days) &&
      course.days.some((day) => day.dayNumber === dayNumber);
    if (!hasMatchingDay) {
      return res.status(400).json({ error: "Invalid dayNumber for course" });
    }
  }

  if (
    maxDistanceFt > MAX_LADDER_DISTANCE_FT ||
    maxDistanceFt < MIN_LADDER_DISTANCE_FT
  ) {
    return res.status(400).json({ error: "Invalid distance range" });
  }

  const isPlainObject =
    typeof madeByDistance === "object" &&
    madeByDistance !== null &&
    !Array.isArray(madeByDistance);

  const entries = isPlainObject ? Object.entries(madeByDistance) : [];

  const isValidStructure =
    isPlainObject &&
    entries.length > 0 &&
    entries.every(([distanceKey, stats]) => {
      if (!/^\d+$/.test(distanceKey)) return false;
      const distance = Number(distanceKey);
      if (
        distance < MIN_LADDER_DISTANCE_FT ||
        distance > MAX_LADDER_DISTANCE_FT
      ) {
        return false;
      }
      return (
        stats &&
        typeof stats.made === "number" &&
        Number.isInteger(stats.made) &&
        typeof stats.attempted === "number" &&
        Number.isInteger(stats.attempted) &&
        stats.made >= 0 &&
        stats.attempted >= 0 &&
        stats.made <= stats.attempted
      );
    });

  if (!isValidStructure) {
    return res.status(400).json({
      error: "Invalid madeByDistance structure",
    });
  }

  const session = await GameSession.create({
    user: req.user._id,
    gameSlug,

    course: hasCourseId ? courseId : undefined,
    dayNumber: hasDayNumber ? dayNumber : undefined,

    durationSeconds,
    totalPutts,
    maxDistanceFt,
    madeByDistance,
  });

  res.status(201).json({ id: session._id });
}

//GET endpoint to retrieve sessions
export async function getGameSessions(req, res) {
  const { courseId } = req.query;
  const { gameSlug } = req.params;

  const query = {
    user: req.user._id,
    gameSlug,
  };

  if (courseId) {
    if (!mongoose.Types.ObjectId.isValid(courseId)) {
      return res.status(400).json({ error: "Invalid courseId" });
    }
    query.course = new mongoose.Types.ObjectId(courseId);
  }

  const sessions = await GameSession.find(query).sort({ createdAt: 1 }).lean();

  const sessionsWithStats = sessions.map((session) => {
    const distanceStats = {};

    //checks if a map was returned by Mongo DB. If so, it converts it to a plain object.
    const madeByDistance =
      session.madeByDistance instanceof Map
        ? Object.fromEntries(session.madeByDistance)
        : session.madeByDistance;

    // Calculate percentage for each distance
    for (const [distance, stats] of Object.entries(madeByDistance)) {
      distanceStats[distance] = {
        made: stats.made,
        attempted: stats.attempted,
        percentage:
          stats.attempted > 0
            ? parseFloat(((stats.made / stats.attempted) * 100).toFixed(1))
            : 0,
      };
    }

    // Calculate overall session stats on the backend
    const totalMade = Object.values(madeByDistance).reduce(
      (sum, s) => sum + s.made,
      0,
    );
    const totalAttempted = Object.values(madeByDistance).reduce(
      (sum, s) => sum + s.attempted,
      0,
    );

    return {
      id: session._id,
      courseId: session.course ? String(session.course) : null,
      dayNumber: session.dayNumber ?? null,
      maxDistanceFt: session.maxDistanceFt,
      durationSeconds: session.durationSeconds,
      createdAt: session.createdAt,
      distanceStats,
      overall: {
        made: totalMade,
        attempted: totalAttempted,
        percentage:
          totalAttempted > 0
            ? parseFloat(((totalMade / totalAttempted) * 100).toFixed(1))
            : 0,
      },
    };
  });

  res.json(sessionsWithStats);
}

//GET endpoint to retrieve aggregated stats
export async function getGameStats(req, res) {
  try {
    const userId = req.user._id;
    const days = parseStatsDays(req.query.days);
    if (days === null) {
      return res.status(400).json({ error: INVALID_PERIOD_DAYS_MESSAGE });
    }
    const { current, previous } = computePeriodWindows(days);

    // Query sessions for current period
    const currentSessions = await GameSession.find({
      user: userId,
      createdAt: { $gte: current.start, $lt: current.end },
    }).lean();

    // Query sessions for previous period (sliding window)
    const previousSessions = await GameSession.find({
      user: userId,
      createdAt: {
        $gte: previous.start,
        $lt: previous.end,
      },
    }).lean();

    // Query all sessions for streak calculation
    const allSessions = await GameSession.find({
      user: userId,
    })
      .sort({ createdAt: 1 })
      .lean();

    // Calculate stats for a set of sessions
    const calculatePeriodStats = (sessions) => {
      if (sessions.length === 0) {
        return {
          makeRate: 0,
          sessions: 0,
        };
      }

      let totalMade = 0;
      let totalAttempted = 0;

      sessions.forEach((session) => {
        const madeByDistance =
          session.madeByDistance instanceof Map
            ? Object.fromEntries(session.madeByDistance)
            : session.madeByDistance;

        Object.values(madeByDistance).forEach((stats) => {
          totalMade += stats.made;
          totalAttempted += stats.attempted;
        });
      });

      return {
        makeRate:
          totalAttempted > 0
            ? parseFloat(((totalMade / totalAttempted) * 100).toFixed(1))
            : 0,
        sessions: sessions.length,
      };
    };

    const currentStats = calculatePeriodStats(currentSessions);
    const previousStats = calculatePeriodStats(previousSessions);

    // Calculate comparison change
    const changePercentage =
      previousStats.makeRate > 0
        ? parseFloat(
            (
              ((currentStats.makeRate - previousStats.makeRate) /
                previousStats.makeRate) *
              100
            ).toFixed(1),
          )
        : 0;

    // Calculate overall stats for current period
    let totalPuttsMade = 0;
    let totalPuttsAttempted = 0;
    let totalDuration = 0;
    const distanceAggregation = {};

    currentSessions.forEach((session) => {
      const madeByDistance =
        session.madeByDistance instanceof Map
          ? Object.fromEntries(session.madeByDistance)
          : session.madeByDistance;

      Object.entries(madeByDistance).forEach(([distance, stats]) => {
        if (!distanceAggregation[distance]) {
          distanceAggregation[distance] = { made: 0, attempted: 0 };
        }
        distanceAggregation[distance].made += stats.made;
        distanceAggregation[distance].attempted += stats.attempted;
        totalPuttsMade += stats.made;
        totalPuttsAttempted += stats.attempted;
      });

      if (session.durationSeconds) {
        totalDuration += session.durationSeconds;
      }
    });

    // Build distance breakdown array
    const distanceBreakdown = Object.entries(distanceAggregation)
      .map(([distance, stats]) => ({
        distance: parseInt(distance),
        made: stats.made,
        attempted: stats.attempted,
        percentage:
          stats.attempted > 0
            ? parseFloat(((stats.made / stats.attempted) * 100).toFixed(1))
            : 0,
      }))
      .sort((a, b) => a.distance - b.distance);

    // Calculate highlights
    const bestDistance = distanceBreakdown.reduce(
      (best, current) =>
        current.percentage > best.percentage ? current : best,
      distanceBreakdown[0] || { distance: 0, percentage: 0 },
    );

    const weakestDistance = distanceBreakdown.reduce(
      (worst, current) =>
        current.percentage < worst.percentage ? current : worst,
      distanceBreakdown[0] || { distance: 0, percentage: 0 },
    );

    // Find best session
    const bestSession = currentSessions.reduce((best, session) => {
      const madeByDistance =
        session.madeByDistance instanceof Map
          ? Object.fromEntries(session.madeByDistance)
          : session.madeByDistance;

      const totalMade = Object.values(madeByDistance).reduce(
        (sum, s) => sum + s.made,
        0,
      );
      const totalAttempted = Object.values(madeByDistance).reduce(
        (sum, s) => sum + s.attempted,
        0,
      );
      const makeRate =
        totalAttempted > 0 ? (totalMade / totalAttempted) * 100 : 0;

      if (!best || makeRate > best.makeRate) {
        return {
          date: session.createdAt.toISOString().split("T")[0],
          makeRate: parseFloat(makeRate.toFixed(1)),
          maxDistance: session.maxDistanceFt,
        };
      }
      return best;
    }, null);

    // Calculate streaks
    const uniqueDates = [
      ...new Set(
        allSessions.map((s) => {
          const date = new Date(s.createdAt);
          return new Date(
            date.getFullYear(),
            date.getMonth(),
            date.getDate(),
          ).getTime();
        }),
      ),
    ].sort((a, b) => b - a);

    let currentStreak = 0;
    let longestStreak = 0;
    let tempStreak = 0;

    const oneDay = 24 * 60 * 60 * 1000;

    for (let i = 0; i < uniqueDates.length; i++) {
      if (i === 0) {
        tempStreak = 1;
        currentStreak = 1;
      } else {
        const diff = uniqueDates[i - 1] - uniqueDates[i];
        if (diff === oneDay) {
          tempStreak++;
        } else {
          longestStreak = Math.max(longestStreak, tempStreak);
          tempStreak = 1;
        }
      }
      longestStreak = Math.max(longestStreak, tempStreak);
    }

    const lastPracticeDate =
      allSessions.length > 0
        ? allSessions[allSessions.length - 1].createdAt
            .toISOString()
            .split("T")[0]
        : null;

    res.json({
      period: { days, start: current.start.toISOString(), end: current.end.toISOString() },
      overall: {
        makeRate: currentStats.makeRate,
        totalPuttsMade,
        totalPuttsAttempted,
        sessionCount: currentSessions.length,
        avgSessionDuration:
          currentSessions.length > 0
            ? Math.round(totalDuration / currentSessions.length)
            : 0,
      },
      comparison: {
        currentPeriod: {
          makeRate: currentStats.makeRate,
          sessions: currentStats.sessions,
        },
        previousPeriod: {
          start: previous.start.toISOString(),
          end: previous.end.toISOString(),
          makeRate: previousStats.makeRate,
          sessions: previousStats.sessions,
        },
        changePercentage,
      },
      distanceBreakdown,
      highlights: {
        bestDistance,
        weakestDistance,
        bestSession,
      },
      streaks: {
        currentStreak,
        longestStreak,
        lastPracticeDate,
      },
    });
  } catch (err) {
    console.error("get-game-stats error", err);
    res.status(500).json({ error: "Server error" });
  }
}
