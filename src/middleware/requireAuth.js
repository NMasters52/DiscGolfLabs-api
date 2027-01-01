import {
  decodeJwt,
  verifyToken as clerkVerifyToken,
} from "@clerk/clerk-sdk-node";
import { ensureUser as defaultEnsureUser } from "../services/userProvisioning.js";

const TRANSIENT_AUTH_REASONS = new Set(["jwk-remote-failed-to-load"]);

const TRANSIENT_ERROR_NAMES = new Set(["AbortError", "TimeoutError"]);

const TRANSIENT_NETWORK_CODES = new Set([
  "ECONNRESET",
  "ECONNREFUSED",
  "ETIMEDOUT",
  "ENOTFOUND",
  "EAI_AGAIN",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "EPIPE",
  "ERR_SOCKET_TIMEOUT",
]);

function hasNetworkErrorCode(err) {
  const code = err?.code || err?.cause?.code;
  if (typeof code !== "string") return false;
  return TRANSIENT_NETWORK_CODES.has(code) || code.startsWith("UND_ERR_");
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isDecodableJwt(token) {
  try {
    const decoded = decodeJwt(token);
    if (!isPlainObject(decoded?.header) || !isPlainObject(decoded?.payload)) {
      return false;
    }
    const { kid } = decoded.header;
    return kid === undefined || typeof kid === "string";
  } catch {
    return false;
  }
}

function isTransientAuthError(err, token) {
  if (!err || typeof err !== "object") {
    return false;
  }

  // Clerk's TokenVerificationError sets `.reason` for all classified outcomes.
  // Only remote JWKS loading failures are transient service outages; all other
  // classified reasons (token-invalid, token-expired, jwk-remote-missing, etc.)
  // must remain 401.
  if (typeof err.reason === "string" && err.reason.length > 0) {
    return TRANSIENT_AUTH_REASONS.has(err.reason);
  }

  const isTypeError = err instanceof TypeError || err.name === "TypeError";
  const isSyntaxError =
    err instanceof SyntaxError || err.name === "SyntaxError";

  // Unambiguous transport/network failures never come from JWT decoding.
  if (
    TRANSIENT_ERROR_NAMES.has(err.name) ||
    hasNetworkErrorCode(err) ||
    (isTypeError && err.message === "fetch failed")
  ) {
    return true;
  }

  // In @clerk/backend 0.38.x, fetchJWKSFromBAPI calls `response.json()`
  // unconditionally (throwing raw SyntaxError on plain-text/HTML gateway
  // errors) and lets raw fetch TypeErrors propagate after retries. However,
  // decodeJwt() can also throw raw SyntaxError/TypeError on malformed tokens.
  // Only treat unclassified SyntaxError/TypeError as a JWKS outage when the
  // token itself cleanly decodes as a structurally valid JWT.
  if (isSyntaxError || isTypeError) {
    return isDecodableJwt(token);
  }

  return false;
}

export function createRequireAuth({
  verifyToken = clerkVerifyToken,
  ensureUser = defaultEnsureUser,
  getSecretKey = () => process.env.CLERK_SECRET_KEY,
} = {}) {
  return async function requireAuth(req, res, next) {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({ error: "Missing Authorization Header" });
    }

    const token = authHeader.slice("Bearer ".length).trim();
    if (!token) {
      return res.status(401).json({ error: "Missing Authorization Header" });
    }

    let payload;
    try {
      payload = await verifyToken(token, {
        secretKey: getSecretKey(),
      });
    } catch (err) {
      if (isTransientAuthError(err, token)) {
        console.error(
          "Auth service unavailable:",
          err?.message || err?.reason || err?.name || err,
        );
        return res
          .status(503)
          .json({ error: "Authentication service unavailable" });
      }
      return res.status(401).json({ error: "Unauthorized" });
    }

    const clerkUserId = payload?.sub;
    if (typeof clerkUserId !== "string" || !clerkUserId) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const provisioningState = { provisioned: false };
    let user;
    try {
      user = await ensureUser(clerkUserId, provisioningState);
    } catch (err) {
      console.error("User provisioning error:", err?.message || err);
      return res.status(503).json({ error: "User service unavailable" });
    }

    if (!user) {
      return res.status(503).json({ error: "User service unavailable" });
    }

    req.auth = { clerkUserId };
    req.user = user;
    req.userProvisioned = Boolean(provisioningState.provisioned);
    return next();
  };
}

export const requireAuth = createRequireAuth();
