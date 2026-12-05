# Supabase setup

1. Open **Supabase Dashboard → SQL Editor → New query**.
2. Paste and run `migrations/20261030_dolce_vita.sql`.
3. If Supabase Auth reports **"Database error creating new user"**, paste and run `migrations/20261030_fix_auth_profile_trigger.sql`, then retry account creation.
4. In **Authentication → Providers → Email**, disable **Confirm email** for immediate development sign-in, or leave it enabled and confirm every new account by email.
5. Register a customer account in the app. To make an administrator, open **Table Editor → profiles**, change that account's `role` to `admin`, and keep `status` as `active`.
6. Sign out and sign in again as that administrator. You can then create services, approve staff, and upload service photos.

## Admin-created staff accounts

The **Staff management** page lets an administrator create an active staff account and assign its available services in one workflow. Deploy the protected Edge Function before using that page:

```bash
npx supabase login
npm run deploy:admin-create-staff
```

Confirm the deployment at `https://gyzfswactxkggwepkfpw.supabase.co/functions/v1/admin-create-staff`: an `OPTIONS` request should no longer return `404 Requested function was not found`.

The function uses Supabase-managed `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` runtime secrets. Do not expose the service-role key in the frontend or Vercel environment variables.

For Vercel, add these environment variables in **Project → Settings → Environment Variables**, then redeploy:

```text
VITE_SUPABASE_URL=https://gyzfswactxkggwepkfpw.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your-complete-publishable-key
```

Never add a database password, a secret key, or a service-role key to Vercel frontend variables.

## Gemini AI assistants

The browser uses these non-secret Edge Function URLs in `.env.local`:

```text
VITE_PUBLIC_AI_FUNCTION_URL=https://gyzfswactxkggwepkfpw.supabase.co/functions/v1/public-ai-assistant
VITE_RBAC_AI_FUNCTION_URL=https://gyzfswactxkggwepkfpw.supabase.co/functions/v1/rbac-ai-assistant
```

Do **not** put Gemini AI Studio keys in `.env.local`, Vercel `VITE_*` variables, or React code: Vite exposes all `VITE_*` values to browser visitors. Copy `supabase/functions/.env.example` to the ignored `supabase/functions/.env`, then paste the two Gemini keys there for local Edge Function development:

```text
GEMINI_PUBLIC_API_KEY=your_landing_page_gemini_key
GEMINI_RBAC_API_KEY=your_staff_admin_gemini_key
```

For deployed functions, set the same secrets in Supabase before deployment:

```bash
npx supabase secrets set GEMINI_PUBLIC_API_KEY=your_landing_page_gemini_key GEMINI_RBAC_API_KEY=your_staff_admin_gemini_key --project-ref gyzfswactxkggwepkfpw --yes
npm run deploy:public-ai
npm run deploy:rbac-ai
```

The public assistant receives only the public service catalogue. The RBAC assistant requires a valid Supabase session and independently verifies active staff or administrator access. Its `mode: "assistant"` answers read-only questions from server-fetched support records, and only administrators can access sales totals. Open inquiries are **not** confirmed unread messages; the database does not track read receipts. The existing draft-reply mode still requires a conversation and returns a draft for human review. Deploy the updated RBAC Edge Function with `npm run deploy:rbac-ai` as well as deploying the frontend for these personnel features to work in production.