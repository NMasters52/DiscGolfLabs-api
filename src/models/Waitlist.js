import mongoose from "mongoose";

const waitlistSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    source: {
      type: String,
      enum: ["hero", "cta", "footer"],
      default: "hero",
    },
  },
  {
    timestamps: true,
  },
);

export const Waitlist = mongoose.model("Waitlist", waitlistSchema);
