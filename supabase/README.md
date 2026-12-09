# Supabase setup

1. Open **Supabase Dashboard → SQL Editor → New query**.
2. Paste and run `migrations/20261030_dolce_vita.sql`.
3. If Supabase Auth reports **"Database error creating new user"**, paste and run `migrations/20261030_fix_auth_profile_trigger.sql`, then retry account creation.
4. In **Authentication → Providers → Email**, disable **Confirm email** for immediate development sign-in, or leave it enabled and confirm every new account by email.
5. Register a customer account in the app. To make an administrator, open **Table Editor → profiles**, change that account's `role` to `admin`, and keep `status` as `active`.
6. Sign out and sign in again as that administrator. You can then create services, approve staff, and upload service photos.

## Staff Personnel / Receptionist and Staff Specialists

Staff Specialists are **not** Staff Personnel / Receptionist accounts: admins add specialists and assign their expertise under **Staff Specialists**. Staff Personnel / Receptionist accounts retain a separate sign-in and process appointments. The internal `staff` role is unchanged. For specialist booking, apply `migrations/20261204_customer_reviews_staff_reports.sql`, then `migrations/20261205_customer_appointment_rescheduling.sql`, then `migrations/20261205_specialist_availability.sql`, then `migrations/20261206_separate_service_specialists.sql` in Supabase SQL Editor. The final migration does not convert existing accounts or historical staff-assigned bookings into specialists. Add each specialist and assign their services in the admin UI after deploying the frontend.

For optional specialist portraits, apply `migrations/20261207_specialist_photos.sql` **after** the specialist migration. It creates a public-read photo bucket restricted to administrator uploads (JPEG, PNG or WebP; 50 MB maximum). If the photo migration was already applied, run `migrations/20261208_specialist_photo_50mb.sql` to update the existing bucket. The project's global Storage file-size limit must also be at least 50 MB. **Staff Specialists** opens only specialist management; Staff Personnel / Receptionist accounts are not removed or converted. Select all applies to the currently visible category, and assignments still require **Save service assignments**.

The earlier `migrations/20261209_public_service_ratings.sql` function provides per-service averages but is no longer used by the landing page. Completed appointments can be rated from the customer dashboard or My Appointments; a multi-service appointment has one visit rating.

For the landing-page **Customer ratings** section, run `migrations/20261209_public_completed_reviews.sql` in Supabase SQL Editor after the customer reviews migration, then run `migrations/20261209_masked_customer_review_names.sql` to add masked customer initials. The latter replaces the same function, so it is also safe to run on an existing installation. The public feed returns up to 30 recent completed-visit ratings with stars, service names, rating date, and only masked initials (for example, `M**** T****`); full names, contact information, and review text remain private. Deploying the frontend alone does not update the database function. After running the SQL, refresh the landing page; if PostgREST reports PGRST202, run `notify pgrst, 'reload schema';` in SQL Editor and try again.

Staff Personnel / Receptionist accounts can still register for administrator approval. The protected `admin-create-staff` Edge Function remains available for account provisioning, but the Staff Specialists page does not call it. If using the function separately, deploy it first:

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