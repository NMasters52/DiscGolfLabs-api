import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { connectDB } from "./db.js";

dotenv.config();

const app = express();

app.use(express.json());

app.use(
  cors({
    origin: ["http://localhost:5173"],
  })
);

app.get("/health", (req, res) => {
  res.json({ ok: true });
});

connectDB();

const PORT = process.env.PORT || 8000;

app.listen(PORT, () => {
  console.log(`API running on http://localhost:${PORT}`);
});
