import express from "express";
import { clerkClient } from "@clerk/clerk-sdk-node";
import { requireAuth } from "../middleware/requireAuth.js";
import { User } from "../models/User.js";
import { extractClerkProfile } from "../services/userProvisioning.js";

function formatMeResponse(user) {
  return {
    clerkUserId: user.clerkUserId,
    email: user.email,
    name: user.name,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export function createMeRouter({
  requireAuth: authMiddleware = requireAuth,
  getClerkUser = (id) => clerkClient.users.getUser(id),
  UserModel = User,
} = {}) {
  const router = express.Router();

  router.get("/me", authMiddleware, async (req, res) => {
    try {
      if (req.userProvisioned && req.user) {
        return res.json(formatMeResponse(req.user));
      }

      const { clerkUserId } = req.auth;

      const clerkUser = await getClerkUser(clerkUserId);
      const { email, name } = extractClerkProfile(clerkUser);

      const user = await UserModel.findOneAndUpdate(
        { clerkUserId },
        {
          $set: {
            clerkUserId,
            email,
            name,
          },
        },
        { upsert: true, new: true },
      );

      return res.json(formatMeResponse(user));
    } catch (err) {
      console.error("GET /api/me error:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  });

  return router;
}

export default createMeRouter();
