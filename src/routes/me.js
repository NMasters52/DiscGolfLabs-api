import express from "express";
import { requireAuth } from "../middleware/requireAuth.js";
import { User } from "../models/User.js";

const router = express.Router();

router.get("/me", requireAuth, async (req, res) => {
  try {
    const { clerkUserId } = req.auth;

    let user = await User.findOne({ clerkUserId });

    if (!user) {
      user = await User.create({ clerkUserId });
    }

    res.json({
      clerkUserId: user.clerkUserId,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    });
  } catch (err) {
    console.error("Get /api/me error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
