# Environment Variables

| Variable                | Required | Description                                                 |
| ----------------------- | -------- | ----------------------------------------------------------- |
| `PORT`                  | no       | Server port (default: 8000)                                 |
| `MONGODB_URI`           | **yes**  | MongoDB connection string                                   |
| `CLERK_SECRET_KEY`      | **yes**  | Clerk backend secret key                                    |
| `STRIPE_SECRET_KEY`     | **yes**  | Stripe API secret key                                       |
| `STRIPE_WEBHOOK_SECRET` | **yes**  | Stripe webhook signing secret                               |
| `CLIENT_URL`            | no       | Frontend URL for redirects (default: http://localhost:5173) |
| `ADMIN_EMAILS`          | no       | Comma-separated admin emails for protected routes           |

## Example `.env`

```env
PORT=8000
MONGODB_URI=mongodb+srv://<user>:<pass>@cluster.mongodb.net/DiscGolfLab
CLERK_SECRET_KEY=sk_test_xxx
STRIPE_SECRET_KEY=sk_test_xxx
STRIPE_WEBHOOK_SECRET=whsec_xxx
CLIENT_URL=http://localhost:5173
ADMIN_EMAILS=admin@example.com,admin2@example.com
```

## Breaking Configurations

| Missing Var             | Consequence                                |
| ----------------------- | ------------------------------------------ |
| `MONGODB_URI`           | Server exits on startup                    |
| `CLERK_SECRET_KEY`      | All auth-protected routes return 500       |
| `STRIPE_SECRET_KEY`     | Checkout and webhooks fail                 |
| `STRIPE_WEBHOOK_SECRET` | Webhook signature verification fails (400) |
