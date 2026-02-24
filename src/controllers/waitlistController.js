import { Waitlist } from "../models/Waitlist.js";

export async function joinWaitlistController(req, res) {
  try {
    const { email, source = "hero" } = req.body;

    if (!email || !email.includes("@")) {
      return res.status(400).json({ error: "Valid email required" });
    }

    // Check if email already exists
    const existing = await Waitlist.findOne({ email: email.toLowerCase() });
    if (existing) {
      return res.status(200).json({
        message: "Already on waitlist",
        alreadyJoined: true,
      });
    }

    // Create new waitlist entry
    const waitlistEntry = await Waitlist.create({
      email: email.toLowerCase(),
      source,
    });

    res.status(201).json({
      message: "Joined waitlist successfully",
      alreadyJoined: false,
    });
  } catch (err) {
    console.error("join-waitlist error", err);
    if (err.code === 11000) {
      return res.status(200).json({
        message: "Already on waitlist",
        alreadyJoined: true,
      });
    }
    res.status(500).json({ error: "Server error" });
  }
}

export async function getWaitlistCountController(req, res) {
  try {
    const count = await Waitlist.countDocuments();
    res.json({ count });
  } catch (err) {
    console.error("get-waitlist-count error", err);
    res.status(500).json({ error: "Server error" });
  }
}

export async function exportWaitlistController(req, res) {
  try {
    const waitlist = await Waitlist.find({}).sort({ createdAt: -1 }).lean();

    const emails = waitlist.map((entry) => entry.email);

    res.json({
      total: waitlist.length,
      emails: emails.join(", "),
      entries: waitlist,
    });
  } catch (err) {
    console.error("export-waitlist error", err);
    res.status(500).json({ error: "Server error" });
  }
}
