# Tech Monster Cloudflare Setup

This upgraded version is Cloudflare-ready and moves the important admin/teacher controls away from browser JavaScript.

## What is included

- One shared login screen for admin, teacher, and student accounts.
- Students login with username + password only. New student accounts are created automatically.
- Admin password is no longer written inside frontend JavaScript.
- Admin and teacher sessions are checked by Cloudflare Pages Functions.
- Admin can add/delete subjects.
- Admin can add/delete teachers and assign subjects.
- Teachers can add/edit/delete only the questions and notes for their assigned subject.
- Admin can add/edit/delete questions and notes for all subjects.
- Students choose which subject to take quiz with.
- Notes also use subject selection.
- App behavior settings are stored in D1.
- Profile photo upload is controlled and compressed before saving.
- Students can delete uploaded profile photos.
- Dark theme has been added as an unlockable theme.
- Hall of Fame top 3 now show larger controlled avatar/photo display.
- Admin can approve certificates per student and subject.
- Offline/local fallback still exists for student testing, but staff/admin work is intended for Cloudflare D1.

## Deploy steps

1. Upload this folder to GitHub.
2. Go to Cloudflare Dashboard > Workers & Pages > Create Pages project.
3. Connect your GitHub repo.
4. Set build command to blank.
5. Set output directory to `/` or `.`.
6. Create a D1 database named `tech_monster_db`.
7. Run the SQL inside `cloudflare/schema.sql` in your D1 database.
8. In Pages project settings, add a D1 binding:
   - Binding name: `DB`
   - Database: `tech_monster_db`
9. Add your admin credentials as Cloudflare environment variables or secrets:
   - `ADMIN_USERNAME`
   - `ADMIN_PASSWORD`
   - Optional: `ADMIN_DISPLAY_NAME`
   - Optional: `ADMIN_RECOVERY_EMAIL` (default `mendysam32@gmail.com`)
   - Optional: `EMAIL_FROM` (e.g. `Tech Monster <noreply@yourdomain.com>` - domain must be onboarded)
   - Optional: `RESEND_API_KEY` (fallback if Cloudflare Email Service not configured)
   - `APP_ORIGIN` (the trusted site origin used in recovery links, e.g. `https://tech-monster.pages.dev`)
10. In Pages project settings, add the Email binding:
   - Binding name: `EMAIL` (type: Send Email) — see `wrangler.toml` `[[send_email]]`
   - Onboard your sending domain: `npx wrangler email sending enable yourdomain.com` or Dashboard > Email > Email Sending > Enable domain, then set `EMAIL_FROM` to an address on that domain.
11. Deploy again.

## Existing D1 database upgrade

If your D1 database was created before this upgrade, run:

```bash
wrangler d1 execute tech_monster_db --file=cloudflare/upgrade_recommendations.sql
wrangler d1 execute tech_monster_db --file=cloudflare/upgrade_economy.sql
wrangler d1 execute tech_monster_db --file=cloudflare/upgrade_ses_notes.sql
wrangler d1 execute tech_monster_db --file=cloudflare/upgrade_challenges.sql
wrangler d1 execute tech_monster_db --file=cloudflare/upgrade_groups_events.sql
```

> **Daily & Weekly Challenges.** `upgrade_challenges.sql` creates the `challenge_progress` table used to track challenge progress from server-verified quiz scores and to pay out coin rewards once. Without it, the Challenges page falls back to on-device progress.

> **Study Groups & Live Events.** `upgrade_groups_events.sql` adds the `diamonds` and `cosmetics` columns to `students` and creates the group and live-event tables (`groups`, `group_members`, `group_invites`, `group_attempts`, `group_payouts`, `live_events`, `live_event_participants`, `live_event_attempts`, `live_event_payouts`). Fresh databases already get these from `cloudflare/schema.sql`. Admins create timed events (with a diamond or coin prize pool) in the Control Room under **Live Events**; students join groups from the sidebar **Groups** page and enter events from **Live Events**. Diamonds are spent on avatar frames and profile titles in **Settings → Cosmetic Shop**.

If D1 says a column already exists, ignore that line and run the remaining statements from the SQL file.

> **Run `upgrade_economy.sql` before deploying this version.** `/api/score` and `/api/economy` now read and write the `coins` and `feature_unlocks` columns. Without the migration, quiz saving and purchases return `500`.

> **SES theory (optional but recommended).** `upgrade_ses_notes.sql` publishes the 32 theory sections as SES cloud notes so staff can edit them in the control center. The Library Theory tab still works from the bundled data if you skip it. Re-generate the SQL after editing `data/ses-theory.js` with `node scripts/seed-ses-theory-notes.cjs`; it uses `INSERT OR IGNORE`, so existing staff edits are kept.

## Quiz answer keys

Scores are verified on the server. Cloud questions use the D1 answer key by `id`; bundled offline questions use a generated fingerprint map in `functions/api/_staticQuestionKey.js`.

```bash
node scripts/build-question-key.cjs
```

Re-run that command whenever you edit anything in `data/*.js` (or add a new quiz bank to `quiz.html`), then redeploy. The script intentionally fails loudly if two different questions share a fingerprint with different correct answers.

## Admin login

Use the same login page as everyone else.

The admin username and password must be set in Cloudflare, not inside the app files. This prevents the password from being visible in browser developer tools.

Example secret setup:

```bash
wrangler pages secret put ADMIN_USERNAME
wrangler pages secret put ADMIN_PASSWORD
wrangler pages secret put ADMIN_DISPLAY_NAME
wrangler pages secret put ADMIN_RECOVERY_EMAIL   # default mendysam32@gmail.com
wrangler pages secret put EMAIL_FROM             # e.g. Tech Monster <noreply@yourdomain.com>
wrangler pages secret put APP_ORIGIN             # e.g. https://tech-monster.pages.dev
```

### Forgot password? Recover via email / login with email

- On the login page, switch to **Admin Login** → tap **"Forgot login? Recover via email"**.
- Enter `mendysam32@gmail.com` (or your custom `ADMIN_RECOVERY_EMAIL`) and tap **Send recovery email**.
- You will receive an email containing:
  - Your current admin **username hint**
  - Your **recovery email** (which also works as a username alias)
  - A **one-click magic link** (valid 15 minutes, single-use) that logs you in without typing credentials.

- **Login with email:** In Admin Login, you can type `mendysam32@gmail.com` in the *Username* field with your admin password — it is treated as an alias for `ADMIN_USERNAME` (handled in `functions/api/unified-login.js:11`).

> Passwords and magic links are never returned in the HTTP response. If email delivery fails, the API returns a generic `503` and logs the delivery error on the server.
>
> Email delivery requires a verified sending domain and either the `EMAIL` send binding or `RESEND_API_KEY`. The binding is declared in `wrangler.toml`; onboard a domain with `npx wrangler email sending enable yourdomain.com` and set `EMAIL_FROM` to an address on it. Set `APP_ORIGIN` so recovery links always point at the trusted production origin.
>
> D1 migration for magic links: `cloudflare/upgrade_admin_recovery.sql` (also merged into `cloudflare/schema.sql`). Run `wrangler d1 execute tech_monster_db --file=cloudflare/upgrade_admin_recovery.sql` on existing DBs.

## Local testing note

Opening the HTML files directly still allows student fallback testing with localStorage, but admin/teacher cloud management requires Cloudflare Pages Functions and D1.
