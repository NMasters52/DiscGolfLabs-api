import express from "express";
import { requireAuth } from "../middleware/requireAuth.js";
import { Enrollment } from "../models/Enrollment.js";
import { completeDayController } from "../controllers/enrollmentController.js";

export function createEnrollmentRouter({
  requireAuth: authMiddleware = requireAuth,
} = {}) {
  const router = express.Router();

  //checks if user is enrolled in the course
  router.get(
    "/enrollments/check/:courseId",
    authMiddleware,
    async (req, res) => {
      const { courseId } = req.params;
      const user = req.user;

      try {
        const enrollment = await Enrollment.findOne({
          user: user._id,
          course: courseId,
          status: "active",
        }).populate("course", "days");

        if (!enrollment) {
          return res.status(200).json({ enrolled: false });
        }

        return res.status(200).json({
          enrolled: true,
          currentDay: enrollment.currentDay,
          totalDays: enrollment.course?.days?.length || 0,
          enrolledAt: enrollment.createdAt,
          purchaseType: enrollment.purchaseType,
        });
      } catch (err) {
        console.error("Enrollment check error:", err);
        return res.status(500).json({ error: "Server error" });
      }
    },
  );

  //when user clicks complete day in a lesson this will incirment the models currentDay: by 1
  router.patch("/:courseId/complete-day", authMiddleware, completeDayController);

  return router;
}

export default createEnrollmentRouter();
