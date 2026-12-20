# Tech Monster — Child Safeguarding & Data Protection Statement

**Status:** PUBLISHED on the website as `safeguarding.html` (linked in the footer of every page, Help Center and Privacy Policy). This document is the internal master copy — update both when anything changes.
**Prepared:** 20 December 2026
**Applies to:** Tech Monster website, Windows desktop app and Android app
**Operator:** S&P Group, The Gambia · **Contact:** mendysam32@gmail.com

---

## 1. Why this statement exists

Tech Monster is used by secondary school students, many of whom are under 18. Funders (including UNICEF, Mastercard Foundation and UNDP timbuktoo) and schools expect us to show how we protect children and their personal data. This statement explains what data Tech Monster collects, why, how it is protected, and the commitments we make.

---

## 2. Our safeguarding commitments

1. **Child safety first.** Every decision about the product puts students' safety and wellbeing first.
2. **No advertising in the student app.** Tech Monster does not show third-party ads or track students for advertising inside the student app (website, desktop and Android). If advertising is ever introduced, it will be limited to the public website, never to the student experience, and never targeted at children.
3. **No private chat.** The app does not include student-to-student or teacher-to-student private messaging. Communication happens through class assignments and school-approved channels.
4. **No unnecessary data.** Students create an account with a **username and password only**. We do not ask students for email addresses, phone numbers, home addresses, dates of birth or photographs.
5. **Aggregate reporting only.** Reports for funders, schools and the Pilot Impact Snapshot contain only anonymous totals (e.g., number of quizzes, accuracy by topic). No student names or usernames are exported.
6. **Respectful content.** Questions, notes and explanations are reviewed by teachers and kept age-appropriate and curriculum-focused.
7. **Safe pilot visits.** Pilot visits follow the school's child protection policy, with a school adult present. Photographs of students require written consent.
8. **Report a concern.** Anyone can report a safeguarding or content concern through the Contact page or by emailing mendysam32@gmail.com. Reports are reviewed promptly, and serious concerns are escalated to the school and, where required, the authorities.

---

## 3. What data we collect and why

| Data | Purpose | Lawful basis |
|---|---|---|
| Username and password (stored as a hash) | Account login and progress sync | Performance of the service / school consent |
| Display name or nickname, class/grade | Personalising the app and helping teachers identify class records | School consent |
| Learning progress: quizzes taken, scores, XP, level, streak, topic statistics, badges, coins, unlocked perks | Showing progress, Review, topic feedback, teacher dashboards, anonymous pilot reports | School consent / legitimate educational interest |
| Settings: theme, avatar, timer and feedback preferences, tips/tutorial preferences | Remembering the student's choices | Consent / service function |
| Device storage (local browser storage) | Working offline and syncing later | Service function |

**What we do NOT collect from students:** email address, phone number, home address, date of birth, national ID, photographs (unless a student chooses a built-in avatar), precise location, contacts, or advertising identifiers.

**Teachers / school staff** have separate accounts with a name and username, used to manage their school's subjects, questions, notes, assignments and certificates.

---

## 4. How we protect data

- **Encryption in transit:** all cloud traffic uses HTTPS.
- **Passwords:** stored as salted PBKDF2-HMAC-SHA-256 hashes (100,000 iterations — the maximum Cloudflare Workers supports), never in plain text. Legacy SHA-256 hashes from earlier versions are upgraded automatically the next time the student or teacher signs in.
- **Role-based access:** student, teacher and administrator permissions are enforced on the server (Cloudflare Pages Functions). Admin-only actions require an administrator account.
- **Minimal cloud storage:** data is stored in Cloudflare D1 (database) and Cloudflare Pages hosting, used only to provide the service.
- **Offline-first:** a copy of the student's progress is kept on the device so the app works without internet; it syncs when the student reconnects.
- **Shared devices:** up to three student accounts can be saved on one device; passwords are not shown in the account switcher.
- **No sale of data.** We do not sell or rent personal data to anyone.

---

## 5. Consent, schools and parents/guardians

- Schools that use Tech Monster in class confirm they have authority to introduce the app and obtain **parent/guardian consent** for students under 18 (a consent letter template is included in the pilot evidence plan).
- Students can use the app voluntarily. A student or parent/guardian can ask the school or S&P Group to delete the student's account and data at any time.
- Teachers can only see the learning data of students on their deployment, as provided by the school.

---

## 6. The Gambia's data protection law

The Gambia enacted the **Personal Data Protection and Privacy Act 2025** (assented to in November 2025), supervised by the Information Commission. The Act sets rules for lawful processing, data minimisation, security, breach notification and data subject rights. Tech Monster's approach — minimal data, consent through schools, no advertising to children, secure storage — is designed to align with the Act's principles. *(Internal note: confirm registration/notification requirements with the Information Commission or a local legal adviser before a formal audit.)*

---

## 7. Data retention and deletion

- **Student accounts and learning data** are kept while the student uses Tech Monster or the school participates in the programme, and are deleted on request.
- **Pilot evidence** (aggregate totals, CSV exports) contains no personal data and is kept for reporting.
- **Consent forms** are kept at the school.
- To request deletion of an account or data, contact us via the Contact page (topic: *Account or data deletion request*) or email mendysam32@gmail.com. Parents/guardians may make the request on behalf of a child. We aim to respond within 7 days and delete within 30 days.

---

## 8. Reporting a concern or a data breach

- **Safeguarding or content concern:** email mendysam32@gmail.com with the subject "Safeguarding concern" or use the Contact page. We acknowledge within 48 hours.
- **Data breach:** if we become aware of a breach that risks students' rights, we will contain it, notify affected schools and, where required, the Information Commission, and record what happened and what we changed.

---

## 9. Internal gaps to close before a formal audit

These are honest gaps — close them before claiming formal compliance in an application:

- [x] **Password hashing:** upgrade from SHA-256 to a salted PBKDF2 hash (server and local fallback). *(Done 20 December 2026: PBKDF2-HMAC-SHA-256, 100,000 iterations, per-password random salt, constant-time verification; legacy SHA-256 hashes upgrade automatically on the next successful sign-in, including the offline/local fallback.)*
- [x] **Publish this statement** as a public page (`safeguarding.html`) and link it in the footer, Help Center and Privacy Policy. *(Done 20 December 2026.)*
- [ ] **Consent template** reviewed by the pilot school and legal adviser.
- [ ] **Data retention schedule** written down (what is deleted, when, by whom).
- [ ] **Check Information Commission requirements** for registration/notification under the Personal Data Protection and Privacy Act 2025.
- [ ] **Backup and incident plan:** who has admin access, how backups are taken, how a breach is handled.
- [ ] **Staff/teacher conduct:** short code of conduct for teachers using the Control Room.
- [ ] **Age-appropriate review** of all notes and questions before publication.

---

## 10. Review

This statement will be reviewed at least once a year, or sooner if the app, the law or our funders' requirements change.

**Approved by:** [FILL: name, title, date]
