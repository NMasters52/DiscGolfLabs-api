import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    clerkUserId: {
      type: String,
      requrired: true,
      unique: true,
      index: true,
    },
    email: String,
    name: String,
    stripeCustomerId: String,
  },
  {
    timestamps: true,
  }
);

export const User = mongoose.model("User", userSchema);
