# StreakMate staging setup

## 1. Create the staging project

1. Open [Supabase Dashboard](https://supabase.com/dashboard) and sign in.
2. Create a Free project named `streakmate-staging` in your organization. Save the database password in your password manager.
3. Copy the Project URL and the public publishable key from Connect or Project Settings. Use these only in the website's local environment. [Supabase React setup](https://supabase.com/docs/guides/getting-started/quickstarts/reactjs)

## 2. Install the schema

From `C:\STREAKMATE`, run `node staging-sql.mjs`. Open the generated `.local/staging.sql` file and run it in the **staging** project's SQL Editor. The bundle installs all feature migrations in order, including the optional push tables. It does not copy local accounts or data.

Create `.env.staging.local` in the repository root:

```dotenv
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_PUBLIC_PUBLISHABLE_OR_ANON_KEY
```

Keep database passwords, service-role keys, and Google or push secrets out of every `VITE_` variable. Use `npm run dev:staging` and open `http://127.0.0.1:5174`. Normal local development stays on port 5173 with `npm run dev`. To build the Supabase-connected website, use `npm run build -- --mode staging`.

## 3. Set up Google login

1. Set the Supabase Auth Site URL to `http://127.0.0.1:5174` for local staging tests. Allow that exact URL and `http://127.0.0.1:5174/reset` in Auth redirect URLs. Add your exact HTTPS origin and reset URL when hosting staging. [Supabase redirect URL settings](https://supabase.com/docs/guides/auth/redirect-urls)
2. In Google Cloud, set up the OAuth consent screen. Add both test Google accounts if the OAuth app is in testing mode.
3. Create a **Web application** OAuth client. Add the website origin under Authorized JavaScript origins. Copy the callback URI from the Supabase Google provider screen and add it under Google's Authorized redirect URIs.
4. In Supabase Auth, enable Google and enter the OAuth client ID and secret. Keep the secret in the provider settings. [Supabase Google sign-in setup](https://supabase.com/docs/guides/auth/social-sign-in/auth-google)

## 4. Verify with two Google accounts

Use two browser profiles so both accounts can stay signed in. Finish the profile setup for each account.

- Before accepting the request, confirm the other account cannot see the private avatar or open a conversation.
- Accept the request. Confirm the private avatar is available and messages, photos, unread counts, and read receipts work in both browser profiles.
- Share a completed habit photo and check that the other account receives its activity alert. Set the post to Only me and confirm its link and photo are unavailable to the other account.
- Block the other account. Confirm the private profile and conversation become unavailable. Unblock and send a new friend request to reconnect.
- Open Planner and test a task due in the next few minutes. Confirm it appears in Alerts and takes you to the correct planner date.

## 5. Optional closed-site push

1. After Step 2, deploy the `planner-push` Edge Function from this repo with `supabase functions deploy planner-push --project-ref YOUR_PROJECT_REF --no-verify-jwt`. The function verifies a separate scheduler secret on every call. [Securing Edge Functions](https://supabase.com/docs/guides/functions/auth)
2. Generate a VAPID pair privately using `npx --package web-push web-push generate-vapid-keys`. Set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (a valid HTTPS URL or mailto), and a random `PLANNER_CRON_SECRET` of at least 32 characters in Edge Function Secrets. Put only the public VAPID key in `.env.local` as `VITE_VAPID_PUBLIC_KEY`.
3. In Supabase Vault, save the project URL as `streakmate_project_url` and the same scheduler secret as `streakmate_planner_cron_secret`. Enable Supabase Cron and pg_net. Run [the scheduler SQL](./supabase/planner-push-cron.sql) in staging. [Scheduling Edge Functions](https://supabase.com/docs/guides/functions/schedule-functions)
4. Restart the local server or rebuild hosted staging. Open a supported browser on HTTPS or localhost and enable push reminders in Planner. Add a reminder a few minutes ahead, close the website tab, and check for a generic push notification opening Alerts. Hosting and actual push delivery require a working Supabase project.

Local PGlite data stays on port 5173. Test accounts created on port 5174 belong to the staging Supabase project.

## World, memories and personal goals

Existing installations with Studio enabled can apply world.sql once. New installations get it through staging-sql.mjs. Only authenticated owners can read goal entries and photo proofs through the website. Friends can see island totals and shared streaks. Future letters are date-gated by the server and stored as ordinary private text.

Use Today > Customize Today to choose widgets, weather and the optional draggable island backdrop. These preferences are saved per account on this browser. Friendship reminders appear inside the open website. Shared days use matching habit calendar dates. Shops, spins and daily gifts reset at midnight UTC. The XP ladder uses the current XP total, and purchases affect the available coin balance. Style unlocks use earnings before spending.

Run node studio.test.mjs for isolated database checks. With the local server on port 5173, node today.test.mjs runs browser checks against a generated local test profile.
