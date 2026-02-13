import { GameSession } from "../models/GameSessionPuttingCourse.js";
import mongoose from "mongoose";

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

  if (!courseId || !totalPutts || !maxDistanceFt || !madeByDistance) {
    return res.status(400).json({ error: "Missing required fields" });
  }

  if (maxDistanceFt > 35 || maxDistanceFt < 10) {
    return res.status(400).json({ error: "Invalid distance range" });
  }

  const isValidStructure = Object.values(madeByDistance).every(
    (stats) =>
      stats &&
      typeof stats.made === "number" &&
      typeof stats.attempted === "number" &&
      stats.made >= 0 &&
      stats.attempted >= 0 &&
      stats.made <= stats.attempted,
  );

  if (!isValidStructure) {
    return res.status(400).json({
      error: "Invalid madeByDistance structure",
    });
  }

  const session = await GameSession.create({
    user: req.user._id,
    gameSlug,

    course: courseId || undefined,
    dayNumber: dayNumber || undefined,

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
      dayNumber: session.dayNumber,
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
