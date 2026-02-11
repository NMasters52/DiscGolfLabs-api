import { requireAuth } from "../middleware/requireAuth.js";
import {
  createGameSession,
  getGameSessions,
} from "../controllers/puttingGameController.js";
import express from "express";

const router = express.Router();

router.post("/games/:gameSlug/session", requireAuth, createGameSession);

router.get("/games/:gameSlug/sessions", requireAuth, getGameSessions);

export default router;
