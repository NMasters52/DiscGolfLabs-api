import mongoose from "mongoose";

const enrollmentSchema = new mongoose.Schema(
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
      index: true,
    },
    stripePaymentIntentId: String,
    status: {
      type: String,
      enum: ["active", "refunded"],
      default: "active",
    },
    purchaseType: {
      type: String,
      enum: ["lifetime", "subscription"],
      default: "lifetime",
    },
    currentDay: { type: Number, default: 1 },
  },
  { timestamps: true },
);

export const Enrollment = mongoose.model("Enrollment", enrollmentSchema);
