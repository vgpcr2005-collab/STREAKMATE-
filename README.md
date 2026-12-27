# Streakmate website

Run npm ci and npm run dev from C:\STREAKMATE. Visit http://127.0.0.1:5173. Run npm test with Chrome installed and the local server running. Tests register a new local account on each run.

Local development uses PGlite PostgreSQL in .local/data. Use only one server at a time. Recovery links print in the server terminal or .local/server.log when launched in the background. Treat those links as passwords. Local mode is for development on a trusted computer only. Keep .local and .env.local private.

## Supabase deployment

1. Run profiles.sql in a fresh Supabase project's SQL editor. It assumes the standard auth and storage schemas. Avatars are private by default. Public profiles are visible to signed-in members. Email remains in auth.users.
2. Enable email and Google in Supabase Auth. Configure the Google OAuth client with the callback shown by Supabase. Set the site URL and allow the website origin and /reset route for redirects.
3. Create .env.local in the repository root with VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY, one KEY=value per line. Use only the public client key. Restart the server. Cloud and local accounts are separate.
4. Run npm run build with those variables configured. Serve dist over HTTPS with SPA fallback to index.html. The local Express server is for development only.
5. Before release test Google consent, confirmation emails, recovery, cross-account profile and avatar access against the hosted project. Verify two different accounts cannot modify each other's records.

For Phase 2, run `friends.sql` after `profiles.sql` on Supabase. Local development applies this migration at startup. Private profiles expose their username and member ID in search. Accepted friends can view profile details and photos. The Requests and Alerts badges refresh every ten seconds while signed in.

For Phase 3, run `chat.sql` after `friends.sql` and keep Supabase Realtime enabled. Chat changes subscribe to `chat_messages`. Photos are compressed to WebP and kept in a private database table behind the participant-checked RPC. Local development applies the migration at startup and uses server-sent events. With Chrome installed and the local server running, use `node chat.test.mjs` to verify messaging, read receipts, unread counts, photo sharing, and access control. Reports are recorded in `chat_reports` for database administrators.

For Phase 4, run `habits.sql` after `profiles.sql` on Supabase. Local development applies it at startup. Habits use the time zone saved on the first visit. Check-ins can be updated on their scheduled day. Every scheduled target in a category must be met for the day to count toward that streak. Off days are skipped. Three restores per category can cover missed scheduled days in the current month after an earlier completed day. Proof photos are private. Reminders are shown on the Habits page. Run `node habits.test.mjs` with the local server and Chrome, and `node habit-rules.test.mjs` for the calendar and restore rules.

For Phase 5, run `activity.sql` after `friends.sql`, `chat.sql`, and `habits.sql`. Local development applies it at startup. Publish completed proof check-ins and earned streak milestones from Habits. Posts can be visible to accepted friends or to the author only. A photo post holds a copy of the shared proof. Authors can change the audience or delete the post in the feed. Feed notifications appear under Alerts. Run `node activity.test.mjs` against the local server to exercise sharing, interactions and privacy.

For Phase 6, run `progress.sql` after `habits.sql` and `chat.sql`. Local startup applies the migration and backfills the XP ledger from existing habit history. XP comes from completed check-ins, category streak milestones, and weekly and monthly consistency goals. Editing check-ins recalculates the source awards. Leaderboards rank accepted friends and use saved local check-in dates, with weeks starting Monday and current periods selected using the UTC date. Category rankings include check-in and streak XP. Run `node progress.test.mjs` against Chrome and the local server, and `node habit-rules.test.mjs` for backfill, levels, and period-boundary checks.

For Phase 7, run `challenges.sql` after `progress.sql`. Local startup applies the migration. New challenges need a name. Members tick off each day directly in Challenges and can attach a photo visible to joined members. Daily ticks use UTC dates. Challenge pages show total checked days, current and best streaks, and a member leaderboard. Existing dated challenges keep their dates and previous habit-based scores. Organizers can invite accepted friends, who can join or decline from Alerts or Challenges. Run `node challenges.test.mjs` with Chrome and the local server, and `node habit-rules.test.mjs` for date and membership rules.

For Phase 8, run `analytics.sql` after `habits.sql`. Local startup installs it. Analytics uses the saved habit time zone and shows weekly or monthly completion from private check-in history. Future days and off days contribute zero scheduled targets. Restores appear separately from completed targets and protect category streaks. Run `node analytics.test.mjs` with Chrome and the local server. `node habit-rules.test.mjs` verifies historical aggregation, off days, and restored runs.

For Planner, run `planner.sql` after `habits.sql`. Local startup installs it. Daily tasks and weekly targets use your saved habit time zone, and weeks start on Monday. Weekly targets can be ticked directly or tracked with a count. Planner items are private and do not affect habit streaks or XP. Run `node planner.test.mjs` with Chrome and the local server.

For Phase 9, rerun the latest `planner.sql` and then run `planner-reminders.sql`. Local startup applies both. Daily tasks can have a reminder time. Pending weekly targets are due at 6:00 PM Sunday in the saved planner time zone. Alerts are checked while StreakMate is open, and pending reminders also appear when you return. Browser notifications require permission and a supported browser with StreakMate open. Run `node reminder-rules.test.mjs` for date and deduplication rules, and `node reminders.test.mjs` for browser flows.

See [Staging setup](./STAGING.md) for the ordered SQL bundle, Google sign-in, the two-account smoke test, and optional background push. Today opens after sign-in. Planner lets you change the weekly reminder day and time.
