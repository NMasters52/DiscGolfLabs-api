import { requireAuth } from "../middleware/requireAuth.js";
import { asyncHandler } from "../middleware/asyncHandler.js";
import {
  createGameSession,
  getGameSessions,
  getGameStats,
} from "../controllers/puttingGameController.js";
import express from "express";

export function createPuttingGameRouter({
  requireAuth: authMiddleware = requireAuth,
} = {}) {
  const router = express.Router();

  router.post(
    "/games/:gameSlug/session",
    authMiddleware,
    asyncHandler(createGameSession),
  );

  router.get(
    "/games/:gameSlug/sessions",
    authMiddleware,
    asyncHandler(getGameSessions),
  );

  router.get("/stats", authMiddleware, asyncHandler(getGameStats));

  return router;
}

export default createPuttingGameRouter();
