import { clerkClient } from "@clerk/clerk-sdk-node";
import { User } from "../models/User.js";

function extractVerifiedEmailFromRecord(record) {
  return record?.verification?.status === "verified" &&
    typeof record?.emailAddress === "string" &&
    record.emailAddress.trim().length > 0
    ? record.emailAddress
    : null;
}

function findEmailRecord(clerkUser, { allowFirstFallback = false } = {}) {
  const addresses = Array.isArray(clerkUser?.emailAddresses)
    ? clerkUser.emailAddresses
    : [];

  const primaryId =
    typeof clerkUser?.primaryEmailAddressId === "string" &&
    clerkUser.primaryEmailAddressId.trim()
      ? clerkUser.primaryEmailAddressId
      : null;

  const primary = primaryId
    ? addresses.find((a) => a?.id === primaryId) || null
    : null;

  if (primary) return primary;
  return allowFirstFallback ? addresses[0] || null : null;
}

/**
 * Strictly resolves a Clerk user's verified primary email address.
 * Returns null whenever primaryEmailAddressId is missing, dangling, or unverified.
 */
export function extractVerifiedPrimaryEmail(clerkUser) {
  return extractVerifiedEmailFromRecord(findEmailRecord(clerkUser));
}

/**
 * Maps a Clerk Backend User to the subset stored in MongoDB.
 * Resolves the verified primary email first, falling back to a verified
 * addresses[0] only when primaryEmailAddressId is absent or unresolved.
 */
export function extractClerkProfile(clerkUser) {
  const email = extractVerifiedEmailFromRecord(
    findEmailRecord(clerkUser, { allowFirstFallback: true }),
  );

  const name =
    `${clerkUser?.firstName || ""} ${clerkUser?.lastName || ""}`.trim() || null;

  return { email, name };
}

function isClerkUserIdDuplicateError(err) {
  if (err?.code !== 11000) return false;
  if (err.keyPattern && "clerkUserId" in err.keyPattern) return true;
  if (err.keyValue && "clerkUserId" in err.keyValue) return true;
  return typeof err.message === "string" && err.message.includes("clerkUserId");
}

/**
 * Builds a lazy, race-safe MongoDB User provisioner for authenticated Clerk IDs.
 * - Existing users incur one Mongo lookup and zero Clerk API calls.
 * - Concurrent first-time requests for the same clerkUserId share one in-flight
 *   provisioning promise within the process.
 * - Cross-process races are handled atomically via unique clerkUserId index +
 *   E11000 duplicate-key recovery without overwriting existing user fields.
 */
export function createUserProvisioner({
  UserModel = User,
  getClerkUser = (id) => clerkClient.users.getUser(id),
} = {}) {
  const inFlight = new Map();

  async function provisionUser(clerkUserId) {
    const clerkUser = await getClerkUser(clerkUserId);
    const { email, name } = extractClerkProfile(clerkUser);

    try {
      const user = await UserModel.findOneAndUpdate(
        { clerkUserId },
        { $setOnInsert: { clerkUserId, email, name } },
        { upsert: true, new: true, runValidators: true },
      );
      if (user) return user;
    } catch (err) {
      if (!isClerkUserIdDuplicateError(err)) {
        throw err;
      }
      const winner = await UserModel.findOne({ clerkUserId });
      if (winner) return winner;
      throw err;
    }

    const fallback = await UserModel.findOne({ clerkUserId });
    if (!fallback) {
      throw new Error("User provisioning returned no document");
    }
    return fallback;
  }

  async function lookupOrProvision(clerkUserId) {
    const existing = await UserModel.findOne({ clerkUserId });
    if (existing) return { user: existing, provisioned: false };
    const user = await provisionUser(clerkUserId);
    return { user, provisioned: true };
  }

  return async function ensureUser(clerkUserId, context) {
    let pending = inFlight.get(clerkUserId);
    if (!pending) {
      pending = lookupOrProvision(clerkUserId).finally(() => {
        inFlight.delete(clerkUserId);
      });
      inFlight.set(clerkUserId, pending);
    }

    const result = await pending;
    if (context && typeof context === "object") {
      context.provisioned = result.provisioned;
    }
    return result.user;
  };
}

export const ensureUser = createUserProvisioner();
