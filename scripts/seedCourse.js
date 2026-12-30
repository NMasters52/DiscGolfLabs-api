import "dotenv/config";
import mongoose from "mongoose";
import { Course } from "../src/models/Course.js";

const MONGODB_URI = process.env.MONGODB_URI || "your-connection-string";

const puttingCourse = {
  slug: "putting-course",
  title: "Putting",
  description:
    "Master your putting in just 5 days with focused video lessons and practice games.",
  priceInCents: 6000,
  stripePriceId: "", // we'll fill this after setting up Stripe
  days: [
    {
      dayNumber: 1,
      title: "Stance & Grip",
      videoUrl: "",
      description: "Build a repeatable foundation.",
      gameSlug: "putting-ladder-v1",
    },
    {
      dayNumber: 2,
      title: "Aiming & Alignment",
      videoUrl: "",
      description: "See the line, hit the line.",
      gameSlug: "putting-ladder-v1",
    },
    {
      dayNumber: 3,
      title: "Routine & Rhythm",
      videoUrl: "",
      description: "Consistency through repetition.",
      gameSlug: "putting-ladder-v1",
    },
    {
      dayNumber: 4,
      title: "Distance Control",
      videoUrl: "",
      description: "Power vs finesse.",
      gameSlug: "putting-ladder-v1",
    },
    {
      dayNumber: 5,
      title: "Pressure Putting",
      videoUrl: "",
      description: "Perform when it counts.",
      gameSlug: "putting-ladder-v1",
    },
  ],
};

async function seed() {
  await mongoose.connect(MONGODB_URI);
  console.log("Connected to MongoDB");

  await Course.findOneAndUpdate({ slug: puttingCourse.slug }, puttingCourse, {
    upsert: true,
    new: true,
  });

  console.log("Course seeded:", puttingCourse.slug);
  await mongoose.disconnect();
}

seed().catch(console.error);
