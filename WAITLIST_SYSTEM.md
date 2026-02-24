# Waitlist System Documentation

Complete guide for the Disc Golf Lab waitlist functionality.

## Table of Contents

- [Overview](#overview)
- [Architecture](#architecture)
- [API Endpoints](#api-endpoints)
- [Exporting Waitlist Data](#exporting-waitlist-data)
- [Removing the Waitlist](#removing-the-waitlist)
- [Re-adding the Waitlist](#re-adding-the-waitlist)
- [Database Schema](#database-schema)

---

## Overview

The waitlist system allows users to sign up for early access via email on the landing page. Admins can export the waitlist for email marketing or further processing.

**Key Features:**

- Email signup from Hero and CTA sections
- Real-time waitlist count display
- Duplicate email detection
- Admin-only CSV export
- Source tracking (hero/cta/footer)

---

## Architecture

### Backend Files

```
src/
├── models/Waitlist.js           # MongoDB schema
├── controllers/waitlistController.js  # Business logic
├── routes/waitlist.js            # API routes
└── middleware/requireAdmin.js    # Admin authorization
```

### Frontend Files

```
app/
├── queries/useWaitlist.js       # React Query hooks
└── components/landing/waitlist-form.tsx  # UI component
```

---

## API Endpoints

### Public Endpoints

| Method | Endpoint              | Description           |
| ------ | --------------------- | --------------------- |
| `POST` | `/api/waitlist/join`  | Add email to waitlist |
| `GET`  | `/api/waitlist/count` | Get waitlist count    |

### Admin Endpoint (Protected)

| Method | Endpoint               | Description              |
| ------ | ---------------------- | ------------------------ |
| `GET`  | `/api/waitlist/export` | Export all emails as CSV |

---

## Exporting Waitlist Data

### Prerequisites

You must:

1. Be logged in with Clerk
2. Have your email in `ADMIN_EMAILS` in `.env`

### Setup Admin Email

**File:** `.env`

```env
ADMIN_EMAILS=devmasterssolutions@gmail.com
```

To add multiple admins:

```env
ADMIN_EMAILS=admin1@example.com,admin2@example.com,admin3@example.com
```

### Export via cURL

```bash
# Get your JWT token from browser DevTools (Application → Local Storage → Clerk)
# Then run:
curl -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  http://localhost:8000/api/waitlist/export \
  -o waitlist-export.csv
```

### Export via Browser

1. Log in to your app with your admin email
2. Open DevTools → Console
3. Run:

```javascript
const token =
  localStorage.getItem("clerk-db-jwt") ||
  localStorage.getItem("__clerk_db_jwt");
fetch("/api/waitlist/export", {
  headers: { Authorization: `Bearer ${token}` },
})
  .then((r) => r.blob())
  .then((blob) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "waitlist-export.csv";
    a.click();
  });
```

### Export Response Format

Returns CSV with headers:

```
email,createdAt,source,joinedAt
user@example.com,2024-02-24T14:30:00.000Z,hero,2024-02-24T14:30:00.000Z
```

---

## Removing the Waitlist

### Step 1: Remove Frontend Components

**Delete files:**

```bash
rm app/queries/useWaitlist.js
rm app/components/landing/waitlist-form.tsx
```

**Update components that use WaitlistForm:**

**File:** `app/components/landing/hero.tsx`

```typescript
// Remove this import:
// import { WaitlistForm } from "./waitlist-form";

// Remove or replace the <WaitlistForm /> component
```

**File:** `app/components/landing/cta-section.tsx`

```typescript
// Remove this import:
// import { WaitlistForm } from "./waitlist-form";

// Remove or replace the <WaitlistForm /> component
```

### Step 2: Remove Backend Routes

**File:** `src/server.js`

```javascript
// Remove this import:
// import waitlistRoutes from "./routes/waitlist.js";

// Remove this line:
// app.use("/api", waitlistRoutes);
```

### Step 3: (Optional) Delete Backend Files

```bash
rm src/models/Waitlist.js
rm src/controllers/waitlistController.js
rm src/routes/waitlist.js
```

### Step 4: (Optional) Drop MongoDB Collection

```javascript
// In MongoDB shell or compass:
db.waitlist.drop();
```

---

## Re-adding the Waitlist

### Step 1: Create Backend Files

**1. Model (`src/models/Waitlist.js`)**

```javascript
import mongoose from "mongoose";

const waitlistSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    source: {
      type: String,
      enum: ["hero", "cta", "footer"],
      default: "hero",
    },
  },
  {
    timestamps: true,
  },
);

export const Waitlist = mongoose.model("Waitlist", waitlistSchema);
```

**2. Controller (`src/controllers/waitlistController.js`)**

```javascript
import { Waitlist } from "../models/Waitlist.js";

export async function joinWaitlistController(req, res) {
  try {
    const { email, source } = req.body;

    // Check if already exists
    const existing = await Waitlist.findOne({ email });
    if (existing) {
      return res.json({ success: true, alreadyJoined: true });
    }

    // Create new entry
    await Waitlist.create({ email, source });
    res.json({ success: true, alreadyJoined: false });
  } catch (err) {
    if (err.code === 11000) {
      return res.json({ success: true, alreadyJoined: true });
    }
    res.status(500).json({ error: "Failed to join waitlist" });
  }
}

export async function getWaitlistCountController(req, res) {
  try {
    const count = await Waitlist.countDocuments();
    res.json({ count });
  } catch (err) {
    res.status(500).json({ error: "Failed to get count" });
  }
}

export async function exportWaitlistController(req, res) {
  try {
    const waitlist = await Waitlist.find().sort({ createdAt: 1 });

    // Convert to CSV
    const headers = "email,createdAt,source,joinedAt";
    const rows = waitlist.map((w) => {
      return `${w.email},${w.createdAt.toISOString()},${w.source},${w.createdAt.toISOString()}`;
    });
    const csv = [headers, ...rows].join("\n");

    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", "attachment; filename=waitlist.csv");
    res.send(csv);
  } catch (err) {
    res.status(500).json({ error: "Failed to export" });
  }
}
```

**3. Routes (`src/routes/waitlist.js`)**

```javascript
import express from "express";
import {
  joinWaitlistController,
  getWaitlistCountController,
  exportWaitlistController,
} from "../controllers/waitlistController.js";
import { requireAuth } from "../middleware/requireAuth.js";
import { requireAdmin } from "../middleware/requireAdmin.js";

const router = express.Router();

// Public endpoints
router.post("/waitlist/join", joinWaitlistController);
router.get("/waitlist/count", getWaitlistCountController);

// Admin-only endpoint
router.get(
  "/waitlist/export",
  requireAuth,
  requireAdmin,
  exportWaitlistController,
);

export default router;
```

### Step 2: Register Routes

**File:** `src/server.js`

```javascript
import waitlistRoutes from "./routes/waitlist.js";

// After other route registrations:
app.use("/api", waitlistRoutes);
```

### Step 3: Create Frontend Files

**1. Query Hook (`app/queries/useWaitlist.js`)**

```javascript
import { useMutation, useQuery } from "@tanstack/react-query";

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:8000";

export function useWaitlistCount() {
  return useQuery({
    queryKey: ["waitlist-count"],
    queryFn: async () => {
      const res = await fetch(`${API_BASE}/api/waitlist/count`);
      if (!res.ok) throw new Error("Failed to fetch count");
      return res.json();
    },
    refetchInterval: 30000, // Refresh every 30s
  });
}

export function useJoinWaitlist() {
  return useMutation({
    mutationFn: async ({ email, source }) => {
      const res = await fetch(`${API_BASE}/api/waitlist/join`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, source }),
      });
      if (!res.ok) throw new Error("Failed to join waitlist");
      return res.json();
    },
  });
}
```

**2. Component (`app/components/landing/waitlist-form.tsx`)**

```typescript
import { useState } from "react";
import { Button } from "../ui/button";
import { useWaitlistCount, useJoinWaitlist } from "../../queries/useWaitlist";

interface WaitlistFormProps {
  source: "hero" | "cta" | "footer";
  showCount?: boolean;
}

export function WaitlistForm({ source, showCount = true }: WaitlistFormProps) {
  const [email, setEmail] = useState("");
  const [showSuccess, setShowSuccess] = useState(false);
  const { data: countData } = useWaitlistCount();
  const joinWaitlist = useJoinWaitlist();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) return;

    joinWaitlist.mutate(
      { email, source },
      {
        onSuccess: (data: { alreadyJoined: boolean }) => {
          if (!data.alreadyJoined) {
            setShowSuccess(true);
          }
        },
      },
    );
  };

  if (showSuccess) {
    return (
      <div className="font-mono text-sm text-accent">
        <p className="mb-2">STATUS: JOINED</p>
        <p className="text-muted-foreground">We'll be in touch soon.</p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      {showCount && countData && countData.count > 0 && (
        <p className="font-mono text-xs text-accent tracking-wide">
          Join {countData.count} {countData.count === 1 ? "other" : "others"} on
          the waitlist
        </p>
      )}
      <div className="flex gap-2">
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Enter email"
          className="flex-1 h-10 px-3 rounded-md bg-card border border-border text-sm focus:outline-none focus:ring-2 focus:ring-primary/50 placeholder:text-muted-foreground/50 font-mono"
          required
        />
        <Button type="submit" disabled={joinWaitlist.isPending}>
          {joinWaitlist.isPending ? "..." : "Join"}
        </Button>
      </div>
      {joinWaitlist.error && (
        <p className="font-mono text-xs text-destructive">
          ERROR: {joinWaitlist.error.message}
        </p>
      )}
      {joinWaitlist.isSuccess && joinWaitlist.data?.alreadyJoined && (
        <p className="font-mono text-xs text-muted-foreground">
          Already on waitlist
        </p>
      )}
    </form>
  );
}
```

### Step 4: Add to Landing Pages

**In Hero or CTA components:**

```typescript
import { WaitlistForm } from "./waitlist-form";

// Add to your JSX:
<WaitlistForm source="hero" showCount={true} />
```

---

## Database Schema

```javascript
{
  _id: ObjectId,
  email: String (required, unique, lowercase, trimmed),
  source: "hero" | "cta" | "footer" (default: "hero"),
  createdAt: Date (auto),
  updatedAt: Date (auto)
}
```

**Indexes:**

- `email` (unique)
- `createdAt` (for sorting)

---

## Environment Variables

| Variable       | Description                  | Example                              |
| -------------- | ---------------------------- | ------------------------------------ |
| `ADMIN_EMAILS` | Comma-separated admin emails | `admin@example.com,user@example.com` |

---

## Troubleshooting

### Export Returns 401

- Ensure you're logged in with Clerk
- Check that your JWT token is valid

### Export Returns 403

- Verify your email is in `ADMIN_EMAILS` in `.env`
- Restart the backend after changing `.env`

### Count Not Updating

- Check browser console for errors
- Verify API is accessible at `/api/waitlist/count`

### Email Shows as "Already on waitlist"

- This is expected - duplicate detection is working
- Data is stored in MongoDB `waitlist` collection

---

## Notes for Future Releases

1. **Data Persistence**: Waitlist data stays in MongoDB even if frontend is removed
2. **Admin Access**: Can be updated anytime via `.env` (no code changes needed)
3. **Source Tracking**: Helps understand which section converts best (hero vs CTA)
4. **Export Format**: CSV for easy import into Mailchimp, ConvertKit, etc.
