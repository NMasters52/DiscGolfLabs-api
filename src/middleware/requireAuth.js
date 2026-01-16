import { verifyToken } from "@clerk/clerk-sdk-node";

export async function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({ error: "Missing Authorization Header" });
    }

    const token = authHeader.replace("Bearer ", "");

    const payload = await verifyToken(token, {
      secretKey: process.env.CLERK_SECRET_KEY,
    });

    req.auth = {
      clerkUserId: payload.sub,
    };
    next();
  } catch (err) {
    console.error("Auth error: ", err);
    res.status(401).json({ error: "Unauthorized" });
  }
}
