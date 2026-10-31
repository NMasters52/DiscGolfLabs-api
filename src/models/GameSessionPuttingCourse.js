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

    totalPutts: {
      type: Number,
      required: true,
    },

    maxDistanceFt: {
      type: Number,
      required: true,
      min: 10,
      max: 35,
    },

    madeByDistance: {
      type: Map,
      of: {
        made: Number,
        attempted: Number,
      },
      default: {},
    },
  },
  { timestamps: true },
);

gameSessionSchema.index({ user: 1, course: 1, createdAt: 1 });
gameSessionSchema.index({ user: 1, createdAt: 1 });

export const GameSession = mongoose.model("GameSession", gameSessionSchema);
