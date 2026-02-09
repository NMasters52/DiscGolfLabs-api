import { GameSession } from "../models/GameSession_PuttingCourse.js";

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

  if (!totalPutts || !maxDistanceFt) {
    return res.status(400).json({ error: "Invalid payload" });
  }

  if (maxDistanceFt > 35) {
    return res.status(400).json({ error: "Invalid distance" });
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
