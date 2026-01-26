import express from "express";
import clerkClient from "@clerk/clerk-sdk-node";
import { requireAuth } from "../middleware/requireAuth.js";
import { User } from "../models/User.js";

const router = express.Router();

router.get("/me", requireAuth, async (req, res) => {
  try {
    console.log("req.auth:", req.auth);

    const { clerkUserId } = req.auth;

    // Fetch full user data from Clerk
    const clerkUser = await clerkClient.users.getUser(clerkUserId);

    // Find or create user, and sync Clerk data
    const user = await User.findOneAndUpdate(
      { clerkUserId },
      {
        clerkUserId,
        email: clerkUser.emailAddresses[0]?.emailAddress || null,
        name:
          `${clerkUser.firstName || ""} ${clerkUser.lastName || ""}`.trim() ||
          null,
      },
      { upsert: true, new: true }
    );

    res.json({
      clerkUserId: user.clerkUserId,
      email: user.email,
      name: user.name,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    });
  } catch (err) {
    console.error("GET /api/me error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
