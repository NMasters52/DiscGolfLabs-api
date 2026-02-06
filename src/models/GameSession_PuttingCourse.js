import mongoose from "mongoose";

const gameSessionSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    gameSlug: {
      type: String,
      required: true,
      index: true,
    },

    course: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Course",
      index: true,
    },

    dayNumber: Number,

    durationSeconds: Number,

    totalPutts: Number,

    maxDistanceFt: Number,

    madeByDistance: {
      type: Map,
      of: Number,
      default: {},
    },
  },
  { timestamps: true },
);

export const GameSession = mongoose.model("GameSession", gameSessionSchema);
