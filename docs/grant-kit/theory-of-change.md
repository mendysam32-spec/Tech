# Tech Monster — Theory of Change & Impact Metrics

This document explains how Tech Monster creates impact and defines every number we report. Use the same definitions in grant applications, funder reports and the Admin → Pilot Impact Snapshot.

---

## 1. The problem we are solving

Secondary school students in The Gambia and across West Africa sit the WASSCE, but many do not have:

- enough marked practice with explanations of **why** an answer is right or wrong;
- reliable internet or affordable data to use online study tools;
- feedback at the topic level (which topics they are weak in);
- teachers with time and tools to track each student's progress.

The result: students practise a lot but improve slowly, and teachers cannot see where to intervene until it is too late.

---

## 2. Who we serve

| Group | Who they are | What they need |
|---|---|---|
| **Primary: Senior secondary students (Grades 10–12)** | Students preparing for WASSCE in The Gambia, especially those with limited internet access and shared devices | Practice questions, clear explanations, offline access, motivation |
| **Teachers** | Subject teachers in senior secondary schools | Tools to assign practice, see topic gaps, track progress |
| **Schools** | Head teachers and ICT coordinators | A low-cost, low-bandwidth learning platform with reporting for parents and funders |
| **Parents / guardians** | Families supporting a student | Confidence that the app is safe and free |

---

## 3. Theory of change

```
IF students have free, offline-first access to local curriculum notes, past papers and practice quizzes
AND every quiz gives clear explanations of right and wrong answers
AND teachers can see topic-level gaps and assign targeted practice
AND students are motivated to practise regularly through XP, streaks and earned coins
THEN students will practise more often and learn from their mistakes
THEN topic accuracy and exam readiness will improve
THEN more students in The Gambia and West Africa will achieve better WASSCE results
```

### Activities (what we do)

1. Build and maintain the Tech Monster app (web, desktop, Android) with local curriculum content.
2. Provide notes, topic practice, past papers, Exam Prep and step-by-step explanations.
3. Give teachers the Control Room: assignments, test weeks, certificates, subject access and impact reporting.
4. Train teachers and onboard students through the built-in welcome tour.
5. Run school pilots and collect evidence.
6. Expand content and languages to more subjects and countries.

### Outputs (what we produce)

- Number of students registered and active
- Number of quizzes completed and questions answered
- Number of topics practised and mastered
- Number of teachers/schools using the Control Room
- Number of past papers and notes available

### Outcomes (what changes)

- **Short term:** students practise more regularly; students understand why answers are wrong; teachers identify weak topics faster.
- **Medium term:** topic accuracy and best scores improve; students feel more confident before exams.
- **Long term:** better WASSCE results and progression to further study, work or training.

### Impact (long-term change)

Improved learning outcomes and more equitable access to quality secondary education for underserved students in The Gambia and West Africa.

---

## 4. Assumptions and risks

**Assumptions**
- Students have some access to a shared phone, tablet or school computer — even if internet is intermittent.
- Teachers will encourage regular practice if the tool is simple and free.
- Explanations written in plain language help students learn from mistakes.

**Risks and mitigations**

| Risk | Mitigation |
|---|---|
| Students without any device cannot use the app | Shared-device multi-account support; school computer labs; desktop app for schools |
| Teachers have no time to train | Built-in welcome tour; simple Control Room; short teacher onboarding |
| Content errors | Teacher review; reporting link on the Contact page |
| Data protection / child safety concerns | Minimal data collection, no ads in the student app, safeguarding statement, school consent |
| Grant funding is delayed | Small cost base; grants are pursued in parallel (see funding tracker) |

---

## 5. Metric definitions (use these exact definitions)

These match **Admin → Pilot Impact Snapshot** in the app.

| Metric | Definition | How it is measured |
|---|---|---|
| **Students on record** | All student accounts on the deployment (cloud or device) | Student records loaded in Admin |
| **Active students** | Students who have completed **at least one quiz** | `totalQuizzes > 0` |
| **Onboarded students** | Students who started or completed the welcome tour | `profile.tutorialDone = true` |
| **Quizzes completed** | Total number of normal quizzes submitted | Sum of each student's `totalQuizzes` |
| **Questions answered** | Total answers recorded in normal quiz topic results | Sum of topic `total` values |
| **Answer accuracy** | Correct answers ÷ questions answered × 100 | Rounded to whole % |
| **Average best score** | Mean of active students' best quiz score | Rounded to whole % |
| **Average quizzes per active student** | Quizzes completed ÷ active students | One decimal place |
| **Students with an active streak** | Students with a current daily streak of 1+ days | `streak > 0` |
| **Longest current streak** | Highest current streak in days | Max `streak` |
| **Active in last 7 / 30 days** | Students whose last quiz date is within 7 / 30 days | `lastPlayedDate` |
| **Topics practised** | Distinct subject + topic pairs with at least one answer | Topic results |
| **Topics at 60%+ accuracy** | Topics where accuracy is 60% or higher ("strong") | Status = strong |
| **Topics needing support** | Topics where accuracy is below 50% ("needs support") | Status = needs support |

**Important notes**
- The welcome tour practice round and past-paper attempts **do not** count toward XP, coins, streaks, `totalQuizzes` or topic accuracy.
- Accuracy and questions answered come from normal quiz topic results; a student who has only taken past papers may have `totalQuizzes > 0` but no topic answers.
- Exports contain **aggregate totals only** — no names or usernames.

---

## 6. How we will measure a pilot

**Design:** single-group pre/post pilot with 1–2 schools over 2–4 weeks.

1. **Baseline (Week 1):** students take their first standard quiz (5–10 questions). Record score and topic accuracy.
2. **Intervention (Weeks 1–4):** students complete 2–3 quizzes per week; teacher assigns at least one assignment or past paper.
3. **Follow-up (Week 4):** students take a comparable quiz. Compare average best score and topic accuracy with baseline.
4. **Qualitative:** short student and teacher survey (see [`pilot-evidence-plan.md`](pilot-evidence-plan.md)).
5. **Report:** copy the grant summary and download the CSV from Admin → Pilot Impact Snapshot.

**What we will report honestly**
- Reach (students, classes, schools)
- Engagement (quizzes, active %, active in last 7 days, streaks)
- Learning (accuracy, average best score, topics moved to 60%+)
- Teacher feedback (quotes, adoption)

**Limitations we will state:** small sample, short duration, no control group, self-reported survey answers. These are pilot findings, not a rigorous impact evaluation.
