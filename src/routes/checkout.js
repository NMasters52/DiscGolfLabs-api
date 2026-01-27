// src/routes/checkout.js
import express from "express";
import Stripe from "stripe";
import { requireAuth } from "../middleware/requireAuth.js";
import { Course } from "../models/Course.js";
import { User } from "../models/User.js";

const router = express.Router();

router.post("/checkout", requireAuth, async (req, res) => {
  try {
    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
    const { clerkUserId } = req.auth;
    const { courseSlug } = req.body;

    const user = await User.findOne({ clerkUserId });
    const course = await Course.findOne({ slug: courseSlug });

    if (!course) {
      return res.status(404).json({ error: "Course not found" });
    }

    let stripeCustomerId = user.stripeCustomerId;

    if (!stripeCustomerId) {
      const customer = await stripe.customers.create({
        email: user.email,
        metadata: {
          userId: user._id.toString(),
          clerkUserId: clerkUserId,
        },
      });
      stripeCustomerId = customer.id;

      await User.updateOne(
        { _id: user._id },
        { stripeCustomerId: customer.id }
      );
    }

    const session = await stripe.checkout.sessions.create({
      customer: stripeCustomerId,
      mode: "payment",
      payment_method_types: ["card"],
      line_items: [
        {
          price: course.stripePriceId,
          quantity: 1,
        },
      ],
      metadata: {
        userId: user._id.toString(),
        courseId: course._id.toString(),
      },
      success_url: `${process.env.CLIENT_URL}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${process.env.CLIENT_URL}/courses/${course.slug}`,
    });

    res.json({ url: session.url });
  } catch (err) {
    console.error("Checkout error:", err);
    res.status(500).json({ error: "Checkout failed" });
  }
});

export default router;
