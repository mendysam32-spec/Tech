document.addEventListener("DOMContentLoaded", async () => {
    const user = Storage.getCurrentUser();
    if (!user) { window.location.href = "index.html"; return; }
    document.body.dataset.accent = user.profile?.accent || "blue";
    await hydrateSubjects();
    // tabs + search (defined early to avoid TDZ when activate calls applySearch)
    const tabNotes = document.getElementById("tabNotes");
    const tabPapers = document.getElementById("tabPapers");
    const tabTheory = document.getElementById("tabTheory");
    const panelNotes = document.getElementById("panelNotes");
    const panelPapers = document.getElementById("panelPapers");
    const panelTheory = document.getElementById("panelTheory");
    const searchInput = document.getElementById("librarySearch");
    const clearBtn = document.getElementById("clearSearch");
    function theoryAvailable() {
        return (document.getElementById("librarySubject")?.value || "") === "SES" && !!(window.sesTheory && window.sesTheory.length);
    }
    function syncTheoryTab() {
        const on = theoryAvailable();
        if (tabTheory) tabTheory.style.display = on ? "" : "none";
        if (!on && panelTheory && panelTheory.style.display !== "none") activate("notes");
        if (!on) hideTheoryDetail();
    }
    function applySearch() {
        const q = (searchInput?.value || "").trim().toLowerCase();
        if (clearBtn) clearBtn.style.display = q ? "" : "none";
        if (panelNotes && panelNotes.style.display !== "none") renderNotes(q);
        if (panelPapers && panelPapers.style.display !== "none") {
            if (!paperDetailVisible) renderPapers(q);
        }
        if (panelTheory && panelTheory.style.display !== "none") {
            if (!theoryDetailId) renderTheory(q);
        }
    }
    function activate(which) {
        if (which === "theory" && !theoryAvailable()) which = "notes";
        const isNotes = which === "notes";
        const isPapers = which === "papers";
        const isTheory = which === "theory";
        tabNotes.classList.toggle("active", isNotes);
        tabPapers.classList.toggle("active", isPapers);
        tabTheory?.classList.toggle("active", isTheory);
        panelNotes.style.display = isNotes ? "" : "none";
        panelPapers.style.display = isPapers ? "" : "none";
        if (panelTheory) panelTheory.style.display = isTheory ? "" : "none";
        localStorage.setItem("tm_libraryTab", which);
        hidePaperDetail();
        hideTheoryDetail();
        syncTheoryTab();
        applySearch();
    }
    tabNotes.addEventListener("click", () => activate("notes"));
    tabPapers.addEventListener("click", () => activate("papers"));
    tabTheory?.addEventListener("click", () => activate("theory"));
    const qs = new URLSearchParams(location.search);
    if (qs.get("tab") === "theory") {
        const sel = document.getElementById("librarySubject");
        if (sel && Array.from(sel.options).some(o => o.value === "SES")) {
            sel.value = "SES";
            localStorage.setItem("tm_selectedSubject", "SES");
        }
    }
    const initial = qs.get("tab") === "theory" ? "theory" : qs.get("tab") === "papers" ? "papers" : (localStorage.getItem("tm_libraryTab") || "notes");
    activate(initial);

    await renderNotes();
    renderPapers();
    renderTheory();

    document.getElementById("librarySubject").onchange = async e => {
        const subject = e.target.value;
        if (!TMSubjects.isAvailable(subject)) {
            TMSubjects.promptOnline(subject);
            await hydrateSubjects();
            return;
        }
        localStorage.setItem("tm_selectedSubject", subject);
        await renderNotes();
        renderPapers();
        syncTheoryTab();
        renderTheory();
        if (paperDetailVisible) hidePaperDetail();
    };
    if (!window.__tmLibraryNetworkBound) {
        window.__tmLibraryNetworkBound = true;
        TMSubjects.onChange(async () => {
            await hydrateSubjects();
            await renderNotes();
            renderPapers();
            syncTheoryTab();
            renderTheory();
        });
    }

    searchInput.addEventListener("input", applySearch);
    clearBtn.addEventListener("click", () => { searchInput.value = ""; applySearch(); searchInput.focus(); });

    // expose applySearch globally for hydrations
    window._libraryApplySearch = applySearch;

    // detail controls
    document.getElementById("backToPapers").addEventListener("click", hidePaperDetail);
    document.getElementById("detailPrintBtn").addEventListener("click", () => window.print());
    document.getElementById("detailToggleAnswers").addEventListener("click", () => {
        detailShowAnswers = !detailShowAnswers;
        renderPaperDetail(detailSubject, detailYear, detailShowAnswers);
    });
    document.getElementById("detailAttemptBtn").addEventListener("click", () => {
        if (detailSubject && detailYear) attemptPaper(detailSubject, detailYear);
    });

    // SES theory (read-only reference, optional cloud override from the control center)
    document.getElementById("backToTheory")?.addEventListener("click", hideTheoryDetail);
    document.getElementById("theoryToggleAnswers")?.addEventListener("click", () => {
        theoryShowAnswers = !theoryShowAnswers;
        if (theoryDetailId) renderTheoryDetail(theoryDetailId);
    });

    // deep link ?note=<topicId> or ?grade=<gradeId> jumps straight into the Science / SES / English Book
    const deepNote = qs.get("note") || qs.get("topic");
    const deepGrade = qs.get("grade");
    if (qs.get("book") === "foundation") { scienceBookMode = "foundation"; localStorage.setItem("tm_scienceBook", "foundation"); }
    if (deepNote || deepGrade) {
        const sel = document.getElementById("librarySubject");
        const key = String(deepNote || deepGrade || "");
        const isSes = key.startsWith("ses-");
        const isEng = key.startsWith("eng-");
        const isFs = key.startsWith("fs-");
        const target = isSes ? "SES" : isEng ? "English" : "Science";
        if (sel.value !== target) { sel.value = target; localStorage.setItem("tm_selectedSubject", target); }
        if (isFs) { scienceBookMode = "foundation"; localStorage.setItem("tm_scienceBook", "foundation"); }
        activate("notes");
        await renderNotes();
        renderPapers();
        if (deepNote) {
            if (isSes) window.openSesTopic(deepNote);
            else if (isEng) window.openEnglishTopic(deepNote);
            else window.openScienceTopic(isFs ? deepNote.slice(3) : deepNote);
        } else {
            if (isSes) window.openSesGrade(deepGrade);
            else if (isEng) window.openEnglishGrade(deepGrade);
            else window.openScienceGrade(isFs ? deepGrade.slice(3) : deepGrade);
        }
        return;
    }

    // deep link ?year=2026 or ?view=2026 to jump to papers + detail
    const deepYear = qs.get("view") || qs.get("year");
    if (deepYear) {
        activate("papers");
        // need subject from query or selected
        const sub = qs.get("subject") || document.getElementById("librarySubject").value || "Technical Drawing";
        // defer until papers rendered
        setTimeout(() => viewPaper(sub, deepYear), 300);
    } else if (qs.get("tab") === "papers") {
        activate("papers");
    }
});

function escapeHTML(value) {
    return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#039;");
}

// Passage vocabulary highlight: bold + theme colour for every
// "as used in the passage" word (minimum five per comprehension passage).
function passageVocabHighlight(passage, allQuestions, passageId, fallbackWord) {
    const words = [];
    (allQuestions || []).forEach(item => {
        if (item && item.passageId === passageId && item.targetWord) words.push(item.targetWord);
    });
    if (!words.length && fallbackWord) words.push(fallbackWord);
    const unique = [...new Set(words)].sort((a, b) => b.length - a.length);
    let html = escapeHTML(passage);
    unique.forEach(w => {
        if (!w) return;
        try {
            const needle = escapeHTML(w).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            const re = new RegExp(`\\b(${needle})\\b`, "gi");
            html = html.replace(re, `<strong class="passage-vocab">$1</strong>`);
        } catch (_) {}
    });
    return html;
}
function renderList(title, items) {
    if (!Array.isArray(items) || !items.length) return "";
    return `<div class="study-section"><h6>${escapeHTML(title)}</h6><ul>${items.map(x => `<li>${escapeHTML(x)}</li>`).join("")}</ul></div>`;
}
// Render a "Term: definition" list item with the term bold + theme colour.
function renderDefItem(text) {
    const raw = escapeHTML(String(text ?? "").trim());
    const colon = raw.indexOf(":");
    if (colon > 0) {
        const term = raw.slice(0, colon).trim();
        const rest = raw.slice(colon).trim();
        return `<li><span class="term-def">${term}:</span> ${rest}</li>`;
    }
    return `<li>${raw}</li>`;
}
function renderDefList(title, items) {
    if (!Array.isArray(items) || !items.length) return "";
    return `<div class="study-section"><h6>${escapeHTML(title)}</h6><ul>${items.map(renderDefItem).join("")}</ul></div>`;
}
// English syllabus detail overlay (data/english-notes-detail.js): the deep
// syllabus framing, the rules the examiner tests and the worked examples.
function englishDetail(source) {
    const map = (typeof window !== "undefined" && window.englishNotesDetail) || {};
    if (!source || !source.title) return null;
    return map[source.title] || null;
}
function englishMergedTopic(topic) {
    const detail = englishDetail(topic);
    if (!detail) return topic || {};
    const merged = Object.assign({}, topic || {});
    ["explanation", "points", "definitions", "rules", "examples", "waecFocus", "memoryTip"].forEach(key => {
        const value = detail[key];
        if (value && (!Array.isArray(value) || value.length)) merged[key] = value;
    });
    return merged;
}
// Worked examples carry ✗ / ✓ markers - the wrong form reads red,
// the corrected form reads green.
function renderExampleText(value) {
    const raw = String(value ?? "").trim();
    if (!raw) return "";
    const parts = raw.split(/(✗|✓)/).filter(p => p !== "");
    let html = "";
    let cls = "";
    parts.forEach(part => {
        if (part === "✗" || part === "✓") {
            cls = part === "✗" ? "ex-bad" : "ex-good";
            html += `<span class="ex-mark ${cls}">${part}</span> `;
        } else {
            const text = escapeHTML(part.trim());
            html += cls ? `<span class="${cls}">${text}</span> ` : text;
        }
    });
    return html.trim();
}
function renderExampleList(title, items) {
    if (!Array.isArray(items) || !items.length) return "";
    return `<div class="study-section"><h6>${escapeHTML(title)}</h6><ul class="example-list">${items.map(x => `<li>${renderExampleText(x)}</li>`).join("")}</ul></div>`;
}
// Every note / topic picture goes through the shared resolver
// (data/note-images.js + images/notes/<key>.png convention), so replacing a
// file is enough - the app picks it up on the next load.
function noteArt(subject, note) {
    if (typeof NoteImages === "undefined") {
        return note.image
            ? `<img src="${escapeHTML(note.image)}" alt="${escapeHTML(note.title)}" class="study-image">`
            : `<div class="study-placeholder"><span>${escapeHTML(note.icon || "📘")}</span><p>${escapeHTML(note.imageNote || "Insert diagram here later.")}</p></div>`;
    }
    return NoteImages.html({
        key: NoteImages.noteKey(subject, note.grade, note.topicNumber),
        fallback: note.image,
        alt: note.title,
        cls: "study-image",
        icon: note.icon,
        imageNote: note.imageNote
    });
}
function topicArt(topic, extra) {
    const resolver = (typeof window !== "undefined" && window.NoteImages) ? window.NoteImages : null;
    if (!resolver) {
        return topic.image
            ? `<img class="study-image" src="${escapeHTML(topic.image)}" alt="${escapeHTML(topic.title)}">`
            : `<div class="study-placeholder"><span>${escapeHTML(topic.icon || "📘")}</span><p>${escapeHTML((extra && extra.text) || "")}</p></div>`;
    }
    const opts = Object.assign({
        key: resolver.topicKey(topic.id),
        fallback: topic.image,
        alt: topic.title,
        cls: "study-image",
        icon: topic.icon
    }, extra || {});
    return resolver.html(opts);
}
function renderTDNote(note) {
    const image = noteArt("Technical Drawing", note);
    return `<article class="study-card monster-note">
        <div class="study-art">${image}</div>
        <div class="study-content">
            <p class="mini-label">${escapeHTML(note.grade)} • Topic ${escapeHTML(note.topicNumber)} • WAEC/GABECE Focus</p>
            <h4>${escapeHTML(note.title)}</h4>
            <p>${escapeHTML(note.explanation)}</p>
            ${renderList("Key Notes", note.points)}${renderList("Key Terms", note.keyTerms)}${renderList("Use and Care", note.useAndCare)}${renderList("Metric Conversions", note.conversions)}${renderList("Examples", note.examples)}${renderList("Title Block Items", note.titleBlockItems)}${renderList("Not Usually Included", note.notUsuallyInTitleBlock)}${renderList("Paper Sizes", note.paperSizes)}${renderList("Types of Lines", note.lineTypes)}${renderList("Line Work Rules", note.lineWorkRules)}${renderList("Standards", note.standards)}${renderList("Constructions", note.constructions)}${renderList("Types by Sides", note.typesBySides)}${renderList("Types by Angles", note.typesByAngles)}${renderList("Triangle Facts", note.triangleFacts)}${renderList("Construction Notes", note.constructionNotes)}${renderList("Types", note.types)}${renderList("Properties", note.properties)}${renderList("Circle Types", note.circleTypes)}${renderList("Circle Facts", note.circleFacts)}${renderList("Important Facts", note.importantFacts)}${renderList("First Angle Projection", note.firstAngle)}${renderList("Third Angle Projection", note.thirdAngle)}${renderList("Rules", note.rules)}${renderList("Polygon Names", note.polygonNames)}${renderList("Polygon Facts", note.polygonFacts)}${renderList("Parts", note.parts)}${renderList("Methods of Construction", note.methods)}${renderList("Not Accepted Method", note.notMethods)}${renderList("Common Solids", note.commonSolids)}${renderList("Sections of a Cone", note.sectionsOfCone)}${renderList("First Angle Rules", note.firstAngleRules)}${renderList("Third Angle Rules", note.thirdAngleRules)}${renderList("Projection Tips", note.projectionTips)}${renderList("WAEC/GABECE Focus", note.waecFocus)}
            <div class="memory-tip">💡 ${escapeHTML(note.memoryTip || "Revise this before quiz time.")}</div>
        </div>
    </article>`;
}
function renderEnglishNote(note) {
    const image = noteArt("English", note);
    const view = englishMergedTopic(note);
    return `<article class="study-card monster-note">
        <div class="study-art">${image}</div>
        <div class="study-content">
            <p class="mini-label">${escapeHTML(note.grade)} • Topic ${escapeHTML(note.topicNumber)} • Aki Ola / WAEC Focus</p>
            <h4>${escapeHTML(note.title)}</h4>
            <p>${escapeHTML(view.explanation)}</p>
            ${renderList("Key Points", view.points)}${renderDefList("Definitions", view.definitions)}${renderList("Rules to Remember", view.rules)}${renderExampleList("Worked Examples", view.examples)}${renderList("WAEC Focus", view.waecFocus)}
            <div class="memory-tip">💡 ${escapeHTML(view.memoryTip || "Revise this before quiz time.")}</div>
        </div>
    </article>`;
}
function mathsQuizTopic(note) { return note.quizTopic || "Number and Numeration"; }
function mathsQuestionCount(quizTopic) {
    try { return typeof MathsQuestions === "undefined" ? 0 : MathsQuestions.filter(q => q.topic === quizTopic).length; }
    catch (_) { return 0; }
}
function renderMathsNote(note) {
    const image = noteArt("Maths", note);
    const quizTopic = mathsQuizTopic(note);
    const n = mathsQuestionCount(quizTopic);
    const practiceUrl = `quiz.html?mode=topic&subject=Maths&topic=${encodeURIComponent(quizTopic)}`;
    return `<article class="study-card monster-note">
        <div class="study-art">${image}</div>
        <div class="study-content">
            <p class="mini-label">${escapeHTML(note.grade)} • Topic ${escapeHTML(note.topicNumber)} • Aki Ola Maths / BECE Focus</p>
            <h4>${escapeHTML(note.title)}</h4>
            <p>${escapeHTML(note.explanation)}</p>
            <div class="d-flex flex-wrap gap-2 mb-2">
                <a class="glass-btn" href="${practiceUrl}">🎯 Practice ${escapeHTML(quizTopic)}${n ? ` (${n} questions)` : ""}</a>
            </div>
            ${renderList("Key Points", note.points)}${renderDefList("Definitions", note.definitions)}${renderList("Formulas", note.formulas)}${renderList("Rules to Remember", note.rules)}${renderList("Examples", note.examples)}${renderList("WAEC Focus", note.waecFocus)}
            <div class="memory-tip">💡 ${escapeHTML(note.memoryTip || "Revise this before quiz time.")}</div>
            ${n ? `<div class="topic-quiz-cta"><strong>${n} questions</strong> in the quiz bank for <strong>${escapeHTML(quizTopic)}</strong> (minimum 10 guaranteed).<a class="glass-btn mt-2" href="${practiceUrl}">🎯 Practice now</a></div>` : ""}
        </div>
    </article>`;
}
function renderScienceNote(note) {
    const image = noteArt("Science", note);
    return `<article class="study-card monster-note">
        <div class="study-art">${image}</div>
        <div class="study-content">
            <p class="mini-label">${escapeHTML(note.grade)} • Topic ${escapeHTML(note.topicNumber)} • Aki Ola Science / BECE Focus</p>
            <h4>${escapeHTML(note.title)}</h4>
            <p>${escapeHTML(note.explanation)}</p>
            ${renderList("Key Points", note.points)}${renderDefList("Definitions", note.definitions)}${renderList("Formulas", note.formulas)}${renderList("Rules to Remember", note.rules)}${renderList("Examples", note.examples)}${renderList("WAEC Focus", note.waecFocus)}
            <div class="memory-tip">💡 ${escapeHTML(note.memoryTip || "Revise this before quiz time.")}</div>
        </div>
    </article>`;
}

/* ============================================================
   SCIENCE BOOK CLOSET
   Shelf (3 grade doors) -> Grade shelf (topic books) -> Topic
   ============================================================ */
let scienceView = "shelf";      // "shelf" | "grade" | "topic"
let scienceGradeId = null;
let scienceTopicId = null;
let scienceCloudNotes = [];
// Which Science book is open: "notes" (revision notes) or "foundation" (textbook).
let scienceBookMode = localStorage.getItem("tm_scienceBook") === "foundation" ? "foundation" : "notes";

function scienceBookData() {
    return scienceBookMode === "foundation" ? (window.foundationScienceBook || []) : (window.scienceBook || []);
}
function scienceBookLabel() {
    return scienceBookMode === "foundation" ? "Foundation Science (Textbook)" : "Science Book (Revision Notes)";
}

function scienceFlatTopics() {
    const out = [];
    scienceBookData().forEach(g => (g.themes || []).forEach(th => (th.topics || []).forEach(t => out.push({ grade: g, theme: th, topic: t }))));
    return out;
}
function scienceFindTopic(id) { return scienceFlatTopics().find(x => x.topic.id === id) || null; }
function scienceFindGrade(id) { return scienceBookData().find(g => g.id === id) || null; }
function scienceGradeSequence(gradeId) {
    const g = scienceFindGrade(gradeId);
    if (!g) return [];
    const seq = [];
    (g.themes || []).forEach(th => (th.topics || []).forEach(t => seq.push(t)));
    return seq;
}
function scienceTopicNav(found) {
    const seq = scienceGradeSequence(found.grade.id);
    const i = seq.findIndex(t => t.id === found.topic.id);
    if (i < 0) return "";
    const prev = seq[i - 1], next = seq[i + 1];
    const btn = (t, dir, arrow) => t
        ? `<button type="button" class="secondary-btn chapter-btn" onclick="openScienceTopic('${escapeHTML(t.id)}')">${arrow} ${escapeHTML(shortTitle(t.title, 28))}</button>`
        : "";
    return `
    <div class="chapter-nav">
        ${btn(prev, "prev", "←")}
        <span class="chapter-progress">${offsetToChapter(i, seq.length, found.grade)}</span>
        ${btn(next, "next", "→")}
    </div>`;
}
function offsetToChapter(i, len, grade) {
    const label = i === 0 ? `First chapter of ${escapeHTML(grade.grade)}` : i === len - 1 ? `Last chapter of ${escapeHTML(grade.grade)}` : `Chapter ${i + 1} of ${len}`;
    return `<span class="chapter-progress-text">${label}</span>`;
}
function shortTitle(title, max) { return title.length > max ? title.slice(0, max - 1) + "…" : title; }

function scienceQuestionCount(title) {
    try { return typeof ScienceQuestions === "undefined" ? 0 : ScienceQuestions.filter(q => q.topic === title).length; }
    catch (_) { return 0; }
}

function scienceTotalTopics() { return scienceFlatTopics().length; }

function scienceSearch(query) {
    const q = (query || "").trim().toLowerCase();
    if (!q) return null;
    return scienceFlatTopics().filter(({ grade, theme, topic }) =>
        scienceTopicHaystack(topic, theme, grade).includes(q)
    );
}

function scienceTopicHaystack(topic, theme, grade) {
    let s = `${topic.title} ${topic.explanation || ""} ${theme.title} ${grade.grade} ${(topic.points || []).join(" ")} ${(topic.definitions || []).join(" ")} ${(topic.waecFocus || []).join(" ")}`;
    if (topic.sections && topic.sections.length) {
        s += " " + topic.sections.map(sec => `${sec.h || ""} ${(sec.blocks || []).map(b => b.x || (b.items || []).join(" ")).join(" ")}`).join(" ");
    }
    return s.toLowerCase();
}

function renderScienceCloset(query = null) {
    const container = document.getElementById("notesContainer");
    if (!container) return;
    const results = scienceSearch(query);

    if (results) {
        container.innerHTML = `
            <div class="closet">
                <div class="closet-head">
                    <span class="closet-badge">🔎 Search</span>
                    <div>
                        <h5 class="mb-0">Science Book results</h5>
                        <p class="mb-0 small opacity-75">${results.length} topic${results.length === 1 ? "" : "s"} match “${escapeHTML(query)}”</p>
                    </div>
                </div>
                ${results.length ? `<div class="book-grid">${results.map(r => scienceBookCard(r.topic, r.theme, r.grade)).join("")}</div>`
                    : `<div class="empty-state">No topics in the Science Book match “${escapeHTML(query)}”.</div>`}
            </div>
            ${scienceCloudNotesBlock(query)}`;
        return;
    }

    if (scienceView === "topic" && scienceTopicId) {
        const found = scienceFindTopic(scienceTopicId);
        if (found) { container.innerHTML = scienceTopicView(found); return; }
        scienceView = "shelf"; scienceTopicId = null;
    }
    if (scienceView === "grade" && scienceGradeId) {
        const grade = scienceFindGrade(scienceGradeId);
        if (grade) { container.innerHTML = scienceGradeView(grade); return; }
        scienceView = "shelf"; scienceGradeId = null;
    }
    container.innerHTML = scienceShelfView();
}

function scienceBookCount(mode) {
    const data = mode === "foundation" ? (window.foundationScienceBook || []) : (window.scienceBook || []);
    return data.reduce((n, g) => n + (g.themes || []).reduce((m, th) => m + (th.topics || []).length, 0), 0);
}
function scienceBookWrittenCount(mode) {
    if (mode !== "foundation") return scienceBookCount(mode);
    return (window.foundationScienceBook || []).reduce((n, g) => n + (g.themes || []).reduce((m, th) => m + (th.topics || []).filter(t => t.source === "textbook").length, 0), 0);
}

function scienceBookChooser() {
    const notes = scienceBookCount("notes");
    const found = scienceBookCount("foundation");
    const written = scienceBookWrittenCount("foundation");
    const card = (mode, icon, title, sub, meta) => `
        <button type="button" class="book-choice${scienceBookMode === mode ? " is-active" : ""}" onclick="setScienceBook('${mode}')">
            <span class="book-choice-icon">${icon}</span>
            <span class="book-choice-title">${escapeHTML(title)}</span>
            <span class="book-choice-sub">${escapeHTML(sub)}</span>
            <span class="book-choice-meta">${escapeHTML(meta)}</span>
            ${scienceBookMode === mode ? `<span class="book-choice-flag">Open</span>` : ""}
        </button>`;
    return `
    <div class="book-chooser">
        ${card("notes", "📘", "Science Book", "Quick revision notes, key points and exam focus.", `${notes} topics`)}
        ${card("foundation", "📗", "Foundation Science", "The official textbook, read topic by topic with diagrams.", `${written} of ${found} topics written`)}
    </div>`;
}

function scienceShelfView() {
    const grades = scienceBookData();
    return `
    <div class="closet">
        <div class="closet-head">
            <span class="closet-badge">${scienceBookMode === "foundation" ? "📗" : "📕"} ${scienceBookMode === "foundation" ? "Textbook" : "Revision Notes"}</span>
            <div>
                <h5 class="mb-0">${escapeHTML(scienceBookLabel())}</h5>
                <p class="mb-0 small opacity-75">${scienceTotalTopics()} topics • Grades 7, 8 and 9 • Open a shelf to start reading</p>
            </div>
        </div>
        ${scienceBookChooser()}
        <div class="closet-doors">
            ${grades.map(g => {
                const topicCount = (g.themes || []).reduce((n, th) => n + th.topics.length, 0);
                return `
                <button type="button" class="closet-door" onclick="openScienceGrade('${escapeHTML(g.id)}')" aria-label="Open ${escapeHTML(g.grade)}">
                    <span class="door-panel door-left"></span>
                    <span class="door-panel door-right"></span>
                    <span class="door-hinge"></span>
                    <span class="door-icon">${escapeHTML(g.icon)}</span>
                    <span class="door-grade">${escapeHTML(g.grade)}</span>
                    <span class="door-label">${escapeHTML(g.label)}</span>
                    <span class="door-count">${(g.themes || []).length} themes • ${topicCount} topics</span>
                    <span class="door-cta">Open shelf →</span>
                </button>`;
            }).join("")}
        </div>
        <p class="small opacity-75 mt-3 mb-0">💡 Each shelf opens into its themes. Pick a book to read the full topic, then hit <strong>Practice this topic</strong> to quiz yourself on exactly what you just read.</p>
    </div>
    ${scienceCloudNotesBlock()}`;
}

function scienceGradeView(grade) {
    const topicCount = (grade.themes || []).reduce((n, th) => n + th.topics.length, 0);
    const pending = scienceBookMode === "foundation"
        ? (grade.themes || []).flatMap(th => (th.topics || []).filter(t => t.source !== "textbook").map(t => ({ theme: th, topic: t })))
        : [];
    const pendingBlock = pending.length ? `
        <div class="fs-pending-note">
            ✍️ ${pending.length} unit${pending.length === 1 ? "" : "s"} in this grade ${pending.length === 1 ? "is" : "are"} still being typed out:
            ${pending.map(p => `<button type="button" class="secondary-btn chapter-btn ms-1" onclick="openScienceTopic('${escapeHTML(p.topic.id)}')">${escapeHTML(p.topic.title)}</button>`).join("")}
        </div>` : "";
    return `
    <div class="closet">
        <div class="closet-head">
            <span class="closet-badge">${escapeHTML(grade.icon)} ${escapeHTML(grade.grade)}</span>
            <div class="flex-grow-1">
                <h5 class="mb-0">${escapeHTML(grade.label || grade.grade)}</h5>
                <p class="mb-0 small opacity-75">${(grade.themes || []).length} themes • ${topicCount} topics</p>
            </div>
            <button type="button" class="secondary-btn nav-action" onclick="backToScienceShelf()">📕 Close shelf</button>
        </div>
        <p class="small opacity-75">${escapeHTML(grade.blurb || "")}</p>
        ${pendingBlock}
        ${(grade.themes || []).map(th => `
            <div class="shelf-row">
                <div class="shelf-bar">
                    <span class="shelf-theme">${escapeHTML(th.number)} • ${escapeHTML(th.title)}</span>
                    <span class="shelf-count">${th.topics.length} book${th.topics.length === 1 ? "" : "s"}</span>
                </div>
                <div class="book-grid">
                    ${th.topics.map(t => scienceBookCard(t, th, grade)).join("")}
                </div>
            </div>`).join("")}
        <div class="unit-practice mt-3">
            <button type="button" class="glass-btn" onclick="location='quiz.html?mode=topic&subject=Science&grade=${encodeURIComponent(grade.id)}'">🎯 Practice All Units (${escapeHTML(grade.grade)})</button>
        </div>
        <div class="d-flex flex-wrap gap-2 mt-4">
            <button type="button" class="glass-btn" onclick="backToScienceShelf()">📕 Back to all shelves</button>
            <button type="button" class="secondary-btn" onclick="setScienceBook('${scienceBookMode === "foundation" ? "notes" : "foundation"}')">${scienceBookMode === "foundation" ? "📘 Switch to the Science Book" : "📗 Switch to Foundation Science"}</button>
        </div>
    </div>`;
}

function scienceBookCard(topic, theme, grade) {
    const quizTopic = topic.quizTopic || topic.title;
    const n = scienceQuestionCount(quizTopic);
    const written = topic.source === "textbook";
    return `
    <button type="button" class="book-spine" onclick="openScienceTopic('${escapeHTML(topic.id)}')">
        <span class="book-band">${escapeHTML(topic.unit || "—")}</span>
        <span class="book-title">${escapeHTML(topic.title)}</span>
        <span class="book-theme">${escapeHTML(theme ? theme.title : "")}</span>
        <span class="book-foot">
            <span class="book-emoji">${escapeHTML(topic.icon || "📘")}</span>
            <span class="book-qs">${n ? n + " Qs" : "Read"}</span>
        </span>
        ${written ? `<span class="book-flag">📖 Textbook</span>` : (topic.source === "todo" ? `<span class="book-flag pending">✍️ Coming soon</span>` : "")}
    </button>`;
}

/* ---------- Foundation Science (textbook) topic rendering ---------- */

function foundationTopicData(topic) {
    const overlay = (window.foundationScienceNotes || {})[topic.id] || null;
    const sections = [];
    (topic.sections || []).forEach(s => sections.push({ h: s.h || "", blocks: s.blocks || [] }));
    if (overlay && overlay.sections) {
        overlay.sections.forEach(s => sections.push({ h: s.h || "", blocks: s.blocks || [] }));
    }
    return {
        title: (overlay && overlay.title) || topic.title,
        sections,
        notes: (overlay && overlay.notes) || "",
        memoryTip: (overlay && overlay.memoryTip) || "",
        figures: (overlay && overlay.figures) || [],
        written: topic.source === "textbook" || sections.length > 0
    };
}

// Wrap "Term: definition" items so the term is bold + theme colour.
function renderTermDef(text) {
    const raw = escapeHTML(String(text ?? "").trim());
    const colon = raw.indexOf(":");
    if (colon > 0) {
        const term = raw.slice(0, colon).trim();
        const rest = raw.slice(colon).trim();
        return `<span class="term-def">${term}:</span> ${rest}`;
    }
    return raw;
}
// Wrap inline "Term:" patterns inside paragraph text so terms stand out.
function renderInlineTermDefs(text) {
    const raw = escapeHTML(String(text ?? ""));
    return raw.replace(/\b([A-Z][a-z]+):\s/g, '<span class="term-def">$1:</span> ');
}
function foundationBlock(b) {
    if (!b) return "";
    if (b.t === "ul") return `<ul>${(b.items || []).map(x => `<li>${renderTermDef(x)}</li>`).join("")}</ul>`;
    if (b.t === "ol") return `<ol>${(b.items || []).map(x => `<li>${renderTermDef(x)}</li>`).join("")}</ol>`;
    if (b.t === "table") {
        const rows = b.rows || [];
        if (!rows.length) return "";
        const head = rows.length > 1 ? `<thead><tr>${rows[0].map(c => `<th>${escapeHTML(c)}</th>`).join("")}</tr></thead>` : "";
        const body = rows.slice(head ? 1 : 0).map(r => `<tr>${r.map(c => `<td>${escapeHTML(c)}</td>`).join("")}</tr>`).join("");
        return `<div class="table-wrap"><table class="fs-table">${head}<tbody>${body}</tbody></table></div>`;
    }
    if (b.t === "img") return `<figure class="fs-figure"><a href="${escapeHTML(b.src)}" target="_blank" rel="noopener"><img src="${escapeHTML(b.src)}" alt="${escapeHTML(b.alt || "")}" loading="lazy"></a><figcaption>${escapeHTML(b.alt || "Textbook diagram")} · tap to enlarge</figcaption></figure>`;
    if (b.t === "formula") return `<div class="fs-formula">${escapeHTML(b.x || "").replace(/\n/g, "<br>")}</div>`;
    return `<p>${escapeHTML(b.x || "")}</p>`;
}

function foundationTopicBody(topic, grade, theme) {
    const data = foundationTopicData(topic);
    const base = "fs-" + String(topic.id).replace(/[^a-z0-9]+/gi, "-");
    const headed = data.sections.map((s, i) => ({ s, i })).filter(x => x.s.h);
    const toc = headed.length >= 2
        ? `<div class="fullnote-toc"><span class="mini-label">In this chapter</span><div>${
            headed.map(x => `<a href="#${base}-${x.i}">${escapeHTML(x.s.h.length > 48 ? x.s.h.slice(0, 47) + "…" : x.s.h)}</a>`).join("")
        }</div></div>`
        : "";
    const secs = data.sections.map((s, i) => {
        const body = (s.blocks || []).map(foundationBlock).join("");
        return `<div class="study-section">${s.h ? `<h6 id="${base}-${i}">${escapeHTML(s.h)}</h6>` : ""}${body}</div>`;
    }).join("");
    const figs = (data.figures || []).map(f => `<figure class="fs-figure"><a href="${escapeHTML(f.src || "")}" target="_blank" rel="noopener"><img src="${escapeHTML(f.src || "")}" alt="${escapeHTML(f.alt || "Diagram")}" loading="lazy"></a>${f.alt ? `<figcaption>${escapeHTML(f.alt)} · tap to enlarge</figcaption>` : ""}</figure>`).join("");
    return `
        <p class="mini-label">${escapeHTML(grade.grade)} • ${escapeHTML(theme.number)} • Unit ${escapeHTML(topic.unit || "—")}${topic.page ? ` • Page ${escapeHTML(topic.page)}` : ""}</p>
        <h4>${escapeHTML(data.title)}</h4>
        ${data.written ? "" : `<div class="topic-quiz-cta muted">✍️ <strong>Notes coming soon.</strong> This unit is being typed out from the textbook — it will appear here with diagrams once it is ready.</div>`}
        ${toc}
        ${secs}
        ${figs}
        ${data.notes ? `<div class="memory-tip">📌 ${renderInlineTermDefs(data.notes)}</div>` : ""}
        ${data.memoryTip ? `<div class="memory-tip">💡 ${escapeHTML(data.memoryTip)}</div>` : ""}`;
}

function scienceTopicView(found) {
    const { grade, theme, topic } = found;
    const isFoundation = Array.isArray(topic.sections) || !!topic.source;
    const quizTopic = topic.quizTopic || topic.title;
    const n = scienceQuestionCount(quizTopic);
    const nav = scienceTopicNav(found);
    const quizUrl = `quiz.html?mode=topic&subject=Science&topic=${encodeURIComponent(quizTopic)}&note=${encodeURIComponent(topic.id)}`;
    const body = isFoundation
        ? foundationTopicBody(topic, grade, theme)
        : `
                <p class="mini-label">${escapeHTML(grade.grade)} • ${escapeHTML(theme.number)} • Unit ${escapeHTML(topic.unit || "—")}${topic.page ? ` • Page ${escapeHTML(topic.page)}` : ""}</p>
                <h4>${escapeHTML(topic.title)}</h4>
                <p>${escapeHTML(topic.explanation)}</p>
                ${renderList("Key Points", topic.points)}
                ${renderDefList("Definitions", topic.definitions)}
                ${renderList("Formulas", topic.formulas)}
                ${renderList("Rules to Remember", topic.rules)}
                ${renderList("Examples", topic.examples)}
                ${renderList("Exam Focus", topic.waecFocus)}
                <div class="memory-tip">💡 ${escapeHTML(topic.memoryTip || "Revise this before quiz time.")}</div>`;
    return `
    <div class="closet">
        <div class="closet-head">
            <span class="closet-badge">${escapeHTML(grade.icon)} ${escapeHTML(grade.grade)}</span>
            <div class="flex-grow-1">
                <h5 class="mb-0">${escapeHTML(topic.title)}</h5>
                <p class="mb-0 small opacity-75">${escapeHTML(theme.number)} • ${escapeHTML(theme.title)} • Unit ${escapeHTML(topic.unit || "—")}${topic.page ? ` • p.${escapeHTML(topic.page)}` : ""}</p>
            </div>
            <button type="button" class="secondary-btn nav-action" onclick="openScienceGrade('${escapeHTML(grade.id)}')">← Back to shelf</button>
        </div>

        <div class="d-flex flex-wrap gap-2 mb-3">
            <a class="glass-btn" href="${quizUrl}">🎯 Practice this topic${n ? ` (${n} question${n === 1 ? "" : "s"})` : ""}</a>
            <button type="button" class="secondary-btn" onclick="backToScienceShelf()">📕 All shelves</button>
            <button type="button" class="secondary-btn" onclick="window.print()">🖨️ Print</button>
        </div>

        ${nav}

        <article class="study-card monster-note">
            <div class="study-art">
                ${topicArt(topic, { text: `${grade.label || grade.grade} - ${theme.title}`, optional: isFoundation })}
            </div>
            <div class="study-content">
                ${body}
                ${n ? `<div class="topic-quiz-cta">
                    <strong>${n} question${n === 1 ? "" : "s"} in the quiz bank</strong> are tagged with this exact topic.
                    <a class="glass-btn mt-2" href="${quizUrl}">🎯 Practice now</a>
                </div>` : `<div class="topic-quiz-cta muted">New questions for this topic are being added — read on and check back soon.</div>`}
            </div>
        </article>

        ${nav}
    </div>`;
}

function scienceCloudNotesBlock(query = null) {
    const notes = (scienceCloudNotes || []).filter(n => {
        if (!query) return true;
        return `${n.title} ${n.content || ""}`.toLowerCase().includes(query.toLowerCase());
    });
    if (!notes.length) return "";
    return `
    <div class="mt-4">
        <div class="d-flex align-items-center gap-2 mb-2">
            <span class="topic-pill">Teacher notes</span>
            <h6 class="mb-0">Added from the control center</h6>
        </div>
        ${notes.map(n => `<article class="study-card monster-note"><div class="study-content"><p class="mini-label">Science • Cloud Note</p><h4>${escapeHTML(n.title)}</h4><div>${n.content}</div></div></article>`).join("")}
    </div>`;
}

window.openScienceGrade = function (id) {
    scienceGradeId = id; scienceTopicId = null; scienceView = "grade";
    renderScienceCloset(getScienceQuery());
    document.getElementById("notesContainer")?.scrollIntoView({ behavior: "smooth", block: "start" });
};
window.setScienceBook = function (mode) {
    scienceBookMode = mode === "foundation" ? "foundation" : "notes";
    localStorage.setItem("tm_scienceBook", scienceBookMode);
    scienceView = "shelf"; scienceGradeId = null; scienceTopicId = null;
    renderScienceCloset(getScienceQuery());
};
window.openScienceTopic = function (id) {
    const found = scienceFindTopic(id);
    if (!found) return;
    scienceGradeId = found.grade.id; scienceTopicId = id; scienceView = "topic";
    renderScienceCloset(getScienceQuery());
    document.getElementById("notesContainer")?.scrollIntoView({ behavior: "smooth", block: "start" });
};
window.backToScienceShelf = function () {
    scienceView = "shelf"; scienceGradeId = null; scienceTopicId = null;
    renderScienceCloset(getScienceQuery());
};
function getScienceQuery() {
    const el = document.getElementById("librarySearch");
    return (el?.value || "").trim().toLowerCase();
}

/* ============================================================
   SES BOOK CLOSET (mirrors Science closet)
   Shelf (Grade 7 / 8 / 9 doors) -> Grade shelf -> Topic
   ============================================================ */
let sesView = "shelf";      // "shelf" | "grade" | "topic"
let sesGradeId = null;
let sesTopicId = null;
let sesCloudNotes = [];

function sesFlatTopics() {
    const out = [];
    (window.sesBook || []).forEach(g => (g.themes || []).forEach(th => (th.topics || []).forEach(t => out.push({ grade: g, theme: th, topic: t }))));
    return out;
}
function sesFindTopic(id) { return sesFlatTopics().find(x => x.topic.id === id) || null; }
function sesFindGrade(id) { return (window.sesBook || []).find(g => g.id === id) || null; }
function sesGradeSequence(gradeId) {
    const g = sesFindGrade(gradeId);
    if (!g) return [];
    const seq = [];
    (g.themes || []).forEach(th => (th.topics || []).forEach(t => seq.push(t)));
    return seq;
}
function sesTopicNav(found) {
    const seq = sesGradeSequence(found.grade.id);
    const i = seq.findIndex(t => t.id === found.topic.id);
    if (i < 0) return "";
    const prev = seq[i - 1], next = seq[i + 1];
    const btn = (t, arrow) => t
        ? `<button type="button" class="secondary-btn chapter-btn" onclick="openSesTopic('${escapeHTML(t.id)}')">${arrow} ${escapeHTML(shortTitle(t.title, 28))}</button>`
        : "";
    return `
    <div class="chapter-nav">
        ${btn(prev, "←")}
        <span class="chapter-progress">${offsetToChapter(i, seq.length, found.grade)}</span>
        ${btn(next, "→")}
    </div>`;
}
function sesQuestionCount(title) {
    try { return typeof SESQuestions === "undefined" ? 0 : SESQuestions.filter(q => q.topic === title).length; }
    catch (_) { return 0; }
}
function sesTotalTopics() { return sesFlatTopics().length; }
function sesSearch(query) {
    const q = (query || "").trim().toLowerCase();
    if (!q) return null;
    return sesFlatTopics().filter(({ grade, theme, topic }) =>
        `${topic.title} ${topic.explanation} ${theme.title} ${grade.grade} ${(topic.points || []).join(" ")} ${(topic.definitions || []).join(" ")} ${(topic.waecFocus || []).join(" ")} ${((window.sesFullNotes || {})[topic.id]?.text) || ""}`
            .toLowerCase().includes(q)
    );
}
function renderSesCloset(query = null) {
    const container = document.getElementById("notesContainer");
    if (!container) return;
    const results = sesSearch(query);
    if (results) {
        container.innerHTML = `
            <div class="closet">
                <div class="closet-head">
                    <span class="closet-badge">🔎 Search</span>
                    <div>
                        <h5 class="mb-0">SES Book results</h5>
                        <p class="mb-0 small opacity-75">${results.length} topic${results.length === 1 ? "" : "s"} match “${escapeHTML(query)}”</p>
                    </div>
                </div>
                ${results.length ? `<div class="book-grid">${results.map(r => sesBookCard(r.topic, r.theme, r.grade)).join("")}</div>`
                    : `<div class="empty-state">No topics in the SES Book match “${escapeHTML(query)}”.</div>`}
            </div>
            ${sesCloudNotesBlock(query)}`;
        return;
    }
    if (sesView === "topic" && sesTopicId) {
        const found = sesFindTopic(sesTopicId);
        if (found) { container.innerHTML = sesTopicView(found); return; }
        sesView = "shelf"; sesTopicId = null;
    }
    if (sesView === "grade" && sesGradeId) {
        const grade = sesFindGrade(sesGradeId);
        if (grade) { container.innerHTML = sesGradeView(grade); return; }
        sesView = "shelf"; sesGradeId = null;
    }
    container.innerHTML = sesShelfView();
}
function sesShelfView() {
    const grades = window.sesBook || [];
    return `
    <div class="closet">
        <div class="closet-head">
            <span class="closet-badge">🌍 SES Book</span>
            <div>
                <h5 class="mb-0">The SES Book</h5>
                <p class="mb-0 small opacity-75">${sesTotalTopics()} topics • Grades 7, 8 and 9 • Open a shelf to start reading</p>
            </div>
        </div>
        <div class="closet-doors">
            ${grades.map(g => {
                const topicCount = (g.themes || []).reduce((n, th) => n + th.topics.length, 0);
                return `
                <button type="button" class="closet-door" onclick="openSesGrade('${escapeHTML(g.id)}')" aria-label="Open ${escapeHTML(g.grade)}">
                    <span class="door-panel door-left"></span>
                    <span class="door-panel door-right"></span>
                    <span class="door-hinge"></span>
                    <span class="door-icon">${escapeHTML(g.icon)}</span>
                    <span class="door-grade">${escapeHTML(g.grade)}</span>
                    <span class="door-label">${escapeHTML(g.label)}</span>
                    <span class="door-count">${(g.themes || []).length} themes • ${topicCount} topics</span>
                    <span class="door-cta">Open shelf →</span>
                </button>`;
            }).join("")}
        </div>
        <p class="small opacity-75 mt-3 mb-0">💡 Each shelf opens into its themes. Pick a book to read the full topic, then hit <strong>Practice this topic</strong> to quiz yourself on exactly what you just read.</p>
    </div>
    ${sesCloudNotesBlock()}`;
}
function sesGradeView(grade) {
    const topicCount = (grade.themes || []).reduce((n, th) => n + th.topics.length, 0);
    return `
    <div class="closet">
        <div class="closet-head">
            <span class="closet-badge">${escapeHTML(grade.icon)} ${escapeHTML(grade.grade)}</span>
            <div class="flex-grow-1">
                <h5 class="mb-0">${escapeHTML(grade.label)}</h5>
                <p class="mb-0 small opacity-75">${(grade.themes || []).length} themes • ${topicCount} topics</p>
            </div>
            <button type="button" class="secondary-btn nav-action" onclick="backToSesShelf()">🌍 Close shelf</button>
        </div>
        <p class="small opacity-75">${escapeHTML(grade.blurb || "")}</p>
        ${(grade.themes || []).map(th => `
            <div class="shelf-row">
                <div class="shelf-bar">
                    <span class="shelf-theme">${escapeHTML(th.number)} • ${escapeHTML(th.title)}</span>
                    <span class="shelf-count">${th.topics.length} book${th.topics.length === 1 ? "" : "s"}</span>
                </div>
                <div class="book-grid">
                    ${th.topics.map(t => sesBookCard(t, th, grade)).join("")}
                </div>
            </div>`).join("")}
        <div class="d-flex flex-wrap gap-2 mt-4">
            <button type="button" class="glass-btn" onclick="backToSesShelf()">🌍 Back to all shelves</button>
        </div>
    </div>`;
}
function sesBookCard(topic, theme, grade) {
    const n = sesQuestionCount(topic.title);
    return `
    <button type="button" class="book-spine" onclick="openSesTopic('${escapeHTML(topic.id)}')">
        <span class="book-band">${escapeHTML(topic.unit || "—")}</span>
        <span class="book-title">${escapeHTML(topic.title)}</span>
        <span class="book-theme">${escapeHTML(theme ? theme.title : "")}</span>
        <span class="book-foot">
            <span class="book-emoji">${escapeHTML(topic.icon || "📘")}</span>
            <span class="book-qs">${n ? n + " Qs" : "Read"}</span>
        </span>
    </button>`;
}
function sesFullContent(topic) {
    const full = (window.sesFullNotes || {})[topic.id];
    if (!full || !full.sections || !full.sections.length) return "";
    const base = "fn-" + String(topic.id).replace(/[^a-z0-9]+/gi, "-");
    const headed = full.sections.map((s, i) => ({ s, i })).filter(x => x.s.h);
    const toc = headed.length >= 2
        ? `<div class="fullnote-toc"><span class="mini-label">In this chapter</span><div>${
            headed.map(x => `<a href="#${base}-${x.i}">${escapeHTML(x.s.h.length > 48 ? x.s.h.slice(0, 47) + "…" : x.s.h)}</a>`).join("")
        }</div></div>`
        : "";
    const secs = full.sections.map((s, i) => {
        const body = s.blocks.map(b => {
            if (b.t === "ul") return `<ul>${b.items.map(x => `<li>${escapeHTML(x)}</li>`).join("")}</ul>`;
            if (b.t === "dl") return `<p class="fullnote-dl"><strong>${escapeHTML(b.k)} — </strong>${escapeHTML(b.v)}</p>`;
            if (b.t === "note") return `<div class="memory-tip">📌 ${escapeHTML(b.x)}</div>`;
            return `<p>${escapeHTML(b.x)}</p>`;
        }).join("");
        return `<div class="study-section">${s.h ? `<h6 id="${base}-${i}">${escapeHTML(s.h)}</h6>` : ""}${body}</div>`;
    }).join("");
    return `
    <p class="small opacity-75">📖 Complete class notes below (${escapeHTML(full.chapter || "")} — Mr. Fafanding Dibba): the whole class notes, then a quick revision and practice.</p>
    ${toc}
    ${secs}`;
}
// Legacy wrapper kept for compatibility (now part of the unified article).
function sesFullNotesBlock(topic) {
    const html = sesFullContent(topic);
    if (!html) return "";
    return `<article class="study-card monster-note fullnotes-card"><div class="study-content">${html}</div></article>`;
}
function sesTopicView(found) {
    const { grade, theme, topic } = found;
    const n = sesQuestionCount(topic.title);
    const nav = sesTopicNav(found);
    const hasFull = !!((window.sesFullNotes || {})[topic.id]?.sections?.length);
    return `
    <div class="closet">
        <div class="closet-head">
            <span class="closet-badge">${escapeHTML(grade.icon)} ${escapeHTML(grade.grade)}</span>
            <div class="flex-grow-1">
                <h5 class="mb-0">${escapeHTML(topic.title)}</h5>
                <p class="mb-0 small opacity-75">${escapeHTML(theme.number)} • ${escapeHTML(theme.title)} • Unit ${escapeHTML(topic.unit || "—")}${topic.page ? ` • p.${escapeHTML(topic.page)}` : ""}${hasFull ? " • 📖 Comprehensive notes" : ""}</p>
            </div>
            <button type="button" class="secondary-btn nav-action" onclick="openSesGrade('${escapeHTML(grade.id)}')">← Back to shelf</button>
        </div>
        <div class="d-flex flex-wrap gap-2 mb-3">
            <a class="glass-btn" href="quiz.html?mode=topic&subject=SES&topic=${encodeURIComponent(topic.title)}&note=${encodeURIComponent(topic.id)}">🎯 Practice this topic${n ? ` (${n} question${n === 1 ? "" : "s"})` : ""}</a>
            <button type="button" class="secondary-btn" onclick="backToSesShelf()">🌍 All shelves</button>
            <button type="button" class="secondary-btn" onclick="window.print()">🖨️ Print</button>
        </div>
        ${nav}
        <article class="study-card monster-note${hasFull ? " fullnotes-card" : ""}">
            <div class="study-art">
                ${topicArt(topic, { text: `${grade.label} - ${theme.title}` })}
            </div>
            <div class="study-content">
                <p class="mini-label">${escapeHTML(grade.grade)} • ${escapeHTML(theme.number)} • Unit ${escapeHTML(topic.unit || "—")}${topic.page ? ` • Page ${escapeHTML(topic.page)}` : ""}${hasFull ? " • 📖 Comprehensive notes" : ""}</p>
                <h4>${escapeHTML(topic.title)}</h4>
                <p>${escapeHTML(topic.explanation)}</p>
                ${sesFullContent(topic)}
                ${hasFull ? `<p class="mini-label mt-3">⚡ Quick revision — the essentials</p>` : ""}
                ${renderList("Key Points", topic.points)}
                ${renderDefList("Definitions", topic.definitions)}
                ${renderList("Formulas", topic.formulas)}
                ${renderList("Rules to Remember", topic.rules)}
                ${renderList("Examples", topic.examples)}
                ${renderList("Exam Focus", topic.waecFocus)}
                <div class="memory-tip">💡 ${escapeHTML(topic.memoryTip || "Revise this before quiz time.")}</div>
                ${n ? `<div class="topic-quiz-cta">
                    <strong>${n} question${n === 1 ? "" : "s"} in the quiz bank</strong> are tagged with this exact topic.
                    <a class="glass-btn mt-2" href="quiz.html?mode=topic&subject=SES&topic=${encodeURIComponent(topic.title)}&note=${encodeURIComponent(topic.id)}">🎯 Practice now</a>
                </div>` : `<div class="topic-quiz-cta muted">New questions for this topic are being added — read on and check back soon.</div>`}
            </div>
        </article>
        ${nav}
    </div>`;
}
function sesCloudNotesBlock(query = null) {
    const notes = (sesCloudNotes || []).filter(n => !isSesTheoryNote(n)).filter(n => {
        if (!query) return true;
        return `${n.title} ${n.content || ""}`.toLowerCase().includes(query.toLowerCase());
    });
    if (!notes.length) return "";
    return `
    <div class="mt-4">
        <div class="d-flex align-items-center gap-2 mb-2">
            <span class="topic-pill">Teacher notes</span>
            <h6 class="mb-0">Added from the control center</h6>
        </div>
        ${notes.map(n => `<article class="study-card monster-note"><div class="study-content"><p class="mini-label">SES • Cloud Note</p><h4>${escapeHTML(n.title)}</h4><div>${n.content}</div></div></article>`).join("")}
    </div>`;
}
window.openSesGrade = function (id) {
    sesGradeId = id; sesTopicId = null; sesView = "grade";
    renderSesCloset(getSesQuery());
    document.getElementById("notesContainer")?.scrollIntoView({ behavior: "smooth", block: "start" });
};
window.openSesTopic = function (id) {
    const found = sesFindTopic(id);
    if (!found) return;
    sesGradeId = found.grade.id; sesTopicId = id; sesView = "topic";
    renderSesCloset(getSesQuery());
    document.getElementById("notesContainer")?.scrollIntoView({ behavior: "smooth", block: "start" });
};
window.backToSesShelf = function () {
    sesView = "shelf"; sesGradeId = null; sesTopicId = null;
    renderSesCloset(getSesQuery());
};
function getSesQuery() {
    const el = document.getElementById("librarySearch");
    return (el?.value || "").trim().toLowerCase();
}

/* ============================================================
   ENGLISH BOOK CLOSET (mirrors Science closet)
   Shelf (Grade 7 / 8 / 9 doors) -> Grade shelf -> Topic
   Each topic links to quiz.html?mode=topic&subject=English&topic=<title>
   ============================================================ */
let englishView = "shelf";      // "shelf" | "grade" | "topic"
let englishGradeId = null;
let englishTopicId = null;
let englishCloudNotes = [];

function englishFlatTopics() {
    const out = [];
    (window.englishBook || []).forEach(g => (g.themes || []).forEach(th => (th.topics || []).forEach(t => out.push({ grade: g, theme: th, topic: t }))));
    return out;
}
function englishFindTopic(id) { return englishFlatTopics().find(x => x.topic.id === id) || null; }
function englishFindGrade(id) { return (window.englishBook || []).find(g => g.id === id) || null; }
function englishGradeSequence(gradeId) {
    const g = englishFindGrade(gradeId);
    if (!g) return [];
    const seq = [];
    (g.themes || []).forEach(th => (th.topics || []).forEach(t => seq.push(t)));
    return seq;
}
function englishTopicNav(found) {
    const seq = englishGradeSequence(found.grade.id);
    const i = seq.findIndex(t => t.id === found.topic.id);
    if (i < 0) return "";
    const prev = seq[i - 1], next = seq[i + 1];
    const btn = (t, arrow) => t
        ? `<button type="button" class="secondary-btn chapter-btn" onclick="openEnglishTopic('${escapeHTML(t.id)}')">${arrow} ${escapeHTML(shortTitle(t.title, 28))}</button>`
        : "";
    return `
    <div class="chapter-nav">
        ${btn(prev, "←")}
        <span class="chapter-progress">${offsetToChapter(i, seq.length, found.grade)}</span>
        ${btn(next, "→")}
    </div>`;
}
function englishQuestionCount(title) {
    try {
        let n = 0;
        if (typeof EnglishQuestions !== "undefined") n += EnglishQuestions.filter(q => q.topic === title).length;
        return n;
    } catch (_) { return 0; }
}
function englishTotalTopics() { return englishFlatTopics().length; }
function englishSearch(query) {
    const q = (query || "").trim().toLowerCase();
    if (!q) return null;
    return englishFlatTopics().filter(({ grade, theme, topic }) =>
        `${topic.title} ${topic.explanation} ${theme.title} ${grade.grade} ${(topic.points || []).join(" ")} ${(topic.definitions || []).join(" ")} ${(topic.waecFocus || []).join(" ")} ${(topic.rules || []).join(" ")}`
            .toLowerCase().includes(q)
    );
}
function renderEnglishCloset(query = null) {
    const container = document.getElementById("notesContainer");
    if (!container) return;
    const results = englishSearch(query);
    if (results) {
        container.innerHTML = `
            <div class="closet">
                <div class="closet-head">
                    <span class="closet-badge">🔎 Search</span>
                    <div>
                        <h5 class="mb-0">English Book results</h5>
                        <p class="mb-0 small opacity-75">${results.length} topic${results.length === 1 ? "" : "s"} match “${escapeHTML(query)}”</p>
                    </div>
                </div>
                ${results.length ? `<div class="book-grid">${results.map(r => englishBookCard(r.topic, r.theme, r.grade)).join("")}</div>`
                    : `<div class="empty-state">No topics in the English Book match “${escapeHTML(query)}”.</div>`}
            </div>
            ${englishCloudNotesBlock(query)}`;
        return;
    }
    if (englishView === "topic" && englishTopicId) {
        const found = englishFindTopic(englishTopicId);
        if (found) {
            container.innerHTML = englishTopicView(found);
            // Letter masterclass: mount guide + word-card game after render.
            try {
                if ((found.topic && (found.topic.letterMasterclass || /informal letter/i.test(found.topic.title || ""))) && window.renderLetterGuide && window.openLetterGame) {
                    window.renderLetterGuide("letterGuideMount");
                    const firstEx = (window.englishLetterExercises || [])[0];
                    if (firstEx) window.openLetterGame(firstEx.id, "letterGameMount");
                }
                // Masterclass guides: formal letters, essay writing, register.
                if (found.topic && (found.topic.formalLetterMasterclass || found.topic.essayMasterclass || found.topic.registerGuide) && window.renderEnglishGuides) {
                    window.renderEnglishGuides("guidesMount", found.topic);
                }
            } catch (_) {}
            return;
        }
        englishView = "shelf"; englishTopicId = null;
    }
    if (englishView === "grade" && englishGradeId) {
        const grade = englishFindGrade(englishGradeId);
        if (grade) { container.innerHTML = englishGradeView(grade); return; }
        englishView = "shelf"; englishGradeId = null;
    }
    container.innerHTML = englishShelfView();
}
function englishShelfView() {
    const grades = window.englishBook || [];
    return `
    <div class="closet">
        <div class="closet-head">
            <span class="closet-badge">📝 English Book</span>
            <div>
                <h5 class="mb-0">The English Book</h5>
                <p class="mb-0 small opacity-75">${englishTotalTopics()} chapters • Grades 7, 8 and 9 • Open a shelf to start reading</p>
            </div>
        </div>
        <div class="closet-doors">
            ${grades.map(g => {
                const topicCount = (g.themes || []).reduce((n, th) => n + th.topics.length, 0);
                return `
                <button type="button" class="closet-door" onclick="openEnglishGrade('${escapeHTML(g.id)}')" aria-label="Open ${escapeHTML(g.grade)}">
                    <span class="door-panel door-left"></span>
                    <span class="door-panel door-right"></span>
                    <span class="door-hinge"></span>
                    <span class="door-icon">${escapeHTML(g.icon)}</span>
                    <span class="door-grade">${escapeHTML(g.grade)}</span>
                    <span class="door-label">${escapeHTML(g.label)}</span>
                    <span class="door-count">${(g.themes || []).length} themes • ${topicCount} chapters</span>
                    <span class="door-cta">Open shelf →</span>
                </button>`;
            }).join("")}
        </div>
        <p class="small opacity-75 mt-3 mb-0">💡 Each shelf opens into its themes. Pick a chapter to read the full note, then hit <strong>Practice this chapter</strong> to attempt at least 10 questions on exactly what you just read.</p>
    </div>
    ${englishCloudNotesBlock()}`;
}
function englishGradeView(grade) {
    const topicCount = (grade.themes || []).reduce((n, th) => n + th.topics.length, 0);
    return `
    <div class="closet">
        <div class="closet-head">
            <span class="closet-badge">${escapeHTML(grade.icon)} ${escapeHTML(grade.grade)}</span>
            <div class="flex-grow-1">
                <h5 class="mb-0">${escapeHTML(grade.label)}</h5>
                <p class="mb-0 small opacity-75">${(grade.themes || []).length} themes • ${topicCount} chapters</p>
            </div>
            <button type="button" class="secondary-btn nav-action" onclick="backToEnglishShelf()">📝 Close shelf</button>
        </div>
        <p class="small opacity-75">${escapeHTML(grade.blurb || "")}</p>
        ${(grade.themes || []).map(th => `
            <div class="shelf-row">
                <div class="shelf-bar">
                    <span class="shelf-theme">${escapeHTML(th.number)} • ${escapeHTML(th.title)}</span>
                    <span class="shelf-count">${th.topics.length} chapter${th.topics.length === 1 ? "" : "s"}</span>
                </div>
                <div class="book-grid">
                    ${th.topics.map(t => englishBookCard(t, th, grade)).join("")}
                </div>
            </div>`).join("")}
        <div class="d-flex flex-wrap gap-2 mt-4">
            <button type="button" class="glass-btn" onclick="backToEnglishShelf()">📝 Back to all shelves</button>
        </div>
    </div>`;
}
function englishBookCard(topic, theme, grade) {
    const n = englishQuestionCount(topic.title);
    return `
    <button type="button" class="book-spine" onclick="openEnglishTopic('${escapeHTML(topic.id)}')">
        <span class="book-band">${escapeHTML(topic.unit || "—")}</span>
        <span class="book-title">${escapeHTML(topic.title)}</span>
        <span class="book-theme">${escapeHTML(theme ? theme.title : "")}</span>
        <span class="book-foot">
            <span class="book-emoji">${escapeHTML(topic.icon || "📘")}</span>
            <span class="book-qs">${n ? n + " Qs" : "Read"}</span>
        </span>
    </button>`;
}
function englishPassageSets(title) {
    try {
        if (typeof window.englishPassageSets === "function") {
            const sets = window.englishPassageSets(title);
            if (sets && sets.length) return sets;
        }
    } catch (_) {}
    // Fallback: derive groups from the question bank.
    const groups = {};
    try {
        (EnglishQuestions || []).forEach(q => {
            if (q.topic === title && q.passageId) {
                (groups[q.passageId] = groups[q.passageId] || { id: q.passageId, title: q.passageTitle || q.passageId, count: 0 });
                groups[q.passageId].count++;
            }
        });
    } catch (_) {}
    return Object.values(groups);
}
function englishHowToCard(title) {
    if (title === "Comprehension Skills") {
        return `
        <div class="study-card howto-card">
            <div class="study-content">
                <p class="mini-label">📖 WASSCE method • Read this before you practice</p>
                <h4>How to answer a comprehension passage effectively</h4>
                <ol class="howto-steps">
                    <li><strong>Skim the whole passage first.</strong> Read once for the main idea. Do not stop at hard words — the meaning becomes clear as you read on.</li>
                    <li><strong>Read the questions before your second reading.</strong> Knowing what is asked tells you what to hunt for: a detail, a reason, or a conclusion.</li>
                    <li><strong>Answer ONLY from the passage.</strong> Never use your own knowledge. The correct option is stated directly or clearly implied by the text.</li>
                    <li><strong>For word-in-context questions, test each option in the sentence.</strong> Slot each choice into the original sentence — the one that keeps the meaning is correct.</li>
                    <li><strong>Eliminate extremes.</strong> Options with <em>always, never, only, all</em> are usually wrong unless the passage says exactly that.</li>
                </ol>
                <p class="small opacity-75 mb-0">🔁 Each Practice serves <strong>one full passage</strong> (static text on every question: read, choose, press Next until the last question, then Submit). Come back again and you will meet a <strong>different passage</strong>.</p>
            </div>
        </div>`;
    }
    if (title === "Informal Letter Writing — Perfect Letter Masterclass" || /informal letter/i.test(title || "")) {
        return `
        <div class="study-card howto-card">
            <div class="study-content">
                <p class="mini-label">✉️ WAEC / GABECE method • Informal letters first</p>
                <h4>How to score full marks in an informal letter</h4>
                <ol class="howto-steps">
                    <li><strong>Length first — minimum 300 words:</strong> short letters lose content marks. Plan P1 ~40, P2 ~80, P3 ~80, P4 ~60, conclusion ~40 (about 30 body lines).</li>
                    <li><strong>Layout first:</strong> writer's address (right) → date → <em>Dear + first name,</em> → paragraphs → <em>Your loving friend,</em> + first name. Format alone is ~10 marks.</li>
                    <li><strong>One paragraph = one idea:</strong> P1 reason for writing, P2 details, P3 an example, P4 feelings/plan, last paragraph greet + ask for reply.</li>
                    <li><strong>Show the relationship:</strong> ask after health, use a memory, a question, a feeling addressed TO the person — not only about yourself.</li>
                    <li><strong>Link every paragraph:</strong> Firstly, Moreover, For example, Because of this, Finally, I look forward to.</li>
                    <li><strong>Game rule:</strong> below you build the letter from word cards. You are marked /100 and review shows <strong>mistakes only</strong> — the full correct letter is never displayed.</li>
                </ol>
            </div>
        </div>`;
    }
    if (title === "Summary Writing") {
        return `
        <div class="study-card howto-card">
            <div class="study-content">
                <p class="mini-label">📝 WASSCE method • Read this before you practice</p>
                <h4>How to answer a summary passage effectively</h4>
                <ol class="howto-steps">
                    <li><strong>Read the summary question FIRST.</strong> It tells you exactly what to collect — causes, effects, solutions, habits — and what to ignore.</li>
                    <li><strong>Collect one point per sentence, skip the decoration.</strong> Examples, figures of speech, numbers and repetitions are details — leave them out.</li>
                    <li><strong>Write in your own words.</strong> Never copy long stretches. Join two short points into one fresh sentence.</li>
                    <li><strong>Obey the limit.</strong> If the limit is 40 words or 5 sentences, cut details and combine points until you fit — extra words lose marks.</li>
                    <li><strong>Add nothing new.</strong> Every point must come from the passage. An invented point scores zero, however sensible it sounds.</li>
                </ol>
                <p class="small opacity-75 mb-0">🔁 Each Practice serves <strong>one full summary passage</strong> with questions on main points, best paraphrase and limit rules. Return again for a <strong>different passage</strong>.</p>
            </div>
        </div>`;
    }
    if (title === "Formal Letter Writing — Perfect Letter Masterclass" || /formal letter/i.test(title || "")) {
        return `
        <div class="study-card howto-card">
            <div class="study-content">
                <p class="mini-label">🏢 WAEC / GABECE method • Read this before you practice</p>
                <h4>How to score full marks in a formal letter</h4>
                <ol class="howto-steps">
                    <li><strong>Two addresses first:</strong> yours at the top right (no name), the recipient's on the left with their <em>designation</em> — The Editor, The Managing Director — never their personal name.</li>
                    <li><strong>Salutation + subscription must match:</strong> <em>Dear Sir/Madam,</em> pairs with <em>Yours faithfully,</em>; a named salutation pairs with <em>Yours sincerely,</em>. Format alone is ~10 marks.</li>
                    <li><strong>Give it a heading:</strong> APPLICATION FOR EMPLOYMENT — block letters or underlined, phrasal, on the left.</li>
                    <li><strong>Strict language:</strong> no contractions, no slang, no chatty tone — write every word in full and go straight to the point.</li>
                    <li><strong>Application letters:</strong> post, source of the advert in inverted commas, qualifications, experience, two referees (never relatives).</li>
                    <li><strong>COEMA is the marking scheme:</strong> Content 10, Organisation 10, Expression 20, Mechanical Accuracy 10 — proofread, every error costs half a mark.</li>
                </ol>
            </div>
        </div>`;
    }
    if (title === "Essay Writing — Continuous Writing Masterclass" || /essay writing/i.test(title || "")) {
        return `
        <div class="study-card howto-card">
            <div class="study-content">
                <p class="mini-label">📝 WAEC / GABECE method • Read this before you practice</p>
                <h4>How to score full marks in continuous writing</h4>
                <ol class="howto-steps">
                    <li><strong>Choose your question by type:</strong> narrative (past tense), descriptive (present tense), argumentative (vocatives + take a side), article (byline), expository (objective, step by step), creative (illustrate the saying), speech (formal address).</li>
                    <li><strong>Plan before you write:</strong> title, introduction, one point per body paragraph, conclusion — about 450 words.</li>
                    <li><strong>Circle every action word</strong> in the question (describe, explain, advise) — many questions are two-fold or three-fold; missing one part halves the content marks.</li>
                    <li><strong>Expression is 20 of the 50 marks:</strong> vary your sentences, use idioms and figurative language suitable to the audience.</li>
                    <li><strong>Mechanical accuracy:</strong> every spelling, punctuation and grammar error costs half a mark — proofread the essay before submitting it.</li>
                </ol>
            </div>
        </div>`;
    }
    if (title === "Register — Fields of Human Activity" || /^register/i.test(title || "")) {
        return `
        <div class="study-card howto-card">
            <div class="study-content">
                <p class="mini-label">📚 WAEC / GABECE method • Read this before you practice</p>
                <h4>How to answer register questions</h4>
                <ol class="howto-steps">
                    <li><strong>Read the whole sentence first</strong> and silently name the field — banking, building, sports, religion — before you look at the options.</li>
                    <li><strong>Collocation is king:</strong> the answer is the word that travels with the field words already in the sentence ('crossed cheque', 'cruising altitude').</li>
                    <li><strong>Odd one out:</strong> three options share one field — find the outsider.</li>
                    <li><strong>Learn ten words a day</strong> from one field; the 21 syllabus fields are stored below as chips. In a month you have covered the whole syllabus.</li>
                </ol>
            </div>
        </div>`;
    }
    return "";
}
function englishPassagePickerCard(title, topicId) {
    const sets = englishPassageSets(title);
    if (!sets.length) return "";
    const noteParam = topicId ? `&note=${encodeURIComponent(topicId)}` : "";
    const links = sets.map(s => `
        <a class="secondary-btn chapter-btn" href="quiz.html?mode=topic&subject=English&topic=${encodeURIComponent(title)}&passage=${encodeURIComponent(s.id)}${noteParam}">📄 ${escapeHTML(s.title)} • ${s.count} Qs</a>`).join("");
    return `
    <div class="study-card passage-picker">
        <div class="study-content">
            <p class="mini-label">📚 Passage sets • ${sets.length} available</p>
            <h4>Choose your passage — every attempt serves 3</h4>
            <p class="small opacity-75">Tap <strong>Practice</strong> for a surprise set of passages (they change every visit), or start directly with one below. Every attempt gives you at least <strong>3 passages</strong>, and each set shows its static passage on every question.</p>
            <div class="d-flex flex-wrap gap-2">${links}</div>
        </div>
    </div>`;
}
function englishLetterBlocks(topic) {
    if (!topic) return "";
    // New masterclass guides: formal letters, essay writing, register.
    if (topic.formalLetterMasterclass || topic.essayMasterclass || topic.registerGuide) {
        let label = "✉️ Masterclass • COEMA • model letters";
        let head = "Perfect letter — study guide";
        if (topic.formalLetterMasterclass) {
            label = "🏢 Masterclass • COEMA • two addresses • phrase banks • 6 model letters";
            head = "Formal and semi-formal letters — study guide";
        } else if (topic.essayMasterclass) {
            label = "📝 Masterclass • COEMA • 7 essay types • model answers";
            head = "Essay writing — continuous writing study guide";
        } else if (topic.registerGuide) {
            label = "📚 Masterclass • 21 fields • word chips • worked examples";
            head = "Register — fields of human activity study guide";
        }
        return `
    <div class="study-card monster-note letter-full">
        <div class="study-content">
            <p class="mini-label">${label}</p>
            <h4>${head}</h4>
            <div id="guidesMount"><p class="small opacity-75">Loading guide…</p></div>
        </div>
    </div>`;
    }
    if (!(topic.letterMasterclass || /informal letter/i.test(topic.title || ""))) return "";
    return `
    <div class="study-card monster-note letter-full">
        <div class="study-content">
            <p class="mini-label">✉️ Masterclass • 7 steps • 5 letter types • linking words</p>
            <h4>Perfect informal letter — study guide</h4>
            <div id="letterGuideMount"><p class="small opacity-75">Loading letter steps…</p></div>
        </div>
    </div>
    <div class="study-card monster-note letter-full">
        <div class="study-content">
            <p class="mini-label">🎮 Practice game • word cards • marked /100</p>
            <h4>Build the letter — word-card game</h4>
            <div id="letterGameMount"><p class="small opacity-75">Loading game…</p></div>
        </div>
    </div>`;
}
function englishTopicView(found) {
    const { grade, theme, topic } = found;
    const view = englishMergedTopic(topic);
    const n = englishQuestionCount(topic.title);
    const nav = englishTopicNav(found);
    const sets = englishPassageSets(topic.title);
    const isPassageTopic = sets.length > 0;
    const practiceUrl = `quiz.html?mode=topic&subject=English&topic=${encodeURIComponent(topic.title)}&note=${encodeURIComponent(topic.id)}`;
    return `
    <div class="closet">
        <div class="closet-head">
            <span class="closet-badge">${escapeHTML(grade.icon)} ${escapeHTML(grade.grade)}</span>
            <div class="flex-grow-1">
                <h5 class="mb-0">${escapeHTML(topic.title)}</h5>
                <p class="mb-0 small opacity-75">${escapeHTML(theme.number)} • ${escapeHTML(theme.title)} • Chapter ${escapeHTML(topic.unit || "—")}${topic.page ? ` • p.${escapeHTML(topic.page)}` : ""}${isPassageTopic ? ` • ${sets.length} passages` : ""}</p>
            </div>
            <button type="button" class="secondary-btn nav-action" onclick="openEnglishGrade('${escapeHTML(grade.id)}')">← Back to shelf</button>
        </div>
        <div class="d-flex flex-wrap gap-2 mb-3">
            <a class="glass-btn" href="${practiceUrl}">🎯 ${isPassageTopic ? `Practice with a passage` : `Practice this chapter`}${n ? ` (${n} question${n === 1 ? "" : "s"}${isPassageTopic ? ` across ${sets.length} passages` : ""})` : ""}</a>
            <button type="button" class="secondary-btn" onclick="backToEnglishShelf()">📝 All shelves</button>
            <button type="button" class="secondary-btn" onclick="window.print()">🖨️ Print</button>
        </div>
        ${nav}
        ${englishHowToCard(topic.title)}
        ${englishPassagePickerCard(topic.title, topic.id)}
        ${englishLetterBlocks(topic)}
        <article class="study-card monster-note">
            <div class="study-art">
                ${topicArt(topic, { text: `${grade.label} - ${theme.title}` })}
            </div>
            <div class="study-content">
                <p class="mini-label">${escapeHTML(grade.grade)} • ${escapeHTML(theme.number)} • Chapter ${escapeHTML(topic.unit || "—")}${topic.page ? ` • Page ${escapeHTML(topic.page)}` : ""} • Syllabus detail</p>
                <h4>${escapeHTML(topic.title)}</h4>
                <p>${escapeHTML(view.explanation)}</p>
                ${renderList("Key Points", view.points)}
                ${renderDefList("Definitions", view.definitions)}
                ${renderList("Rules to Remember", view.rules)}
                ${renderExampleList("Worked Examples", view.examples)}
                ${renderList("Exam Focus", view.waecFocus)}
                <div class="memory-tip">💡 ${escapeHTML(view.memoryTip || "Revise this before quiz time.")}</div>
                ${n ? `<div class="topic-quiz-cta">
                    <strong>${n} question${n === 1 ? "" : "s"} in the quiz bank</strong> are tagged with this exact chapter (minimum 10 guaranteed)${isPassageTopic ? `, organised into ${sets.length} full passages` : ""}.
                    <a class="glass-btn mt-2" href="${practiceUrl}">🎯 ${isPassageTopic ? "Practice now — a passage is picked for you" : "Practice now"}</a>
                </div>` : `<div class="topic-quiz-cta muted">New questions for this chapter are being added — read on and check back soon.</div>`}
            </div>
        </article>
        ${nav}
    </div>`;
}
function englishCloudNotesBlock(query = null) {
    const notes = (englishCloudNotes || []).filter(n => {
        if (!query) return true;
        return `${n.title} ${n.content || ""}`.toLowerCase().includes(query.toLowerCase());
    });
    if (!notes.length) return "";
    return `
    <div class="mt-4">
        <div class="d-flex align-items-center gap-2 mb-2">
            <span class="topic-pill">Teacher notes</span>
            <h6 class="mb-0">Added from the control center</h6>
        </div>
        ${notes.map(n => `<article class="study-card monster-note"><div class="study-content"><p class="mini-label">English • Cloud Note</p><h4>${escapeHTML(n.title)}</h4><div>${n.content}</div></div></article>`).join("")}
    </div>`;
}
window.openEnglishGrade = function (id) {
    englishGradeId = id; englishTopicId = null; englishView = "grade";
    renderEnglishCloset(getEnglishQuery());
    document.getElementById("notesContainer")?.scrollIntoView({ behavior: "smooth", block: "start" });
};
window.openEnglishTopic = function (id) {
    const found = englishFindTopic(id);
    if (!found) return;
    englishGradeId = found.grade.id; englishTopicId = id; englishView = "topic";
    renderEnglishCloset(getEnglishQuery());
    document.getElementById("notesContainer")?.scrollIntoView({ behavior: "smooth", block: "start" });
};
window.backToEnglishShelf = function () {
    englishView = "shelf"; englishGradeId = null; englishTopicId = null;
    renderEnglishCloset(getEnglishQuery());
};
function getEnglishQuery() {
    const el = document.getElementById("librarySearch");
    return (el?.value || "").trim().toLowerCase();
}

async function hydrateSubjects() {
    const select = document.getElementById("librarySubject");
    const currentUser = Storage.getCurrentUser();
    let subjects = TMSubjects.listDefault().map(name => ({ name }));
    if (TMSubjects.isOnline()) {
        try { const data = await API.subjects(); for (const s of (data.subjects || [])) { if (!subjects.some(x => x.name.toLowerCase() === String(s.name).toLowerCase())) subjects.push(s); } } catch (_) {}
    }
    subjects = subjects.filter(s => TMSubjects.isAvailable(s.name));
    subjects = Storage.filterAllowedSubjects(currentUser, subjects);
    const selected = localStorage.getItem("tm_selectedSubject") || subjects[0]?.name || "";
    select.innerHTML = subjects.map(s => `<option value="${escapeHTML(s.name)}">${escapeHTML(TMSubjects.label(s.name))}</option>`).join("");
    select.value = subjects.some(s => s.name === selected) ? selected : (subjects[0]?.name || "");
    if (select.value) localStorage.setItem("tm_selectedSubject", select.value);
}

function getPaperHistory() {
    try { return JSON.parse(localStorage.getItem("tm_paperHistory") || "{}"); } catch { return {}; }
}

async function renderNotes(filterQuery = null) {
    const container = document.getElementById("notesContainer");
    const subject = document.getElementById("librarySubject").value || "Technical Drawing";
    const q = (filterQuery ?? document.getElementById("librarySearch")?.value ?? "").trim().toLowerCase();
    if (!TMSubjects.isAvailable(subject)) {
        container.innerHTML = `<div class="empty-state"><h5>${escapeHTML(subject)} is online only</h5><p>Connect to the internet to open ${escapeHTML(subject)}. ${escapeHTML(TMSubjects.offlineSummary())} work offline.</p><button class="glass-btn" type="button" onclick="location.reload()">Try again when online</button></div>`;
        return;
    }

    // Science / SES / English are served from bundled book closets.
    if (subject !== "Science") { scienceView = "shelf"; scienceGradeId = null; scienceTopicId = null; }
    if (subject !== "SES") { sesView = "shelf"; sesGradeId = null; sesTopicId = null; }
    if (subject !== "English") { englishView = "shelf"; englishGradeId = null; englishTopicId = null; }
    if (subject === "English" && window.englishBook && window.englishBook.length) {
        renderEnglishCloset(q);
        try { const data = await API.notes("English"); englishCloudNotes = data.notes || []; }
        catch (_) { englishCloudNotes = []; }
        if (englishCloudNotes.length && englishView === "shelf") renderEnglishCloset(q);
        return;
    }
    if (subject === "SES" && window.sesBook && window.sesBook.length) {
        renderSesCloset(q);
        try { const data = await API.notes("SES"); sesCloudNotes = data.notes || []; }
        catch (_) { sesCloudNotes = []; }
        if (sesCloudNotes.length && sesView === "shelf") renderSesCloset(q);
        if (theoryDetailId) renderTheoryDetail(theoryDetailId); else renderTheory(q);
        return;
    }
    if (subject === "Science" && scienceBookData().length) {
        renderScienceCloset(q);
        try { const data = await API.notes("Science"); scienceCloudNotes = data.notes || []; }
        catch (_) { scienceCloudNotes = []; }
        if (scienceCloudNotes.length && scienceView === "shelf") renderScienceCloset(q);
        return;
    }

    container.innerHTML = `<div class="empty-state">Loading notes...</div>`;
    let notes = [];
    try { const data = await API.notes(subject); notes = data.notes || []; } catch (_) {}
    // local fallback with filter
    let localNotes = [];
    let html = "";
    if (subject === "Technical Drawing" && (!notes || notes.length === 0)) {
        localNotes = window.technicalDrawingNotes || [];
        if (q) localNotes = localNotes.filter(n => `${n.title} ${n.explanation} ${(n.points||[]).join(" ")} ${(n.waecFocus||[]).join(" ")}`.toLowerCase().includes(q));
        html = localNotes.map(renderTDNote).join("");
        if (!html) html = q ? `<div class="empty-state">No Technical Drawing notes match “${escapeHTML(q)}”.</div>` : `<div class="empty-state">Technical Drawing book notes coming from data file. Check back soon.</div>`;
        container.innerHTML = html;
        return;
    }
    if (subject === "English" && (!notes || notes.length === 0)) {
        localNotes = window.englishNotes || [];
        if (q) localNotes = localNotes.filter(n => `${n.title} ${n.explanation}`.toLowerCase().includes(q));
        html = localNotes.map(renderEnglishNote).join("");
        if (!html) html = q ? `<div class="empty-state">No English notes match “${escapeHTML(q)}”.</div>` : `<div class="empty-state">No notes for English yet.</div>`;
        container.innerHTML = html;
        return;
    }
    if (subject === "Maths" && (!notes || notes.length === 0)) {
        localNotes = window.mathsNotes || [];
        if (q) localNotes = localNotes.filter(n => `${n.title} ${n.explanation}`.toLowerCase().includes(q));
        const quizTopics = ["Number and Numeration", "Ratio and Proportion", "Algebra", "Geometry", "Mensuration", "Statistics & Probability", "Money & Interest"];
        const topicButtons = quizTopics.map(t => {
            const n = mathsQuestionCount(t);
            return `<a class="secondary-btn chapter-btn" href="quiz.html?mode=topic&subject=Maths&topic=${encodeURIComponent(t)}">🎯 ${escapeHTML(t)} • ${n} Qs</a>`;
        }).join("");
        const intro = q ? "" : `<div class="alert mb-3" style="background:rgba(37,99,235,.08);border:1px solid rgba(37,99,235,.15);border-radius:14px;">📘 <strong>Maths revision arena</strong> — ${localNotes.length} comprehensive notes (JSS 1–3) with diagrams, each linked to practice. Every practice topic has <strong>minimum 10 questions</strong>.<div class="d-flex flex-wrap gap-2 mt-2">${topicButtons}</div></div>`;
        html = localNotes.map(renderMathsNote).join("");
        if (!html) html = q ? `<div class="empty-state">No Maths notes match “${escapeHTML(q)}”.</div>` : `<div class="empty-state">No notes for Maths yet.</div>`;
        container.innerHTML = intro + html;
        return;
    }
    if (subject === "Science" && (!notes || notes.length === 0)) {
        localNotes = window.scienceNotes || [];
        if (q) localNotes = localNotes.filter(n => `${n.title} ${n.explanation}`.toLowerCase().includes(q));
        html = localNotes.map(renderScienceNote).join("");
        if (!html) html = q ? `<div class="empty-state">No Science notes match “${escapeHTML(q)}”.</div>` : `<div class="empty-state">No notes for Science yet.</div>`;
        container.innerHTML = html;
        return;
    }
    // cloud notes with filter
    if (q && notes.length) {
        notes = notes.filter(n => `${n.title} ${n.content||""}`.toLowerCase().includes(q));
    }
    if (!notes.length) { container.innerHTML = q ? `<div class="empty-state">No notes match “${escapeHTML(q)}” for ${escapeHTML(subject)}.</div>` : `<div class="empty-state">No notes available for ${escapeHTML(subject)} yet. Admin or teacher can add notes from the control center.</div>`; return; }
    container.innerHTML = notes.map((note) => `<article class="study-card monster-note"><div class="study-content"><p class="mini-label">${escapeHTML(subject)} • Cloud Note</p><h4>${escapeHTML(note.title)}</h4><div>${escapeHTML(note.content || "").replace(/\r?\n/g, "<br>")}</div></div></article>`).join("");
}

let paperDetailVisible = false;
let detailSubject = null, detailYear = null, detailShowAnswers = false;

function hidePaperDetail() {
    paperDetailVisible = false;
    detailSubject = null; detailYear = null;
    const detail = document.getElementById("paperDetail");
    const grid = document.getElementById("papersContainer");
    const hint = document.getElementById("papersHint");
    if (detail) detail.style.display = "none";
    if (grid) grid.style.display = "";
    if (hint) hint.style.display = "";
    // remove view param from url without reload
    const url = new URL(location.href);
    if (url.searchParams.has("view")) { url.searchParams.delete("view"); history.replaceState(null, "", url.toString()); }
}

function renderPapers(filterQuery = null) {
    const subject = document.getElementById("librarySubject").value || "Technical Drawing";
    const container = document.getElementById("papersContainer");
    const hint = document.getElementById("papersHint");
    const q = (filterQuery ?? document.getElementById("librarySearch")?.value ?? "").trim().toLowerCase();
    if (!TMSubjects.isAvailable(subject)) {
        if (container) container.innerHTML = "";
        if (hint) hint.textContent = `${subject} is online only. Connect to the internet to view its past papers.`;
        return;
    }
    let papers = (window.getPapersForSubject ? window.getPapersForSubject(subject) : []).slice().sort((a,b)=> b.year - a.year);
    if (q) {
        papers = papers.filter(p => `${p.year} ${p.label} ${p.exam}`.toLowerCase().includes(q));
    }
    const history = getPaperHistory();
    // Actual servable count, so a paper whose answer key is still being completed
    // does not advertise questions it cannot yet serve.
    const servedCount = (p) => {
        try { return getPaperQuestions(p.subject, p.year).length || p.questions; }
        catch (_) { return p.questions; }
    };

    if (!papers.length) {
        hint.textContent = q ? `No papers match “${q}”.` : (subject === "Technical Drawing" ? "No papers found." : `Past papers for ${subject} are being prepared. Technical Drawing papers are ready below — switch subject to Technical Drawing to practice.`);
        if (!q) {
            container.innerHTML = `
                <div class="empty-state" style="padding:18px;border:1px dashed rgba(15,23,42,.12);border-radius:16px;background:rgba(255,255,255,.6)">
                    <strong>No past papers yet for ${escapeHTML(subject)}.</strong><br>
                    ${subject !== "Technical Drawing" ? ` Switch to <strong>Technical Drawing</strong> to access 8 GABECE papers (2002–2026). Other subjects arriving soon.` : `Check back soon.`}
                </div>`;
        } else {
            container.innerHTML = `<div class="empty-state">No papers match “${escapeHTML(q)}”.</div>`;
        }
        // also hide detail if filtering while detail visible?
        return;
    }
    hint.textContent = q ? `${papers.length} papers match “${q}” • Click View to read full paper` : `${papers.length} papers • View full paper, then Attempt or Just Read • Untimed`;

    container.style.display = "";
    // if detail is visible, keep it but still update grid behind? For now hide grid when detail visible — handled by viewPaper
    container.innerHTML = `
        <div class="paper-grid">
            ${papers.map(p => {
                const key = `${p.subject}__${p.year}`;
                const h = history[key];
                const histBadge = h ? `<span class="topic-pill" style="background:#dcfce7;color:#166534;border-color:#86efac;">Last: ${h.score}% • ${new Date(h.date).toLocaleDateString()}</span>` : `<span class="topic-pill" style="background:#fef3c7;color:#92400e;">Not attempted</span>`;
                return `
            <article class="paper-card">
                <div class="paper-year">${escapeHTML(p.year)}</div>
                <div class="paper-body">
                    <h6>${escapeHTML(p.label)}</h6>
                    <p class="small opacity-75 mb-2">${servedCount(p)} questions • ${escapeHTML(p.duration)} • ${escapeHTML(p.exam)}</p>
                    <div class="d-flex gap-2 flex-wrap align-items-center">
                        <span class="topic-pill">${servedCount(p)} Qs</span>
                        <span class="topic-pill">GABECE</span>
                        ${histBadge}
                    </div>
                </div>
                <div class="paper-actions">
                    <button class="glass-btn nav-action w-100" onclick="viewPaper('${escapeHTML(p.subject)}','${escapeHTML(p.year)}')">👁️ View paper</button>
                    <button class="secondary-btn nav-action w-100" onclick="attemptPaper('${escapeHTML(p.subject)}','${escapeHTML(p.year)}')">✏️ Quick attempt</button>
                    <small class="opacity-75">View first — then decide to attempt or just read</small>
                </div>
            </article>`;
            }).join("")}
        </div>
        <div class="mt-3 small opacity-75">💡 Click <strong>View paper</strong> to see all ${servedCount(papers[0]) || ""} questions${subject === "Technical Drawing" ? " with diagrams" : ""}. You can <strong>Just Read</strong> or hit <strong>Attempt (untimed)</strong> — answers/explanations are shown after submit in Review.</div>
    `;
}

window.viewPaper = function(subject, year) {
    detailSubject = subject; detailYear = String(year); detailShowAnswers = false;
    const qs = getPaperQuestions(subject, year);
    if (!qs || !qs.length) { alert("No questions found for this paper."); return; }
    paperDetailVisible = true;
    document.getElementById("papersContainer").style.display = "none";
    document.getElementById("papersHint").style.display = "none";
    const detail = document.getElementById("paperDetail");
    detail.style.display = "";
    // update url
    const url = new URL(location.href);
    url.searchParams.set("view", String(year));
    url.searchParams.set("tab", "papers");
    url.searchParams.set("subject", subject);
    history.replaceState(null, "", url.toString());
    renderPaperDetail(subject, year, detailShowAnswers);
    detail.scrollIntoView({ behavior: "smooth", block: "start" });
};

function renderPaperDetail(subject, year, showAnswers) {
    const header = document.getElementById("paperDetailHeader");
    const content = document.getElementById("paperDetailContent");
    const qs = getPaperQuestions(subject, year);
    const meta = getPaperMeta(subject, year);
    const toggleBtn = document.getElementById("detailToggleAnswers");
    toggleBtn.textContent = showAnswers ? "🙈 Hide answers" : "👁️ Show answers";
    toggleBtn.classList.toggle("glass-btn", showAnswers);
    toggleBtn.classList.toggle("secondary-btn", !showAnswers);

    const history = getPaperHistory();
    const h = history[`${subject}__${year}`];
    const diagramCount = qs.filter(q => q.image).length;
    const facts = [
        `${qs.length} questions`,
        meta ? meta.duration : null,
        meta ? meta.exam : null,
        meta && meta.marks ? `${meta.marks} marks` : null,
        diagramCount ? `${diagramCount} diagrams` : null
    ].filter(Boolean).join(" • ");
    const scanNote = subject === "SES"
        ? `<div class="mt-2 small opacity-75">📄 Objective papers 1996–2022 from the GABECE SES revision book (2008 is not in the source). Answer keys are kept as printed in the source; a few questions that refer to a printed map or table are included without the diagram. ✍️ Structured questions and model answers are in the <strong>Theory</strong> tab.</div>`
        : "";
    header.innerHTML = `
        <div class="d-flex flex-wrap justify-content-between gap-3 align-items-center">
            <div>
                <h5 class="mb-1">${escapeHTML(subject)} — Paper ${escapeHTML(year)}</h5>
                <p class="mb-0 small opacity-75">${facts} • Untimed • Reading mode ${showAnswers ? "(answers visible)" : "(answers hidden)"}</p>
            </div>
            <span class="topic-pill">${escapeHTML(year)} • ${qs.length} Qs</span>
        </div>
        ${scanNote}
        ${h ? `<div class="mt-2 small" style="color:#166534;background:#dcfce7;border:1px solid #86efac;border-radius:999px;padding:6px 12px;display:inline-block;">Last attempt: <strong>${h.score}%</strong> (${h.correct}/${h.total}) • ${new Date(h.date).toLocaleString()}</div>` : `<div class="mt-2 small opacity-75">Not attempted yet — view then decide.</div>`}
        <div class="mt-2 small opacity-75">💡 <strong>Just Read:</strong> scroll and study. <strong>Attempt:</strong> click “Attempt this paper” — you’ll answer then get instant review with explanations, no timer.</div>
    `;

    let lastPassage = null;
    content.innerHTML = qs.map((q, idx) => {
        const opts = q.options.map((opt, i) => {
            const isCorrect = showAnswers && i === q.correct;
            const cls = isCorrect ? "paper-option correct" : "paper-option";
            const marker = String.fromCharCode(65 + i);
            return `<div class="${cls}"><span class="opt-marker">${marker}</span><span>${escapeHTML(opt)} ${isCorrect ? "✓" : ""}</span></div>`;
        }).join("");
        const img = q.image ? `<div class="paper-question-image"><img src="${escapeHTML(q.image)}" alt="Diagram Q${idx+1}" loading="lazy"></div>` : "";
        const expl = showAnswers ? `<div class="paper-expl"><strong>Answer: ${String.fromCharCode(65+q.correct)} • Explanation:</strong> ${escapeHTML(q.explanation || "No explanation.")}</div>` : `<div class="paper-expl muted">Answer hidden — toggle “Show answers” or attempt the paper for full review.</div>`;
        let passage = "";
        if (q.passage) {
            const isNew = q.passage !== lastPassage;
            lastPassage = q.passage;
            passage = `<details class="paper-passage"${isNew ? " open" : ""}><summary>📄 Passage${isNew ? "" : " (shown above)"}</summary><div class="passage-text">${passageVocabHighlight(q.passage, qs, q.passageId, q.targetWord)}</div></details>`;
        }
        const section = q.section ? `<span class="topic-pill" style="flex:0 0 auto;">Section ${escapeHTML(q.section)}</span>` : "";
        return `
        <article class="paper-question-card">
            <div class="d-flex justify-content-between align-items-start gap-2 mb-2">
                <h6 class="mb-0">Q${idx+1}. ${escapeHTML(q.question)}</h6>
                ${section}
            </div>
            ${passage}
            ${img}
            <div class="paper-options">${opts}</div>
            ${expl}
        </article>`;
    }).join("");

    // update attempt btn to carry subject/year
    const attemptBtn = document.getElementById("detailAttemptBtn");
    attemptBtn.onclick = () => attemptPaper(subject, year);
}

window.attemptPaper = function(subject, year) {
    localStorage.setItem("tm_selectedSubject", subject);
    const url = `quiz.html?mode=paper&subject=${encodeURIComponent(subject)}&year=${encodeURIComponent(year)}`;
    window.location.href = url;
};

/* ============================================================
   SES THEORY (structured / short-answer questions)
   Kept completely separate from the objective Paper 1 banks.
   Cloud notes with ids matching a section override the bundled
   text, so staff edits in the control center sync to every device.
   ============================================================ */
let theoryDetailId = null;
let theoryShowAnswers = false;

const SES_THEORY_TITLES = {
    A: "Traditional Society and Culture in The Gambia",
    B: "The Gambian Environment",
    C: "Social, Historical and Political Development of The Gambia"
};

function isSesTheoryNote(note) {
    return /^ses-theory-/.test(String(note?.id || ""));
}
function sesTheorySections() {
    return Array.isArray(window.sesTheory) ? window.sesTheory : [];
}
function sesTheoryLabel(section) {
    return section.year === "grade-7" ? "G7" : String(section.year);
}
function sesTheoryLongLabel(section) {
    return section.year === "grade-7" ? "Grade 7" : String(section.year);
}
function sesTheoryTitle(section) {
    if (section.year === "grade-7") return "Grade 7 revision questions & answers";
    return SES_THEORY_TITLES[section.section] || section.title || "Theory questions";
}
function sesTheoryCloudNote(section) {
    return (sesCloudNotes || []).find(n => String(n.id || "") === String(section.id)) || null;
}
function sesTheoryQuestionCount(section) {
    return (section.blocks || []).filter(b => b.type === "q").length;
}
function sesTheoryAnswerCount(section) {
    return (section.blocks || []).filter(b => b.type === "a").length;
}
function sesTheoryCounts(section) {
    const cloud = sesTheoryCloudNote(section);
    if (cloud) {
        const parsed = parseSesTheoryText(cloud.content);
        if (parsed.length) {
            return { questions: parsed.length, answers: parsed.reduce((n, item) => n + item.answers.length, 0) };
        }
    }
    return { questions: sesTheoryQuestionCount(section), answers: sesTheoryAnswerCount(section) };
}
function sesTheoryItems(section) {
    const items = [];
    let current = null;
    (section.blocks || []).forEach(b => {
        if (!b || !b.text) return;
        if (b.type === "q") {
            current = { q: b.text, answers: [] };
            items.push(current);
        } else {
            if (!current) { current = { q: "", answers: [] }; items.push(current); }
            current.answers.push(b.text);
        }
    });
    return items;
}
// Cloud theory notes use a staff-friendly plain-text format:
//   Q: question text
//   A: model answer
// One line per block. Unlabelled lines are appended to the open block.
function parseSesTheoryText(text) {
    const items = [];
    let current = null;
    String(text || "").replace(/\r\n?/g, "\n").split("\n").forEach(raw => {
        const line = raw.trim();
        if (!line) return;
        const match = line.match(/^([QA])\s*[:.)-]\s*(.*)$/i);
        if (match && match[2].trim()) {
            if (match[1].toUpperCase() === "Q") {
                current = { q: match[2].trim(), answers: [] };
                items.push(current);
            } else {
                if (!current) { current = { q: "", answers: [] }; items.push(current); }
                current.answers.push(match[2].trim());
            }
            return;
        }
        if (!current) { current = { q: "", answers: [] }; items.push(current); }
        if (current.answers.length) current.answers[current.answers.length - 1] += " " + line;
        else current.q = (current.q ? current.q + " " : "") + line;
    });
    return items;
}
function sesTheoryItemHTML(item, index) {
    const hidden = theoryShowAnswers ? "" : " hidden";
    const question = item.q
        ? `<p class="theory-q"><span class="theory-qn">Q${index + 1}</span><span>${escapeHTML(item.q)}</span></p>`
        : `<p class="theory-q"><span class="theory-qn">Q${index + 1}</span><span>Model answers (question text was merged in the source book).</span></p>`;
    const answers = item.answers.length
        ? `<div class="theory-answers"${hidden}>${item.answers.map((a, ai) => `<p><strong>${item.answers.length > 1 ? `Answer ${ai + 1}` : "Model answer"}:</strong> ${escapeHTML(a)}</p>`).join("")}</div>`
        : `<div class="theory-answers muted"${hidden}><p>No model answer was recorded for this question in the source book.</p></div>`;
    return `<article class="theory-item">${question}${answers}</article>`;
}
function updateTheoryToggle() {
    const btn = document.getElementById("theoryToggleAnswers");
    if (!btn) return;
    btn.textContent = theoryShowAnswers ? "🙈 Hide model answers" : "👁️ Show model answers";
    btn.classList.toggle("glass-btn", theoryShowAnswers);
    btn.classList.toggle("secondary-btn", !theoryShowAnswers);
}
function applyTheoryAnswerVisibility(root) {
    const scope = root || document.getElementById("theoryDetailContent");
    if (scope) scope.querySelectorAll(".theory-answers").forEach(el => { el.hidden = !theoryShowAnswers; });
    updateTheoryToggle();
}
function renderTheory(filterQuery = null) {
    const container = document.getElementById("theoryContainer");
    if (!container) return;
    const hint = document.getElementById("theoryHint");
    const q = (filterQuery ?? document.getElementById("librarySearch")?.value ?? "").trim().toLowerCase();
    let sections = sesTheorySections().slice();
    if (q) {
        sections = sections.filter(s => {
            const cloud = sesTheoryCloudNote(s);
            const text = `${s.year} ${s.section} ${sesTheoryTitle(s)} ${(s.blocks || []).map(b => b.text).join(" ")} ${cloud?.content || ""}`;
            return text.toLowerCase().includes(q);
        });
    }
    sections.sort((a, b) => {
        const ya = a.year === "grade-7" ? -1 : Number(a.year) || 0;
        const yb = b.year === "grade-7" ? -1 : Number(b.year) || 0;
        if (ya !== yb) return yb - ya;
        return String(a.section).localeCompare(String(b.section));
    });
    if (hint) {
        hint.style.display = "";
        hint.textContent = q
            ? `${sections.length} theory section${sections.length === 1 ? "" : "s"} match “${q}”`
            : "Structured and short-answer questions with model answers — kept separate from the objective Paper 1 banks.";
    }
    if (!sections.length) {
        container.innerHTML = q
            ? `<div class="empty-state">No SES theory sections match “${escapeHTML(q)}”.</div>`
            : `<div class="empty-state">SES theory has not been loaded.</div>`;
        return;
    }
    container.innerHTML = `
        <div class="alert mb-3" style="background:rgba(124,58,237,.08);border:1px solid rgba(124,58,237,.18);border-radius:14px;">
            <strong>✍️ Theory is a separate section.</strong> These are the structured and short-answer questions from Parts II and III of the GABECE SES revision book (1995–2022, plus the Grade 7 revision set). They are <strong>not</strong> part of the objective Paper 1 quizzes — open a section to read the questions and reveal the model answers.
        </div>
        <div class="paper-grid">
            ${sections.map(s => {
                const cloud = sesTheoryCloudNote(s);
                const counts = sesTheoryCounts(s);
                const qn = counts.questions;
                const an = counts.answers;
                return `
                <article class="paper-card theory-card">
                    <div class="paper-year">${escapeHTML(sesTheoryLabel(s))}</div>
                    <div class="paper-body">
                        <h6>Section ${escapeHTML(s.section)} — ${escapeHTML(sesTheoryTitle(s))}</h6>
                        <p class="small opacity-75 mb-2">${qn} structured question${qn === 1 ? "" : "s"} • ${an} model answer${an === 1 ? "" : "s"}</p>
                        <div class="d-flex gap-2 flex-wrap align-items-center">
                            <span class="topic-pill">Theory</span>
                            <span class="topic-pill">Section ${escapeHTML(s.section)}</span>
                            ${cloud ? `<span class="topic-pill" style="background:#ede9fe;color:#5b21b6;border-color:#c4b5fd;">☁️ Cloud updated</span>` : `<span class="topic-pill">Book</span>`}
                        </div>
                    </div>
                    <div class="paper-actions">
                        <button class="glass-btn nav-action w-100" type="button" onclick="openSesTheory('${escapeHTML(s.id)}')">📖 Open theory</button>
                        <small class="opacity-75">Questions first — then show the model answers</small>
                    </div>
                </article>`;
            }).join("")}
        </div>
        <p class="small opacity-75 mt-3 mb-0">💡 Objective papers stay in <strong>Past Papers</strong>. The revision book has no 2008 theory section, and a few questions refer to a printed map or table that the scan did not preserve.</p>`;
}

window.openSesTheory = function (id) {
    const section = sesTheorySections().find(s => String(s.id) === String(id));
    if (!section) return;
    theoryDetailId = section.id;
    theoryShowAnswers = false;
    const container = document.getElementById("theoryContainer");
    const hint = document.getElementById("theoryHint");
    const detail = document.getElementById("theoryDetail");
    if (container) container.style.display = "none";
    if (hint) hint.style.display = "none";
    if (detail) detail.style.display = "";
    renderTheoryDetail(section.id);
    detail?.scrollIntoView({ behavior: "smooth", block: "start" });
};

function hideTheoryDetail() {
    theoryDetailId = null;
    const container = document.getElementById("theoryContainer");
    const hint = document.getElementById("theoryHint");
    const detail = document.getElementById("theoryDetail");
    if (detail) detail.style.display = "none";
    if (container) container.style.display = "";
    if (hint) hint.style.display = "";
}

function renderTheoryDetail(id) {
    const section = sesTheorySections().find(s => String(s.id) === String(id));
    if (!section) { hideTheoryDetail(); return; }
    theoryDetailId = section.id;
    const header = document.getElementById("theoryDetailHeader");
    const content = document.getElementById("theoryDetailContent");
    if (!header || !content) return;
    const cloud = sesTheoryCloudNote(section);
    const counts = sesTheoryCounts(section);
    const qn = counts.questions;
    const an = counts.answers;
    header.innerHTML = `
        <div class="d-flex flex-wrap justify-content-between gap-3 align-items-center">
            <div>
                <h5 class="mb-1">${escapeHTML(sesTheoryLongLabel(section))} — Section ${escapeHTML(section.section)}: ${escapeHTML(sesTheoryTitle(section))}</h5>
                <p class="mb-0 small opacity-75">${qn} structured question${qn === 1 ? "" : "s"} • ${an} model answer${an === 1 ? "" : "s"} • Reference only (not graded)</p>
            </div>
            <span class="topic-pill" style="background:#ede9fe;color:#5b21b6;border-color:#c4b5fd;">Theory • Section ${escapeHTML(section.section)}</span>
        </div>
        <div class="mt-2 small opacity-75">${cloud ? "☁️ Showing the cloud version from the control center. Edits made there sync to every device." : "📖 Showing the bundled revision-book version. Staff can publish edits as SES cloud notes from the control center."}</div>
        <div class="mt-2 small opacity-75">📄 Scanned source: lines may be merged or duplicated. Model answers are kept as printed.</div>`;
    if (cloud) {
        const parsed = parseSesTheoryText(cloud.content);
        content.innerHTML = parsed.length
            ? `<div class="theory-cloud-note">${parsed.map(sesTheoryItemHTML).join("")}</div>`
            : `<div class="theory-cloud-note"><p class="small opacity-75">This cloud note does not use the Q:/A: format yet. Edit it in the control center with one <strong>Q:</strong> line per question and <strong>A:</strong> lines for answers.</p><pre class="theory-plain">${escapeHTML(cloud.content || "")}</pre></div>`;
    } else {
        const items = sesTheoryItems(section);
        content.innerHTML = items.length
            ? items.map(sesTheoryItemHTML).join("")
            : `<div class="empty-state">No theory blocks were found for this section.</div>`;
    }
    applyTheoryAnswerVisibility(content);
}
