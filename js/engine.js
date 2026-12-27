let currentIndex = 0;
let timerInterval;
let timeLeft = 300;
let selectedQuestions = [];
let userAnswers = [];
let quizUser = null;
let selectedSubject = "Technical Drawing";
let isPaperMode = false;
let paperYear = null;
let isTopicMode = false;
let isExamPrep = false;
let isRetryWrong = false;
let isTutorial = false;
let isGroupMode = false;
let isEventMode = false;
let groupIdFilter = "";
let eventIdFilter = "";
let examTopicPlan = [];
let topicFilter = null;
let passageFilter = null;
let noteFilter = null;
let urlUnit = null;
let urlUnitGrade = null;
let activePassageTitle = null;
let activePassageTitles = [];

function shuffle(array) { return array.sort(() => Math.random() - 0.5); }

// English rule: every quiz attempt must contain at least this many DIFFERENT
// passages, so a learner always practises on varied reading material.
const MIN_ENGLISH_PASSAGES = 1;

// WASSCE passage rotation: group questions by passageId so each practice
// attempt serves full static passage sets.
function groupByPassage(questions) {
    const groups = {};
    const order = [];
    questions.forEach(q => {
        const key = q.passageId || "__nopassage__";
        if (!groups[key]) { groups[key] = []; order.push(key); }
        groups[key].push(q);
    });
    return { groups, order };
}

// Choose N distinct passage ids, rotating so consecutive attempts differ.
function choosePassageIds(passageKeys, count, storageKey) {
    const chosen = [];
    if (!passageKeys.length) return chosen;
    let last = [];
    try { last = JSON.parse(localStorage.getItem(storageKey) || "[]"); } catch (_) {}
    const fresh = passageKeys.filter(k => last.indexOf(k) === -1);
    const repeat = passageKeys.filter(k => last.indexOf(k) !== -1);
    fresh.concat(repeat).forEach(k => {
        if (chosen.length >= count) return;
        if (chosen.indexOf(k) === -1) chosen.push(k);
    });
    return chosen;
}

// Topic mode (Comprehension / Summary): serve MIN_ENGLISH_PASSAGES full
// passage sets per attempt, each kept in WASSCE order (Q1..Qn, then the
// next passage), so the reading flows like a real paper.
function pickPassageSets(questionBank, requestedId) {
    const { groups, order } = groupByPassage(questionBank);
    const passageKeys = order.filter(k => k !== "__nopassage__");
    if (!passageKeys.length) return null;
    const storageKey = "tm_lastPassages_" + topicFilter;

    const ids = [];
    // A specific passage was requested: keep it first, then top up so the
    // attempt still carries the full minimum of passages.
    if (requestedId && groups[requestedId]) ids.push(requestedId);
    const fillers = choosePassageIds(
        passageKeys.filter(k => ids.indexOf(k) === -1),
        Math.max(0, MIN_ENGLISH_PASSAGES - ids.length),
        storageKey
    );
    ids.push(...fillers);

    const questions = [];
    const titles = [];
    ids.forEach(id => {
        groups[id].forEach(q => questions.push(q));
        titles.push(groups[id][0]?.passageTitle || id);
    });
    try { localStorage.setItem(storageKey, JSON.stringify(ids)); } catch (_) {}
    return { ids, questions, titles };
}

// Mixed English quiz (normal quiz and exam prep): guarantee the attempt
// carries at least MIN_ENGLISH_PASSAGES different passages.
function selectEnglishQuestions(bank, count, storageKey) {
    const { groups, order } = groupByPassage(bank);
    const passageKeys = order.filter(k => k !== "__nopassage__");
    if (passageKeys.length < MIN_ENGLISH_PASSAGES) {
        return shuffle([...bank]).slice(0, count);
    }
    const ids = choosePassageIds(passageKeys, MIN_ENGLISH_PASSAGES, storageKey);
    // Keep each seeded passage's questions together, but only a share of the
    // attempt so the rest of the paper still covers other topics.
    const perPassage = Math.max(1, Math.min(4, Math.floor(count / (ids.length * 2))));
    const seeded = [];
    ids.forEach(id => { groups[id].slice(0, perPassage).forEach(q => seeded.push(q)); });
    const seededSet = new Set(seeded);
    const rest = shuffle(bank.filter(q => !seededSet.has(q)));
    try { localStorage.setItem(storageKey, JSON.stringify(ids)); } catch (_) {}
    return seeded.concat(rest).slice(0, count);
}

// Distinct passages actually served in the current attempt, in order.
function attemptPassageInfo() {
    const ids = [];
    selectedQuestions.forEach(q => {
        if (q.passageId && ids.indexOf(q.passageId) === -1) ids.push(q.passageId);
    });
    const titles = ids.map(id => {
        const first = selectedQuestions.find(q => q.passageId === id);
        return (first && first.passageTitle) || id;
    });
    return { ids, titles };
}

function topicForQuestion(question) {
    if (question.topic) return question.topic;
    if (question.subject) return question.subject;
    const text = `${question.question} ${question.explanation || ""}`.toLowerCase();
    if (text.includes("projection") || text.includes("view") || text.includes("plane")) return "Projection";
    if (text.includes("dimension") || text.includes("scale") || text.includes("metre") || text.includes("mm")) return "Measurement";
    if (text.includes("line") || text.includes("hatching") || text.includes("hidden")) return "Line Work";
    if (text.includes("triangle") || text.includes("angle") || text.includes("square") || text.includes("protractor")) return "Geometry Tools";
    if (text.includes("letter") || text.includes("graphics") || text.includes("visualization")) return "Drawing Basics";
    return "General";
}

// Exam prep: the syllabus topic a question belongs to, using the exact
// syllabus titles so ticks line up with the dashboard progress map.
function examPrepTopicFor(question) {
    if (selectedSubject === "Technical Drawing" && typeof syllabusTopicForQuestion === "function") {
        return syllabusTopicForQuestion(question);
    }
    if (selectedSubject === "English" && typeof engBucket === "function" && typeof ENG_SYLLABUS !== "undefined") {
        return ENG_SYLLABUS[engBucket(question.topic || question.section || "")];
    }
    if (selectedSubject === "SES") return question.topic || "General";
    return question.topic || topicForQuestion(question);
}

// Group consecutive questions of the same topic (questions arrive already in
// syllabus order) so each topic can be ticked once the user finishes it.
function buildExamTopicPlan(questions) {
    const plan = [];
    questions.forEach((q, index) => {
        const topic = q.topic || examPrepTopicFor(q);
        let segment = plan[plan.length - 1];
        if (!segment || segment.topic !== topic) {
            segment = { topic, total: 0, answered: 0, done: false, indexes: [] };
            plan.push(segment);
        }
        segment.total++;
        segment.indexes.push(index);
    });
    return plan;
}

function refreshExamTopicPlan() {
    examTopicPlan.forEach(segment => {
        segment.answered = segment.indexes.filter(i => userAnswers[i] !== null).length;
        const wasDone = segment.done;
        segment.done = segment.answered >= segment.total;
        if (segment.done && !wasDone) Storage.markExamPrepTopicDone(selectedSubject, segment.topic);
    });
}

function renderSyllabusTicker() {
    if (!isExamPrep) return;
    const box = document.getElementById("syllabusTicker");
    if (!box) return;
    if (!examTopicPlan.length) { box.style.display = "none"; return; }
    refreshExamTopicPlan();
    const previous = new Set(Storage.examPrepDone(selectedSubject));
    const activeTopic = selectedQuestions[currentIndex] ? (selectedQuestions[currentIndex].topic || "") : "";
    const doneCount = examTopicPlan.filter(s => s.done || previous.has(s.topic)).length;
    const summary = document.getElementById("stSummary");
    if (summary) summary.textContent = `${doneCount}/${examTopicPlan.length} topics ✔`;
    const track = document.getElementById("stTrack");
    if (!track) return;
    track.innerHTML = examTopicPlan.map(segment => {
        const ticked = segment.done || previous.has(segment.topic);
        const active = segment.topic === activeTopic;
        return `<div class="st-item ${ticked ? "done" : ""} ${active ? "active" : ""}" title="${escapeHtml(segment.topic)}">
            <span class="st-dot">${ticked ? "✔" : segment.answered + "/" + segment.total}</span>
            <span class="st-label">${escapeHtml(segment.topic)}</span>
        </div>`;
    }).join("");
    const current = [...track.children].find(el => el.classList.contains("active"));
    if (current) track.scrollLeft = Math.max(0, current.offsetLeft - track.clientWidth / 2 + current.clientWidth / 2);
    box.style.display = "block";
}

function timerSeconds(mode) {
    if (mode === "relaxed") return 900;
    if (mode === "speed") return 180;
    if (mode === "off") return 0;
    return 300;
}

document.addEventListener("DOMContentLoaded", async () => {
    quizUser = Storage.getCurrentUser();
    if (!quizUser) { window.location.href = "index.html"; return; }
    document.body.dataset.accent = (quizUser.profile || {}).accent || "blue";

    const urlParams = new URLSearchParams(location.search);
    isPaperMode = urlParams.get("mode") === "paper";
    isTopicMode = urlParams.get("mode") === "topic";
    isExamPrep = urlParams.get("mode") === "exam_prep";
    isRetryWrong = urlParams.get("mode") === "retry_wrong";
    isTutorial = urlParams.get("mode") === "tutorial";
    isGroupMode = urlParams.get("mode") === "group";
    isEventMode = urlParams.get("mode") === "event";
    groupIdFilter = isGroupMode ? String(urlParams.get("groupId") || "").trim() : "";
    eventIdFilter = isEventMode ? String(urlParams.get("eventId") || "").trim() : "";
    try { localStorage.removeItem("tm_lastQuizContext"); } catch (_) {}
    paperYear = urlParams.get("year");
    topicFilter = urlParams.get("topic");
    passageFilter = urlParams.get("passage");
    noteFilter = urlParams.get("note");
    urlUnit = urlParams.get("unit");
    urlUnitGrade = urlParams.get("grade");
    const urlSubject = urlParams.get("subject");

    // ---- WELCOME TOUR: 5-question practice round (never touches XP, coins or streaks) ----
    if (isTutorial) {
        selectedSubject = "Tutorial";
        selectedQuestions = (window.TM_TUTORIAL_QUESTIONS || []).map(q => ({ ...q }));
        userAnswers = new Array(selectedQuestions.length).fill(null);
        timeLeft = 0;
        updateTimerDisplay();
        const banner = document.getElementById("tutorialBanner");
        if (banner) {
            banner.style.display = "block";
            banner.innerHTML = `<strong>🎓 Welcome Tour practice round</strong><span>Answer these 5 quick questions to see how quizzes work. This round is just for practice — it does not change your XP, coins or streak.</span>`;
        }
        loadQuestion();
        document.getElementById("nextBtn").onclick = nextQuestion;
        document.getElementById("prevBtn").onclick = prevQuestion;
        document.getElementById("submitBtn").onclick = submitQuiz;
        const btn = document.getElementById("submitBtn");
        if (btn) btn.textContent = "Submit Practice • See Results";
        document.getElementById("quizPercent").textContent = "0% answered";
        return;
    }

    // Library past-paper / topic-practice mode: subject/year from URL takes priority
    if (urlSubject) {
        selectedSubject = urlSubject;
        localStorage.setItem("tm_selectedSubject", urlSubject);
    } else {
        selectedSubject = localStorage.getItem("tm_selectedSubject") || "Technical Drawing";
    }

    // Group challenges and live events use the normal quiz flow; their points
    // come from the server-verified score when the attempt is saved.
    if (isGroupMode && groupIdFilter) {
        const moodEl = document.getElementById("quizMood");
        if (moodEl) moodEl.textContent = `Group Challenge • ${selectedSubject} • Points count for your group`;
    }
    if (isEventMode && eventIdFilter) {
        const moodEl = document.getElementById("quizMood");
        if (moodEl) moodEl.textContent = `Live Event • ${selectedSubject} • Points count for the leaderboard`;
    }

    // Topic practice shows dedicated header / untimed
    if (isTopicMode && topicFilter) {
        const moodEl = document.getElementById("quizMood");
        if (moodEl) moodEl.textContent = `${topicFilter} • Practice • Untimed`;
    }
    if (isTopicMode && urlUnit) {
        const unit = (typeof scienceUnitTopics !== "undefined" && scienceUnitTopics[urlUnit]) || null;
        const moodEl = document.getElementById("quizMood");
        if (moodEl) moodEl.textContent = unit ? `Unit ${unit.label} • ${unit.theme} • Practice • Untimed` : "Unit Practice • Untimed";
    }
    if (isTopicMode && urlUnitGrade) {
        const units = (typeof scienceUnitTopics !== "undefined") ? Object.values(scienceUnitTopics).filter(u => u.grade === urlUnitGrade) : [];
        const topicCount = units.reduce((n, u) => n + u.topics.length, 0);
        const moodEl = document.getElementById("quizMood");
        if (moodEl) moodEl.textContent = `All Units • ${escapeHtml(String(urlUnitGrade))} • ${topicCount} topics • Untimed`;
    }
    if (isPaperMode && paperYear) {
        const moodEl = document.getElementById("quizMood");
        if (moodEl) moodEl.textContent = `Past Paper ${paperYear} • ${selectedSubject} • Untimed`;
        const topicEl = document.getElementById("questionTopic");
        // topic will be updated per question to include year
    }

    // ---- Online-only subjects are blocked while the device is offline ----
    if (typeof TMSubjects !== "undefined" && !TMSubjects.isAvailable(selectedSubject)) {
        document.querySelector(".glass-card").innerHTML = `<h4>${escapeHtml(selectedSubject)} is online only</h4><p>Connect to the internet to practise ${escapeHtml(selectedSubject)}. ${escapeHtml(TMSubjects.offlineSummary())} work offline.</p><button class="glass-btn" type="button" onclick="location.reload()">Try again when online</button><a href="dashboard.html" class="secondary-btn ms-2">Back to Dashboard</a>`;
        const timerEl = document.getElementById("timer");
        if (timerEl) timerEl.textContent = "Online only";
        return;
    }

    if (!isPaperMode && !Storage.canAccessSubject(quizUser, selectedSubject)) {
        const firstAllowed = (Storage.filterAllowedSubjects(quizUser, [{ name: "Technical Drawing" }, { name: "English" }, { name: "Maths" }, { name: "Science" }, { name: "SES" }])[0] || {}).name;
        if (firstAllowed) { selectedSubject = firstAllowed; localStorage.setItem("tm_selectedSubject", firstAllowed); }
        else {
            document.querySelector(".glass-card").innerHTML = `<h4>No subjects available</h4><p>Your admin has not given you access to any subjects yet.</p><a href="dashboard.html" class="glass-btn">Back to Dashboard</a>`;
            document.getElementById("timer").textContent = "No quiz";
            return;
        }
    }

    // ---- EXAM PREP GUARD: free for Technical Drawing, coin-unlocked otherwise ----
    if (isExamPrep && !Storage.isFeatureAvailableForSubject(quizUser, "exam_prep", selectedSubject)) {
        document.querySelector(".glass-card").innerHTML = `<h4>🔒 Exam Prep is locked</h4><p>Unlock it on your dashboard using gold coins earned from quizzes, then return to start the timed WAEC-style exam. Exam Prep is always free for Technical Drawing.</p><a href="dashboard.html" class="glass-btn">Back to Dashboard</a>`;
        document.getElementById("timer").textContent = "Locked";
        return;
    }

    const profile = quizUser.profile || TM_DEFAULT_PROFILE;
    let questionBank = [];

    // ---- PAPER MODE: load exact year paper via catalog slice ----
    if (isPaperMode && paperYear) {
        try {
            if (typeof getPaperQuestions === "function") {
                const paperQs = getPaperQuestions(selectedSubject, paperYear);
                if (paperQs && paperQs.length) questionBank = paperQs.map(q => ({ subject: selectedSubject, year: Number(paperYear), ...q }));
            }
        } catch (_) {}
        // fallback: if catalog not loaded, try direct slice from Questions
        if (!questionBank.length && selectedSubject === "Technical Drawing" && typeof Questions !== "undefined") {
            if (typeof getPaperMeta === "function") {
                const meta = getPaperMeta(selectedSubject, paperYear);
                if (meta) questionBank = Questions.slice(meta.start, meta.end).map(q => ({ subject: selectedSubject, year: Number(paperYear), ...q }));
            } else {
                questionBank = Questions.map(q => ({ subject: selectedSubject, year: Number(paperYear), ...q }));
            }
        }
        // still empty? fallback to generic bank
    }

    // ---- RETRY WRONG MODE: reload only the questions the user got wrong ----
    if (isRetryWrong && !questionBank.length) {
        try {
            const stored = JSON.parse(localStorage.getItem("tm_retryWrong") || "null");
            if (stored?.questions?.length) {
                selectedSubject = stored.subject || selectedSubject;
                questionBank = stored.questions.map(q => ({ subject: selectedSubject, ...q }));
                localStorage.removeItem("tm_retryWrong");
            }
        } catch (_) {}
        if (!questionBank.length) {
            document.querySelector(".glass-card").innerHTML = `<h4>No wrong answers to retry</h4><p>Take a quiz first, then retry the ones you missed.</p><a href="dashboard.html" class="glass-btn">Back to Dashboard</a>`;
            document.getElementById("timer").textContent = "No quiz";
            return;
        }
    }

    // ---- NORMAL QUIZ MODE ----
    if (!questionBank.length && !isPaperMode && !isExamPrep) {
        let cloudQuestions = [];
        try {
            const data = await API.questions(selectedSubject);
            cloudQuestions = data.questions || [];
        } catch (_) {}

        const localBanks = {
            "Technical Drawing": typeof Questions !== "undefined" ? Questions : [],
            "English": typeof EnglishQuestions !== "undefined" ? EnglishQuestions : [],
            "Maths": typeof MathsQuestions !== "undefined" ? MathsQuestions : [],
            "Science": typeof ScienceQuestions !== "undefined" ? ScienceQuestions : [],
            "SES": typeof SESQuestions !== "undefined" ? SESQuestions : []
        };
        const bankQuestions = localBanks[selectedSubject] || [];
        let baseQuestions = bankQuestions.map(q => ({ subject: selectedSubject, ...q }));
        questionBank = [...baseQuestions, ...cloudQuestions].filter(q => !q.subject || q.subject === selectedSubject);
        try {
            const ev = await API.events(selectedSubject);
            const active = (ev.events || []).find(e => e.type === "test_week" || e.type === "exam");
            if (active?.question_ids) {
                const ids = JSON.parse(active.question_ids || "[]");
                if (ids.length) questionBank = questionBank.filter(q => ids.includes(q.id));
            }
        } catch (_) {}
        // Topic practice: only questions from this exact book topic
        if (isTopicMode && topicFilter) {
            questionBank = questionBank.filter(q => topicForQuestion(q) === topicFilter);
        }
        // Unit-level practice (Foundation Science): cover every topic in the unit
        if (isTopicMode && urlUnit) {
            const unit = (typeof scienceUnitTopics !== "undefined" && scienceUnitTopics[urlUnit]) || null;
            const unitTopics = unit ? unit.topics.map(t => t.quizTopic).filter(Boolean) : [];
            if (unitTopics.length) {
                questionBank = questionBank.filter(q => unitTopics.indexOf(q.topic) !== -1);
            }
        }
        // Grade-level all-units practice: one quiz covering every unit/topic in the grade
        if (isTopicMode && urlUnitGrade) {
            const gradeData = (typeof scienceUnitTopics !== "undefined") ? Object.values(scienceUnitTopics).filter(u => u.gradeId === urlUnitGrade || u.grade === urlUnitGrade) : [];
            const gradeTopics = gradeData.reduce((acc, u) => acc.concat(u.topics.map(t => t.quizTopic).filter(Boolean)), []);
            if (gradeTopics.length) {
                questionBank = questionBank.filter(q => gradeTopics.indexOf(q.topic) !== -1);
            }
        }
    }

    // ---- EXAM PREP MODE: full-length timed simulation ----
    if (isExamPrep && !questionBank.length) {
        let cloudQuestions = [];
        try {
            const data = await API.questions(selectedSubject);
            cloudQuestions = data.questions || [];
        } catch (_) {}
        const localBanks = {
            "Technical Drawing": typeof Questions !== "undefined" ? Questions : [],
            "English": typeof EnglishQuestions !== "undefined" ? EnglishQuestions : [],
            "Maths": typeof MathsQuestions !== "undefined" ? MathsQuestions : [],
            "Science": typeof ScienceQuestions !== "undefined" ? ScienceQuestions : [],
            "SES": typeof SESQuestions !== "undefined" ? SESQuestions : []
        };
        // Build the exam pool from EVERY past paper for the subject (explicit
        // year banks included, e.g. 2019/2021/2022/2025 for Technical Drawing),
        // deduped by question text so older slice duplicates don't repeat.
        questionBank = [];
        const seenText = new Set();
        const normText = s => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
        const addToBank = (q, year) => {
            if (!q) return;
            // Diagrams reuse boilerplate wording ("The figure above is...") with
            // different images, so the image path is part of the identity.
            const key = normText(q.question) + "|" + String(q.image || "").trim().toLowerCase();
            if (key !== "|" && seenText.has(key)) return;
            if (key !== "|") seenText.add(key);
            questionBank.push({ subject: selectedSubject, ...q, year: q.year || year || 0 });
        };
        const catalog = (typeof window.PaperCatalog !== "undefined" ? window.PaperCatalog : [])
            .filter(p => p.subject === selectedSubject);
        if (selectedSubject === "Technical Drawing" && catalog.length && typeof getPaperQuestions === "function") {
            catalog.forEach(p => {
                (getPaperQuestions(selectedSubject, p.year) || []).forEach(q => addToBank(q, p.year));
            });
        } else {
            (localBanks[selectedSubject] || []).forEach(q => addToBank(q, q.year));
        }
        cloudQuestions.filter(q => !q.subject || q.subject === selectedSubject).forEach(q => addToBank(q, q.year));
        if (!questionBank.length) {
            document.querySelector(".glass-card").innerHTML = `<h4>No exam questions available for ${escapeHtml(selectedSubject)}</h4><p>Ask the admin to add questions for this subject.</p><a href="dashboard.html" class="glass-btn">Back to Dashboard</a>`;
            document.getElementById("timer").textContent = "No exam";
            return;
        }
        selectedQuestions = selectedSubject === "English" && typeof sortByEnglishSyllabus === "function"
            ? sortByEnglishSyllabus(selectEnglishQuestions(questionBank, questionBank.length, "tm_lastPassages_exam_prep"))
            : selectedSubject === "Technical Drawing" && typeof sortBySyllabus === "function"
              ? sortBySyllabus([...questionBank])
              : selectedSubject === "SES" && typeof sortBySesSyllabus === "function"
                ? sortBySesSyllabus([...questionBank])
                : shuffle([...questionBank]);
        // Tag every question with its syllabus topic so the per-topic ticks,
        // topic stats and dashboard progress map all use the same names.
        selectedQuestions = selectedQuestions.map(q => ({ ...q, topic: examPrepTopicFor(q) }));
        examTopicPlan = buildExamTopicPlan(selectedQuestions);
        markPassageFirsts(selectedQuestions);
        userAnswers = new Array(selectedQuestions.length).fill(null);
        // 90 seconds per question (WAEC-style objective pacing)
        timeLeft = selectedQuestions.length * 90;
        updateTimerDisplay();
        startTimer();
        const moodEl = document.getElementById("quizMood");
        if (moodEl) moodEl.textContent = `WAEC Exam Prep • ${selectedSubject} • Timed`;
        loadQuestion();
        document.getElementById("nextBtn").onclick = nextQuestion;
        document.getElementById("prevBtn").onclick = prevQuestion;
        document.getElementById("submitBtn").onclick = submitQuiz;
        const btn = document.getElementById("submitBtn");
        if (btn) btn.textContent = "Submit Exam Prep • Review & Explanations";
        document.getElementById("quizPercent").textContent = "0% answered";
        return;
    }

    // paper fallback if still empty (e.g., other subject without catalog)
    if (!questionBank.length && isPaperMode) {
        const localBanks = {
            "Technical Drawing": typeof Questions !== "undefined" ? Questions : [],
            "English": typeof EnglishQuestions !== "undefined" ? EnglishQuestions : [],
            "Maths": typeof MathsQuestions !== "undefined" ? MathsQuestions : [],
            "Science": typeof ScienceQuestions !== "undefined" ? ScienceQuestions : [],
            "SES": typeof SESQuestions !== "undefined" ? SESQuestions : []
        };
        const pool = localBanks[selectedSubject] || [];
        questionBank = pool.slice(0, 20).map(q => ({ subject: selectedSubject, year: Number(paperYear) || 0, ...q }));
    }

    if (!questionBank.length) {
        const isEmptyTopic = isTopicMode && topicFilter;
        document.querySelector(".glass-card").innerHTML = `
            <h4>${isEmptyTopic ? `No questions in "${escapeHtml(topicFilter)}" yet` : `No questions available for ${escapeHtml(selectedSubject)}${isPaperMode && paperYear ? ` - ${escapeHtml(paperYear)}` : ""}`}</h4>
            <p>${isEmptyTopic ? "This topic is in the book but no quiz questions have been written for it yet." : "Ask the admin or assigned teacher to add questions for this subject."}</p>
            <a href="${isTopicMode ? "library.html" : isPaperMode ? "library.html?tab=papers" : "dashboard.html"}" class="glass-btn">Back to Library</a>`;
        document.getElementById("timer").textContent = isPaperMode || isTopicMode ? "Untimed" : "No quiz";
        return;
    }

    if (isTopicMode) {
        // Passage topics (Comprehension / Summary): serve at least
        // MIN_ENGLISH_PASSAGES full static passage sets per attempt, rotating
        // so each visit brings new passages. Other topics: every question for
        // the topic, shuffled, untimed.
        const pick = pickPassageSets(questionBank, passageFilter);
        if (pick) {
            // Keep WASSCE passage order (not shuffled): read Q1..Qn of each
            // passage in turn, then Submit.
            selectedQuestions = [...pick.questions];
            activePassageTitle = pick.titles[0] || null;
            activePassageTitles = pick.titles.slice();
        } else {
            selectedQuestions = shuffle([...questionBank]);
            activePassageTitle = null;
            activePassageTitles = [];
        }
        userAnswers = new Array(selectedQuestions.length).fill(null);
        timeLeft = 0;
        updateTimerDisplay();
        const moodEl = document.getElementById("quizMood");
        if (moodEl && activePassageTitle) {
            moodEl.textContent = activePassageTitles.length > 1
                ? `${topicFilter} • ${activePassageTitles.length} passages • Untimed`
                : `${topicFilter} • ${activePassageTitle} • Untimed`;
        }
    } else if (isPaperMode) {
        // Paper = full set, original order (not shuffled) to mimic real paper
        selectedQuestions = [...questionBank];
        // keep original order for paper realism; optionally shuffle could be toggle but spec says attempt specific paper in order
        userAnswers = new Array(selectedQuestions.length).fill(null);
        timeLeft = 0;
        updateTimerDisplay();
        // show paper info bar
        const bar = document.getElementById("quizProgressBar");
        if (bar) { /* width updated via updateQuizProgress */ }
    } else {
        const questionCount = Math.max(1, Math.min(Number(profile.quizLength || 15), questionBank.length));
        selectedQuestions = selectedSubject === "English"
            ? selectEnglishQuestions(questionBank, questionCount, "tm_lastPassages_mixed")
            : shuffle([...questionBank]).slice(0, questionCount);
        userAnswers = new Array(selectedQuestions.length).fill(null);
        timeLeft = timerSeconds(profile.timerMode);
        updateTimerDisplay();
        if (timeLeft > 0) startTimer();
    }

    markPassageFirsts(selectedQuestions);
    loadQuestion();
    document.getElementById("nextBtn").onclick = nextQuestion;
    document.getElementById("prevBtn").onclick = prevQuestion;
    document.getElementById("submitBtn").onclick = submitQuiz;
    // paper mode: update submit label
    if (isPaperMode) {
        const btn = document.getElementById("submitBtn");
        if (btn) btn.textContent = `Submit Paper ${paperYear} • Review & Explanations`;
    }
    if (isTopicMode && topicFilter) {
        const btn = document.getElementById("submitBtn");
        if (btn) btn.textContent = activePassageTitles.length > 1
        ? `Submit ${activePassageTitles.length} Passages • Review & Explanations`
        : activePassageTitle ? `Submit ${activePassageTitle} • Review & Explanations` : `Finish ${topicFilter} • Review & Explanations`;
    }
});

const INSTRUCTION_PREFIXES = [
    "Choose the correct word",
    "Choose the correct form",
    "Choose the correct pronoun",
    "Choose the correct preposition",
    "Choose the correct punctuation",
    "Choose the correct tag",
    "Choose the correct arrangement",
    "Choose the word that best fits",
    "Choose the word that best completes the sentence",
    "Choose the word nearest in meaning",
    "Choose the word opposite in meaning",
    "Choose the best interpretation",
    "Solve for x"
];

function splitInstruction(questionText) {
    for (const prefix of INSTRUCTION_PREFIXES) {
        if (!questionText.startsWith(prefix)) continue;
        // everything up to the first ": " is the instruction, so qualifiers such as
        // "Choose the word that best fits gap 71: ..." are handled too
        const colon = questionText.indexOf(": ");
        if (colon === -1) continue;
        return { instruction: questionText.slice(0, colon + 1), body: questionText.slice(colon + 2) };
    }
    return null;
}

function escapeHtml(str) {
    return String(str == null ? "" : str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function escapeRegex(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isOffline() { return navigator.onLine === false; }

function subjectSlug(subject) {
    return String(subject || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "general";
}

// Diagrams are shown in the quiz above the question text. Questions without a
// diagram hide the area completely; a diagram that fails to load shows the
// expected path so the missing file can be spotted and added.
function renderQuestionImage(imageUrl, suggestedPath) {
    const container = document.getElementById("questionImage");
    if (!container) return;
    container.innerHTML = "";
    if (!imageUrl || String(imageUrl).trim() === "") {
        container.style.display = "none";
        return;
    }
    container.style.display = "block";
    const img = document.createElement("img");
    img.className = "img-fluid rounded shadow";
    img.style.maxHeight = "300px";
    img.alt = "Question diagram";
    img.src = imageUrl;
    img.onerror = () => {
        container.innerHTML = `<div class="tm-sci-placeholder"><div class="tm-sci-emoji">🖼️</div><div class="tm-sci-path">${escapeHtml(suggestedPath || imageUrl)}</div><div class="tm-sci-hint">Diagram not found — add the image at this path.</div></div>`;
    };
    container.appendChild(img);
}

function partLabelHtml(text, keywords) {
    if (!keywords || !keywords.length) return text;
    let html = text;
    [...keywords].sort((a, b) => b.length - a.length).forEach(k => {
        if (!k) return;
        const needle = escapeRegex(String(k));
        try {
            const re = new RegExp(`\\b(${needle})\\b`, "gi");
            html = html.replace(re, `<span class="question-part-label">$1</span>`);
        } catch (_) {}
    });
    return html;
}

// Vocabulary-in-passage: every "meaning as used" word for this passage is
// shown bold in the theme colour, so learners can spot it while reading.
// Words are collected from all questions in the current passage set
// (minimum five per comprehension passage).
function passageVocabWords(passageId, fallbackWord) {
    const words = [];
    try {
        (selectedQuestions || []).forEach(q => {
            if (q && q.passageId === passageId && q.targetWord) words.push(q.targetWord);
        });
    } catch (_) {}
    if (!words.length && fallbackWord) words.push(fallbackWord);
    // longest first so phrases win over single words; de-duplicated
    return [...new Set(words)].sort((a, b) => b.length - a.length);
}

function highlightPassageText(passage, words) {
    let html = escapeHtml(passage);
    (words || []).forEach(w => {
        if (!w) return;
        const needle = escapeRegex(escapeHtml(w));
        try {
            const re = new RegExp(`\\b(${needle})\\b`, "gi");
            html = html.replace(re, `<strong class="passage-vocab">$1</strong>`);
        } catch (_) {}
    });
    return html;
}

// Each passage is printed ONCE per attempt: the first question of a passage
// shows the full text, the remaining questions of that same passage show a
// collapsed "tap to re-read" box instead of repeating the whole passage.
function markPassageFirsts(questions) {
    const seen = new Set();
    (questions || []).forEach(q => {
        if (!q) return;
        const pid = q.passageId ? q.passageId : null;
        q.__passageFirst = pid ? !seen.has(pid) : true;
        if (pid) seen.add(pid);
    });
}

function renderPassage(question) {
    const box = document.getElementById("questionPassage");
    if (!box) return;
    if (!question.passage) {
        box.innerHTML = "";
        box.style.display = "none";
        return;
    }
    const words = passageVocabWords(question.passageId, question.targetWord);
    const text = `<div class="passage-text">${highlightPassageText(question.passage, words)}</div>`;
    if (question.__passageFirst) {
        box.innerHTML = `<div class="passage-label">Passage</div>${text}`;
        box.style.display = "block";
        return;
    }
    const title = question.passageTitle || "Passage";
    box.innerHTML = `<details class="paper-passage"><summary>\u{1F4D6} ${escapeHtml(title)} (shown above - tap to re-read)</summary>${text}</details>`;
    box.style.display = "block";
}

function renderQuestionText(question) {
    const instructionEl = document.getElementById("questionInstruction");
    const textEl = document.getElementById("questionText");
    const split = splitInstruction(question.question);

    if (!split) {
        if (instructionEl) instructionEl.style.display = "none";
        // Vocabulary-in-context: the tested word stands out bold in theme colour.
        const body = escapeHtml(question.question);
        let highlighted = body;
        if (question.targetWord) {
            const escaped = escapeHtml(question.targetWord);
            const pos = body.indexOf(escaped);
            highlighted = pos !== -1
                ? body.slice(0, pos) + `<span class="question-target">${escaped}</span>` + body.slice(pos + escaped.length)
                : body;
        }
        // Diagram part labels: theme colour + bold + italic, across all subjects.
        highlighted = partLabelHtml(highlighted, question.partKeywords);
        textEl.innerHTML = highlighted;
        return;
    }

    if (instructionEl) {
        instructionEl.textContent = split.instruction;
        instructionEl.style.display = "";
    }

    let body = escapeHtml(split.body);
    if (question.targetWord) {
        const escaped = escapeHtml(question.targetWord);
        const pos = body.indexOf(escaped);
        if (pos !== -1) {
            body = body.slice(0, pos)
                + `<span class="question-target">${escaped}</span>`
                + body.slice(pos + escaped.length);
        }
    }
    // Diagram part labels: theme colour + bold + italic, across all subjects.
    body = partLabelHtml(body, question.partKeywords);
    textEl.innerHTML = body;
}

function loadQuestion() {
    const q = selectedQuestions[currentIndex];
    const topic = topicForQuestion(q);
    const passageLabel = activePassageTitles.length > 1
        ? (q.passageTitle || activePassageTitle)
        : activePassageTitle;
    document.getElementById("questionNumber").textContent = `Question ${currentIndex + 1} of ${selectedQuestions.length}${isPaperMode && paperYear ? ` • Paper ${paperYear}` : ""}${isTopicMode && passageLabel ? ` • ${passageLabel}` : ""}`;
    document.getElementById("questionTopic").textContent = `${selectedSubject}${q.year ? ` • ${q.year}` : ""} • ${topic}`;
    renderPassage(q);
    renderQuestionText(q);
    updateQuizProgress();

    // Question diagrams are shown above the question text in the quiz.
    const suggestedPath = `images/${subjectSlug(selectedSubject)}/${subjectSlug(topic)}/q${currentIndex + 1}.png`;
    renderQuestionImage(q.image, suggestedPath);

    const feedback = document.getElementById("instantFeedback");
    feedback.textContent = "";
    feedback.className = "quiz-feedback";
    const container = document.getElementById("optionsContainer");
    container.innerHTML = "";

    q.options.forEach((opt, index) => {
        const button = document.createElement("button");
        button.className = "option-btn w-100 mb-3 p-3 text-start";
        // Diagram part labels: theme colour + bold + italic, across all subjects.
        button.innerHTML = partLabelHtml(escapeHtml(opt), q.partKeywords);
        if (userAnswers[currentIndex] === index) button.classList.add("selected-option");
        button.onclick = () => {
            userAnswers[currentIndex] = index;
            if (isTutorial || (quizUser.profile || {}).feedbackMode === "instant") {
                showInstantFeedback(q, index);
                markAnsweredOptions(container, q, index);
                updateQuizProgress();
            } else loadQuestion();
        };
        container.appendChild(button);
    });

    if ((isTutorial || (quizUser.profile || {}).feedbackMode === "instant") && userAnswers[currentIndex] !== null) {
        showInstantFeedback(q, userAnswers[currentIndex]);
        markAnsweredOptions(container, q, userAnswers[currentIndex]);
    }
    document.getElementById("prevBtn").disabled = currentIndex === 0;
    document.getElementById("nextBtn").disabled = currentIndex === selectedQuestions.length - 1;
}

function showInstantFeedback(question, answerIndex) {
    const feedback = document.getElementById("instantFeedback");
    const correct = answerIndex === question.correct;
    const base = correct ? "Correct. Nice hit." : `Not quite. Correct answer: ${question.options[question.correct]}`;
    feedback.textContent = (isTutorial && question.explanation) ? `${base} — ${question.explanation}` : base;
    feedback.className = `quiz-feedback ${correct ? "good" : "needs-work"}`;
}

function markAnsweredOptions(container, question, answerIndex) {
    [...container.children].forEach((button, index) => {
        button.classList.toggle("selected-option", index === answerIndex);
        button.classList.toggle("correct-option", index === question.correct);
        button.classList.toggle("wrong-option", index === answerIndex && index !== question.correct);
    });
}

function updateQuizProgress() {
    const answered = userAnswers.filter(v => v !== null).length;
    const percent = Math.round(((currentIndex + 1) / selectedQuestions.length) * 100);
    const answerPercent = Math.round((answered / selectedQuestions.length) * 100);
    const bar = document.getElementById("quizProgressBar");
    const label = document.getElementById("quizPercent");
    const mood = document.getElementById("quizMood");
    if (bar) { bar.style.width = percent + "%"; bar.textContent = `${currentIndex + 1}/${selectedQuestions.length}`; }
    if (label) label.textContent = `${answerPercent}% answered`;
    if (mood) {
        if (isTutorial) mood.textContent = `🎓 Practice round • ${answerPercent}% answered`;
        else if (isExamPrep) mood.textContent = `🎯 WAEC Exam Prep • ${selectedSubject} • ${answerPercent}% answered • Timed`;
        else if (isTopicMode && topicFilter) mood.textContent = activePassageTitles.length > 1
            ? `${topicFilter} • ${activePassageTitles.length} passages • ${answerPercent}% answered • Untimed`
            : activePassageTitle ? `${topicFilter} • ${activePassageTitle} • ${answerPercent}% answered • Untimed` : `${topicFilter} • ${answerPercent}% answered • Untimed`;
        else if (isPaperMode) mood.textContent = paperYear ? `Paper ${paperYear} • ${answerPercent}% answered • Untimed` : `${answerPercent}% answered • Untimed`;
        else mood.textContent = answerPercent >= 100 ? "Ready to submit like a legend" : answered >= selectedQuestions.length / 2 ? "Keep attacking the questions" : "Monster Arena Live";
    }
    renderSyllabusTicker();
}

function nextQuestion() { if (currentIndex < selectedQuestions.length - 1) { currentIndex++; loadQuestion(); } }
function prevQuestion() { if (currentIndex > 0) { currentIndex--; loadQuestion(); } }
function startTimer() {
    timerInterval = setInterval(() => {
        timeLeft--; updateTimerDisplay();
        if (timeLeft <= 0) { clearInterval(timerInterval); submitQuiz(); }
    }, 1000);
}
function updateTimerDisplay() {
    const el = document.getElementById("timer");
    if (!el) return;
    if (isTutorial) { el.textContent = "Practice"; return; }
    if (isPaperMode) { el.textContent = paperYear ? `Paper ${paperYear} • Untimed` : "Untimed • No limit"; return; }
    if (isTopicMode) { el.textContent = "Untimed"; return; }
    if (isExamPrep) {
        if (timeLeft <= 0) { el.textContent = "Time's up"; return; }
        const hours = Math.floor(timeLeft / 3600);
        const minutes = Math.floor((timeLeft % 3600) / 60);
        const seconds = timeLeft % 60;
        el.textContent = hours > 0
            ? `${hours}h ${minutes}m left`
            : `${minutes}:${seconds < 10 ? "0" : ""}${seconds}`;
        return;
    }
    if (timeLeft <= 0) { el.textContent = "Relaxed"; return; }
    const minutes = Math.floor(timeLeft / 60);
    const seconds = timeLeft % 60;
    el.textContent = `${minutes}:${seconds < 10 ? "0" : ""}${seconds}`;
}

async function submitQuiz() {
    clearInterval(timerInterval);
    let correctCount = 0;
    const topicResults = selectedQuestions.map((q, index) => {
        const rawAnswer = userAnswers[index];
        const answered = rawAnswer !== null && rawAnswer !== undefined && rawAnswer !== "";
        const answer = answered ? Number(rawAnswer) : -1;
        const correct = Number.isInteger(answer) && answer >= 0 && answer === Number(q.correct);
        if (correct) correctCount++;
        return {
            subject: selectedSubject,
            topic: topicForQuestion(q),
            questionId: q.id ? String(q.id) : "",
            questionKey: typeof Storage.questionKey === "function" ? Storage.questionKey(q) : "",
            answer: Number.isInteger(answer) && answer >= 0 ? answer : -1,
            correct
        };
    });
    const percentage = Math.round((correctCount / selectedQuestions.length) * 100);

    // Welcome Tour practice round: show Review flow, never award or change progress.
    if (isTutorial) {
        localStorage.removeItem("tm_lastPaper");
        localStorage.removeItem("tm_lastTopicResults");
        localStorage.setItem("tm_review", JSON.stringify({
            questions: selectedQuestions.map(q => ({ ...q, topic: topicForQuestion(q) })),
            userAnswers,
            meta: {
                mode: "tutorial",
                subject: "Tutorial",
                score: percentage,
                at: Date.now()
            }
        }));
        localStorage.setItem("tm_lastScore", percentage);
        window.location.href = "result.html?tutorial=1";
        return;
    }

    // tag paper result so result.html can show "Past Paper" badge + history
    if (isPaperMode) {
        localStorage.setItem("tm_lastPaper", JSON.stringify({ subject: selectedSubject, year: paperYear, total: selectedQuestions.length, mode: "paper", score: percentage }));
        try {
            const hist = JSON.parse(localStorage.getItem("tm_paperHistory") || "{}");
            hist[`${selectedSubject}__${paperYear}`] = { score: percentage, correct: correctCount, total: selectedQuestions.length, date: new Date().toISOString(), subject: selectedSubject, year: paperYear };
            localStorage.setItem("tm_paperHistory", JSON.stringify(hist));
        } catch {}
    } else {
        localStorage.removeItem("tm_lastPaper");
    }
    if (isExamPrep) refreshExamTopicPlan();
    await updateUserStats(percentage, topicResults);
    const attemptPassages = attemptPassageInfo();
    localStorage.setItem("tm_review", JSON.stringify({
        questions: selectedQuestions.map(q => ({ ...q, topic: topicForQuestion(q) })),
        userAnswers,
        meta: {
            mode: isGroupMode && groupIdFilter ? "group" : isEventMode && eventIdFilter ? "event" : isPaperMode ? "paper" : isTopicMode ? "topic" : isExamPrep ? "exam_prep" : "normal",
            subject: selectedSubject,
            year: paperYear,
            topic: topicFilter,
            note: noteFilter || null,
            passage: attemptPassages.ids[0] || passageFilter || null,
            passageTitle: attemptPassages.titles[0] || activePassageTitle || null,
            passageTitles: attemptPassages.titles,
            passageCount: attemptPassages.titles.length,
            groupId: isGroupMode && groupIdFilter ? groupIdFilter : null,
            eventId: isEventMode && eventIdFilter ? eventIdFilter : null,
            score: percentage,
            at: Date.now()
        }
    }));
    localStorage.setItem("tm_lastScore", percentage);
    localStorage.setItem("tm_lastTopicResults", JSON.stringify(topicResults));
    window.location.href = "result.html";
}

async function updateUserStats(score, topicResults) {
    const beforeUser = Storage.getCurrentUser();
    const beforeUnlocked = Storage.unlockedAvatars(beforeUser).map(a => a.id);
    localStorage.removeItem("tm_lastAvatarUnlock");
    localStorage.removeItem("tm_lastQuizContext");
    let savedToServer = false;
    const context = {};
    if (isGroupMode && groupIdFilter) context.groupId = groupIdFilter;
    if (isEventMode && eventIdFilter) context.eventId = eventIdFilter;
    try {
        // Send the attempt time so offline attempts replayed after UTC midnight
        // still advance the daily/weekly challenge they actually belong to.
        const data = await API.saveScore(score, topicResults, selectedSubject, Date.now(), context);
        Storage.adoptServerUser(data.user);
        savedToServer = !data.local;
        if (context.groupId || context.eventId) {
            try {
                localStorage.setItem("tm_lastQuizContext", JSON.stringify({
                    groupId: context.groupId || "",
                    eventId: context.eventId || "",
                    groupResult: data.groupResult || null,
                    eventResult: data.eventResult || null,
                    offline: false
                }));
            } catch (_) {}
        }
        // Keep the on-device challenge mirror and the result-screen summary in
        // sync with the verified attempt (server or local handler response).
        if (typeof TMChallenges !== "undefined") {
            const items = Array.isArray(data.challengeProgress) ? data.challengeProgress : [];
            if (items.length && TMChallenges.mirrorItems) TMChallenges.mirrorItems(items);
            if (TMChallenges.storeLastReward) {
                TMChallenges.storeLastReward({
                    xpGained: Number(data.xpGained ?? score),
                    boosted: Boolean(data.boosted),
                    challenges: items
                });
            }
        }
    } catch (_) {
        Storage.updateLocalStats(score, topicResults, selectedSubject);
        if (context.groupId || context.eventId) {
            try {
                localStorage.setItem("tm_lastQuizContext", JSON.stringify({
                    groupId: context.groupId || "",
                    eventId: context.eventId || "",
                    groupResult: null,
                    eventResult: null,
                    offline: true
                }));
            } catch (_) {}
        }
    }
    const afterUser = Storage.getCurrentUser();
    const afterUnlocked = Storage.unlockedAvatars(afterUser).map(a => a.id);
    const newAvatarId = afterUnlocked.find(id => !beforeUnlocked.includes(id));
    if (newAvatarId) {
        const avatar = TM_AVATARS.find(item => item.id === newAvatarId);
        localStorage.setItem("tm_lastAvatarUnlock", JSON.stringify(avatar || { id: newAvatarId, name: newAvatarId }));
    }

    if (afterUser.level > beforeUser.level) {
        let coins = 0;
        for (let level = beforeUser.level + 1; level <= afterUser.level; level++) {
            coins += Storage.levelRewardCoins ? Storage.levelRewardCoins(level) : Math.round(75 * level);
        }
        // The server already credited these coins when the score was saved.
        if (!savedToServer && Storage.addCoins) Storage.addCoins(coins);
        if (Storage.recordLevelCompletion) {
            Storage.recordLevelCompletion(beforeUser.level, afterUser.level, coins);
        } else {
            localStorage.setItem("tm_pendingLevelUp", JSON.stringify({
                from: beforeUser.level,
                to: afterUser.level,
                coins
            }));
        }
    }
}
