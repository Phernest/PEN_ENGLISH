const fs = require("fs");
const path = require("path");

const html = fs.readFileSync(
  path.resolve("WEB/nyanpen301_l_tr_nh_n_thi_pen301_connectivity_2_full_unit_1_10.html"),
  "utf8"
);
const lines = html.split("\n");

function sliceLines(start1, end1) {
  return lines.slice(start1 - 1, end1).join("\n");
}

function replaceIcons(code) {
  // Replace <i data-lucide="NAME" class="CLS"></i> (supporting nested quotes inside ${...})
  let out = code.replace(
    /<i\s+data-lucide="((?:\$\{[^}]*\}|[^"])*)"(?:\s+class="((?:\$\{[^}]*\}|[^"])*)")?\s*><\/i>/g,
    (_, name, cls = "w-4 h-4") => `<svg class="${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`
  );
  // Also handle class before data-lucide
  out = out.replace(
    /<i\s+class="((?:\$\{[^}]*\}|[^"])*)"\s+data-lucide="((?:\$\{[^}]*\}|[^"])*)"\s*><\/i>/g,
    (_, cls, name) => `<svg class="${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`
  );
  // Remove redundant lucide.createIcons() calls
  out = out.replace(/\s*lucide\.createIcons\(\);?/g, "");
  return out;
}

const DATA_NAMES = [
  "STUDY_PLAN_CRAM",
  "STUDY_PLAN",
  "DIAGNOSTIC_QUESTIONS",
  "THEORY_UNITS",
  "VOCAB_CARDS",
  "EX_VI_MAP",
  "QUIZ_QUESTIONS",
  "EXAM_EXCLUSIVE_VG",
  "EXAM_EXCLUSIVE_READING",
  "READING_PASSAGES",
  "WRITING_UNITS",
  "WRITING_SUPPORT_BY_UNIT",
  "GUIDED_MODULES"
];

const UI_STATE_NAMES = [
  "currentTab",
  "drawerUnit",
  "selectedPlanDay",
  "dashboardFocusTab",
  "quizFilter",
  "quizOrder",
  "quizViewMode",
  "quizCurrentIdx",
  "quizInlineTheory",
  "activePassageId",
  "readingFontScale",
  "readingHelperTab",
  "activeTheoryUnit",
  "theoryViewMode",
  "theorySubTab",
  "theorySearch",
  "cramChecks",
  "activeWritingUnit",
  "activeWritingTopicId",
  "writingShowVocabHelper",
  "writingShowModel",
  "guidedUiState",
  "fcState",
  "dictState"
];

function transformSharedRefs(code, opts = {}) {
  let out = replaceIcons(code);

  // Replace dataset globals with db.NAME (including spread ...NAME)
  for (const name of DATA_NAMES) {
    out = out.replace(new RegExp(`\\.\\.\\.${name}\\b`, "g"), `...db.${name}`);
    out = out.replace(new RegExp(`(?<![.\\w])${name}\\b`, "g"), `db.${name}`);
  }

  // Replace shared UI state globals with uiState.NAME (including spread ...NAME)
  for (const name of UI_STATE_NAMES) {
    out = out.replace(new RegExp(`\\.\\.\\.${name}\\b`, "g"), `...uiState.${name}`);
    out = out.replace(new RegExp(`(?<![.\\w])${name}\\b(?!\\s*:)`, "g"), `uiState.${name}`);
  }

  // Cross-view hooks
  out = out.replace(/(?<![.\w])switchTab\s*\(/g, "appHooks.switchTab(");
  if (!opts.keepLocalTheoryDrawer) {
    out = out.replace(/(?<![.\w])openTheoryDrawer\s*\(/g, "appHooks.openTheoryDrawer(");
    out = out.replace(/(?<![.\w])closeTheoryDrawer\s*\(/g, "appHooks.closeTheoryDrawer(");
  }
  if (!opts.keepLocalBuildTheoryMarkup) {
    out = out.replace(/(?<![.\w])buildTheoryUnitMarkup\s*\(/g, "appHooks.buildTheoryUnitMarkup(");
  }
  if (!opts.keepLocalExamTimer) {
    out = out.replace(/(?<![.\w])syncExamTimer\s*\(/g, "appHooks.syncExamTimer(");
  }
  if (!opts.keepLocalFlashcardQueue) {
    out = out.replace(/(?<![.\w])buildFlashcardQueue\s*\(/g, "appHooks.buildFlashcardQueue(");
  }
  return out;
}

const outDir = path.resolve("WEB/nyanpen301/src/views");
fs.mkdirSync(outDir, { recursive: true });

// ============================================================================
// 1. DASHBOARD VIEW
// ============================================================================
{
  let body = sliceLines(9876, 10598);
  body = transformSharedRefs(body);

  // Lazy-load diagnostic.json inside openDiagnosticModal()
  body = body.replace(
    "function openDiagnosticModal() {\n  diagSession = { open: true, idx: 0, answers: {} };\n  renderDiagnosticModal();\n}",
    `export async function openDiagnosticModal() {
  await ensureDatasets(["diagnostic"]);
  diagSession = { open: true, idx: 0, answers: {} };
  renderDiagnosticModal();
}`
  );
  body = body.replace("function closeDiagnosticModal()", "export function closeDiagnosticModal()");
  body = body.replace("function renderDashboard()", "export function renderDashboard()");

  // Upgrade Dashboard to use lightweight UNIT_SUMMARY & DATASET_META so boot only needs study-plan.json!
  body = body.replace("const totalQ = db.QUIZ_QUESTIONS.length;", "const totalQ = db.QUIZ_QUESTIONS.length || DATASET_META.quizCount;");
  body = body.replace("const totalR = db.READING_PASSAGES.reduce((s, p) => s + p.questions.length, 0);", "const totalR = db.TOTAL_READING_QUESTIONS || 40;");
  body = body.replace(/\$\{db\.READING_PASSAGES\.length\}/g, "${DATASET_META.readingCount}");
  body = body.replace(/\$\{db\.THEORY_UNITS\.length\}/g, "${db.UNIT_SUMMARY.length || 10}");
  body = body.replace(
    `          \${db.THEORY_UNITS.map((uObj, idx) => {
            const uQuiz = db.QUIZ_QUESTIONS.filter(q => q.unit === uObj.unit);
            const uQuizDone = uQuiz.filter(q => appState.quizProgress[q.id]?.correct).length;
            const uVocab = db.VOCAB_CARDS.filter(v => v.unit === uObj.unit);
            const uVocabDone = uVocab.filter(v => appState.srs[v.id]?.reps >= 2).length;
            const uReading = db.READING_PASSAGES.find(r => r.unit === uObj.unit);
            const uReadDone = uReading ? uReading.questions.filter(q => appState.readingProgress[q.id]?.correct).length : 0;`,
    `          \${db.UNIT_SUMMARY.map((uObj, idx) => {
            const uQuizIds = uObj.quizIds || [];
            const uQuizDone = uQuizIds.filter(id => appState.quizProgress[id]?.correct).length;
            const uVocabIds = uObj.vocabIds || [];
            const uVocabDone = uVocabIds.filter(id => appState.srs[id]?.reps >= 2).length;
            const uReadQIds = uObj.readingQIds || [];
            const uReadDone = uReadQIds.filter(id => appState.readingProgress[id]?.correct).length;`
  );
  body = body.replace("const qRatio = uQuiz.length ? uQuizDone / uQuiz.length : 0;", "const qRatio = uQuizIds.length ? uQuizDone / uQuizIds.length : 0;");
  body = body.replace("const vRatio = uVocab.length ? uVocabDone / uVocab.length : 0;", "const vRatio = uVocabIds.length ? uVocabDone / uVocabIds.length : 0;");
  body = body.replace("const rRatio = uReading ? uReadDone / uReading.questions.length : 0;", "const rRatio = uReadQIds.length ? uReadDone / uReadQIds.length : 0;");
  body = body.replace("${uObj.grammar[0]?.heading || 'Công thức trọng tâm'}", "${uObj.firstGrammarHeading || 'Công thức trọng tâm'}");
  body = body.replace("Trắc nghiệm (${uQuizDone}/${uQuiz.length})", "Trắc nghiệm (${uQuizDone}/${uQuizIds.length})");
  body = body.replace("Từ vựng IPA (${uVocab.length} từ)", "Từ vựng IPA (${uVocabIds.length} từ)");
  body = body.replace("${uVocab.slice(0,2).map(x=>x.en).join(', ')}...", "${uObj.vocabPreview}...");
  body = body.replace("${uReading ? `", "${uObj.readingId ? `");
  body = body.replace('data-map-pid="${uReading.id}"', 'data-map-pid="${uObj.readingId}"');
  body = body.replace("Đọc hiểu (${uReadDone}/${uReading.questions.length})", "Đọc hiểu (${uReadDone}/${uReadQIds.length})");
  body = body.replace(/uReading\.title/g, "uObj.readingTitle");
  body = body.replace(
    `const wu = db.WRITING_UNITS.find(x => x.unit === uiState.activeWritingUnit);\n        uiState.activeWritingTopicId = act.topicId || (wu ? wu.topics[0].id : "w1_1");`,
    `const us = db.UNIT_SUMMARY.find(x => x.unit === uiState.activeWritingUnit);\n        uiState.activeWritingTopicId = act.topicId || (us ? us.firstWritingTopicId : "w1_1");`
  );

  const header = `import { db, DATASET_META, ensureDatasets } from "../core/data-loader.js";
import { appState, uiState, appHooks, touchStreak, saveState } from "../core/store.js";
import { getSrsCounts } from "../core/srs.js";
import { playKeyClick, playCorrectSound, playWrongSound, playStageCompleteSound } from "../core/audio.js";
import { escapeHtml, formatCountdown, getExamRemainingMs } from "../core/dom.js";

`;
  fs.writeFileSync(path.join(outDir, "dashboard.js"), header + body + "\n", "utf8");
}

// ============================================================================
// 2. QUIZ VIEW
// ============================================================================
{
  let body = sliceLines(10602, 10890);
  body = transformSharedRefs(body);
  body = body.replace("function renderQuiz()", "export function renderQuiz()");
  // Initialize quizOrder lazily once QUIZ_QUESTIONS is loaded
  body = body.replace(
    "function getFilteredQuizQuestions() {",
    `function getFilteredQuizQuestions() {\n  if (!uiState.quizOrder.length && db.QUIZ_QUESTIONS.length) uiState.quizOrder = db.QUIZ_QUESTIONS.map(q => q.id);`
  );
  // Add content-visibility: auto to list-mode quiz cards
  body = body.replace(
    /class="bg-white rounded-3xl border border-cream-border shadow-nyan-sm p-6 sm:p-7 space-y-5 animate-fade-slide"/g,
    'class="cv-auto-card bg-white rounded-3xl border border-cream-border shadow-nyan-sm p-6 sm:p-7 space-y-5 animate-fade-slide"'
  );
  // Ensure theory data + renderer are lazily loaded if inline theory is toggled on
  body = body.replace(
    `document.getElementById("toggleInlineTheoryBtn").addEventListener("click", () => { uiState.quizInlineTheory = !uiState.quizInlineTheory; renderQuiz(); });`,
    `document.getElementById("toggleInlineTheoryBtn").addEventListener("click", async () => { uiState.quizInlineTheory = !uiState.quizInlineTheory; if (uiState.quizInlineTheory) await appHooks.ensureTheoryModule(); renderQuiz(); });`
  );

  // Use DATASET_META fallback on top Practice Switcher pills before lazy-loading sibling tabs
  body = body.replace(/\$\{db\.READING_PASSAGES\.length\}/g, "${db.READING_PASSAGES.length || DATASET_META.readingCount}");

  const header = `import { db, DATASET_META, ensureDatasets } from "../core/data-loader.js";
import { appState, uiState, appHooks, touchStreak, saveState } from "../core/store.js";
import { playCorrectSound, playWrongSound } from "../core/audio.js";
import { escapeHtml, showToast } from "../core/dom.js";

`;
  fs.writeFileSync(path.join(outDir, "quiz.js"), header + body + "\n", "utf8");
}

// ============================================================================
// 3. READING VIEW
// ============================================================================
{
  let body = sliceLines(10894, 11077);
  body = transformSharedRefs(body);
  body = body.replace("function renderReading()", "export function renderReading()");

  body = body.replace(/\$\{db\.QUIZ_QUESTIONS\.length\}/g, "${db.QUIZ_QUESTIONS.length || DATASET_META.quizCount}");

  const header = `import { db, DATASET_META } from "../core/data-loader.js";
import { appState, uiState, appHooks, touchStreak, saveState } from "../core/store.js";
import { playCorrectSound, playWrongSound, speakEnglish } from "../core/audio.js";
import { escapeHtml, showToast } from "../core/dom.js";

`;
  fs.writeFileSync(path.join(outDir, "reading.js"), header + body + "\n", "utf8");
}

// ============================================================================
// 4. WRITING VIEW
// ============================================================================
{
  let body = sliceLines(11081, 11500);
  // Remove top-level let declarations that now live in uiState
  body = body.replace(/^let activeWritingUnit = 1;\nlet activeWritingTopicId = "w1_1";\nlet writingShowVocabHelper = false;\nlet writingShowModel = false;\n/m, "");
  body = transformSharedRefs(body);
  body = body.replace("function renderWriting()", "export function renderWriting()");
  // Debounce keystroke saves in Writing textarea & profile inputs for smooth 60fps typing
  body = body.replace(
    `function saveWritingDraft(topicId, patch) {\n  if (!appState.writingDrafts) appState.writingDrafts = {};\n  const prev = getWritingDraft(topicId);\n  appState.writingDrafts[topicId] = { ...prev, ...patch, updatedAt: Date.now() };\n  saveState();\n}`,
    `function saveWritingDraft(topicId, patch, debounced = false) {\n  if (!appState.writingDrafts) appState.writingDrafts = {};\n  const prev = getWritingDraft(topicId);\n  appState.writingDrafts[topicId] = { ...prev, ...patch, updatedAt: Date.now() };\n  touchStreak();\n  if (debounced) saveStateDebounced(180); else saveState();\n}`
  );
  body = body.replace(/saveWritingDraft\(topic\.id, \{ text: ta\.value \}\);/g, "saveWritingDraft(topic.id, { text: ta.value }, true);");
  body = body.replace(/\$\{db\.QUIZ_QUESTIONS\.length\}/g, "${db.QUIZ_QUESTIONS.length || DATASET_META.quizCount}");
  body = body.replace(/\$\{db\.READING_PASSAGES\.length\}/g, "${db.READING_PASSAGES.length || DATASET_META.readingCount}");
  // Lazy-load vocab.json when toggling writing vocab helper
  body = body.replace(
    `  document.getElementById("toggleWritingVocabBtn").addEventListener("click", () => {\n    uiState.writingShowVocabHelper = !uiState.writingShowVocabHelper;\n    renderWriting();\n  });`,
    `  document.getElementById("toggleWritingVocabBtn").addEventListener("click", async () => {\n    uiState.writingShowVocabHelper = !uiState.writingShowVocabHelper;\n    if (uiState.writingShowVocabHelper) await ensureDatasets(["vocab"]);\n    renderWriting();\n  });`
  );

  const header = `import { db, DATASET_META, ensureDatasets } from "../core/data-loader.js";
import { appState, uiState, appHooks, getTodayStr, getAllVocabCards, touchStreak, saveState, saveStateDebounced } from "../core/store.js";
import { playKeyClick, playCorrectSound, speakEnglish } from "../core/audio.js";
import { escapeHtml, showToast } from "../core/dom.js";

`;
  fs.writeFileSync(path.join(outDir, "writing.js"), header + body + "\n", "utf8");
}

// ============================================================================
// 5. THEORY VIEW (+ GUIDED 30 MODULES + QUICK THEORY DRAWER)
// ============================================================================
{
  let body = sliceLines(11504, 13217);
  // Remove top-level guidedUiState declaration (now in uiState)
  body = body.replace(/let guidedUiState = \{[\s\S]*?\};\n/, "");
  body = transformSharedRefs(body, { keepLocalTheoryDrawer: true, keepLocalBuildTheoryMarkup: true });

  body = body.replace("function buildTheoryUnitMarkup(", "export function buildTheoryUnitMarkup(");
  body = body.replace("function advanceGuidedContinue()", "export function advanceGuidedContinue()");
  body = body.replace("function renderTheory()", "export function renderTheory()");
  body = body.replace("function openTheoryDrawer(", "export function openTheoryDrawer(");
  body = body.replace("function closeTheoryDrawer(", "export function closeTheoryDrawer(");

  // Debounce Theory unit personal note input
  body = body.replace(
    `      appState.theoryNotes[Number(noteInput.dataset.noteUnit)] = e.target.value;\n      saveState();`,
    `      appState.theoryNotes[Number(noteInput.dataset.noteUnit)] = e.target.value;\n      saveStateDebounced(200);`
  );
  // Lazy-load guided.json (221 KB!) ONLY when user switches to "guided" mode, and vocab.json when searching or opening "vocab" subtab!
  body = body.replace(
    `  el.querySelectorAll(".tvmode-btn").forEach(btn => btn.addEventListener("click", () => {\n    uiState.theorySearch = "";\n    uiState.theoryViewMode = btn.dataset.tvmode;\n    renderTheory();\n  }));`,
    `  el.querySelectorAll(".tvmode-btn").forEach(btn => btn.addEventListener("click", async () => {\n    uiState.theorySearch = "";\n    uiState.theoryViewMode = btn.dataset.tvmode;\n    if (uiState.theoryViewMode === "guided" && !db.GUIDED_MODULES.length) {\n      renderLoadingSkeleton(el, "Đang tải 30 bài Học từng bước...");\n      await ensureDatasets(["guided"]);\n    }\n    renderTheory();\n  }));`
  );
  body = body.replace(
    `  el.querySelectorAll(".tsub-btn").forEach(btn => btn.addEventListener("click", () => {\n    uiState.theorySubTab = btn.dataset.tsub;\n    renderTheory();\n  }));`,
    `  el.querySelectorAll(".tsub-btn").forEach(btn => btn.addEventListener("click", async () => {\n    uiState.theorySubTab = btn.dataset.tsub;\n    if ((uiState.theorySubTab === "vocab" || uiState.theorySubTab === "all") && !db.VOCAB_CARDS.length) {\n      await ensureDatasets(["vocab"]);\n    }\n    renderTheory();\n  }));`
  );
  body = body.replace(
    `  document.getElementById("theorySearchInput").addEventListener("input", e => {\n    uiState.theorySearch = e.target.value;\n    renderTheory();`,
    `  document.getElementById("theorySearchInput").addEventListener("input", async e => {\n    uiState.theorySearch = e.target.value;\n    if (uiState.theorySearch.trim() && !db.VOCAB_CARDS.length) await ensureDatasets(["vocab"]);\n    renderTheory();`
  );

  // Also guard renderGuidedMicroLearningMarkup if guided isn't loaded yet
  body = body.replace(
    "  if (uiState.theoryViewMode === \"guided\" && !q) {\n    mainContentHtml = renderGuidedMicroLearningMarkup();\n  }",
    `  if (uiState.theoryViewMode === "guided" && !q) {\n    if (!db.GUIDED_MODULES.length) {\n      mainContentHtml = '<div class="paper-card p-10 text-center text-sm font-bold text-ink-500">Đang tải 30 bài học từng bước...</div>';\n      ensureDatasets(["guided"]).then(() => renderTheory());\n    } else {\n      mainContentHtml = renderGuidedMicroLearningMarkup();\n    }\n  }`
  );
  // Make sure writing jump in Theory doesn't crash if WRITING_UNITS isn't loaded yet
  body = body.replace(
    `const wu = db.WRITING_UNITS.find(x => x.unit === uiState.activeWritingUnit); uiState.activeWritingTopicId = wu ? wu.topics[0].id : "w1_1";`,
    `const wu = db.WRITING_UNITS.find(x => x.unit === uiState.activeWritingUnit); const us = db.UNIT_SUMMARY.find(x => x.unit === uiState.activeWritingUnit); uiState.activeWritingTopicId = wu ? wu.topics[0].id : (us ? us.firstWritingTopicId : "w1_1");`
  );
  body = body.replace(
    `const rp = db.READING_PASSAGES.find(p => p.unit === Number(btn.dataset.goReadUnit)); uiState.activePassageId = rp ? rp.id : "r1";`,
    `const rp = db.READING_PASSAGES.find(p => p.unit === Number(btn.dataset.goReadUnit)); const us = db.UNIT_SUMMARY.find(x => x.unit === Number(btn.dataset.goReadUnit)); uiState.activePassageId = rp ? rp.id : (us?.readingId || "r1");`
  );

  const header = `import { db, ensureDatasets } from "../core/data-loader.js";
import { appState, uiState, appHooks, getAllVocabCards, touchStreak, saveState, saveStateDebounced } from "../core/store.js";
import { playKeyClick, playCorrectSound, playWrongSound, playStageCompleteSound, playFlipSound, speakEnglish } from "../core/audio.js";
import { escapeHtml, stripHtml, showToast, renderLoadingSkeleton, normalizeSentence, getAcceptedSentences, highlightWordInSentence } from "../core/dom.js";

`;
  fs.writeFileSync(path.join(outDir, "theory.js"), header + body + "\n", "utf8");
}

// ============================================================================
// 6. FLASHCARDS & DICTIONARY VIEW
// ============================================================================
{
  let body = sliceLines(13224, 14971);
  // Remove functions already in store.js / srs.js / dom.js
  body = body.replace(/function getAllVocabCards\(\)[\s\S]*?function markCardLearnedManual\([\s\S]*?\n\}\n/, "");
  body = body.replace(/function applySrsRating\([\s\S]*?\n\}\n/, "");
  body = body.replace(/function normalizeSentence\([\s\S]*?function highlightWordInSentence\([\s\S]*?\n\}\n/, "");
  body = body.replace(/function formatElapsed\([\s\S]*?\n\}\n/, "");

  body = transformSharedRefs(body, { keepLocalFlashcardQueue: true });
  body = body.replace("function buildFlashcardQueue(", "export function buildFlashcardQueue(");
  body = body.replace("function getActiveCardDisplayRound(", "export function getActiveCardDisplayRound(");
  body = body.replace("function failWordBackToRound1(", "export function failWordBackToRound1(");
  body = body.replace("function advanceSeamlessFlow(", "export function advanceSeamlessFlow(");
  body = body.replace("function renderFlashcards()", "export function renderFlashcards()");
  body = body.replace("function renderDictionary(", "export function renderDictionary(");

  // Add content-visibility: auto to Dictionary 272+ cards & Vocab bucket list cards!
  body = body.replace(
    /class="dict-pick-btn /g,
    'class="cv-auto-card dict-pick-btn '
  );
  body = body.replace(
    /class="bg-white rounded-2xl border border-\[#E5DAC2\] p-4 shadow-nyan-sm flex items-start justify-between gap-3 hover:border-honey-400 transition"/g,
    'class="cv-auto-card bg-white rounded-2xl border border-[#E5DAC2] p-4 shadow-nyan-sm flex items-start justify-between gap-3 hover:border-honey-400 transition"'
  );

  const header = `import { db } from "../core/data-loader.js";
import { appState, uiState, appHooks, BATCH_SIZE, getAllVocabCards, isCardLearned, markCardLearnedManual, touchStreak, saveState } from "../core/store.js";
import { getCardSrs, getSrsCounts, applySrsRating } from "../core/srs.js";
import { playKeyClick, playCorrectSound, playWrongSound, playStageCompleteSound, playFlipSound, speakEnglish, autoSpeakCardIfEnabled, toggleSoundPopover } from "../core/audio.js";
import { escapeHtml, showToast, normalizeSentence, getAcceptedSentences, highlightWordInSentence, formatElapsed } from "../core/dom.js";

`;
  fs.writeFileSync(path.join(outDir, "flashcards.js"), header + body + "\n", "utf8");
}

// ============================================================================
// 7. VIRTUAL EXAM VIEW
// ============================================================================
{
  let body = sliceLines(14975, 15980);
  // Remove functions already in dom.js / srs.js
  body = body.replace(/function formatCountdown\([\s\S]*?function getExamRemainingMs\([\s\S]*?\n\}\n/, "");
  body = body.replace(/function getWeakUnitsAnalytics\([\s\S]*?\n\}\n/, "");

  body = transformSharedRefs(body, { keepLocalExamTimer: true });
  body = body.replace("function syncExamTimer()", "export function syncExamTimer()");
  body = body.replace("function closeExamSubmitModal()", "export function closeExamSubmitModal()");
  body = body.replace("function gradeAndFinishExam(", "export function gradeAndFinishExam(");
  body = body.replace("function renderExam()", "export function renderExam()");

  const header = `import { db } from "../core/data-loader.js";
import { appState, uiState, appHooks, touchStreak, saveState } from "../core/store.js";
import { getWeakUnitsAnalytics } from "../core/srs.js";
import { playKeyClick, playCorrectSound, playWrongSound, playStageCompleteSound } from "../core/audio.js";
import { escapeHtml, showToast, formatCountdown, getExamRemainingMs, formatElapsed } from "../core/dom.js";

`;
  fs.writeFileSync(path.join(outDir, "exam.js"), header + body + "\n", "utf8");
}

// Check ZERO remaining data-lucide tags across all extracted views!
const viewFiles = fs.readdirSync(outDir).filter(f => f.endsWith(".js"));
for (const vf of viewFiles) {
  const txt = fs.readFileSync(path.join(outDir, vf), "utf8");
  const leftover = (txt.match(/data-lucide/g) || []).length;
  const leftoverLucide = (txt.match(/lucide\.createIcons/g) || []).length;
  console.log(`  ${vf.padEnd(16)} ${(Buffer.byteLength(txt)/1024).toFixed(1).padStart(6)} KB | data-lucide=${leftover} | createIcons=${leftoverLucide}`);
  if (leftover > 0 || leftoverLucide > 0) {
    throw new Error(`Leftover lucide in ${vf}`);
  }
}
console.log("ALL 7 VIEWS EXTRACTED CLEANLY!");
