import express from "express";
import { requireAuth } from "../middleware/requireAuth.js";
import { User } from "../models/User.js";
import { Enrollment } from "../models/Enrollment.js";
import { completeDayController } from "../controllers/enrollmentController.js";

const router = express.Router();

//checks if user is enrolled in the course
router.get("/enrollments/check/:courseId", requireAuth, async (req, res) => {
  const { clerkUserId } = req.auth;
  const { courseId } = req.params;

  try {
    const user = await User.findOne({ clerkUserId });
    if (!user) {
      return res
        .status(200)
        .json({ enrolled: false, reason: "user_not_found" });
    }

    const enrollment = await Enrollment.findOne({
      user: user._id,
      course: courseId,
      status: "active",
    });

    if (!enrollment) {
      return res.status(200).json({ enrolled: false });
    }

    return res.status(200).json({
      enrolled: true,
      currentDay: enrollment.currentDay,
      enrolledAt: enrollment.createdAt,
    });
  } catch (err) {
    console.error("Enrollment check error:", err);
    return res.status(500).json({ error: "Server error" });
  }
});

//when user clicks complete day in a lesson this will incirment the models currentDay: by 1
router.patch("/:courseId/complete-day", requireAuth, completeDayController);

export default router;
