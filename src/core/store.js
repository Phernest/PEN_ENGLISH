import { db, DATASET_META } from "./data-loader.js";
import { showToast } from "./dom.js";

export const STORAGE_KEY = "pen301_app_state_v1";
export const DAY_MS = 86400000;
export const BATCH_SIZE = 10;

export function getTodayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function defaultState() {
  return {
    version: 3,
    updatedAt: Date.now(),
    soundEnabled: true,
    typingVolume: 100,
    sfxVolume: 100,
    sfxPack: "sparkle",
    autoSpeak: true,
    accent: "en-US",
    speechRate: 0.92,
    completedBatches: {},
    streak: { count: 0, lastDate: null },
    planChecks: {},
    quizProgress: {},
    readingProgress: {},
    srs: {},
    srsReviewLog: { date: "", cardIds: [], totalRatings: 0 },
    vocabStudyProgress: {},
    vocabHistory: [],
    activeExam: null,
    examHistory: [],
    customVocab: [],
    writingDrafts: {},
    theoryNotes: {},
    sketchpads: {},
    guidedProgress: {},
    workbookProgress: { completedUnits: {}, spreadDone: {}, miniTestScores: {}, theoryAnswers: {}, flip3d: true },
    cramChecks: { c1: false, c2: false, c3: false, c4: false, c5: false },
    diagnosticResult: null,
    planMode: "cram3",
    leaderboardOptIn: false,
    studentProfile: { fullName: "", classCode: "", dateStr: "" }
  };
}

export function mergeWithDefaultState(parsed) {
  if (!parsed || typeof parsed !== "object") return defaultState();
  return {
    ...defaultState(),
    ...parsed,
    soundEnabled: parsed.soundEnabled !== undefined ? !!parsed.soundEnabled : true,
    typingVolume: typeof parsed.typingVolume === "number" ? parsed.typingVolume : 100,
    sfxVolume: typeof parsed.sfxVolume === "number" ? parsed.sfxVolume : 100,
    sfxPack: ["sparkle", "chime", "retro", "lofi"].includes(parsed.sfxPack) ? parsed.sfxPack : "sparkle",
    autoSpeak: parsed.autoSpeak !== undefined ? !!parsed.autoSpeak : true,
    accent: parsed.accent === "en-GB" ? "en-GB" : "en-US",
    speechRate: typeof parsed.speechRate === "number" ? parsed.speechRate : 0.92,
    completedBatches: parsed.completedBatches || {},
    srs: parsed.srs || {},
    srsReviewLog: parsed.srsReviewLog && typeof parsed.srsReviewLog === "object"
      ? { date: parsed.srsReviewLog.date || "", cardIds: Array.isArray(parsed.srsReviewLog.cardIds) ? parsed.srsReviewLog.cardIds : [], totalRatings: Number(parsed.srsReviewLog.totalRatings || 0) }
      : { date: "", cardIds: [], totalRatings: 0 },
    vocabStudyProgress: parsed.vocabStudyProgress && typeof parsed.vocabStudyProgress === "object" ? parsed.vocabStudyProgress : {},
    vocabHistory: Array.isArray(parsed.vocabHistory) ? parsed.vocabHistory.slice(0, 150) : [],
    quizProgress: parsed.quizProgress || {},
    readingProgress: parsed.readingProgress || {},
    planChecks: parsed.planChecks || {},
    streak: parsed.streak || { count: 0, lastDate: null },
    activeExam: parsed.activeExam || null,
    examHistory: Array.isArray(parsed.examHistory) ? parsed.examHistory : [],
    customVocab: Array.isArray(parsed.customVocab) ? parsed.customVocab : [],
    writingDrafts: parsed.writingDrafts || {},
    theoryNotes: parsed.theoryNotes || {},
    sketchpads: parsed.sketchpads && typeof parsed.sketchpads === "object" ? parsed.sketchpads : {},
    guidedProgress: parsed.guidedProgress || {},
    workbookProgress: parsed.workbookProgress && typeof parsed.workbookProgress === "object"
      ? {
          completedUnits: parsed.workbookProgress.completedUnits || {},
          spreadDone: parsed.workbookProgress.spreadDone || {},
          miniTestScores: parsed.workbookProgress.miniTestScores || {},
          theoryAnswers: parsed.workbookProgress.theoryAnswers || {},
          flip3d: parsed.workbookProgress.flip3d !== undefined ? !!parsed.workbookProgress.flip3d : true
        }
      : { completedUnits: {}, spreadDone: {}, miniTestScores: {}, theoryAnswers: {}, flip3d: true },
    cramChecks: parsed.cramChecks && typeof parsed.cramChecks === "object"
      ? { c1: false, c2: false, c3: false, c4: false, c5: false, ...parsed.cramChecks }
      : { c1: false, c2: false, c3: false, c4: false, c5: false },
    diagnosticResult: parsed.diagnosticResult || null,
    planMode: parsed.planMode === "full7" ? "full7" : "cram3",
    leaderboardOptIn: !!parsed.leaderboardOptIn,
    studentProfile: parsed.studentProfile || { fullName: "", classCode: "", dateStr: "" }
  };
}

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    return mergeWithDefaultState(JSON.parse(raw));
  } catch (e) {
    return defaultState();
  }
}

export let appState = loadState();

export function replaceAppState(nextState, opts = {}) {
  appState = mergeWithDefaultState(nextState);
  saveState(opts);
}

export function touchStreak() {
  const today = getTodayStr();
  if (appState.streak.lastDate === today) return;
  const yesterday = new Date(Date.now() - DAY_MS);
  const yStr = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, "0")}-${String(yesterday.getDate()).padStart(2, "0")}`;
  appState.streak.count = appState.streak.lastDate === yStr ? appState.streak.count + 1 : 1;
  appState.streak.lastDate = today;
}

let _saveTimer = null;
let _onStateSaved = null;
let _onCloudSyncNeeded = null;

export function setStateSavedListener(fn) {
  _onStateSaved = fn;
}

export function setStateCloudSyncListener(fn) {
  _onCloudSyncNeeded = fn;
}

export function saveState(opts = {}) {
  if (_saveTimer) { clearTimeout(_saveTimer); _saveTimer = null; }
  appState.updatedAt = Date.now();
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));
  } catch (e) {
    showToast("Không thể ghi localStorage trên trình duyệt này.", "error");
  }
  if (_onStateSaved) _onStateSaved();
  if (!opts.skipSync && _onCloudSyncNeeded) _onCloudSyncNeeded();
}

export function saveStateDebounced(delayMs = 180) {
  appState.updatedAt = Date.now();
  if (_saveTimer) clearTimeout(_saveTimer);
  _saveTimer = setTimeout(() => {
    _saveTimer = null;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));
    } catch (e) {}
    if (_onCloudSyncNeeded) _onCloudSyncNeeded();
  }, delayMs);
}

// Flush pending debounced writes before tab close/reload so zero typing is ever lost on F5
if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", () => {
    if (_saveTimer) {
      clearTimeout(_saveTimer);
      _saveTimer = null;
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(appState)); } catch (e) {}
    }
  });
}

export function getAllVocabCards() {
  const custom = Array.isArray(appState.customVocab) ? appState.customVocab : [];
  return [...db.VOCAB_CARDS, ...custom];
}

export function getTotalVocabCount() {
  const base = db.VOCAB_CARDS.length || DATASET_META.vocabCount;
  const custom = Array.isArray(appState.customVocab) ? appState.customVocab.length : 0;
  return base + custom;
}

export function isCardLearned(cardId) {
  const s = appState.srs[cardId];
  return !!(s && s.lastReviewed);
}

export function appendVocabHistory(cardId, action, extra = {}) {
  const all = getAllVocabCards();
  const card = all.find(c => c.id === cardId);
  if (!Array.isArray(appState.vocabHistory)) appState.vocabHistory = [];
  appState.vocabHistory.unshift({
    id: cardId,
    en: card?.en || extra.en || cardId,
    vi: card?.vi || extra.vi || "",
    unit: card?.unit || extra.unit || 0,
    action, // "learned" | "known" | "reviewed" | "unlearned"
    level: extra.level ?? (appState.srs[cardId]?.level || 1),
    quality: extra.quality ?? null,
    at: Date.now()
  });
  if (appState.vocabHistory.length > 150) {
    appState.vocabHistory.length = 150;
  }
}

export function markCardLearnedManual(cardId, learned) {
  if (learned) {
    const now = Date.now();
    const d = new Date(now);
    const due4am = new Date(d.getFullYear(), d.getMonth(), d.getDate() + (d.getHours() < 4 ? 0 : 1), 4, 0, 0, 0).getTime();
    appState.srs[cardId] = {
      level: 2,
      interval_days: 1,
      ease_factor: 2.5,
      due_at: due4am,
      wrong_count: 0,
      status: "learning",
      reps: 1,
      interval: 1,
      ease: 2.5,
      due: due4am,
      lapses: 0,
      lastReviewed: now
    };
    appendVocabHistory(cardId, "known", { level: 2 });
  } else {
    delete appState.srs[cardId];
    appendVocabHistory(cardId, "unlearned", { level: 0 });
  }
  touchStreak();
  saveState();
}

export function updateDynamicNavCounts() {
  const vocabTotal = getTotalVocabCount();
  const quizTotal = db.QUIZ_QUESTIONS.length || DATASET_META.quizCount;
  const readTotal = db.READING_PASSAGES.length || DATASET_META.readingCount;
  const writeTotal = db.WRITING_UNITS.length
    ? db.WRITING_UNITS.reduce((sum, u) => sum + (u.topics ? u.topics.length : 0), 0)
    : DATASET_META.writingCount;
  const setTxt = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
  setTxt("navQuizCount", `${quizTotal}`);
  setTxt("navReadCount", `${readTotal}`);
  setTxt("navWriteCount", `${writeTotal}`);
  setTxt("mobVocabCount", String(vocabTotal));
  setTxt("mobQuizCount", String(quizTotal));
  setTxt("mobReadCount", String(readTotal));
  setTxt("mobWriteCount", String(writeTotal));
}

// Shared mutable UI state across views (eliminates circular imports between views)
export const uiState = {
  currentTab: "dashboard",
  drawerUnit: 1,
  selectedPlanDay: 1,
  dashboardFocusTab: "pen301",
  quizFilter: { unit: "all", type: "all", set: "all" },
  quizOrder: [],
  quizViewMode: "focus",
  quizCurrentIdx: 0,
  quizListPage: 0,
  quizInlineTheory: false,
  quizShowMap: false,
  quizFiltersExpanded: false,
  activePassageId: "r1",
  readingSelectorOpen: false,
  readingFontScale: 1,
  readingHelperTab: "questions",
  activeTheoryUnit: 1,
  theoryViewMode: "scroll", // Simplified single Vertical Split-View mode
  theoryLeftTab: "mindset", // "mindset" | "formulas" | "examples" | "traps"
  theoryExampleFilter: "all",
  theoryCheatsheetOpen: false,
  theoryPracticeTab: "recognize", // "recognize" | "apply" | "fix"
  theoryHideVi: false,
  theoryUnitDropdownOpen: false,
  theoryNoteDrawerOpen: false,
  theorySpreadIdx: 0,
  theoryMobileSide: "left",
  theorySubTab: "core",
  theorySearch: "",
  mindmapState: {
    mode: "canvas",      // "canvas" | "tree"
    groupBy: "clusters", // "clusters" | "units"
    statusFilter: "all", // "all" | "weak" | "learning" | "mastered"
    search: "",
    selectedNodeId: "u1_g1",
    collapsedGroups: {},
    zoom: 1,
    panX: 0,
    panY: 0
  },
  dashboardUnitFilter: "all", // "all" | "weak" | "mastered"
  dashboardViewTab: "units",  // "units" | "roadmap"
  lastPracticeTab: "quiz",    // "quiz" | "reading" | "writing"
  cramChecks: { c1: false, c2: false, c3: false, c4: false, c5: false },
  activeWritingUnit: 1,
  activeWritingTopicId: "w1_1",
  writingSelectorOpen: false,
  writingCoachTab: "blueprint",
  writingMobilePane: "write", // "ref" | "write" on <1024px
  writingStudentOpen: false,
  writingTenseHelpOpen: false,
  writingAccGrammarOpen: true,
  writingAccFocusOpen: false,
  writingShowVocabHelper: false,
  writingShowModel: false,
  writingShowMasterGuide: false,
  sketchpadState: {
    boardId: "u1",
    tool: "pen",        // "pen" | "highlighter" | "eraser" | "sticker"
    color: "#2B3318",
    highlightColor: "#FDE047",
    width: 3,
    stickerKind: "cat_happy",
    drawerOpen: false
  },
  guidedUiState: { activeTrack: "grammar", finalIdx: 0, chunkDrafts: {} },
  fcState: {
    subView: "hub",
    bucketQuery: "",
    bucketUnit: "all",
    bucketStatusFilter: "all",
    bucketKindFilter: "all", // "all" | "word" | "phrase"
    hubKindFilter: "all", // "all" | "word" | "phrase"
    kindFilter: "all", // "all" | "word" | "phrase"
    expandedBucketId: null,
    inlineSrsIdx: 0,
    inlineSrsRevealed: false,
    inlineSrsForceEarly: false,
    srsReviewMode: "both",
    hubViewTab: "table", // "table" | "cards" | "history"
    shuffleEnabled: true,
    autoSkippedLearnedCount: 0,
    studyStatusFilter: "unlearned",
    deckFilter: "unit_1",
    batchIdx: 0,
    stage: "flip",
    direction: "en_vi",
    batchIds: [],
    stageQueue: [],
    idx: 0,
    stageComplete: false,
    flipped: false,
    mcqOptions: [],
    mcqSelected: null,
    mcqCorrectCount: 0,
    rewriteInput: "",
    rewriteResult: null,
    rewriteShowModel: false,
    rewriteHint: false,
    rewriteCorrectCount: 0,
    rewriteSubMode: "sentence",
    combo: 0,
    attemptCount: 0,
    correctAttemptCount: 0,
    stageStartTime: Date.now(),
    hideMeaningFlip: false,
    showBatchPreview: false,
    sessionReviewed: 0,
    // Stage 4 Word Tile Sentence Builder state
    tileState: null,
    // Dedicated SRS Review Session state
    srsSession: null
  },
  dictState: {
    query: "",
    unitFilter: "all",
    kindFilter: "all",
    selectedId: "v1_1"
  }
};

// Cross-view navigation callbacks registered by main.js
export const appHooks = {
  switchTab: async () => {},
  openTheoryDrawer: async () => {},
  closeTheoryDrawer: () => {},
  syncExamTimer: () => {},
  buildFlashcardQueue: () => {},
  buildTheoryUnitMarkup: () => "",
  ensureTheoryModule: async () => {},
  setBreadcrumb: () => {},
  syncSidebarSubNav: () => {},
  openSketchpadDrawer: async () => {},
  closeSketchpadDrawer: () => {}
};
