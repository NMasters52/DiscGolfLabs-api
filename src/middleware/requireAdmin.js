import { clerkClient } from "@clerk/clerk-sdk-node";
import { extractVerifiedPrimaryEmail } from "../services/userProvisioning.js";

function defaultGetAdminEmails() {
  return process.env.ADMIN_EMAILS?.split(",") || [];
}

export function createRequireAdmin({
  getClerkUser = (id) => clerkClient.users.getUser(id),
  getAdminEmails = defaultGetAdminEmails,
} = {}) {
  return async function requireAdmin(req, res, next) {
    if (
      !req.user ||
      typeof req.auth?.clerkUserId !== "string" ||
      !req.auth.clerkUserId
    ) {
      return res.status(401).json({ error: "Authentication required" });
    }

    let clerkUser;
    try {
      clerkUser = await getClerkUser(req.auth.clerkUserId);
    } catch (err) {
      console.error("Admin authorization error:", err?.message || err);
      return res
        .status(503)
        .json({ error: "Authorization service unavailable" });
    }

    const email = extractVerifiedPrimaryEmail(clerkUser);
    const normalizedEmail =
      typeof email === "string" ? email.trim().toLowerCase() : "";

    const rawAdminEmails = getAdminEmails();
    const adminEmails = Array.isArray(rawAdminEmails)
      ? rawAdminEmails
          .filter((e) => typeof e === "string")
          .map((e) => e.trim().toLowerCase())
          .filter(Boolean)
      : [];

    if (!normalizedEmail || !adminEmails.includes(normalizedEmail)) {
      return res.status(403).json({ error: "Admin access required" });
    }

    return next();
  };
}

export const requireAdmin = createRequireAdmin();
