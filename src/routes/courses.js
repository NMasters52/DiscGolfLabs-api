import express from "express";
import { Course } from "../models/Course.js";

const router = express.Router();

router.get("/courses", async (req, res) => {
  try {
    const courses = await Course.find({}).select(
      "title slug description priceInCents days",
    );

    const publicCourses = courses.map((course) => ({
      _id: course._id,
      title: course.title,
      slug: course.slug,
      description: course.description,
      priceInCents: course.priceInCents,
      totalDays: course.days?.length ?? 0,
    }));

    return res.status(200).json(publicCourses);
  } catch (err) {
    console.error("Courses fetch error:", err);
    return res.status(500).json({ error: "Server error" });
  }
});

router.get("/courses/:slug", async (req, res) => {
  const { slug } = req.params;

  try {
    const course = await Course.findOne({ slug }).select(
      "title slug description priceInCents days",
    );

    if (!course) {
      return res.status(404).json({ error: "Course not found" });
    }

    // Return public info only (no video URLs)
    const publicDays = course.days.map((day) => ({
      dayNumber: day.dayNumber,
      title: day.title,
      description: day.description,
      gameSlug: day.gameSlug ?? null,
    }));

    return res.status(200).json({
      _id: course._id,
      title: course.title,
      slug: course.slug,
      description: course.description,
      priceInCents: course.priceInCents,
      totalDays: course.days.length,
      days: publicDays,
    });
  } catch (err) {
    console.error("Course fetch error:", err);
    return res.status(500).json({ error: "Server error" });
  }
});

export default router;
