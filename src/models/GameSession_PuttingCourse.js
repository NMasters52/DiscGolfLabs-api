import mongoose from "mongoose";

const gameSessionSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    course: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Course",
      required: true,
    },
    dayNumber: { type: Number, required: true },
    durationSeconds: Number,
    totalPutts: Number,
    maxDistanceFt: Number,
    madeByDistance: {
      10: { type: Number, default: 0 },
      15: { type: Number, default: 0 },
      20: { type: Number, default: 0 },
      25: { type: Number, default: 0 },
      30: { type: Number, default: 0 },
      35: { type: Number, default: 0 },
    },
  },
  { timestamps: true }
);

export const GameSession = mongoose.model("GameSession", gameSessionSchema);
