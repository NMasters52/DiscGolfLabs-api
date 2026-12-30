import mongoose from "mongoose";

const courseSchema = new mongoose.Schema(
  {
    slug: { type: String, required: true, unique: true },
    title: { type: String, required: true },
    description: String,
    priceInCents: { type: Number, required: true },
    stripePriceId: String,
    days: [
      {
        dayNumber: Number,
        title: String,
        videoUrl: String,
        description: String,
        gameSlug: String,
      },
    ],
  },
  { timestamps: true }
);

export const Course = mongoose.model("Course", courseSchema);
