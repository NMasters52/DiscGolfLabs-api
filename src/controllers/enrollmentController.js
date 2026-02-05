import mongoose from "mongoose";
import { Enrollment } from "../models/Enrollment.js";

export async function completeDayController(req, res) {
  try {
    const userId = req.user._id;
    const { courseId } = req.params;
    const { day } = req.body;

    if (!Number.isInteger(day) || day < 1) {
      return res.status(400).json({ error: "Invalid day" });
    }

    const courseObjectId = new mongoose.Types.ObjectId(courseId);

    console.log("COMPLETE DAY ATTEMPT", {
      userId,
      courseId,
      day,
    });

    const enrollment = await Enrollment.findOneAndUpdate(
      {
        user: userId,
        course: courseObjectId,
        status: "active",
        currentDay: day,
      },
      {
        $inc: { currentDay: 1 },
      },
      { new: true },
    );

    console.log("UPDATED ENROLLMENT", enrollment);

    if (!enrollment) {
      return res.status(400).json({
        error: "Day cannot be completed",
      });
    }

    res.json({
      currentDay: enrollment.currentDay,
    });
  } catch (err) {
    console.error("complete-day error", err);
    res.status(500).json({ error: "Server error" });
  }
}
