# Fresh GitHub + Cloudflare Pages Deployment Checklist

1. Push this whole `Tech` folder to GitHub.
2. In Cloudflare Pages, connect the GitHub repository.
3. Build command: leave empty. Output folder: `/` or the folder Cloudflare detects for this static app.
4. Bind your D1 database as `DB`.
5. Run migrations in this order:

```bash
wrangler d1 execute YOUR_DATABASE_NAME --file=cloudflare/schema.sql
wrangler d1 execute YOUR_DATABASE_NAME --file=cloudflare/upgrade_profile.sql
wrangler d1 execute YOUR_DATABASE_NAME --file=cloudflare/upgrade_economy.sql
wrangler d1 execute YOUR_DATABASE_NAME --file=cloudflare/upgrade_recommendations.sql
wrangler d1 execute YOUR_DATABASE_NAME --file=cloudflare/upgrade_monster_gradeup.sql
wrangler d1 execute YOUR_DATABASE_NAME --file=cloudflare/upgrade_final_avatar_diagrams.sql
wrangler d1 execute YOUR_DATABASE_NAME --file=cloudflare/upgrade_student_access.sql
wrangler d1 execute YOUR_DATABASE_NAME --file=cloudflare/upgrade_admin_recovery.sql
wrangler d1 execute YOUR_DATABASE_NAME --file=cloudflare/upgrade_ses_subject.sql
wrangler d1 execute YOUR_DATABASE_NAME --file=cloudflare/upgrade_ses_notes.sql
wrangler d1 execute YOUR_DATABASE_NAME --file=cloudflare/upgrade_challenges.sql
wrangler d1 execute YOUR_DATABASE_NAME --file=cloudflare/upgrade_groups_events.sql
```

> Run `upgrade_economy.sql` before deploying. Quiz saving and coin purchases need the `coins` and `feature_unlocks` columns.

> Run `upgrade_challenges.sql` to enable Daily & Weekly Challenges. `/api/score` still saves progress without it, but `/api/challenges` needs the `challenge_progress` table.

> Run `upgrade_groups_events.sql` for Study Groups and Live Events. It adds `students.diamonds` / `students.cosmetics` and the `groups`, `group_members`, `group_invites`, `group_attempts`, `group_payouts`, `live_events`, `live_event_participants`, `live_event_attempts` and `live_event_payouts` tables (also included in `cloudflare/schema.sql` for fresh databases). The API also self-heals missing tables on first use, but running the migration keeps D1 clean and avoids the extra per-request checks. Diamonds are awarded only by Live Events, and /api/economy spends them on avatar frames and profile titles.

> `upgrade_ses_notes.sql` seeds the SES theory sections as editable cloud notes. It is optional for reading (the Library Theory tab falls back to bundled data) but needed before staff can edit theory from the control center. Regenerate it with `node scripts/seed-ses-theory-notes.cjs` whenever `data/ses-theory.js` changes.

If you change `data/*.js` quiz banks, regenerate the server answer-key map and redeploy:

```bash
node scripts/build-question-key.cjs
```

6. Set secrets in Cloudflare Pages:

```bash
wrangler pages secret put ADMIN_USERNAME
wrangler pages secret put ADMIN_PASSWORD
wrangler pages secret put ADMIN_DISPLAY_NAME
wrangler pages secret put ADMIN_RECOVERY_EMAIL   # default mendysam32@gmail.com
wrangler pages secret put APP_ORIGIN             # e.g. https://tech-monster.pages.dev
# Optional email sending:
wrangler pages secret put EMAIL_FROM             # e.g. Tech Monster <noreply@yourdomain.com>
# Optional fallback provider:
wrangler pages secret put RESEND_API_KEY
# Enable Email Service domain:
# npx wrangler email sending enable yourdomain.com  → add EMAIL binding in wrangler.toml / Pages settings
```

7. Redeploy Pages.

Final behavior:
- Avatar 1 is default.
- Each successful quiz unlocks the next avatar, one at a time.
- Upload photo unlocks at Level 10 or 95% best score.
- Uploaded photo becomes a selectable avatar called `My Photo`.
- Students can delete the uploaded photo.
- Admin can delete teacher accounts.
- Admin/teacher can upload diagrams while creating or editing questions.
- Teachers can edit or delete questions in their assigned subject.
