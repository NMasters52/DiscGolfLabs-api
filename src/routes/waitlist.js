import express from "express";
import {
  joinWaitlistController,
  getWaitlistCountController,
  exportWaitlistController,
} from "../controllers/waitlistController.js";
import { requireAuth } from "../middleware/requireAuth.js";
import { requireAdmin } from "../middleware/requireAdmin.js";

export function createWaitlistRouter({
  requireAuth: authMiddleware = requireAuth,
  requireAdmin: adminMiddleware = requireAdmin,
} = {}) {
  const router = express.Router();

  // Public endpoints
  router.post("/waitlist/join", joinWaitlistController);
  router.get("/waitlist/count", getWaitlistCountController);

  // Admin-only endpoint - requires authentication + admin email
  router.get(
    "/waitlist/export",
    authMiddleware,
    adminMiddleware,
    exportWaitlistController,
  );

  return router;
}

export default createWaitlistRouter();
