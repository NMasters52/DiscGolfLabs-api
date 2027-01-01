import "dotenv/config";
import express from "express";
import cors from "cors";
import { connectDB } from "./db.js";
import webhookRoutes from "./routes/webhook.js";
import meRoutes from "./routes/me.js";
import checkOutRoutes from "./routes/checkout.js";
import enrollmentRoutes from "./routes/enrollment.js";
import coursesRoutes from "./routes/courses.js";
import puttingGameRoutes from "./routes/puttingGame.js";
import waitlistRoutes from "./routes/waitlist.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { User } from "./models/User.js";

const app = express();

app.use("/api/webhooks/stripe", webhookRoutes);

app.use(express.json());

app.use(
  cors({
    origin: ["http://localhost:5173"],
  }),
);

app.use("/api", meRoutes);
app.use("/api", checkOutRoutes);
app.use("/api", enrollmentRoutes);
app.use("/api", coursesRoutes);
app.use("/api", puttingGameRoutes);
app.use("/api", waitlistRoutes);

app.get("/health", (req, res) => {
  res.json({ ok: true });
});

app.use(errorHandler);

const PORT = process.env.PORT || 8000;

await connectDB();
await User.init();

app.listen(PORT, "127.0.0.1", () => {
  console.log(`API running on http://127.0.0.1:${PORT}`);
});
