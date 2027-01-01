// src/routes/webhook.js
import express from "express";
import Stripe from "stripe";
import { Enrollment } from "../models/Enrollment.js";
import { asyncHandler } from "../middleware/asyncHandler.js";

const router = express.Router();

router.post(
  "/",
  express.raw({ type: "application/json" }), // Stripe needs raw body
  asyncHandler(async (req, res) => {
    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
    const sig = req.headers["stripe-signature"];

    let event;

    try {
      event = stripe.webhooks.constructEvent(
        req.body,
        sig,
        process.env.STRIPE_WEBHOOK_SECRET,
      );
    } catch (err) {
      console.error("Webhook signature verification failed:", err.message);
      return res.status(400).send(`Webhook Error: ${err.message}`);
    }

    if (event.type === "checkout.session.completed") {
      const session = event.data.object;
      const { userId, courseId } = session.metadata;

      // Check if enrollment already exists (prevent duplicates)
      const existingEnrollment = await Enrollment.findOne({
        user: userId,
        course: courseId,
      });

      if (!existingEnrollment) {
        await Enrollment.create({
          user: userId,
          course: courseId,
          stripePaymentIntentId: session.payment_intent,
          status: "active",
          purchaseType: "lifetime",
        });
        console.log(
          `Enrollment created for user ${userId}, course ${courseId}`,
        );
      }
    }

    res.json({ received: true });
  }),
);

export default router;
