import dotenv from "dotenv";
import express from "express";
import cors from "cors";
import { connectDB } from "./db.js";
import meRoutes from "./routes/me.js";
import checkOutRoutes from "./routes/checkout.js";

dotenv.config();

const app = express();

app.use(express.json());

app.use(
  cors({
    origin: ["http://localhost:5173"],
  })
);

app.use("/api", meRoutes);

app.use("/api", checkOutRoutes);

app.get("/health", (req, res) => {
  res.json({ ok: true });
});

connectDB();

const PORT = process.env.PORT || 8000;

app.listen(PORT, () => {
  console.log(`API running on http://localhost:${PORT}`);
});
