import { requireAuth } from "../middleware/requireAuth.js";
import { createGameSession } from "../controllers/puttingGameController.js";
import express from "express";

const router = express.Router();

router.post("/games/:gameSlug/session", requireAuth, createGameSession);

export default router;
