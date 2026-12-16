import { db } from "../core/data-loader.js";
import { appState, uiState, appHooks, BATCH_SIZE, getAllVocabCards, isCardLearned, markCardLearnedManual, touchStreak, saveState } from "../core/store.js";
import {
  SRS_SESSION_MAX,
  getCardSrs,
  getSrsCounts,
  applySrsRating,
  previewSrsLabels,
  graduateCardFromStudy,
  recordVocabWrong,
  activateUnitInSrs,
  buildPrioritizedSrsQueue,
  getTodaySrsReviewedSet
} from "../core/srs.js";
import { playKeyClick, playCorrectSound, playWrongSound, playStageCompleteSound, playFlipSound, speakEnglish, autoSpeakCardIfEnabled, toggleSoundPopover } from "../core/audio.js";
import { escapeHtml, showToast, normalizeSentence, getAcceptedSentences, highlightWordInSentence, formatElapsed } from "../core/dom.js";
import { lookupVocabAudioAndIpa } from "../core/vocab-lookup.js";
import { renderNyanIllustration, renderNyanSticker, renderSkillSticker, renderWashiTape } from "../core/nyan-art.js";

const UNIT_DECK_META = [
  { unit: 1, shortName: "Bạn bè & Tính cách", tag: "Unit 1", color: "#E88B5A", icon: `<svg viewBox="0 0 48 48" class="w-11 h-11"><circle cx="19" cy="18" r="7" fill="#F5A63B"/><circle cx="31" cy="20" r="6" fill="#7D9CE8"/><path d="M8 38 C8 30, 14 27, 19 27 C24 27, 30 30, 30 38 Z" fill="#F2992E"/><path d="M23 38 C23 31, 27 28, 32 28 C37 28, 41 31, 41 38 Z" fill="#5D82DB"/></svg>` },
  { unit: 2, shortName: "Trải nghiệm & Du lịch", tag: "Unit 2", color: "#5C9CE6", icon: `<svg viewBox="0 0 48 48" class="w-11 h-11"><rect x="10" y="12" width="18" height="24" rx="3" fill="#5C85D6"/><rect x="14" y="16" width="10" height="7" rx="1.5" fill="#DCE8FA"/><rect x="22" y="18" width="16" height="20" rx="3" fill="#E86E5A"/><circle cx="30" cy="28" r="4" fill="#FEECC8"/></svg>` },
  { unit: 3, shortName: "Phim ảnh & Giải trí", tag: "Unit 3", color: "#D96B6B", icon: `<svg viewBox="0 0 48 48" class="w-11 h-11"><rect x="8" y="14" width="32" height="22" rx="4" fill="#3B4252"/><rect x="8" y="10" width="32" height="7" rx="2" fill="#E05A5A"/><path d="M14 10 L18 17 M22 10 L26 17 M30 10 L34 17" stroke="#FFF" stroke-width="2.2"/><polygon points="21,21 21,31 30,26" fill="#F5A63B"/></svg>` },
  { unit: 4, shortName: "Khách sạn & Lưu trú", tag: "Unit 4", color: "#C97B4B", icon: `<svg viewBox="0 0 48 48" class="w-11 h-11"><rect x="10" y="10" width="28" height="28" rx="4" fill="#D97448"/><rect x="15" y="15" width="5" height="5" rx="1" fill="#FFF8EB"/><rect x="23" y="15" width="5" height="5" rx="1" fill="#FFF8EB"/><rect x="31" y="15" width="4" height="5" rx="1" fill="#FFF8EB"/><rect x="15" y="23" width="5" height="5" rx="1" fill="#FFF8EB"/><rect x="23" y="23" width="5" height="5" rx="1" fill="#FFF8EB"/><rect x="20" y="31" width="8" height="7" rx="1.5" fill="#6E3B23"/></svg>` },
  { unit: 5, shortName: "Chăm sóc cá nhân", tag: "Unit 5", color: "#4BA383", icon: `<svg viewBox="0 0 48 48" class="w-11 h-11"><rect x="8" y="15" width="32" height="22" rx="5" fill="#4BA383"/><rect x="17" y="10" width="14" height="6" rx="2" fill="#327A60"/><rect x="21" y="20" width="6" height="12" rx="1.5" fill="#FFF"/><rect x="18" y="23" width="12" height="6" rx="1.5" fill="#FFF"/></svg>` },
  { unit: 6, shortName: "Ẩm thực & Dinh dưỡng", tag: "Unit 6", color: "#E69B3A", icon: `<svg viewBox="0 0 48 48" class="w-11 h-11"><path d="M10 24 H38 C38 33, 32 38, 24 38 C16 38, 10 33, 10 24 Z" fill="#E68A3E"/><ellipse cx="24" cy="24" rx="14" ry="4" fill="#FEECC8"/><line x1="25" y1="22" x2="36" y2="10" stroke="#7A4F2B" stroke-width="2.5" stroke-linecap="round"/><line x1="29" y1="23" x2="40" y2="13" stroke="#7A4F2B" stroke-width="2.5" stroke-linecap="round"/></svg>` },
  { unit: 7, shortName: "Lái xe & Giao thông", tag: "Unit 7", color: "#5085C7", icon: `<svg viewBox="0 0 48 48" class="w-11 h-11"><path d="M10 28 L14 18 H34 L38 28 Z" fill="#5085C7"/><rect x="7" y="26" width="34" height="9" rx="3.5" fill="#3B6AA6"/><rect x="16" y="20" width="16" height="6" rx="1.5" fill="#DCEBFB"/><circle cx="15" cy="36" r="4" fill="#272E26"/><circle cx="33" cy="36" r="4" fill="#272E26"/></svg>` },
  { unit: 8, shortName: "Đạo đức & Ứng xử", tag: "Unit 8", color: "#8B75C7", icon: `<svg viewBox="0 0 48 48" class="w-11 h-11"><rect x="11" y="18" width="26" height="18" rx="4" fill="#8B75C7"/><rect x="18" y="13" width="12" height="6" rx="2" fill="#6D56AD"/><circle cx="24" cy="27" r="4.5" fill="#FEECC8"/></svg>` },
  { unit: 9, shortName: "Nghệ thuật & Bảo tàng", tag: "Unit 9", color: "#D4759C", icon: `<svg viewBox="0 0 48 48" class="w-11 h-11"><circle cx="24" cy="25" r="14" fill="#F2D0B6"/><circle cx="18" cy="21" r="2.6" fill="#E05A5A"/><circle cx="25" cy="17" r="2.6" fill="#F5A63B"/><circle cx="31" cy="22" r="2.6" fill="#5D934A"/><circle cx="29" cy="29" r="2.6" fill="#5085C7"/><circle cx="19" cy="30" r="3" fill="#FCFBF7"/></svg>` },
  { unit: 10, shortName: "Công nghệ & Internet", tag: "Unit 10", color: "#4E7AC7", icon: `<svg viewBox="0 0 48 48" class="w-11 h-11"><rect x="9" y="12" width="30" height="20" rx="3" fill="#4668B0"/><rect x="12" y="15" width="24" height="14" rx="1.5" fill="#DCEBFB"/><rect x="15" y="18" width="10" height="3" rx="1" fill="#5D934A"/><rect x="15" y="23" width="16" height="2.5" rx="1" fill="#F5A63B"/><rect x="6" y="33" width="36" height="4" rx="2" fill="#8C99B3"/></svg>` }
];

const PADLOCK_SVG = `<svg viewBox="0 0 24 24" class="w-3 h-3 shrink-0" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`;

function getDeckUnitNumber(deckFilter) {
  if (typeof deckFilter === "string" && deckFilter.startsWith("unit_")) {
    const u = Number(deckFilter.replace("unit_", ""));
    return Number.isFinite(u) && u >= 1 && u <= 10 ? u : null;
  }
  return null;
}

function shuffleArray(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function getCardKind(card) {
  if (!card) return "word";
  if (card.kind === "phrase" || card.kind === "word") return card.kind;
  const words = String(card.en || "").trim().split(/\s+/).filter(Boolean);
  return words.length >= 3 ? "phrase" : "word";
}

function getCardPos(card) {
  return card && card.pos ? String(card.pos).trim() : "";
}

function formatEnWithPosPlain(card) {
  if (!card) return "";
  const pos = getCardPos(card);
  return pos ? `${card.en} (${pos})` : card.en;
}

function formatEnWithPosHtml(card, posCls = "text-lg sm:text-2xl font-bold text-honey-700 align-baseline ml-1.5") {
  if (!card) return "";
  const pos = getCardPos(card);
  return `${escapeHtml(card.en)}${pos ? `<span class="${posCls}">(${escapeHtml(pos)})</span>` : ""}`;
}

function renderPosBadge(card, prefix = "") {
  const pos = getCardPos(card);
  if (!pos) return "";
  return `<span class="px-2.5 py-0.5 rounded-full bg-honey-100 border border-honey-300/75 text-honey-800 text-xs font-extrabold">${prefix}(${escapeHtml(pos)})</span>`;
}

function renderKindBadge(card) {
  const isPhrase = getCardKind(card) === "phrase";
  return isPhrase
    ? `<span class="px-2.5 py-0.5 rounded-full bg-[#EFE9FB] border border-[#D8C9F5] text-[#5B3EA6] text-[11px] font-extrabold">Cụm từ</span>`
    : `<span class="px-2.5 py-0.5 rounded-full bg-[#E8F4EC] border border-[#BFE0C9] text-[#286843] text-[11px] font-extrabold">Từ vựng</span>`;
}

function getBaseDeckCards(deckFilter) {
  const all = getAllVocabCards();
  if (deckFilter === "unlearned") return all.filter(c => !isCardLearned(c.id));
  if (deckFilter === "learned") return all.filter(c => isCardLearned(c.id));
  if (deckFilter === "custom") return Array.isArray(appState.customVocab) ? [...appState.customVocab] : [];
  if (deckFilter === "lapses") {
    const hard = all
      .filter(c => (getCardSrs(c.id).wrong_count || 0) > 0)
      .sort((a, b) => (getCardSrs(b.id).wrong_count || 0) - (getCardSrs(a.id).wrong_count || 0));
    return hard.length ? hard : all.filter(c => isCardLearned(c.id));
  }
  if (deckFilter === "srs_due") {
    const due = buildPrioritizedSrsQueue(all, SRS_SESSION_MAX, true);
    return due.length > 0 ? due : all;
  }
  if (deckFilter && deckFilter.startsWith("unit_")) {
    const u = Number(deckFilter.replace("unit_", ""));
    return all.filter(c => c.unit === u);
  }
  return [...all];
}

function getKindScopedDeckCards(deckFilter, kindFilter = uiState.fcState.kindFilter) {
  const base = getBaseDeckCards(deckFilter);
  if (kindFilter === "word" || kindFilter === "phrase") {
    return base.filter(c => getCardKind(c) === kindFilter);
  }
  return base;
}

function getDeckPool(deckFilter) {
  const base = getKindScopedDeckCards(deckFilter, uiState.fcState.kindFilter);
  const st = uiState.fcState.studyStatusFilter || "unlearned";
  if (st === "unlearned" && deckFilter !== "learned") {
    return base.filter(c => !isCardLearned(c.id));
  }
  if (st === "learned" && deckFilter !== "unlearned") {
    return base.filter(c => isCardLearned(c.id));
  }
  return base;
}

// Single full-unit study pool (no more Batch 1/2/3 splitting!)
function getBatchesForDeck(deckFilter) {
  const pool = getDeckPool(deckFilter);
  return pool.length ? [pool] : [];
}

function getStudyProgressKey(deckFilter = uiState.fcState.deckFilter, st = uiState.fcState.studyStatusFilter, kf = uiState.fcState.kindFilter) {
  return `${deckFilter || "unit_1"}::${st || "unlearned"}::${kf || "all"}`;
}

function persistVocabStudySession() {
  const fc = uiState.fcState;
  if (!fc.deckFilter || fc.deckFilter === "srs_due") return;
  if (!appState.vocabStudyProgress || typeof appState.vocabStudyProgress !== "object") {
    appState.vocabStudyProgress = {};
  }
  const key = getStudyProgressKey(fc.deckFilter, fc.studyStatusFilter, fc.kindFilter);
  appState.vocabStudyProgress[key] = {
    queueIds: Array.isArray(fc.queue) ? fc.queue.slice(0, 800) : [],
    batchIds: Array.isArray(fc.batchIds) ? fc.batchIds.slice(0, 800) : [],
    activeCardId: fc.activeCardId || null,
    wordStages: { ...(fc.wordStages || {}) },
    shuffleEnabled: fc.shuffleEnabled !== false,
    updatedAt: Date.now()
  };
  saveState();
}

function getBatchKey(deckFilter, batchIdx) {
  return `${deckFilter}_b${batchIdx}`;
}

function getDeckTitle(deckFilter) {
  if (deckFilter === "all") return "Tổng hợp Full 10 Unit (PEN301)";
  if (deckFilter === "unlearned") return "Từ vựng chưa học";
  if (deckFilter === "learned") return "Từ vựng đã học";
  if (deckFilter === "srs_due") return "Ôn tập SRS 5 Cấp độ";
  if (deckFilter === "lapses") return "Từ hay quên cần ôn lại";
  if (deckFilter === "custom") return "Từ vựng tự tạo";
  const u = getDeckUnitNumber(deckFilter);
  if (u) {
    const meta = UNIT_DECK_META.find(m => m.unit === u);
    const tu = db.THEORY_UNITS.find(t => t.unit === u);
    return `Unit ${u}: ${meta ? meta.shortName : (tu?.title || "")}`;
  }
  return "Bộ từ vựng PEN301";
}

function getSimpleExVi(card) {
  if (!card) return "";
  if (typeof db.EX_VI_MAP !== "undefined" && db.EX_VI_MAP[card.id]) return db.EX_VI_MAP[card.id];
  return `Câu mẫu với "${card.en}" (${card.vi}).`;
}

/* ============================================================================
   STAGE 4: WORD TILE SENTENCE BUILDER ENGINE (Hints 3/3 Locked + Max 4 Tries)
   ============================================================================ */

const DISTRACTOR_RULES = [
  [/^(is|are|was|were)$/i, w => ({ is: "are", are: "is", was: "were", were: "was" }[w.toLowerCase()] || "be")],
  [/^(has|have|had)$/i, w => ({ has: "have", have: "has", had: "have" }[w.toLowerCase()] || "having")],
  [/^(a|an|the)$/i, w => ({ a: "an", an: "a", the: "a" }[w.toLowerCase()] || "the")],
  [/^(in|on|at|of|for|to|with|about|from|by)$/i, w => ({
    in: "on", on: "in", at: "in", of: "for", for: "of", to: "for", with: "of", about: "with", from: "to", by: "with"
  }[w.toLowerCase()] || "for")],
  [/^(don't|doesn't|didn't)$/i, w => ({ "don't": "doesn't", "doesn't": "don't", "didn't": "doesn't" }[w.toLowerCase()])],
  [/^([a-z]{4,})ed$/i, w => w.replace(/ed$/i, "ing")],
  [/^([a-z]{4,})ing$/i, w => w.replace(/ing$/i, "ed")]
];
const FALLBACK_DISTRACTORS = ["very", "for", "with", "about", "being", "to", "more", "that"];

function parseSentenceForTiles(sentence) {
  const trimmed = String(sentence || "").trim();
  const punctMatch = trimmed.match(/([.!?]+)$/);
  const endPunct = punctMatch ? punctMatch[1] : ".";
  const body = punctMatch ? trimmed.slice(0, -endPunct.length).trim() : trimmed;
  const words = body.split(/\s+/).filter(Boolean);
  return { words, endPunct };
}

function generateDistractorWords(targetWords) {
  const lowerSet = new Set(targetWords.map(w => w.toLowerCase().replace(/^[,;:"'()]+|[,;:"'()]+$/g, "")));
  const picked = [];
  const targetCount = targetWords.length >= 8 ? 3 : 2;

  for (const w of targetWords) {
    if (picked.length >= targetCount) break;
    const clean = w.replace(/^[,;:"'()]+|[,;:"'()]+$/g, "");
    for (const [re, fn] of DISTRACTOR_RULES) {
      if (re.test(clean)) {
        const cand = fn(clean);
        if (cand && !lowerSet.has(cand.toLowerCase()) && !picked.some(p => p.toLowerCase() === cand.toLowerCase())) {
          picked.push(cand);
          lowerSet.add(cand.toLowerCase());
          break;
        }
      }
    }
  }
  for (const fb of FALLBACK_DISTRACTORS) {
    if (picked.length >= targetCount) break;
    if (!lowerSet.has(fb)) {
      picked.push(fb);
      lowerSet.add(fb);
    }
  }
  return picked;
}

function buildTileStateForCard(card) {
  const accepted = getAcceptedSentences(card.ex);
  const primaryEx = accepted[0] || "";
  const { words, endPunct } = parseSentenceForTiles(primaryEx);
  return {
    cardId: card.id,
    targetWords: words,
    endPunct,
    fullSentence: primaryEx,
    acceptedSentences: accepted,
    input: "",
    caretPos: 0,
    hintsLeft: 3,
    attemptsLeft: 4,
    lastWrongAttemptInput: null,
    result: null // null | 'correct' | 'failed_out'
  };
}

export function useTileHint() {
  const ts = uiState.fcState.tileState;
  if (!ts || ts.result !== null || ts.hintsLeft <= 0) return;

  const userTokens = String(ts.input || "").trim().split(/\s+/).filter(Boolean);
  let targetIdx = -1;
  for (let i = 0; i < ts.targetWords.length; i++) {
    if (!userTokens[i] || normalizeSentence(userTokens[i]) !== normalizeSentence(ts.targetWords[i])) {
      targetIdx = i;
      break;
    }
  }
  if (targetIdx === -1) {
    showToast("Câu của bạn đã đủ các từ rồi — nhấn Enter để kiểm tra!", "info");
    return;
  }

  const nextTokens = userTokens.slice(0, targetIdx);
  nextTokens.push(ts.targetWords[targetIdx]);
  // Preserve any subsequent words the user already typed beyond targetIdx
  if (userTokens.length > targetIdx + 1) {
    nextTokens.push(...userTokens.slice(targetIdx + 1));
  }
  const rebuilt = nextTokens.join(" ") + (targetIdx < ts.targetWords.length - 1 ? " " : "");
  ts.input = rebuilt;
  ts.caretPos = nextTokens.slice(0, targetIdx + 1).join(" ").length + (targetIdx < ts.targetWords.length - 1 ? 1 : 0);
  ts.hintsLeft -= 1;
  playFlipSound();
  renderFlashcards();
}

export function checkTileSentence() {
  const fc = uiState.fcState;
  const ts = fc.tileState;
  const card = getAllVocabCards().find(c => c.id === fc.activeCardId);
  if (!ts || !card || ts.result !== null) return;

  const userNorm = normalizeSentence(ts.input);
  if (!userNorm) {
    showToast("Hãy nhập câu để kiểm tra, hoặc bấm 'Qua từ tiếp (Đã học)' để bỏ qua!", "info");
    return;
  }

  fc.attemptCount += 1;
  const acceptedList = (ts.acceptedSentences && ts.acceptedSentences.length)
    ? ts.acceptedSentences
    : [ts.fullSentence];
  const allCorrect = acceptedList.some(s => normalizeSentence(s) === userNorm);

  if (allCorrect) {
    ts.result = "correct";
    ts.lastWrongAttemptInput = null;
    fc.checkedStage = 4;
    fc.correctAttemptCount += 1;
    fc.rewriteCorrectCount += 1;
    fc.combo += 1;
    fc.wordStages[card.id] = 5; // Passed all 4/4 stages -> Đạt!
    graduateCardFromStudy(card.id, fc.wordMistakes[card.id] || 0);
    playCorrectSound();
    renderFlashcards();
    autoSpeakCardIfEnabled(card, ts.fullSentence, 0.92);
    return;
  }

  // WRONG ANSWER
  ts.attemptsLeft = Math.max(0, ts.attemptsLeft - 1);
  ts.lastWrongAttemptInput = ts.input;
  fc.combo = 0;
  fc.wordMistakes[card.id] = (fc.wordMistakes[card.id] || 0) + 1;
  playWrongSound();

  if (ts.attemptsLeft > 0) {
    renderFlashcards();
  } else {
    // Attempt 4 failed (0/4 left): Lock input, show correct sentence, auto-speak, add to Từ hay quên, re-queue at end of Stage 4!
    ts.result = "failed_out";
    fc.checkedStage = 4;
    recordVocabWrong(card.id);
    if (!fc.sessionHardIds) fc.sessionHardIds = [];
    if (!fc.sessionHardIds.includes(card.id)) fc.sessionHardIds.push(card.id);
    fc.wordStages[card.id] = 4;
    fc.queue = (fc.queue || []).filter(id => id !== card.id);
    fc.queue.push(card.id);
    showToast(`Hết 4 lượt thử — "${card.en}" đã thêm vào Từ hay quên và sẽ quay lại ở cuối Chặng 4.`, "error");
    renderFlashcards();
    speakEnglish(ts.fullSentence, appState.accent, 0.92);
  }
}

export function skipTileSentenceAsLearned() {
  const fc = uiState.fcState;
  const ts = fc.tileState;
  const card = getAllVocabCards().find(c => c.id === fc.activeCardId);
  if (!ts || !card || ts.result !== null) return;

  fc.checkedStage = 4;
  fc.wordStages[card.id] = 5; // Optional Stage 4 skipped -> still marked Đạt & Đã học!
  graduateCardFromStudy(card.id, fc.wordMistakes[card.id] || 0);
  playFlipSound();
  advanceSeamlessFlow();
}

// Legacy exports kept as safe no-ops for backward compatibility
export function placeTileFromBank() {}
export function removeTileFromSlot() {}
export function removeLastUnlockedTile() {}
export function pickBankTileByLetter() { return false; }

/* ============================================================================
   4-STAGE LEARNING FLOW ENGINE (1: Flashcard -> 2: MCQ -> 3: Type -> 4: Tiles)
   ============================================================================ */

function initBatch4StageState({ savedSession = null } = {}) {
  const fc = uiState.fcState;
  fc.wordStages = {};
  fc.wordMistakes = {};
  fc.sessionHardIds = [];

  const validSet = new Set(fc.batchIds);
  const remainingQueue = [];

  if (savedSession && Array.isArray(savedSession.queueIds)) {
    // Restore saved queue order, keeping only cards still valid in current filter (e.g. still unlearned!)
    savedSession.queueIds.forEach(id => {
      if (validSet.has(id) && !remainingQueue.includes(id)) {
        const st = Number(savedSession.wordStages?.[id]) || 1;
        if (st < 5) {
          fc.wordStages[id] = st;
          remainingQueue.push(id);
        }
      }
    });
    // Append any newly available valid cards not yet in saved queue
    fc.batchIds.forEach(id => {
      if (!remainingQueue.includes(id)) {
        fc.wordStages[id] = 1;
        remainingQueue.push(id);
      }
    });
  } else {
    fc.batchIds.forEach(id => {
      fc.wordStages[id] = 1;
      remainingQueue.push(id);
    });
  }

  fc.batchIds.forEach(id => {
    fc.wordMistakes[id] = 0;
    if (!fc.wordStages[id]) fc.wordStages[id] = 1;
  });

  // Restore exact active card if still valid & unfinished
  if (savedSession?.activeCardId && remainingQueue.includes(savedSession.activeCardId)) {
    const idx = remainingQueue.indexOf(savedSession.activeCardId);
    if (idx > 0) {
      remainingQueue.splice(idx, 1);
      remainingQueue.unshift(savedSession.activeCardId);
    }
  }

  fc.queue = remainingQueue;
  fc.autoSkippedLearnedCount = 0;
  fc.activeCardId = fc.queue[0] || null;
  fc.batchDone = remainingQueue.length === 0 && getBaseDeckCards(fc.deckFilter).length > 0;
  fc.unitCompletedInfo = fc.batchDone ? checkUnitCompletionAfterBatch() : null;
  fc.mcqCorrectCount = 0;
  fc.rewriteCorrectCount = 0;
  fc.combo = 0;
  fc.attemptCount = 0;
  fc.correctAttemptCount = 0;
  fc.stageStartTime = Date.now();
  fc.completedDurationSec = 0;
  fc.caretPos = 0;
  resetActiveCardUi();
}

export function buildFlashcardQueue(forceFresh = false, opts = {}) {
  const { reshuffle = false, jumpToCardId = null } = opts || {};
  const fc = uiState.fcState;
  fc.batchIdx = 0;

  const pool = getDeckPool(fc.deckFilter);
  const key = getStudyProgressKey(fc.deckFilter, fc.studyStatusFilter);
  const saved = (!forceFresh && !reshuffle && appState.vocabStudyProgress) ? appState.vocabStudyProgress[key] : null;

  const useShuffle = fc.shuffleEnabled !== false;
  const orderedPool = (saved && !reshuffle)
    ? pool
    : (useShuffle ? shuffleArray(pool) : pool);

  fc.batchIds = orderedPool.map(c => c.id);
  initBatch4StageState({ savedSession: (saved && !forceFresh && !reshuffle) ? saved : null });

  if (jumpToCardId && fc.queue.includes(jumpToCardId)) {
    fc.queue = [jumpToCardId, ...fc.queue.filter(id => id !== jumpToCardId)];
    fc.activeCardId = jumpToCardId;
    fc.batchDone = false;
    resetActiveCardUi();
  }
  persistVocabStudySession();
}

export function openDeckToStudy(deckFilter, statusFilter = null, opts = {}) {
  if (deckFilter === "srs_due") {
    openSrsReviewSession();
    return;
  }
  uiState.fcState.deckFilter = deckFilter;
  if (opts && (opts.kindFilter === "word" || opts.kindFilter === "phrase" || opts.kindFilter === "all")) {
    uiState.fcState.kindFilter = opts.kindFilter;
  } else if (!uiState.fcState.kindFilter) {
    uiState.fcState.kindFilter = "all";
  }
  // Default to "unlearned" for Unit / All decks so users ALWAYS continue from unlearned words (never forced back to word #1!)
  if (statusFilter) {
    uiState.fcState.studyStatusFilter = statusFilter;
  } else if (deckFilter === "learned") {
    uiState.fcState.studyStatusFilter = "learned";
  } else if (deckFilter === "lapses") {
    uiState.fcState.studyStatusFilter = "all";
  } else {
    uiState.fcState.studyStatusFilter = "unlearned";
  }
  uiState.fcState.subView = "study";
  buildFlashcardQueue(!!opts.forceFresh, { reshuffle: !!opts.reshuffle, jumpToCardId: opts.jumpToCardId || null });
  renderFlashcards();
  const firstCard = getAllVocabCards().find(c => c.id === uiState.fcState.activeCardId);
  autoSpeakCardIfEnabled(firstCard);
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function resetActiveCardUi() {
  const fc = uiState.fcState;
  fc.flipped = false;
  fc.mcqSelected = null;
  fc.checkedStage = null;
  fc.rewriteInput = "";
  fc.rewriteResult = null;
  fc.rewriteShowModel = false;
  fc.rewriteHint = false;
  fc.caretPos = 0;
  fc.tileState = null;

  const allCards = getAllVocabCards();
  const card = allCards.find(c => c.id === fc.activeCardId);
  if (!card) { fc.mcqOptions = []; return; }

  const cardKind = getCardKind(card);
  const others = allCards.filter(c => c.id !== card.id);
  const sameKindUnit = others.filter(c => c.unit === card.unit && getCardKind(c) === cardKind).sort(() => Math.random() - 0.5);
  const sameKindOther = others.filter(c => c.unit !== card.unit && getCardKind(c) === cardKind).sort(() => Math.random() - 0.5);
  const fallbackOthers = others.filter(c => getCardKind(c) !== cardKind).sort(() => Math.random() - 0.5);
  const distractors = [...sameKindUnit, ...sameKindOther, ...fallbackOthers].slice(0, 3);
  fc.mcqOptions = [card, ...distractors].sort(() => Math.random() - 0.5);

  if ((fc.wordStages[card.id] || 1) === 4) {
    fc.tileState = buildTileStateForCard(card);
  }
}

export function getActiveCardDisplayStage(cardId) {
  const fc = uiState.fcState;
  if ((fc.mcqSelected !== null || fc.rewriteResult !== null || fc.tileState?.result !== null) && fc.checkedStage) {
    return fc.checkedStage;
  }
  return fc.wordStages?.[cardId] || 1;
}

// Keep legacy export name alias so main.js or any caller stays safe
export const getActiveCardDisplayRound = getActiveCardDisplayStage;

function getBatch4StageProgress() {
  const fc = uiState.fcState;
  const ids = fc.batchIds || [];
  let s1 = 0, s2 = 0, s3 = 0, s4 = 0, done = 0;
  let completedSteps = 0;
  ids.forEach(id => {
    const st = fc.wordStages?.[id] || 1;
    if (st === 1) { s1++; }
    else if (st === 2) { s2++; completedSteps += 1; }
    else if (st === 3) { s3++; completedSteps += 2; }
    else if (st === 4) { s4++; completedSteps += 3; }
    else { done++; completedSteps += 4; }
  });
  const totalSteps = ids.length * 4;
  const pct = totalSteps ? Math.round((completedSteps / totalSteps) * 100) : 0;
  return { s1, s2, s3, s4, done, total: ids.length, completedSteps, totalSteps, pct };
}

function findNextUnfinishedUnit(currentUnit) {
  const all = getAllVocabCards();
  const order = [];
  for (let u = (currentUnit || 0) + 1; u <= 10; u++) order.push(u);
  for (let u = 1; u < (currentUnit || 1); u++) order.push(u);
  for (const u of order) {
    const uCards = all.filter(c => c.unit === u);
    const uLearned = uCards.filter(c => isCardLearned(c.id)).length;
    if (uCards.length > 0 && uLearned < uCards.length) {
      const meta = UNIT_DECK_META.find(m => m.unit === u);
      return { unit: u, total: uCards.length, learned: uLearned, shortName: meta?.shortName || `Unit ${u}` };
    }
  }
  return null;
}

function checkUnitCompletionAfterBatch() {
  const fc = uiState.fcState;
  const u = getDeckUnitNumber(fc.deckFilter);
  if (!u) return null;
  const batches = getBatchesForDeck(fc.deckFilter);
  const isLastBatch = fc.batchIdx >= batches.length - 1;
  const allCards = getAllVocabCards();
  const unitCards = allCards.filter(c => c.unit === u);
  const learnedNow = unitCards.filter(c => isCardLearned(c.id)).length;

  // Trigger 100% Unit Completion when all cards in Unit are learned OR user completed the final batch of the Unit
  if (unitCards.length > 0 && (learnedNow >= unitCards.length || isLastBatch)) {
    activateUnitInSrs(unitCards.map(c => c.id), new Set(fc.sessionHardIds || []));
    const meta = UNIT_DECK_META.find(m => m.unit === u);
    return {
      unit: u,
      unitName: `Unit ${u}: ${meta?.shortName || ""}`,
      totalWords: unitCards.length,
      nextUnit: findNextUnfinishedUnit(u)
    };
  }
  return null;
}

function pickNextStageCard(previousId) {
  const fc = uiState.fcState;
  fc.queue = (fc.queue || []).filter(id => (fc.wordStages[id] || 1) < 5);

  // Per-word seamless progression: finish Stage 1 -> 2 -> 3 -> 4 for the CURRENT word first
  // so every single word immediately graduates into "Đã học" & saves to localStorage!
  if (previousId && fc.queue.includes(previousId) && (fc.wordStages[previousId] || 1) < 5 && !fc.pushedBackCardId) {
    fc.activeCardId = previousId;
    resetActiveCardUi();
    persistVocabStudySession();
    return;
  }
  fc.pushedBackCardId = null;

  if (fc.queue.length === 0) {
    fc.batchDone = true;
    fc.activeCardId = null;
    fc.completedDurationSec = Math.max(1, Math.round((Date.now() - (fc.stageStartTime || Date.now())) / 1000));
    fc.unitCompletedInfo = checkUnitCompletionAfterBatch();
    persistVocabStudySession();
    playStageCompleteSound();
    return;
  }

  // Pick next word in shuffled queue (prefer a different word if user just pushed one back)
  const nextId = fc.queue.find(id => id !== previousId) || fc.queue[0];
  fc.activeCardId = nextId;
  resetActiveCardUi();
  persistVocabStudySession();
}

export function pushWordToEndOfStage(cardId, stage, toastMsg = null) {
  const fc = uiState.fcState;
  fc.wordStages[cardId] = stage;
  fc.wordMistakes[cardId] = (fc.wordMistakes[cardId] || 0) + 1;
  fc.combo = 0;
  fc.pushedBackCardId = cardId;
  fc.queue = (fc.queue || []).filter(id => id !== cardId);
  // Re-insert 2–3 slots ahead (or end of queue) so the user retries it soon without getting stuck
  const insertAt = Math.min(fc.queue.length, 3);
  fc.queue.splice(insertAt, 0, cardId);
  persistVocabStudySession();
  if (toastMsg) showToast(toastMsg, "error");
}

export function advanceSeamlessFlow() {
  const prevId = uiState.fcState.activeCardId;
  pickNextStageCard(prevId);
  renderFlashcards();
  if (!uiState.fcState.batchDone && uiState.fcState.activeCardId) {
    const nextCard = getAllVocabCards().find(c => c.id === uiState.fcState.activeCardId);
    const st = getActiveCardDisplayStage(uiState.fcState.activeCardId);
    if (st === 4 && uiState.fcState.tileState) {
      autoSpeakCardIfEnabled(nextCard, uiState.fcState.tileState.fullSentence, 0.92);
    } else if (nextCard) {
      autoSpeakCardIfEnabled(nextCard);
    }
  }
}

/* ============================================================================
   DEDICATED 5-LEVEL SRS REVIEW SESSION (Anti-Burnout 25-card Cap + 10m Requeue)
   ============================================================================ */

export function isSrsBothMode(sess = uiState.fcState.srsSession) {
  if (!sess) return true;
  if (sess.cardModeOverride) return false;
  const pref = uiState.fcState.srsReviewMode || "both";
  return pref === "both" || pref === "mixed";
}

export function getCurrentSrsCardMode(sess = uiState.fcState.srsSession) {
  if (!sess) return "flashcard";
  if (sess.cardModeOverride) return sess.cardModeOverride;
  const pref = uiState.fcState.srsReviewMode || "both";
  if (pref === "typing") return "typing";
  if (pref === "flashcard") return "flashcard";
  // In "both" (default) mode, EVERY word goes through Step 1 (flashcard) -> Step 2 (typing)
  return sess.stepPhase === "typing" ? "typing" : "flashcard";
}

function resetSrsCardInteraction(sess) {
  if (!sess) return;
  sess.stepPhase = "flashcard";
  sess.flipped = false;
  sess.cardModeOverride = null;
  sess.typingInput = "";
  sess.typingCaretPos = 0;
  sess.typingResult = null;
  sess.typingHint = false;
}

export function advanceSrsToTypingStep() {
  const sess = uiState.fcState.srsSession;
  if (!sess || sess.done || !sess.queue.length) return;
  sess.stepPhase = "typing";
  sess.flipped = false;
  sess.typingInput = "";
  sess.typingCaretPos = 0;
  sess.typingResult = null;
  sess.typingHint = false;
  playFlipSound();
  renderFlashcards();
}

export function openSrsReviewSession(allowEarlyReview = false) {
  const all = getAllVocabCards();
  const counts = getSrsCounts();
  const queueCards = buildPrioritizedSrsQueue(all, SRS_SESSION_MAX, true, allowEarlyReview);
  uiState.fcState.subView = "srs_review";
  uiState.fcState.deckFilter = "srs_due";
  uiState.fcState.srsSession = {
    queue: queueCards.map(c => c.id),
    shortTermRequeue: [], // [{ id, readyAt }] for 10-minute "Quên rồi" cards
    totalInitial: queueCards.length,
    reviewedIds: [],
    ratingsCount: { 0: 0, 1: 0, 2: 0, 3: 0 },
    turnIndex: 0,
    stepPhase: "flashcard",
    flipped: false,
    cardModeOverride: null,
    typingInput: "",
    typingCaretPos: 0,
    typingResult: null,
    typingHint: false,
    done: queueCards.length === 0,
    allowEarlyReview: !!allowEarlyReview,
    mode: counts.due > 0 ? "due" : (allowEarlyReview ? "early" : "consolidate"),
    startedAt: Date.now()
  };
  renderFlashcards();
  if (queueCards.length > 0) {
    autoSpeakCardIfEnabled(queueCards[0]);
  }
  window.scrollTo({ top: 0, behavior: "smooth" });
}

export function submitSrsTypingCheck() {
  const sess = uiState.fcState.srsSession;
  if (!sess || sess.done || !sess.queue.length || sess.typingResult !== null) return;
  const card = getAllVocabCards().find(c => c.id === sess.queue[0]);
  if (!card) return;
  const userNorm = normalizeSentence(sess.typingInput);
  const isCorrect = userNorm.length > 0 && userNorm === normalizeSentence(card.en);
  sess.typingResult = isCorrect ? "correct" : "wrong";
  sess.flipped = true;
  if (isCorrect) {
    playCorrectSound();
    autoSpeakCardIfEnabled(card);
  } else {
    playWrongSound();
  }
  renderFlashcards();
}

export function rateCurrentSrsCard(quality) {
  const sess = uiState.fcState.srsSession;
  if (!sess || sess.done || !sess.queue.length) return;
  const cardId = sess.queue.shift();
  const next = applySrsRating(cardId, quality);
  sess.ratingsCount[quality] = (sess.ratingsCount[quality] || 0) + 1;
  sess.turnIndex = (sess.turnIndex || 0) + 1;
  resetSrsCardInteraction(sess);

  if (quality === 0) {
    playWrongSound();
    // 10-minute short-term re-queue inside active session!
    sess.shortTermRequeue.push({ id: cardId, readyAt: Date.now() + 10 * 60 * 1000 });
    showToast(`Đã hạ về Cấp ${next.level} — sẽ nhắc lại sau 10 phút hoặc cuối phiên ôn.`, "info");
  } else {
    playCorrectSound();
    if (!sess.reviewedIds.includes(cardId)) sess.reviewedIds.push(cardId);
  }

  // Pull any ready 10-minute cards (or all remaining short-term cards if main queue is empty)
  const now = Date.now();
  const ready = sess.shortTermRequeue.filter(item => item.readyAt <= now);
  if (ready.length > 0) {
    ready.forEach(item => sess.queue.push(item.id));
    sess.shortTermRequeue = sess.shortTermRequeue.filter(item => item.readyAt > now);
  } else if (sess.queue.length === 0 && sess.shortTermRequeue.length > 0) {
    sess.shortTermRequeue.forEach(item => sess.queue.push(item.id));
    sess.shortTermRequeue = [];
    showToast("Ôn lại các từ bạn vừa chọn 'Quên rồi' để chốt chắc phiên!", "info");
  }

  if (sess.queue.length === 0) {
    sess.done = true;
    playStageCompleteSound();
  }
  renderFlashcards();
  if (!sess.done && sess.queue[0]) {
    const nextCard = getAllVocabCards().find(c => c.id === sess.queue[0]);
    autoSpeakCardIfEnabled(nextCard);
  }
}

export function flipCurrentSrsCard() {
  const sess = uiState.fcState.srsSession;
  if (!sess || sess.done) return;
  const mode = getCurrentSrsCardMode(sess);
  if (mode === "typing" && sess.typingResult === null) {
    submitSrsTypingCheck();
    return;
  }
  // In "both" mode, pressing Space/button after already flipping advances straight to Step 2 (Typing)!
  if (mode === "flashcard" && isSrsBothMode(sess) && sess.flipped) {
    advanceSrsToTypingStep();
    return;
  }
  sess.flipped = !sess.flipped;
  playFlipSound();
  renderFlashcards();
}

/* ============================================================================
   DIRECT-CARET INLINE WORD TYPING ENGINE (Stage 3: Điền khuyết từ khóa)
   ============================================================================ */

function escapeHtmlChar(ch) {
  if (ch === "<") return "&lt;";
  if (ch === ">") return "&gt;";
  if (ch === "&") return "&amp;";
  return ch;
}

function buildDirectCaretHtml(targetStr, userInput, caretPos, checked, compactSentence = false) {
  const safeInput = String(userInput || "");
  const cPos = Math.max(0, Math.min(safeInput.length, typeof caretPos === "number" ? caretPos : safeInput.length));
  const targetWords = targetStr.trim().split(/\s+/).filter(Boolean);

  const typedTokens = [];
  let idx = 0;
  while (idx < safeInput.length) {
    while (idx < safeInput.length && safeInput[idx] === " ") idx++;
    if (idx >= safeInput.length) break;
    const start = idx;
    while (idx < safeInput.length && safeInput[idx] !== " ") idx++;
    typedTokens.push({ text: safeInput.slice(start, idx), start, end: idx });
  }

  const trailingSpace = safeInput.length > 0 && safeInput[safeInput.length - 1] === " ";
  const slotCount = Math.max(targetWords.length, typedTokens.length + (trailingSpace ? 1 : 0));
  let caretPlaced = false;
  const fontCls = compactSentence
    ? "text-lg sm:text-xl font-extrabold tracking-[0.015em] leading-[1.35]"
    : "text-2xl sm:text-[32px] font-extrabold tracking-[0.025em] leading-[1.35]";

  let out = "";
  for (let wi = 0; wi < slotCount; wi++) {
    const tw = targetWords[wi] || "";
    const tok = typedTokens[wi];
    const cleanT = normalizeSentence(tw);
    const cleanU = tok ? normalizeSentence(tok.text) : "";
    const isActiveTrack = !checked && (
      (tok && cPos >= tok.start && cPos <= tok.end) ||
      (!tok && wi === typedTokens.length && cPos === safeInput.length)
    );

    let trackCls = "border-b-2 border-[#D7C9AA] text-ink-900";
    if (checked) {
      const ok = tok && cleanU === cleanT;
      trackCls = ok
        ? "border-b-[2.5px] border-leaf-500 text-leaf-600"
        : "border-b-[2.5px] border-rose-500 text-rose-700 bg-rose-50/70 rounded-t-md";
    } else if (isActiveTrack) {
      trackCls = "border-b-[2.5px] border-honey-500 text-ink-900 bg-honey-50/45 rounded-t-md";
    } else if (tok) {
      trackCls = cleanU === cleanT
        ? "border-b-2 border-leaf-500/75 text-ink-900"
        : "border-b-2 border-[#CBB88A] text-ink-900";
    }

    const charPx = compactSentence ? 12 : 18;
    const minW = Math.max(compactSentence ? 42 : 68, Math.min(compactSentence ? 175 : 240, Math.max(tw.length, tok ? tok.text.length : 0) * charPx + 12));
    let inner = "";
    if (tok) {
      for (let ci = 0; ci < tok.text.length; ci++) {
        const globalPos = tok.start + ci;
        if (!checked && cPos === globalPos) {
          inner += `<span class="direct-caret" aria-hidden="true"></span>`;
          caretPlaced = true;
        }
        const ch = tok.text[ci];
        let chCls = "";
        if (checked) {
          const tCh = (tw[ci] || "").toLowerCase();
          chCls = ch.toLowerCase() === tCh ? "text-leaf-600" : "text-rose-600 underline decoration-wavy";
        }
        inner += `<span data-cidx="${globalPos}" class="dc-char cursor-text ${chCls}">${escapeHtmlChar(ch)}</span>`;
      }
      if (!checked && cPos === tok.end) {
        inner += `<span class="direct-caret" aria-hidden="true"></span>`;
        caretPlaced = true;
      }
      if (!checked && tok.text.length < tw.length) {
        const rem = tw.length - tok.text.length;
        inner += `<span data-cidx="${tok.end}" class="dc-char text-[#D2C5A8] font-medium tracking-[0.22em] pl-0.5 select-none pointer-events-none">${"·".repeat(rem)}</span>`;
      }
      inner += `<span data-cidx="${tok.end}" class="dc-char inline-block w-1 cursor-text">&nbsp;</span>`;
    } else {
      const targetPos = safeInput.length;
      if (!checked && !caretPlaced && wi === typedTokens.length && cPos === safeInput.length) {
        inner += `<span class="direct-caret" aria-hidden="true"></span>`;
        caretPlaced = true;
      }
      if (!checked && tw.length > 0) {
        inner += `<span data-cidx="${targetPos}" class="dc-char text-[#D6C9AD] font-medium tracking-[0.22em] select-none">${"·".repeat(tw.length)}</span>`;
      } else {
        inner += `<span data-cidx="${targetPos}" class="dc-char text-transparent select-none">&nbsp;</span>`;
      }
    }

    out += `<span data-slot-end="${tok ? tok.end : safeInput.length}" style="min-width:${minW}px" class="dc-slot inline-flex items-baseline justify-center px-2 pb-1.5 pt-1 ${fontCls} cursor-text select-none transition-colors ${trackCls}">${inner}</span>`;
  }

  if (!checked && !caretPlaced) {
    out += `<span class="direct-caret" aria-hidden="true"></span>`;
  }
  return out;
}

function blankWordInSentence(sentence, targetWord) {
  const cleanTarget = targetWord.trim();
  const escaped = cleanTarget.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`\\b(${escaped}(?:s|es|ed|ing)?)\\b`, "i");
  const blankMarkup = '<span class="inline-block min-w-[78px] text-center border-b-2 border-honey-500 font-extrabold text-honey-600 tracking-widest px-1 leading-tight">_____</span>';
  if (re.test(sentence)) return sentence.replace(re, blankMarkup);
  const parts = cleanTarget.split(/\s+/);
  if (parts.length >= 2) {
    const pEsc = parts.map(p => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\w*").join("\\s+");
    const re2 = new RegExp(`\\b(${pEsc})\\b`, "i");
    if (re2.test(sentence)) return sentence.replace(re2, blankMarkup);
  }
  return sentence + ' <span class="text-xs font-bold text-ink-400">(' + parts.map(() => "____").join(" ") + ")</span>";
}

function buildWordDiffHtml(userStr, targetStr) {
  const userWords = normalizeSentence(userStr).split(" ").filter(Boolean);
  const targetWords = targetStr.trim().split(/\s+/);
  return targetWords.map((tw, i) => {
    const cleanT = normalizeSentence(tw);
    const matched = userWords.includes(cleanT) || (userWords[i] && userWords[i] === cleanT);
    return `<span class="inline-block px-2 py-0.5 rounded-lg text-sm font-bold mr-1 mb-1 ${
      matched ? "bg-leaf-100 text-leaf-600" : "bg-rose-100 text-rose-700 underline decoration-wavy"
    }">${escapeHtml(tw)}</span>`;
  }).join("");
}

/**
 * Spec Section 3.3: Hint reveals ONLY the first letter of the keyword (never more).
 */
function buildFirstLetterOnlyHint(word) {
  const clean = String(word || "").trim();
  if (!clean) return "";
  return clean[0] + " • ".repeat(Math.max(1, Math.min(8, clean.length - 1))).trim();
}

/* ============================================================================
   HUB, BUCKET LISTS, SRS 5-BOX VIEW & UNIFIED 4-STAGE STUDY ROOM RENDERERS
   ============================================================================ */

function renderVocabBanner(learnedCount, unlearnedCount, totalCount) {
  const sv = uiState.fcState.subView || "hub";
  const pct = totalCount ? Math.round((learnedCount / totalCount) * 100) : 0;
  return `
    <div class="nyan-stationery-card nyan-desk-paper p-4 sm:p-5 space-y-3.5">
      ${renderWashiTape("honey", "absolute -top-2 left-8 -rotate-2")}
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div class="flex items-center gap-3">
          ${renderSkillSticker("flashcards", "w-11 h-11")}
          <div>
            <h1 class="font-display text-xl sm:text-2xl font-extrabold text-[#2B3318] tracking-tight leading-none">Sổ từ vựng <span class="nyan-hand-underline">Tangochō</span></h1>
            <div class="flex flex-wrap items-center gap-2 mt-1 text-xs font-bold text-ink-500">
              <span>Đã học <strong class="text-leaf-600 tabular-nums">${learnedCount}/${totalCount}</strong> từ (${pct}%)</span>
              <span class="w-20 h-1.5 rounded-full bg-cream-sand overflow-hidden inline-block align-middle">
                <span class="block h-full bg-leaf-500 rounded-full" style="width:${pct}%"></span>
              </span>
            </div>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2 shrink-0">
          <button id="fcToggleAutoSpeakBtn" type="button" class="min-h-[36px] px-3 py-1.5 rounded-full border text-xs font-extrabold transition inline-flex items-center gap-1.5 ${appState.autoSpeak ? "bg-leaf-50 border-leaf-500/40 text-leaf-700" : "bg-cream-bg border-cream-border text-ink-500"}">
            <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-volume-2"/></svg> Tự đọc: ${appState.autoSpeak ? "BẬT" : "TẮT"}
          </button>
          <button id="fcToggleAccentBtn" type="button" class="min-h-[36px] px-3 py-1.5 rounded-full bg-cream-bg border border-cream-border text-xs font-extrabold text-ink-900 hover:bg-honey-50 transition">
            Giọng: ${appState.accent === "en-GB" ? "UK 🇬🇧" : "US 🇺🇸"}
          </button>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-2 pt-3 border-t border-cream-border">
        <button type="button" data-vsub="hub" class="fc-subview-btn min-h-[36px] px-3.5 py-1.5 rounded-full text-xs sm:text-[13px] font-extrabold border transition inline-flex items-center gap-1.5 ${
          sv === "hub" ? "bg-honey-500 text-white border-honey-500 shadow-xs" : "bg-cream-bg text-ink-700 border-cream-border hover:bg-honey-50 hover:text-ink-900"
        }">
          <svg class="w-4 h-4" aria-hidden="true"><use href="#i-layout-grid"/></svg> Bộ từ &amp; Thống kê
        </button>
        <button type="button" data-vsub="unlearned" class="fc-subview-btn min-h-[36px] px-3.5 py-1.5 rounded-full text-xs sm:text-[13px] font-extrabold border transition inline-flex items-center gap-1.5 ${
          sv === "unlearned" ? "bg-honey-500 text-white border-honey-500 shadow-xs" : "bg-cream-bg text-ink-700 border-cream-border hover:bg-honey-50 hover:text-ink-900"
        }">
          <svg class="w-4 h-4 ${sv === "unlearned" ? "text-white" : "text-honey-600"}" aria-hidden="true"><use href="#i-sparkles"/></svg> Chưa học <span class="px-1.5 py-0.5 rounded-full text-[11px] tabular-nums ${sv === "unlearned" ? "bg-white/25 text-white" : "bg-honey-100 text-honey-700"}">${unlearnedCount}</span>
        </button>
        <button type="button" data-vsub="learned" class="fc-subview-btn min-h-[36px] px-3.5 py-1.5 rounded-full text-xs sm:text-[13px] font-extrabold border transition inline-flex items-center gap-1.5 ${
          sv === "learned" ? "bg-honey-500 text-white border-honey-500 shadow-xs" : "bg-cream-bg text-ink-700 border-cream-border hover:bg-honey-50 hover:text-ink-900"
        }">
          <svg class="w-4 h-4 ${sv === "learned" ? "text-white" : "text-leaf-600"}" aria-hidden="true"><use href="#i-check-circle-2"/></svg> Đã học <span class="px-1.5 py-0.5 rounded-full text-[11px] tabular-nums ${sv === "learned" ? "bg-white/25 text-white" : "bg-leaf-100 text-leaf-700"}">${learnedCount}</span>
        </button>
        <button type="button" data-vsub="dictionary" class="fc-subview-btn min-h-[36px] px-3.5 py-1.5 rounded-full text-xs sm:text-[13px] font-extrabold border transition inline-flex items-center gap-1.5 ${
          sv === "dictionary" ? "bg-honey-500 text-white border-honey-500 shadow-xs" : "bg-cream-bg text-ink-700 border-cream-border hover:bg-honey-50 hover:text-ink-900"
        }">
          <svg class="w-4 h-4 ${sv === "dictionary" ? "text-white" : "text-ink-600"}" aria-hidden="true"><use href="#i-book-a"/></svg> Từ điển IPA
        </button>
      </div>
    </div>
  `;
}

function buildSignalBarsSvg(level, activeColor) {
  const heights = [5, 8, 11, 14];
  return `<svg viewBox="0 0 18 16" class="w-4 h-3.5 shrink-0" aria-hidden="true">${heights.map((h, i) =>
    `<rect x="${i * 4.4}" y="${15 - h}" width="3" height="${h}" rx="1" fill="${i < level ? activeColor : "#E4DDD0"}"/>`
  ).join("")}</svg>`;
}

function buildMiniSrsSegmentsHtml(srs, isDue) {
  const filled = srs.lastReviewed ? Math.min(5, Math.max(1, srs.level || 1)) : 0;
  const fillCls = !srs.lastReviewed
    ? "bg-[#DFD7C6]"
    : isDue
      ? "bg-rose-400"
      : filled >= 4
        ? "bg-leaf-500"
        : "bg-[#C2A062]";
  return `<div class="flex items-center gap-1" title="Cấp SRS: ${filled}/5">${[1, 2, 3, 4, 5].map(i =>
    `<span class="w-4 h-1.5 rounded-full ${i <= filled ? fillCls : "bg-[#E7E0D0]"}"></span>`
  ).join("")}</div>`;
}

function highlightWordWarmBadge(sentence, targetWord) {
  const safeSent = escapeHtml(sentence || "");
  const cleanTarget = String(targetWord || "").trim();
  if (!cleanTarget) return safeSent;
  const escaped = cleanTarget.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`\\b(${escaped}(?:s|es|ed|ing)?)\\b`, "i");
  if (re.test(safeSent)) {
    return safeSent.replace(re, '<span class="px-1.5 py-0.5 rounded-md bg-[#F3E9C9] text-ink-900 font-extrabold not-italic">$1</span>');
  }
  return safeSent;
}

function renderVocabHubBody(allCards, learnedCards, unlearnedCards) {
  const counts = getSrsCounts();
  const totalCount = allCards.length;
  const learnedPct = totalCount ? Math.round((learnedCards.length / totalCount) * 100) : 0;
  const lapsesCards = allCards.filter(c => (getCardSrs(c.id).wrong_count || 0) > 0);
  const customCount = (appState.customVocab || []).length;

  // Donut Ring SVG math (radius 36 -> circumference 226.19)
  const ringR = 36;
  const ringC = +(2 * Math.PI * ringR).toFixed(2);
  const ringOffset = +(ringC * (1 - learnedPct / 100)).toFixed(2);

  // 5-Step Rising Warm Gold-Sand Staircase (Matching Screenshot 1!)
  const staircaseBoxes = [
    { lv: 1, label: "Cấp 1", h: 46, bg: "#EFE7D6", txt: "#5C523D" },
    { lv: 2, label: "Cấp 2", h: 66, bg: "#E6D9BE", txt: "#524631" },
    { lv: 3, label: "Cấp 3", h: 88, bg: "#DCC7A0", txt: "#483C27" },
    { lv: 4, label: "Cấp 4", h: 110, bg: "#CEB483", txt: "#3E321D" },
    { lv: 5, label: "Cấp 5", h: 132, bg: "#BD9E66", txt: "#2F2513", isTop: true }
  ];

  // Live Inline SRS Preview Cards for Card 3 ("Hôm nay cần ôn")
  const reviewedTodaySet = getTodaySrsReviewedSet();
  const reviewedTodayCount = reviewedTodaySet.size;
  const dueQueue = buildPrioritizedSrsQueue(allCards, SRS_SESSION_MAX, false, false);
  const readyNotReviewedToday = buildPrioritizedSrsQueue(allCards, SRS_SESSION_MAX, true, false);
  const allDoneToday = counts.due === 0 && readyNotReviewedToday.length === 0 && learnedCards.length > 0;
  const showAllDoneCard3 = allDoneToday && !uiState.fcState.inlineSrsForceEarly;

  const inlinePool = counts.due > 0
    ? dueQueue.slice(0, 12)
    : readyNotReviewedToday.length > 0
      ? readyNotReviewedToday.slice(0, 12)
      : (learnedCards.length > 0 && uiState.fcState.inlineSrsForceEarly)
        ? buildPrioritizedSrsQueue(allCards, 12, true, true)
        : unlearnedCards.slice(0, 6);
  const safeInlineIdx = inlinePool.length ? ((uiState.fcState.inlineSrsIdx || 0) % inlinePool.length) : 0;
  const inlineCard = showAllDoneCard3 ? null : (inlinePool[safeInlineIdx] || null);
  const inlineSrs = inlineCard ? getCardSrs(inlineCard.id) : null;
  const inlinePreviews = inlineSrs ? previewSrsLabels(inlineSrs) : [];
  const inlineDotCount = Math.min(3, inlinePool.length);

  const card3MainNumber = counts.due > 0
    ? String(counts.due)
    : readyNotReviewedToday.length > 0
      ? String(readyNotReviewedToday.length)
      : learnedCards.length > 0
        ? `✓ ${reviewedTodayCount || learnedCards.length}`
        : "0";
  const card3SubLabel = counts.due > 0
    ? "từ đến hạn"
    : readyNotReviewedToday.length > 0
      ? "từ sẵn sàng ôn củng cố"
      : learnedCards.length > 0
        ? "đã ôn xong hôm nay"
        : "từ cần ôn";
  const card3BtnLabel = allDoneToday ? "Ôn sớm thêm" : "Ôn ngay";

  const inlineBtnStyles = [
    { q: 0, title: "Quên rồi", bar: 1, color: "#E07A5F", cls: "bg-[#FFF6F4] hover:bg-[#FDEBE7] border-[#F0C5BA] text-[#7D3525]" },
    { q: 1, title: "Mơ hồ", bar: 2, color: "#E0A83E", cls: "bg-[#FFFBF2] hover:bg-[#FCF2DC] border-[#EDD8A8] text-[#785717]" },
    { q: 2, title: "Đã nhớ", bar: 3, color: "#5D934A", cls: "bg-[#F4FAF2] hover:bg-[#E7F4E3] border-[#BFE0B6] text-[#2F5B22]" },
    { q: 3, title: "Quá dễ", bar: 4, color: "#4E8BC4", cls: "bg-[#F3F8FD] hover:bg-[#E4F0FB] border-[#BCD7F0] text-[#22507A]" }
  ];

  const hubTab = uiState.fcState.hubViewTab || "table";
  const hubKindFilter = uiState.fcState.hubKindFilter || "all";
  const nowMs = Date.now();
  const wordCards = allCards.filter(c => getCardKind(c) === "word");
  const phraseCards = allCards.filter(c => getCardKind(c) === "phrase");
  const wordLearnedCnt = wordCards.filter(c => isCardLearned(c.id)).length;
  const phraseLearnedCnt = phraseCards.filter(c => isCardLearned(c.id)).length;
  const wordPct = wordCards.length ? Math.round((wordLearnedCnt / wordCards.length) * 100) : 0;
  const phrasePct = phraseCards.length ? Math.round((phraseLearnedCnt / phraseCards.length) * 100) : 0;
  const scopedAllCards = hubKindFilter === "all" ? allCards : allCards.filter(c => getCardKind(c) === hubKindFilter);
  const scopedLearnedCnt = scopedAllCards.filter(c => isCardLearned(c.id)).length;
  const scopedUnlearnedCnt = Math.max(0, scopedAllCards.length - scopedLearnedCnt);
  const scopedMasteredCnt = scopedAllCards.filter(c => {
    const raw = appState.srs[c.id];
    return raw && raw.lastReviewed && (raw.level || 1) >= 4;
  }).length;
  const scopedDueCnt = scopedAllCards.filter(c => {
    const raw = appState.srs[c.id];
    return raw && raw.lastReviewed && (raw.due_at ?? raw.due ?? 0) <= nowMs;
  }).length;
  const scopedPct = scopedAllCards.length ? Math.round((scopedLearnedCnt / scopedAllCards.length) * 100) : 0;

  const histList = Array.isArray(appState.vocabHistory) ? appState.vocabHistory : [];
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const todayHist = histList.filter(h => (h.at || 0) >= todayStart.getTime());
  const todayLearnedCnt = todayHist.filter(h => h.action === "learned" || h.action === "known").length;
  const todayReviewedCnt = todayHist.filter(h => h.action === "reviewed").length;

  const formatHistTime = (ts) => {
    if (!ts) return "";
    const d = new Date(ts);
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    const dd = `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
    return ts >= todayStart.getTime() ? `Hôm nay ${hh}:${mm}` : `${dd} ${hh}:${mm}`;
  };

  const unitRows = UNIT_DECK_META.map(m => {
    const allUnitCards = allCards.filter(c => c.unit === m.unit);
    const unitWordTotal = allUnitCards.filter(c => getCardKind(c) === "word").length;
    const unitPhraseTotal = allUnitCards.filter(c => getCardKind(c) === "phrase").length;
    const uCards = hubKindFilter === "all" ? allUnitCards : allUnitCards.filter(c => getCardKind(c) === hubKindFilter);
    const uLearned = uCards.filter(c => isCardLearned(c.id)).length;
    const uUnlearned = Math.max(0, uCards.length - uLearned);
    const uDue = uCards.filter(c => {
      const raw = appState.srs[c.id];
      return raw && raw.lastReviewed && (raw.due_at ?? raw.due ?? 0) <= nowMs;
    }).length;
    const uMastered = uCards.filter(c => {
      const raw = appState.srs[c.id];
      return raw && raw.lastReviewed && (raw.level || 1) >= 4;
    }).length;
    const uPct = uCards.length ? Math.round((uLearned / uCards.length) * 100) : 0;
    const isUnitDone = uCards.length > 0 && uLearned >= uCards.length;
    return { m, total: uCards.length, unitWordTotal, unitPhraseTotal, uLearned, uUnlearned, uDue, uMastered, uPct, isUnitDone };
  });

  return `
    <!-- NYAN ENGLISH SCREENSHOT 3 VOCAB HUB ARCHITECTURE -->
    <div class="space-y-4">
      <!-- 1. TOP WARM-CREAM SRS TODAY BANNER -->
      <div class="rounded-[24px] bg-[#F5EFE0] border border-[#E5DEC9] px-5 sm:px-6 py-4 sm:py-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xs">
        <div class="flex items-center gap-4 sm:gap-5 min-w-0">
          <div class="text-center shrink-0 min-w-[68px]">
            <div id="fcCard3Count" class="text-3xl sm:text-4xl font-black ${allDoneToday ? "text-[#3E8B70]" : "text-[#C8881E]"} tabular-nums leading-none">${card3MainNumber}</div>
            <div id="fcCard3Label" class="text-[10px] font-extrabold uppercase tracking-wider text-ink-500 mt-1">${counts.due > 0 ? "TỪ ĐẾN HẠN" : allDoneToday ? "ĐÃ ÔN HÔM NAY" : "SẴN SÀNG ÔN"}</div>
          </div>
          <div class="min-w-0 border-l border-[#DFD5BE] pl-4 sm:pl-5 space-y-0.5">
            <div class="text-lg sm:text-xl font-black text-[#2B3318] leading-tight">Ôn tập hôm nay</div>
            <p class="text-xs sm:text-[13px] text-ink-600 leading-relaxed">
              Ôn lại các từ theo thuật toán <strong>SRS 5 cấp</strong> (Lật thẻ nghe IPA → Nhập tay tiếng Anh) để nhớ sâu dài hạn.
            </p>
          </div>
        </div>
        <div class="flex flex-wrap items-center gap-2 shrink-0">
          <button type="button" data-vsub="dictionary" class="fc-subview-btn px-3.5 py-2.5 rounded-xl bg-white hover:bg-[#FFFDF7] border border-[#DFD5BE] text-xs font-extrabold text-[#2B3318] shadow-xs inline-flex items-center gap-1.5 transition">
            <svg class="w-3.5 h-3.5 text-ink-600" aria-hidden="true"><use href="#i-search"/></svg>
            <span>Tra cứu</span>
          </button>
          <button id="fcScrollProgressBtn" type="button" class="px-3.5 py-2.5 rounded-xl bg-white hover:bg-[#FFFDF7] border border-[#DFD5BE] text-xs font-extrabold text-[#2B3318] shadow-xs inline-flex items-center gap-1.5 transition">
            <span>📊</span>
            <span>Xem tiến độ (${learnedPct}%)</span>
          </button>
          <button id="fcStartSrsReviewBtn" type="button" data-early="${allDoneToday ? "1" : "0"}" class="nyan-amber-btn px-5 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap">
            <span>${allDoneToday ? "Ôn sớm thêm →" : counts.due > 0 ? `Ôn ngay (${Math.min(SRS_SESSION_MAX, counts.due)}) →` : learnedCards.length > 0 ? "Luyện ôn SRS →" : "Ôn ngay →"}</span>
          </button>
        </div>
      </div>

      <!-- 2. MIDDLE 2-COLUMN SPLIT: GIÁO TRÌNH TỪ VỰNG (8 cols) + DASHED BỘ TỪ CỦA TÔI (4 cols) -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div class="lg:col-span-8 relative rounded-[26px] nyan-desk-paper border border-[#E5DEC9] p-5 sm:p-6 shadow-xs">
          ${renderWashiTape("teal", "absolute -top-2 right-12 rotate-2")}
          <div class="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
            <div class="sm:col-span-8 space-y-3">
              <div class="font-hand text-sm text-[#C2592B]">Thẻ giấy Nhật Tangochō · 4 chặng ghi nhớ sâu</div>
              <h2 class="font-display text-xl sm:text-2xl font-extrabold text-[#2B3318] tracking-tight leading-tight">Giáo trình từ vựng PEN301</h2>
              <p class="text-xs sm:text-sm text-ink-600 leading-relaxed">
                Học trọn bộ <strong>${totalCount} từ vựng chuẩn Connectivity 2</strong> (Unit 1–10) kèm phiên âm IPA, giọng đọc US/UK, ví dụ thực tế và lịch ôn SRS 5 cấp.
              </p>
              <div class="flex flex-wrap items-center gap-3 pt-1">
                <button type="button" data-open-deck="unlearned" class="hub-deck-btn nyan-amber-btn px-5 py-2.5 rounded-2xl text-xs sm:text-sm font-extrabold inline-flex items-center gap-2">
                  <span>Học từ mới tiếp theo →</span>
                </button>
                <div class="flex-1 min-w-[130px] max-w-[220px] space-y-1">
                  <div class="flex justify-between text-[11px] font-extrabold text-ink-600 tabular-nums">
                    <span>${learnedCards.length}/${totalCount} từ đã học</span>
                    <span class="text-[#3E8B70]">${learnedPct}%</span>
                  </div>
                  <div class="h-2 rounded-full bg-white/80 border border-[#E2D8C0] overflow-hidden">
                    <div class="h-full bg-[#3E8B70] rounded-full transition-all" style="width:${learnedPct}%"></div>
                  </div>
                </div>
              </div>
            </div>
            <div class="sm:col-span-4 flex justify-center">
              ${renderNyanIllustration("vocabCards", { className: "w-36 h-36 sm:w-40 sm:h-40 object-contain" })}
            </div>
          </div>
        </div>

        <!-- Dashed "Bộ từ của tôi" Card -->
        <div class="lg:col-span-4 rounded-[26px] bg-[#FCF9F1] border-2 border-dashed border-[#D6CCB4] p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div class="flex items-start justify-between gap-2">
            <div class="space-y-1">
              <h3 class="font-display text-lg font-extrabold text-[#2B3318]">Bộ từ của tôi</h3>
              <p class="text-xs text-ink-600 leading-relaxed">
                Đã lưu <strong>${learnedCards.length} từ</strong> vào lịch SRS${customCount ? ` (gồm <strong>${customCount}</strong> từ tự tạo)` : ""} • Tự động nhắc ôn đúng điểm rơi quên.
              </p>
            </div>
            ${renderNyanSticker("study", "w-10 h-10")}
          </div>
          <div class="space-y-2">
            <button type="button" data-open-deck="unit_1" data-open-kind="all" class="hub-deck-btn nyan-olive-btn w-full py-2.5 px-4 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2">
              <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-play"/></svg>
              <span>Tiếp tục học</span>
            </button>
            <div class="flex items-center justify-between gap-2">
              <button id="openAddCustomVocabBtn" type="button" class="px-3.5 py-2 rounded-xl bg-white hover:bg-[#FFFDF7] border border-[#DDD3BC] text-xs font-extrabold text-[#2B3318] transition inline-flex items-center gap-1.5">
                <span>+ Thêm từ mới</span>
              </button>
              <button type="button" data-vsub="learned" class="fc-subview-btn text-xs font-extrabold text-[#435622] hover:underline">
                Đã học (${learnedCards.length}) →
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- 2B. TWO-PART SPLIT: PHẦN 1 TỪ VỰNG (WORDS) & PHẦN 2 CỤM TỪ (PHRASES) -->
      <div class="grid grid-cols-1 md:grid-cols-2 gap-3.5 items-stretch">
        <div class="rounded-[22px] bg-[#F5FBF6] border border-[#CBE4D3] p-5 flex flex-col justify-between gap-3.5 shadow-xs">
          <div class="flex items-start justify-between gap-3">
            <div class="space-y-1">
              <div class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#E1F3E7] text-[#22623D] text-[11px] font-extrabold uppercase tracking-wider">Phần 1 • Từ vựng</div>
              <h3 class="text-lg font-black text-[#1E3B2A]">Từ vựng cốt lõi (${wordCards.length} từ)</h3>
              <p class="text-xs text-ink-600 leading-relaxed">
                Từ vựng bài học trọng tâm Connectivity 2 (chọn lọc, bỏ từ thừa hội thoại) — luôn hiển thị từ loại <strong>(n)</strong>, <strong>(v)</strong>, <strong>(adj)</strong>, <strong>(adv)</strong>.
              </p>
            </div>
            <span class="px-2.5 py-1 rounded-xl bg-white border border-[#CBE4D3] text-xs font-black text-[#22623D] tabular-nums shrink-0">${wordLearnedCnt}/${wordCards.length}</span>
          </div>
          <div class="space-y-2.5">
            <div class="h-2 rounded-full bg-white border border-[#D4E8DA] overflow-hidden">
              <div class="h-full bg-[#3E8B70] rounded-full transition-all" style="width:${wordPct}%"></div>
            </div>
            <div class="flex flex-wrap items-center justify-between gap-2">
              <button type="button" data-open-deck="unlearned" data-open-kind="word" class="hub-deck-btn nyan-olive-btn px-4 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5">
                <span>Học Từ vựng (${Math.max(0, wordCards.length - wordLearnedCnt)}) →</span>
              </button>
              <button type="button" data-browse-kind="word" class="fc-browse-kind-btn text-xs font-extrabold text-[#286843] hover:underline">
                Xem danh sách từ →
              </button>
            </div>
          </div>
        </div>

        <div class="rounded-[22px] bg-[#F8F5FD] border border-[#DDD0F4] p-5 flex flex-col justify-between gap-3.5 shadow-xs">
          <div class="flex items-start justify-between gap-3">
            <div class="space-y-1">
              <div class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#EAE1FA] text-[#5638A1] text-[11px] font-extrabold uppercase tracking-wider">Phần 2 • Cụm từ</div>
              <h3 class="text-lg font-black text-[#2F1F5C]">Cụm từ trọng tâm (${phraseCards.length} cụm)</h3>
              <p class="text-xs text-ink-600 leading-relaxed">
                Collocations, Phrasal Verbs &amp; Idioms đáng chú ý hay ra thi — kèm nhãn <strong>(adj + prep)</strong>, <strong>(v + prep)</strong>, <strong>(phr v)</strong>, <strong>(idiom)</strong>.
              </p>
            </div>
            <span class="px-2.5 py-1 rounded-xl bg-white border border-[#DDD0F4] text-xs font-black text-[#5638A1] tabular-nums shrink-0">${phraseLearnedCnt}/${phraseCards.length}</span>
          </div>
          <div class="space-y-2.5">
            <div class="h-2 rounded-full bg-white border border-[#E2D8F6] overflow-hidden">
              <div class="h-full bg-[#7356C2] rounded-full transition-all" style="width:${phrasePct}%"></div>
            </div>
            <div class="flex flex-wrap items-center justify-between gap-2">
              <button type="button" data-open-deck="unlearned" data-open-kind="phrase" class="hub-deck-btn px-4 py-2 rounded-xl bg-[#5B3EA6] hover:bg-[#49308A] text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-xs transition">
                <span>Học Cụm từ (${Math.max(0, phraseCards.length - phraseLearnedCnt)}) →</span>
              </button>
              <button type="button" data-browse-kind="phrase" class="fc-browse-kind-btn text-xs font-extrabold text-[#5638A1] hover:underline">
                Xem danh sách cụm →
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- 3. BOTTOM 4-COLUMN EQUAL WHITE BENTO CARDS (Exact Screenshot 3 cards + 5-Level Bar Chart!) -->
      <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5 items-stretch">
        <!-- Card A: Học theo chủ đề / Unit -->
        <div class="relative overflow-hidden rounded-[22px] bg-[#FFFDF8] border border-[#E5DEC9] p-5 flex flex-col justify-between gap-4 shadow-xs">
          <div class="space-y-1.5">
            <h3 class="text-base font-black text-[#2B3318]">Học theo Unit</h3>
            <p class="text-xs text-ink-600 leading-relaxed">
              10 chủ đề sát giáo trình Connectivity 2 — học thẳng cả Unit, tự động bỏ qua từ đã thuộc.
            </p>
          </div>
          <div class="space-y-2.5">
            <div class="inline-block px-2.5 py-1 rounded-xl bg-[#F4EFE1] text-[11px] font-extrabold text-[#435622]">
              Đầy đủ 10 Unit • ${totalCount} từ
            </div>
            <div>
              <button type="button" data-open-deck="unit_1" class="hub-deck-btn nyan-olive-btn px-4 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5">
                <span>Chọn Unit →</span>
              </button>
            </div>
          </div>
        </div>

        <!-- Card B: 5 Cấp độ SRS (Rising Bar Chart matching Screenshot 3's A1–C2 bars!) -->
        <div class="rounded-[22px] bg-[#FFFDF8] border border-[#E5DEC9] p-5 flex flex-col justify-between gap-4 shadow-xs">
          <div class="space-y-1.5">
            <h3 class="text-base font-black text-[#2B3318]">5 Cấp độ SRS</h3>
            <p class="text-xs text-ink-600 leading-relaxed">
              Phân bổ trí nhớ theo 5 hộp Leitner từ mới nhớ (C1) đến thuộc sâu dài hạn (C5 ★).
            </p>
          </div>
          <div class="space-y-3">
            <div class="grid grid-cols-5 gap-1.5 items-end h-[52px] pt-1">
              ${staircaseBoxes.map((b, i) => {
                const cnt = counts.levels[b.lv] || 0;
                const barColors = ["#90A96A", "#779B59", "#F5C45E", "#F1B24A", "#E99B35"];
                const barH = [12, 16, 22, 28, 34][i];
                return `
                  <div class="flex flex-col items-center gap-1">
                    <span class="text-[10px] font-black text-[#2B3318] tabular-nums leading-none">${cnt}</span>
                    <div class="w-full rounded-md" style="height:${barH}px;background:${barColors[i]}"></div>
                    <span class="text-[9.5px] font-extrabold text-ink-500">C${b.lv}</span>
                  </div>
                `;
              }).join("")}
            </div>
            <div>
              <button type="button" data-vsub="learned" class="fc-subview-btn nyan-olive-btn px-4 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5">
                <span>Xem kho đã học →</span>
              </button>
            </div>
          </div>
        </div>

        <!-- Card C: Từ chưa học -->
        <div class="rounded-[22px] bg-[#FFFDF8] border border-[#E5DEC9] p-5 flex flex-col justify-between gap-4 shadow-xs">
          <div class="space-y-1.5">
            <h3 class="text-base font-black text-[#2B3318]">Từ chưa học</h3>
            <p class="text-xs text-ink-600 leading-relaxed">
              Còn <strong>${unlearnedCards.length} từ</strong> chưa mở khóa. Trộn ngẫu nhiên để luyện phản xạ tự nhiên.
            </p>
          </div>
          <div>
            <button type="button" data-vsub="unlearned" class="fc-subview-btn nyan-olive-btn px-4 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5">
              <span>Xem ${unlearnedCards.length} từ →</span>
            </button>
          </div>
        </div>

        <!-- Card D: Từ hay quên & Tra cứu -->
        <div class="rounded-[22px] bg-[#FFFDF8] border border-[#E5DEC9] p-5 flex flex-col justify-between gap-4 shadow-xs">
          <div class="space-y-1.5">
            <h3 class="text-base font-black text-[#2B3318]">Từ hay quên</h3>
            <p class="text-xs text-ink-600 leading-relaxed">
              ${lapsesCards.length > 0 ? `Hiện có <strong>${lapsesCards.length} từ</strong> bạn từng gõ/chọn nhầm — luyện lại để vá lỗ hổng ngay.` : `Chưa có từ nào sai nhiều! Bạn có thể tra cứu nhanh toàn bộ ${totalCount} mục kèm IPA &amp; từ loại.`}
            </p>
          </div>
          <div>
            ${lapsesCards.length > 0 ? `
              <button type="button" data-open-deck="lapses" class="hub-deck-btn nyan-olive-btn px-4 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5">
                <span>Ôn ${lapsesCards.length} từ hay quên →</span>
              </button>
            ` : `
              <button type="button" data-vsub="dictionary" class="fc-subview-btn nyan-olive-btn px-4 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5">
                <span>Mở từ điển IPA →</span>
              </button>
            `}
          </div>
        </div>
      </div>
    </div>

    <!-- VISUAL 10-UNIT TRACKING TABLE, DECK CARDS & LEARNING HISTORY -->
    <div id="fcStatsTableAnchor" class="rounded-[24px] bg-white border border-cream-border p-5 sm:p-6 shadow-nyan-sm space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-cream-border">
        <div>
          <h2 class="text-lg sm:text-xl font-extrabold text-ink-900">Bảng thống kê &amp; Theo dõi từ vựng</h2>
          <p class="text-xs text-ink-500 mt-0.5">Chọn lọc riêng <strong>Từ vựng</strong> hoặc <strong>Cụm từ</strong> theo từng Unit • Lưu ngay từng mục sau khi hoàn thành.</p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <div class="inline-flex rounded-full bg-cream-bg p-1 border border-cream-border">
            ${[
              ["all", `Tất cả (${totalCount})`],
              ["word", `Từ vựng (${wordCards.length})`],
              ["phrase", `Cụm từ (${phraseCards.length})`]
            ].map(([val, lbl]) => `
              <button type="button" data-hub-kind="${val}" class="fc-hub-kind-btn px-3 py-1 rounded-full text-xs font-extrabold transition ${
                hubKindFilter === val ? "bg-honey-500 text-white shadow-xs" : "text-ink-600 hover:text-ink-900"
              }">${lbl}</button>
            `).join("")}
          </div>
          <div class="inline-flex rounded-full bg-cream-bg p-1 border border-cream-border">
            <button type="button" data-hub-tab="table" class="fc-hub-tab-btn px-3.5 py-1.5 rounded-full text-xs font-extrabold transition ${
              hubTab === "table" ? "bg-white text-ink-900 shadow-nyan-pill" : "text-ink-600 hover:text-ink-900"
            }">Bảng 10 Unit</button>
            <button type="button" data-hub-tab="cards" class="fc-hub-tab-btn px-3.5 py-1.5 rounded-full text-xs font-extrabold transition ${
              hubTab === "cards" ? "bg-white text-ink-900 shadow-nyan-pill" : "text-ink-600 hover:text-ink-900"
            }">Dạng thẻ</button>
            <button type="button" data-hub-tab="history" class="fc-hub-tab-btn px-3.5 py-1.5 rounded-full text-xs font-extrabold transition ${
              hubTab === "history" ? "bg-white text-ink-900 shadow-nyan-pill" : "text-ink-600 hover:text-ink-900"
            }">Lịch sử (${histList.length})</button>
          </div>
        </div>
      </div>

      ${hubTab === "table" ? `
        <div class="overflow-x-auto -mx-2 px-2">
          <table id="fcUnitStatsTable" class="w-full text-left border-collapse min-w-[620px]">
            <thead>
              <tr class="border-b border-cream-border text-[11px] font-extrabold uppercase tracking-wider text-ink-500">
                <th class="py-2.5 px-3">Unit &amp; Chủ đề</th>
                <th class="py-2.5 px-2 text-center">Đã học</th>
                <th class="py-2.5 px-2 text-center">Chưa học</th>
                <th class="py-2.5 px-2 text-center">Thuộc sâu (C4–5)</th>
                <th class="py-2.5 px-2 text-center">Cần ôn SRS</th>
                <th class="py-2.5 px-3 w-[160px]">Tiến độ</th>
                <th class="py-2.5 px-3 text-right">Hành động</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-cream-border/75 text-sm">
              ${unitRows.map(r => `
                <tr class="hover:bg-cream-bg/60 transition">
                  <td class="py-3 px-3">
                    <div class="flex items-center gap-2.5">
                      <span class="w-8 h-8 rounded-xl ${r.isUnitDone ? "bg-leaf-100 text-leaf-700" : "bg-honey-100 text-honey-700"} font-extrabold text-xs inline-flex items-center justify-center shrink-0 tabular-nums">U${r.m.unit}</span>
                      <div class="min-w-0">
                        <div class="font-extrabold text-ink-900 text-[13.5px] leading-snug">${escapeHtml(r.m.shortName)}</div>
                        <div class="text-[11px] text-ink-500">${r.unitWordTotal} từ vựng • ${r.unitPhraseTotal} cụm từ</div>
                      </div>
                    </div>
                  </td>
                  <td class="py-3 px-2 text-center font-extrabold text-leaf-600 tabular-nums">${r.uLearned}/${r.total}</td>
                  <td class="py-3 px-2 text-center font-extrabold ${r.uUnlearned > 0 ? "text-honey-700" : "text-ink-400"} tabular-nums">${r.uUnlearned}</td>
                  <td class="py-3 px-2 text-center font-bold text-[#2A5E8F] tabular-nums">${r.uMastered}</td>
                  <td class="py-3 px-2 text-center">
                    ${r.uDue > 0
                      ? `<span class="px-2 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-xs font-extrabold tabular-nums">${r.uDue}</span>`
                      : `<span class="text-xs font-semibold text-ink-400">0</span>`}
                  </td>
                  <td class="py-3 px-3">
                    <div class="flex items-center gap-2">
                      <div class="flex-1 h-2 rounded-full bg-cream-sand overflow-hidden">
                        <div class="h-full ${r.isUnitDone ? "bg-leaf-500" : r.uPct > 0 ? "bg-honey-500" : "bg-transparent"} rounded-full transition-all" style="width:${r.uPct}%"></div>
                      </div>
                      <span class="text-xs font-extrabold tabular-nums w-9 text-right ${r.isUnitDone ? "text-leaf-600" : "text-ink-600"}">${r.uPct}%</span>
                    </div>
                  </td>
                  <td class="py-3 px-3 text-right">
                    <button type="button" data-open-deck="unit_${r.m.unit}" data-open-kind="${hubKindFilter}" class="hub-deck-btn px-3.5 py-1.5 rounded-xl text-xs font-extrabold transition whitespace-nowrap ${
                      r.isUnitDone
                        ? "bg-leaf-50 hover:bg-leaf-600 text-leaf-700 hover:text-white border border-leaf-200"
                        : "bg-honey-500 hover:bg-honey-600 text-white shadow-xs"
                    }">
                      ${r.isUnitDone ? "✓ Xong • Xem lại" : `Học tiếp (${r.uUnlearned}) →`}
                    </button>
                  </td>
                </tr>
              `).join("")}
            </tbody>
            <tfoot>
              <tr class="border-t-2 border-cream-border bg-cream-bg/70 text-xs font-extrabold text-ink-800">
                <td class="py-3 px-3">TỔNG CỘNG (${hubKindFilter === "word" ? "TỪ VỰNG" : hubKindFilter === "phrase" ? "CỤM TỪ" : "10 UNIT"})</td>
                <td class="py-3 px-2 text-center text-leaf-700 tabular-nums">${scopedLearnedCnt}/${scopedAllCards.length}</td>
                <td class="py-3 px-2 text-center text-honey-700 tabular-nums">${scopedUnlearnedCnt}</td>
                <td class="py-3 px-2 text-center text-[#2A5E8F] tabular-nums">${scopedMasteredCnt}</td>
                <td class="py-3 px-2 text-center text-rose-700 tabular-nums">${scopedDueCnt}</td>
                <td class="py-3 px-3 tabular-nums">${scopedPct}% hoàn thành</td>
                <td class="py-3 px-3 text-right">
                  ${lapsesCards.length > 0 ? `<button type="button" data-open-deck="lapses" class="hub-deck-btn px-3 py-1 rounded-xl bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 transition">Từ hay quên (${lapsesCards.length})</button>` : ""}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      ` : hubTab === "history" ? `
        <div id="fcHistoryPanel" class="space-y-4">
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div class="p-3.5 rounded-2xl bg-leaf-50/75 border border-leaf-200">
              <div class="text-xs font-bold text-leaf-700">Hôm nay đã học mới</div>
              <div class="text-2xl font-extrabold text-ink-900 tabular-nums mt-0.5">+${todayLearnedCnt} từ</div>
            </div>
            <div class="p-3.5 rounded-2xl bg-honey-50/75 border border-honey-200">
              <div class="text-xs font-bold text-honey-700">Hôm nay đã ôn SRS</div>
              <div class="text-2xl font-extrabold text-ink-900 tabular-nums mt-0.5">${todayReviewedCnt} lượt</div>
            </div>
            <div class="p-3.5 rounded-2xl bg-cream-bg border border-cream-border">
              <div class="text-xs font-bold text-ink-600">Tổng đã lưu trong máy</div>
              <div class="text-2xl font-extrabold text-ink-900 tabular-nums mt-0.5">${learnedCards.length}/${totalCount} từ</div>
            </div>
          </div>

          ${histList.length === 0 ? `
            <div class="p-8 text-center rounded-2xl bg-cream-bg border border-dashed border-cream-border text-sm text-ink-500 font-semibold">
              Chưa có lịch sử học từ mới. Khi bạn hoàn thành 1 từ hoặc chấm SRS, hệ thống sẽ tự ghi nhận tại đây.
            </div>
          ` : `
            <div class="divide-y divide-cream-border/75 rounded-2xl border border-cream-border overflow-hidden max-h-[420px] overflow-y-auto custom-scroll">
              ${histList.slice(0, 60).map(h => {
                const badge = h.action === "learned"
                  ? { txt: `Đã học → Cấp ${h.level}`, cls: "bg-leaf-100 text-leaf-700" }
                  : h.action === "known"
                    ? { txt: `Đánh dấu Đã biết → Cấp ${h.level}`, cls: "bg-leaf-50 text-leaf-700 border border-leaf-200" }
                    : h.action === "unlearned"
                      ? { txt: "Chuyển lại Chưa học", cls: "bg-cream-sand text-ink-600" }
                      : { txt: `Ôn SRS → Cấp ${h.level}`, cls: "bg-honey-100 text-honey-700" };
                return `
                  <div class="px-4 py-2.5 bg-white hover:bg-cream-bg/50 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
                    <div class="flex items-center gap-2.5 min-w-0">
                      ${h.unit ? `<span class="px-2 py-0.5 rounded-lg bg-cream-bg border border-cream-border text-[11px] font-extrabold text-ink-600 shrink-0">U${h.unit}</span>` : ""}
                      <span class="font-extrabold text-ink-900">${escapeHtml(h.en)}</span>
                      <span class="text-ink-500 truncate">${escapeHtml(h.vi)}</span>
                    </div>
                    <div class="flex items-center gap-2 shrink-0">
                      <span class="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${badge.cls}">${badge.txt}</span>
                      <span class="text-[11px] font-semibold text-ink-400 tabular-nums">${formatHistTime(h.at)}</span>
                    </div>
                  </div>
                `;
              }).join("")}
            </div>
          `}
        </div>
      ` : `
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          ${unitRows.map(r => `
            <button type="button" data-open-deck="unit_${r.m.unit}" data-open-kind="${hubKindFilter}" class="hub-deck-btn text-left rounded-3xl ${r.isUnitDone ? "bg-leaf-50/55 border-leaf-500/50" : "bg-[#FCFBF7] border-[#E5DAC2]"} hover:bg-white border hover:border-honey-400 p-4 sm:p-5 shadow-sm hover:-translate-y-0.5 transition flex flex-col justify-between gap-3">
              <div class="flex items-start justify-between gap-2 w-full">
                <div class="min-w-0">
                  <div class="font-extrabold text-base text-ink-900 leading-snug">${r.m.shortName}</div>
                  <div class="text-[11px] font-semibold ${r.isUnitDone ? "text-leaf-600 font-extrabold" : "text-ink-400"} mt-0.5">
                    ${r.isUnitDone ? `✓ Đã hoàn thành (${r.total}/${r.total})` : `${r.uLearned} đã học • ${r.uUnlearned} chưa học`}
                  </div>
                </div>
                <div class="shrink-0">${r.m.icon}</div>
              </div>
              <div class="space-y-2 w-full">
                <div class="flex items-center justify-between gap-2 text-xs">
                  <div class="flex items-center gap-1.5">
                    ${r.isUnitDone
                      ? `<span class="px-2 py-0.5 rounded-full bg-leaf-500 text-white font-extrabold">✓ Đã hoàn thành</span>`
                      : `<span class="px-2 py-0.5 rounded-full bg-cream-bg border border-cream-border font-extrabold text-ink-700">${r.m.tag}</span><span class="font-bold ${r.uPct >= 80 ? "text-leaf-600" : "text-ink-500"}">${r.uPct}%</span>`}
                  </div>
                  <span class="font-extrabold text-sm text-ink-900">${r.total} từ</span>
                </div>
                <div class="h-2 rounded-full bg-[#ECE3CE] overflow-hidden">
                  <div class="h-full ${r.isUnitDone || r.uPct >= 80 ? "bg-leaf-500" : "bg-[#9E7D3D]"} rounded-full transition-all" style="width:${r.uPct > 0 ? Math.max(6, r.uPct) : 0}%"></div>
                </div>
              </div>
            </button>
          `).join("")}

          <button type="button" data-open-deck="all" class="hub-deck-btn text-left rounded-3xl bg-[#FCFBF7] hover:bg-white border border-[#E5DAC2] hover:border-honey-400 p-4 sm:p-5 shadow-sm hover:-translate-y-0.5 transition flex flex-col justify-between gap-3">
            <div class="flex items-start justify-between gap-2 w-full">
              <div class="min-w-0">
                <div class="font-extrabold text-base text-ink-900 leading-snug">Tổng hợp 10 Unit</div>
                <div class="text-[11px] font-semibold text-ink-400 mt-0.5">Học ngẫu nhiên tất cả từ chưa học</div>
              </div>
              <svg viewBox="0 0 48 48" class="w-11 h-11 shrink-0"><circle cx="24" cy="24" r="14" fill="#A9D6B9"/><path d="M16 20 C20 14, 29 14, 32 20 C34 25, 28 32, 22 33 C17 31, 14 25, 16 20 Z" fill="#5D934A"/><circle cx="33" cy="14" r="4" fill="#F5A63B"/></svg>
            </div>
            <div class="space-y-2 w-full">
              <div class="flex items-center justify-between gap-2 text-xs">
                <div class="flex items-center gap-1.5">
                  <span class="px-2 py-0.5 rounded-full bg-cream-bg border border-cream-border font-extrabold text-ink-700">U1–U10</span>
                  <span class="font-bold text-ink-500">${learnedPct}%</span>
                </div>
                <span class="font-extrabold text-sm text-ink-900">${totalCount} từ</span>
              </div>
              <div class="h-2 rounded-full bg-[#ECE3CE] overflow-hidden">
                <div class="h-full bg-[#9E7D3D] rounded-full transition-all" style="width:${learnedPct > 0 ? Math.max(6, learnedPct) : 0}%"></div>
              </div>
            </div>
          </button>

          <button type="button" data-open-deck="lapses" class="hub-deck-btn text-left rounded-3xl bg-[#FCFBF7] hover:bg-white border border-[#E5DAC2] hover:border-rose-400 p-4 sm:p-5 shadow-sm hover:-translate-y-0.5 transition flex flex-col justify-between gap-3">
            <div class="flex items-start justify-between gap-2 w-full">
              <div class="min-w-0">
                <div class="font-extrabold text-base text-ink-900 leading-snug">Từ hay quên</div>
                <div class="text-[11px] font-semibold text-ink-400 mt-0.5">Tự lọc các từ từng trả lời sai</div>
              </div>
              <svg viewBox="0 0 48 48" class="w-11 h-11 shrink-0"><circle cx="24" cy="25" r="13" fill="#FAD4D4"/><path d="M24 16 V26" stroke="#D94B4B" stroke-width="3.5" stroke-linecap="round"/><circle cx="24" cy="31.5" r="2.2" fill="#D94B4B"/></svg>
            </div>
            <div class="space-y-2 w-full">
              <div class="flex items-center justify-between gap-2 text-xs">
                <span class="px-2 py-0.5 rounded-full bg-rose-50 border border-rose-200 font-extrabold text-rose-700">Cần ôn</span>
                <span class="font-extrabold text-sm text-ink-900">${lapsesCards.length} từ</span>
              </div>
              <div class="h-2 rounded-full bg-[#ECE3CE] overflow-hidden">
                <div class="h-full bg-rose-400 rounded-full transition-all" style="width:${lapsesCards.length ? Math.min(100, lapsesCards.length * 10) : 0}%"></div>
              </div>
            </div>
          </button>
        </div>
      `}
    </div>
  `;
}

function renderVocabBucketList(mode, cards) {
  const isLearned = mode === "learned";
  const now = Date.now();
  const reviewedTodaySet = getTodaySrsReviewedSet();
  const q = (uiState.fcState.bucketQuery || "").trim().toLowerCase();
  const uFilter = uiState.fcState.bucketUnit || "all";
  const stFilter = uiState.fcState.bucketStatusFilter || "all";
  const kFilter = uiState.fcState.bucketKindFilter || "all";

  const unitScoped = cards.filter(c => uFilter === "all" || String(c.unit) === uFilter);
  const wordKindCnt = unitScoped.filter(c => getCardKind(c) === "word").length;
  const phraseKindCnt = unitScoped.filter(c => getCardKind(c) === "phrase").length;
  const kindScoped = kFilter === "all" ? unitScoped : unitScoped.filter(c => getCardKind(c) === kFilter);
  const dueCount = kindScoped.filter(c => { const s = getCardSrs(c.id); return s.lastReviewed && s.due_at <= now; }).length;
  const newCount = kindScoped.filter(c => !isCardLearned(c.id)).length;
  const customCount = kindScoped.filter(c => String(c.id).startsWith("custom_")).length;

  const filtered = kindScoped.filter(c => {
    if (stFilter === "due") {
      const s = getCardSrs(c.id);
      if (!s.lastReviewed || s.due_at > now) return false;
    } else if (stFilter === "new") {
      if (isCardLearned(c.id)) return false;
    } else if (stFilter === "custom") {
      if (!String(c.id).startsWith("custom_")) return false;
    }
    if (!q) return true;
    return c.en.toLowerCase().includes(q) || c.vi.toLowerCase().includes(q) || (c.ipa || "").toLowerCase().includes(q) || (c.cat || "").toLowerCase().includes(q) || (c.pos || "").toLowerCase().includes(q);
  }).sort((a, b) => {
    const aCust = String(a.id).startsWith("custom_") ? 0 : 1;
    const bCust = String(b.id).startsWith("custom_") ? 0 : 1;
    return aCust - bCust;
  });

  const pills = [
    { id: "all", label: "Tất cả", cnt: kindScoped.length, dot: "" },
    ...(isLearned ? [{ id: "due", label: "Đến hạn", cnt: dueCount, dot: "bg-rose-500" }] : [{ id: "new", label: "New", cnt: newCount, dot: "bg-leaf-500" }]),
    ...(customCount > 0 ? [{ id: "custom", label: "Tự tạo", cnt: customCount, dot: "bg-[#6D56AD]" }] : [])
  ];

  const kindPills = [
    { id: "all", label: `Tất cả (${unitScoped.length})` },
    { id: "word", label: `Từ vựng (${wordKindCnt})` },
    { id: "phrase", label: `Cụm từ (${phraseKindCnt})` }
  ];

  return `
    <!-- SCREENSHOT 2 STYLE: CLEAN UNIFIED WORD LIST + QUICK-ADD BAR + 5-SEGMENT SRS -->
    <div class="space-y-4 mt-2">
      <!-- Top Bar: Title + Filter Pills + Primary Actions -->
      <div class="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div class="space-y-2">
          <h2 class="text-xl sm:text-2xl font-extrabold text-ink-900">
            ${isLearned ? "Từ trong bộ — Đã học" : "Từ trong bộ — Chưa học"}
          </h2>
          <div class="flex flex-wrap items-center gap-2">
            <div class="inline-flex rounded-full bg-cream-bg p-0.5 border border-[#E5DAC2]">
              ${kindPills.map(kp => `
                <button type="button" data-bkind="${kp.id}" class="fc-bucket-kind-pill px-3 py-1 rounded-full text-xs font-extrabold transition ${
                  kFilter === kp.id ? "bg-ink-900 text-white shadow-xs" : "text-ink-600 hover:text-ink-900"
                }">${kp.label}</button>
              `).join("")}
            </div>
            ${pills.map(p => {
              const active = stFilter === p.id;
              return `
                <button type="button" data-bstatus="${p.id}" class="fc-bucket-status-pill px-3.5 py-1.5 rounded-full text-xs font-extrabold border transition inline-flex items-center gap-1.5 ${
                  active
                    ? "bg-honey-500 text-white border-honey-500 shadow-xs"
                    : "bg-white text-ink-700 border-[#E5DAC2] hover:bg-honey-50"
                }">
                  ${p.dot && !active ? `<span class="w-2 h-2 rounded-full ${p.dot}"></span>` : ""}
                  <span>${p.label}</span>
                  <span class="${active ? "opacity-90" : "text-ink-400"}">${p.cnt}</span>
                </button>
              `;
            }).join("")}
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <select id="fcBucketUnitSelect" class="rounded-full bg-white border border-[#E5DAC2] px-3.5 py-2 text-xs sm:text-sm font-bold text-ink-900 shadow-xs">
            <option value="all" ${uFilter === "all" ? "selected" : ""}>Tất cả Unit (${cards.length})</option>
            ${UNIT_DECK_META.map(u => {
              const cnt = cards.filter(x => x.unit === u.unit).length;
              return `<option value="${u.unit}" ${uFilter === String(u.unit) ? "selected" : ""}>Unit ${u.unit}: ${u.shortName} (${cnt})</option>`;
            }).join("")}
          </select>
          ${filtered.length > 0 ? `
            <button id="fcStartBucketStudyBtn" type="button" class="px-4 py-2 rounded-full bg-white hover:bg-honey-50 border border-[#C8B282] text-ink-900 text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 shadow-xs transition">
              <svg class="w-3.5 h-3.5 text-honey-600" aria-hidden="true"><use href="#i-play"/></svg>
              <span>${isLearned ? "Ôn SRS ngay" : "Học ngay"}</span>
            </button>
          ` : ""}
          <button id="openAddCustomVocabBtn" type="button" class="px-4 py-2 rounded-full bg-ink-900 hover:bg-honey-600 text-white text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 shadow-xs transition">
            <span>+ Thêm từ</span>
          </button>
        </div>
      </div>

      <!-- Unified Rounded Word List Card -->
      <div class="rounded-[24px] bg-white border border-[#E5DAC2] shadow-nyan-sm overflow-hidden">
        <!-- Inline Quick-Add + Search Header Bar (Screenshot 2 signature bar!) -->
        <div class="px-4 sm:px-5 py-3 bg-[#FFFDF9] border-b border-[#EFE7D5] flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div class="flex items-center gap-2.5 flex-1 min-w-0">
            <span class="text-ink-400 text-lg font-bold leading-none select-none">+</span>
            <input id="fcQuickAddInput" type="text"
              placeholder="Thêm nhanh một từ tiếng Anh (hoặc gõ: word = nghĩa tiếng Việt)..."
              class="w-full bg-transparent text-sm font-semibold text-ink-900 placeholder:text-ink-400 focus:outline-none" />
            <span class="hidden sm:inline-flex px-2 py-0.5 rounded-md border border-[#E2D8C3] bg-white text-[11px] font-bold text-ink-400 shrink-0">Enter</span>
          </div>
          <div class="relative sm:w-56 shrink-0">
            <svg class="w-3.5 h-3.5 text-ink-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true"><use href="#i-search"/></svg>
            <input id="fcBucketSearchInput" type="text" value="${escapeHtml(uiState.fcState.bucketQuery || "")}" placeholder="Lọc nhanh..."
              class="w-full pl-8 pr-3 py-1.5 rounded-full bg-[#FAF6EC] border border-[#E5DAC2] text-xs font-semibold text-ink-900 focus:outline-none focus:border-honey-500" />
          </div>
        </div>

        ${filtered.length === 0 ? `
          <div class="p-10 text-center space-y-2 bg-[#FCFBF7]">
            <div class="text-base sm:text-lg font-extrabold text-ink-900">${isLearned ? "Chưa có từ nào trong mục này!" : "Xuất sắc! Bạn đã học xong toàn bộ từ ở bộ lọc này!"}</div>
            <p class="text-xs sm:text-sm text-ink-500">Bạn có thể thêm nhanh từ mới ở ô phía trên hoặc đổi bộ lọc Unit.</p>
          </div>
        ` : `
          <div class="divide-y divide-[#F0E8D7] max-h-[65vh] overflow-y-auto custom-scroll">
            ${filtered.map(w => {
              const s = getCardSrs(w.id);
              const isDue = s.lastReviewed && s.due_at <= now;
              const isReviewedToday = reviewedTodaySet.has(w.id);
              const isCustom = String(w.id).startsWith("custom_");
              const isExpanded = uiState.fcState.expandedBucketId === w.id;
              const primaryEx = getAcceptedSentences(w.ex)[0];
              const exVi = getSimpleExVi(w);

              const statusDot = !s.lastReviewed
                ? `<span class="w-2 h-2 rounded-full bg-leaf-500 inline-block"></span><span class="font-extrabold text-ink-800">New</span>`
                : isDue
                  ? `<span class="w-2 h-2 rounded-full bg-rose-500 inline-block"></span><span class="font-extrabold text-rose-700">Đến hạn</span>`
                  : `<span class="w-2 h-2 rounded-full bg-[#B99A63] inline-block"></span><span class="font-extrabold text-ink-800">Cấp ${s.level}/5</span>${isReviewedToday ? `<span class="ml-1 px-1.5 py-0.5 rounded-full bg-leaf-100 text-leaf-700 text-[10px] font-extrabold">✓ Đã ôn hôm nay</span>` : ""}`;
              const statusSub = !s.lastReviewed
                ? "Chưa ôn lần nào"
                : isDue
                  ? `Cấp ${s.level}/5 • Cần ôn hôm nay`
                  : `Giãn cách ${s.interval_days >= 1 ? `${Math.round(s.interval_days)} ngày` : "12 giờ"}`;

              return `
                <div class="cv-auto-card px-4 sm:px-5 py-4 hover:bg-[#FCF9F1] transition">
                  <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <!-- Left: Circular Audio Button + Word Info -->
                    <div class="flex items-start gap-3.5 min-w-0 flex-1">
                      <button type="button" data-ipa-speak="${w.en.replace(/"/g, "")}"
                        class="ipa-speak-btn w-10 h-10 rounded-full bg-white hover:bg-honey-50 border border-[#E5DAC2] text-ink-700 hover:text-honey-600 inline-flex items-center justify-center shrink-0 mt-0.5 shadow-xs transition"
                        title="Nghe phát âm chuẩn (${w.ipa})">
                        <svg class="w-4 h-4" aria-hidden="true"><use href="#i-volume-2"/></svg>
                      </button>

                      <div class="min-w-0 space-y-1 flex-1">
                        <div class="flex flex-wrap items-center gap-2">
                          <span class="font-extrabold text-base sm:text-lg text-ink-900 leading-none">${formatEnWithPosHtml(w, "text-xs sm:text-sm font-bold text-honey-700 ml-1")}</span>
                          ${renderKindBadge(w)}
                          <span class="px-2 py-0.5 rounded-md bg-[#FBF2DC] text-[#8A6721] text-[10.5px] font-extrabold uppercase tracking-wide">${escapeHtml(w.cat)}</span>
                          <span class="text-[11px] font-extrabold uppercase tracking-wider ${isCustom ? "text-[#6D56AD]" : "text-[#2A7B6F]"}">${isCustom ? "TỰ TẠO" : `UNIT ${w.unit}`}</span>
                          <span class="font-mono text-xs text-ink-400 font-semibold">${w.ipa}</span>
                        </div>
                        <div class="text-sm font-bold text-ink-800">${escapeHtml(w.vi)}</div>
                        <div class="text-xs sm:text-[13px] text-ink-500 italic leading-relaxed">${highlightWordWarmBadge(primaryEx, w.en)}</div>
                      </div>
                    </div>

                    <!-- Right: 5-Segment SRS Bar + Compact Circular Actions -->
                    <div class="flex items-center justify-between sm:justify-end gap-4 pl-13 sm:pl-0 shrink-0">
                      <div class="space-y-1 text-left sm:text-right">
                        <div class="text-xs flex items-center sm:justify-end gap-1.5">${statusDot}</div>
                        ${buildMiniSrsSegmentsHtml(s, isDue)}
                        <div class="text-[11px] font-semibold text-ink-400">${statusSub}</div>
                      </div>

                      <div class="flex items-center gap-1.5">
                        <button type="button" data-toggle-learned="${w.id}" data-target-learned="${isLearned ? "0" : "1"}"
                          title="${isLearned ? "Chuyển về Chưa học" : "Đánh dấu Đã học"}"
                          class="toggle-learned-btn w-8 h-8 rounded-full border border-[#E5DAC2] bg-white hover:bg-honey-50 text-ink-600 hover:text-ink-900 inline-flex items-center justify-center text-xs font-extrabold transition">
                          ${isLearned ? "↺" : "✓"}
                        </button>
                        ${isCustom ? `
                          <button type="button" data-del-custom="${w.id}" title="Xóa từ tự tạo"
                            class="fc-delete-custom-btn w-8 h-8 rounded-full border border-[#E5DAC2] bg-white hover:bg-rose-50 hover:border-rose-300 text-ink-500 hover:text-rose-600 inline-flex items-center justify-center transition">
                            <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-trash-2"/></svg>
                          </button>
                        ` : ""}
                        <button type="button" data-expand-word="${w.id}" title="Mở rộng phát âm UK/0.7x & dịch câu"
                          class="fc-row-expand-btn w-8 h-8 rounded-full hover:bg-cream-sand text-ink-500 inline-flex items-center justify-center transition ${isExpanded ? "rotate-180 bg-cream-sand" : ""}">
                          <svg class="w-4 h-4" aria-hidden="true"><use href="#i-chevron-down"/></svg>
                        </button>
                      </div>
                    </div>
                  </div>

                  ${isExpanded ? `
                    <div class="mt-3 ml-0 sm:ml-13 p-3.5 rounded-2xl bg-[#FAF6EC] border border-[#E8DEC7] flex flex-wrap items-center justify-between gap-3 animate-fade-slide">
                      <div class="text-xs sm:text-sm text-ink-700 font-medium">
                        <strong class="text-ink-900">Dịch câu ví dụ:</strong> ${escapeHtml(exVi)}
                      </div>
                      <div class="flex items-center gap-1.5 shrink-0">
                        <button type="button" data-ipa-speak="${w.en.replace(/"/g, "")}" data-lang="en-US" class="ipa-speak-btn px-2.5 py-1 rounded-full bg-white border border-cream-border text-[11px] font-extrabold text-ink-800 hover:bg-honey-50">US</button>
                        <button type="button" data-ipa-speak="${w.en.replace(/"/g, "")}" data-lang="en-GB" class="ipa-speak-btn px-2.5 py-1 rounded-full bg-white border border-cream-border text-[11px] font-extrabold text-ink-800 hover:bg-honey-50">UK</button>
                        <button type="button" data-ipa-speak="${w.en.replace(/"/g, "")}" data-rate="0.65" class="ipa-speak-btn px-2.5 py-1 rounded-full bg-leaf-50 border border-leaf-500/30 text-[11px] font-extrabold text-leaf-600">0.7x</button>
                        <button type="button" data-ipa-speak="${primaryEx.replace(/"/g, "")}" class="ipa-speak-btn px-2.5 py-1 rounded-full bg-honey-50 border border-honey-200 text-[11px] font-extrabold text-honey-700">Nghe cả câu</button>
                      </div>
                    </div>
                  ` : ""}
                </div>
              `;
            }).join("")}
          </div>
        `}
      </div>
    </div>
  `;
}

function renderSrsReviewView(el) {
  const sess = uiState.fcState.srsSession;
  const allCards = getAllVocabCards();
  const counts = getSrsCounts();

  if (!sess || sess.done || !sess.queue.length) {
    const dur = sess ? formatElapsed(Math.max(1, Math.round((Date.now() - sess.startedAt) / 1000))) : "00:00";
    const totalDone = sess ? sess.reviewedIds.length : 0;
    const learnedCount = allCards.filter(c => isCardLearned(c.id)).length;
    const reviewedTodayCount = getTodaySrsReviewedSet().size;
    const titleTxt = totalDone > 0
      ? `Tuyệt vời! Bạn đã hoàn thành phiên ôn ${totalDone} từ SRS!`
      : learnedCount > 0
        ? `✓ Bạn đã hoàn thành toàn bộ lượt ôn SRS hôm nay (${reviewedTodayCount || learnedCount} từ)!`
        : "Chưa có từ nào trong kho Ôn SRS!";
    const descTxt = totalDone > 0
      ? `✓ Đã lưu toàn bộ tiến độ vào kho Đã học (${learnedCount} từ) & Hộp SRS 5 Cấp — lịch ôn tiếp tự động giãn cách về 04:00 sáng (rải đều ±1 ngày). Thời gian phiên: ${dur}.`
      : learnedCount > 0
        ? `Toàn bộ ${learnedCount} từ đã học đã được lưu an toàn trong kho Đã học & Hộp SRS 5 Cấp và sẽ tự động nhắc lại lúc 04:00 sáng khi đến hạn. Nếu muốn luyện thêm ngay bây giờ, bấm nút Ôn sớm bên dưới.`
        : "Hãy học trước ít nhất 1 đợt từ vựng ở bất kỳ Unit nào để kích hoạt hộp SRS 5 Cấp độ.";
    el.innerHTML = `
      <div class="max-w-3xl mx-auto rounded-[28px] border-2 border-[#DFD2B5] bg-white shadow-nyan overflow-hidden animate-fade-slide">
        <div class="px-5 sm:px-7 py-4 bg-gradient-to-r from-[#EFEAF9] via-[#EFE7DC] to-[#F7F1E3] border-b border-[#E5DAC2] flex items-center justify-between gap-2">
          <button id="srsBackHubBtn" type="button" class="px-3.5 py-1.5 rounded-full bg-white hover:bg-honey-50 border border-[#D8CCB0] text-xs sm:text-sm font-extrabold text-ink-900 inline-flex items-center gap-1.5">
            <svg class="w-4 h-4" aria-hidden="true"><use href="#i-arrow-left"/></svg> Kho từ vựng
          </button>
          <span class="px-3 py-1 rounded-full bg-leaf-100 text-leaf-600 text-xs font-extrabold">Ôn tập SRS 5 Cấp độ</span>
        </div>
        <div class="p-8 sm:p-12 text-center bg-[#FFFDF9] space-y-6">
          <div class="flex justify-center">
            ${renderNyanIllustration(totalDone > 0 ? "celebrate" : "teaRest", { framed: true, className: "w-36 h-36 object-contain" })}
          </div>
          <div class="space-y-2 max-w-lg mx-auto">
            <div class="font-hand text-base text-[#C2592B]">${totalDone > 0 ? "Mèo Nyan vỗ tay cổ vũ bạn!" : "Nghỉ ngơi làm ngụm trà matcha nhé ~"}</div>
            <h2 id="srsDoneHeadline" class="font-display text-2xl sm:text-3xl font-extrabold text-ink-900">${titleTxt}</h2>
            <p class="text-sm sm:text-base text-ink-600">${descTxt}</p>
          </div>
          ${totalDone > 0 ? `
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 max-w-xl mx-auto text-xs font-extrabold">
              <div class="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700">Quên rồi: ${sess.ratingsCount[0] || 0}</div>
              <div class="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800">Mơ hồ: ${sess.ratingsCount[1] || 0}</div>
              <div class="p-3 rounded-2xl bg-leaf-50 border border-leaf-500/30 text-leaf-600">Đã nhớ: ${sess.ratingsCount[2] || 0}</div>
              <div class="p-3 rounded-2xl bg-[#EBF4FC] border border-[#C5D9EA] text-[#2A5E8F]">Quá dễ: ${sess.ratingsCount[3] || 0}</div>
            </div>
          ` : ""}
          <div class="flex flex-wrap justify-center gap-3 pt-2">
            ${counts.due > 0
              ? `<button id="srsStartAnotherBtn" type="button" class="tactile-btn-honey px-6 py-3 rounded-2xl font-extrabold text-sm sm:text-base">Ôn tiếp phiên mới (${Math.min(SRS_SESSION_MAX, counts.due)} từ) →</button>`
              : learnedCount > 0
                ? `<button id="srsEarlyReviewBtn" type="button" class="tactile-btn-honey px-6 py-3 rounded-2xl font-extrabold text-sm sm:text-base">Ôn sớm thêm (${Math.min(SRS_SESSION_MAX, learnedCount)} từ) →</button>`
                : `<button id="srsJumpUnit1Btn" type="button" class="tactile-btn-honey px-6 py-3 rounded-2xl font-extrabold text-sm sm:text-base">Bắt đầu học Unit 1 →</button>`}
            ${learnedCount > 0 ? `<button id="srsViewLearnedBtn" type="button" class="tactile-btn px-5 py-3 rounded-2xl font-extrabold text-sm sm:text-base text-leaf-700">Xem kho Đã học (${learnedCount})</button>` : ""}
            <button id="srsDoneBackHubBtn" type="button" class="tactile-btn px-6 py-3 rounded-2xl font-extrabold text-sm sm:text-base text-ink-900">Về Kho bộ từ vựng</button>
          </div>
        </div>
      </div>
    `;
    document.getElementById("srsBackHubBtn")?.addEventListener("click", () => { uiState.fcState.subView = "hub"; renderFlashcards(); });
    document.getElementById("srsDoneBackHubBtn")?.addEventListener("click", () => { uiState.fcState.subView = "hub"; renderFlashcards(); });
    document.getElementById("srsViewLearnedBtn")?.addEventListener("click", () => { uiState.fcState.subView = "learned"; renderFlashcards(); });
    document.getElementById("srsStartAnotherBtn")?.addEventListener("click", () => openSrsReviewSession(false));
    document.getElementById("srsEarlyReviewBtn")?.addEventListener("click", () => openSrsReviewSession(true));
    document.getElementById("srsJumpUnit1Btn")?.addEventListener("click", () => openDeckToStudy("unit_1", "all"));
    return;
  }

  const card = allCards.find(c => c.id === sess.queue[0]);
  if (!card) { sess.queue.shift(); renderFlashcards(); return; }
  const srs = getCardSrs(card.id);
  const previews = previewSrsLabels(srs);
  const primaryEx = getAcceptedSentences(card.ex)[0];
  const exVi = getSimpleExVi(card);
  const doneCnt = sess.reviewedIds.length;
  const pct = sess.totalInitial ? Math.min(100, Math.round((doneCnt / sess.totalInitial) * 100)) : 0;
  const cardMode = getCurrentSrsCardMode(sess);
  const bothMode = isSrsBothMode(sess);
  const activePrefRaw = uiState.fcState.srsReviewMode || "both";
  const activePref = activePrefRaw === "mixed" ? "both" : activePrefRaw;
  const isRevealed = cardMode === "typing" ? sess.typingResult !== null : !!sess.flipped;
  // In "both" mode, Step 1 (flashcard flipped) advances to Step 2 (typing); ratings appear after Step 2!
  const showRatingDock = bothMode ? (cardMode === "typing" && sess.typingResult !== null) : isRevealed;
  const suggestedQ = cardMode === "typing"
    ? (sess.typingResult === "correct" ? 2 : sess.typingResult === "wrong" ? 0 : null)
    : null;
  const maskedHintText = card.en.trim().split(/\s+/).map(w => w.length <= 1 ? w : w[0] + "_".repeat(Math.max(1, w.length - 1))).join("  ");

  const btnMeta = [
    { q: 0, title: "Quên rồi", key: "1", cls: "bg-rose-50 hover:bg-rose-100 border-rose-300 text-rose-800" },
    { q: 1, title: "Mơ hồ", key: "2", cls: "bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-900" },
    { q: 2, title: "Đã nhớ", key: "3", cls: "bg-leaf-50 hover:bg-leaf-100 border-leaf-500/50 text-leaf-700" },
    { q: 3, title: "Quá dễ", key: "4", cls: "bg-[#EBF4FC] hover:bg-[#DDEEFB] border-[#9EC5E5] text-[#1F5382]" }
  ];

  const modeTabs = [
    { id: "both", label: "Thẻ + Gõ (2 bước)" },
    { id: "flashcard", label: "Chỉ Lật thẻ" },
    { id: "typing", label: "Chỉ Gõ từ" }
  ];

  el.innerHTML = `
    <div class="max-w-3xl mx-auto rounded-[28px] nyan-tangocho-shell overflow-hidden animate-fade-slide">
      <div class="nyan-tangocho-rings pt-2.5 pb-1 bg-[#FAF5E9]" aria-hidden="true">
        <span class="nyan-tangocho-ring"></span><span class="nyan-tangocho-ring"></span><span class="nyan-tangocho-ring"></span><span class="nyan-tangocho-ring"></span><span class="nyan-tangocho-ring"></span>
      </div>
      <!-- Top Bar -->
      <div class="px-4 sm:px-6 py-3.5 bg-cream-bg border-b border-cream-border flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-2">
          <button id="srsBackHubBtn" type="button" class="px-3.5 py-1.5 rounded-full bg-white hover:bg-honey-50 border border-cream-border text-xs sm:text-sm font-extrabold text-ink-900 inline-flex items-center gap-1.5">
            <svg class="w-4 h-4" aria-hidden="true"><use href="#i-arrow-left"/></svg> Kho từ vựng
          </button>
          <span class="px-3 py-1 rounded-full bg-ink-900 text-white text-xs font-extrabold tabular-nums">Ôn SRS • ${doneCnt}/${sess.totalInitial}</span>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <div class="inline-flex rounded-full bg-white p-0.5 border border-cream-border shadow-xs" role="group" aria-label="Chế độ ôn tập SRS">
            ${modeTabs.map(t => `
              <button type="button" data-srs-mode="${t.id}" class="srs-mode-btn min-h-[34px] px-3 py-1 rounded-full text-[11px] sm:text-xs font-extrabold transition whitespace-nowrap ${
                activePref === t.id ? "bg-honey-500 text-white shadow-xs" : "text-ink-600 hover:text-ink-900"
              }">${t.label}</button>
            `).join("")}
          </div>
          <span class="px-2.5 py-1 rounded-full bg-white border border-cream-border text-honey-700 text-xs font-extrabold">Cấp ${srs.level}/5</span>
          ${sess.shortTermRequeue.length ? `<span class="px-2.5 py-1 rounded-full bg-rose-100 text-rose-700 text-xs font-extrabold">Nhắc 10p: ${sess.shortTermRequeue.length}</span>` : ""}
        </div>
      </div>

      <!-- Progress Bar -->
      <div class="h-1.5 bg-cream-sand">
        <div class="h-full bg-leaf-500 transition-all duration-300" style="width:${pct}%"></div>
      </div>

      <!-- 2-Step Indicator Strip when in Both Mode (Every word = Flashcard -> Typing) -->
      ${bothMode ? `
        <div class="px-5 sm:px-8 py-2.5 bg-cream-bg/55 border-b border-cream-border flex flex-wrap items-center justify-between gap-2 text-xs">
          <div class="flex items-center gap-2 font-extrabold">
            <span id="srsStep1Pill" class="px-2.5 py-1 rounded-full inline-flex items-center gap-1 ${
              cardMode === "flashcard" ? "bg-honey-500 text-white" : "bg-leaf-100 text-leaf-700"
            }">${cardMode === "typing" ? "✓ " : ""}Bước 1/2: Lật thẻ</span>
            <span class="text-ink-300">→</span>
            <span id="srsStep2Pill" class="px-2.5 py-1 rounded-full inline-flex items-center gap-1 ${
              cardMode === "typing" ? "bg-honey-600 text-white" : "bg-white border border-cream-border text-ink-500"
            }">Bước 2/2: Gõ lại từ</span>
          </div>
          <span class="text-[11px] font-semibold text-ink-500 hidden sm:inline">Hoàn thành cả 2 bước rồi chấm độ nhớ</span>
        </div>
      ` : ""}

      <!-- Card Stage -->
      <div class="p-5 sm:p-8 bg-white space-y-5 min-h-[320px] flex flex-col justify-between">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-1.5">
            <span class="px-3 py-0.5 rounded-full bg-cream-sand text-ink-700 text-xs font-extrabold">Unit ${card.unit}</span>
            ${renderKindBadge(card)}
            <span class="px-3 py-0.5 rounded-full bg-[#E5EBFA] text-[#45569B] text-xs font-bold">${escapeHtml(card.cat)}</span>
            <span id="srsCardModeBadge" class="px-3 py-0.5 rounded-full text-xs font-extrabold ${
              cardMode === "typing" ? "bg-honey-100 text-honey-800 border border-honey-200" : "bg-honey-50 text-honey-700 border border-honey-200/70"
            }">${cardMode === "typing" ? "Gõ từ • VI → EN" : "Lật thẻ • EN → VI"}</span>
          </div>
          <span class="text-xs font-bold text-ink-500">Độ nhớ: ${srs.level >= 4 ? "Thuộc sâu" : srs.level >= 2 ? "Đang quen" : "Cần ôn kỹ"}${srs.wrong_count > 0 ? ` • Sai ${srs.wrong_count}` : ""}</span>
        </div>

        ${cardMode === "typing" ? `
          <div class="space-y-4">
            <div class="space-y-1.5">
              <div class="flex flex-wrap items-center gap-2">
                <span class="text-xs font-extrabold uppercase tracking-wider text-honey-700">Nhìn nghĩa tiếng Việt &amp; gõ lại tiếng Anh</span>
                ${renderPosBadge(card, "Từ loại: ")}
              </div>
              <h2 id="srsTypingPromptVi" class="text-2xl sm:text-4xl font-extrabold text-ink-900 leading-tight">${escapeHtml(card.vi)}</h2>
            </div>

            <div class="p-4 rounded-2xl bg-[#FAF6EC] border border-[#E6DAC0] space-y-1.5">
              <p class="text-sm sm:text-base text-ink-900 leading-relaxed font-medium">
                ${sess.typingResult !== null ? highlightWordInSentence(primaryEx, card.en) : blankWordInSentence(primaryEx, card.en)}
              </p>
              <p class="text-xs sm:text-sm text-ink-500 font-medium">→ ${escapeHtml(exVi)}</p>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <button type="button" id="srsSpeakIpaBtn" class="px-3 py-1.5 rounded-full bg-honey-50 hover:bg-honey-100 border border-honey-200 text-xs font-extrabold text-honey-700 inline-flex items-center gap-1.5 transition">
                <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-volume-2"/></svg>
                <span>Nghe gợi ý</span>
              </button>
              <button type="button" id="srsSpeakSlowBtn" class="px-3 py-1.5 rounded-full bg-cream-sand hover:bg-honey-100 text-xs font-extrabold text-ink-700 transition">0.7x</button>
              ${sess.typingResult === null ? `
                <button type="button" id="srsTypingHintBtn" class="px-3 py-1.5 rounded-full bg-white hover:bg-honey-50 border border-cream-border text-xs font-extrabold text-ink-700 transition">
                  ${sess.typingHint ? `Gợi ý: ${maskedHintText}` : "Gợi ý chữ đầu"}
                </button>
              ` : `
                <span class="px-3 py-1 rounded-full bg-white border border-cream-border font-mono text-xs font-extrabold text-honey-700">${card.ipa}</span>
                <button type="button" id="srsSpeakUkBtn" class="px-2.5 py-1 rounded-full bg-white hover:bg-honey-50 border border-cream-border text-xs font-extrabold text-ink-900">UK</button>
              `}
            </div>

            <div id="srsDirectStage" class="relative rounded-2xl border-2 ${
              sess.typingResult === "correct"
                ? "border-leaf-500 bg-leaf-50/45"
                : sess.typingResult === "wrong"
                  ? "border-rose-400 bg-rose-50/40"
                  : "border-[#DFD2B5] bg-white hover:border-honey-400 focus-within:border-honey-500 focus-within:ring-4 focus-within:ring-honey-500/15"
            } px-4 py-5 transition cursor-text">
              <input id="srsDirectHiddenInput" type="text" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"
                aria-label="Gõ từ tiếng Anh tương ứng"
                value="${escapeHtml(sess.typingInput || "")}"
                ${sess.typingResult !== null ? "disabled" : ""}
                class="sr-only-focusable absolute inset-0 opacity-0 w-full h-full cursor-text" />
              <div id="srsDirectSlots" class="flex flex-wrap items-baseline justify-center gap-x-4 gap-y-3 pointer-events-auto">
                ${buildDirectCaretHtml(card.en, sess.typingInput || "", sess.typingCaretPos || 0, sess.typingResult !== null)}
              </div>
            </div>

            ${sess.typingResult === "correct" ? `
              <div id="srsTypingFeedback" class="p-3.5 rounded-2xl bg-leaf-50 border border-leaf-500/40 flex flex-wrap items-center justify-between gap-2 animate-fade-slide">
                <div class="text-sm sm:text-base font-extrabold text-leaf-700">
                  ✓ Chính xác! <span class="text-ink-900">${formatEnWithPosHtml(card, "text-xs sm:text-sm font-bold text-honey-700 ml-1")}</span> <span class="font-mono text-xs text-honey-700">${card.ipa}</span>
                </div>
                <span class="text-xs font-bold text-leaf-600">Chọn mức nhớ (1–4) hoặc nhấn Enter để chấm "Đã nhớ"</span>
              </div>
            ` : sess.typingResult === "wrong" ? `
              <div id="srsTypingFeedback" class="p-3.5 rounded-2xl bg-rose-50 border border-rose-300 flex flex-wrap items-center justify-between gap-2 animate-fade-slide">
                <div class="text-sm font-bold text-rose-800">
                  ✗ Chưa khớp — Đáp án đúng: <strong class="text-ink-900 text-base">${formatEnWithPosHtml(card, "text-xs sm:text-sm font-bold text-honey-700 ml-1")}</strong> <span class="font-mono text-xs text-honey-700">${card.ipa}</span>
                </div>
                <button id="srsTypingRetryBtn" type="button" class="px-3 py-1 rounded-xl bg-white hover:bg-honey-50 border border-rose-300 text-xs font-extrabold text-rose-800 transition">Gõ lại thử</button>
              </div>
            ` : ""}
          </div>
        ` : `
          <div class="space-y-4">
            <h2 class="text-3xl sm:text-5xl font-extrabold text-ink-900 tracking-tight">${formatEnWithPosHtml(card)}</h2>
            <div class="flex flex-wrap items-center gap-2">
              <button type="button" id="srsSpeakIpaBtn" class="min-h-[36px] px-3.5 py-1.5 rounded-full bg-honey-50 hover:bg-honey-100 border border-honey-200 font-mono text-base font-extrabold text-honey-700 inline-flex items-center gap-1.5">${card.ipa} <svg class="w-4 h-4" aria-hidden="true"><use href="#i-volume-2"/></svg></button>
              <button type="button" id="srsSpeakUsBtn" class="min-h-[36px] px-3 py-1.5 rounded-full bg-white hover:bg-honey-50 border border-cream-border text-xs font-extrabold text-ink-900 inline-flex items-center gap-1 shadow-xs transition"><svg class="w-3.5 h-3.5 text-honey-600" aria-hidden="true"><use href="#i-volume-2"/></svg> US</button>
              <button type="button" id="srsSpeakUkBtn" class="min-h-[36px] px-3 py-1.5 rounded-full bg-white hover:bg-honey-50 border border-cream-border text-xs font-extrabold text-ink-900 inline-flex items-center gap-1 shadow-xs transition"><svg class="w-3.5 h-3.5 text-[#2A5E8F]" aria-hidden="true"><use href="#i-volume-2"/></svg> UK</button>
              <button type="button" id="srsSpeakSlowBtn" class="min-h-[36px] px-3 py-1.5 rounded-full bg-cream-sand hover:bg-honey-100 text-xs font-extrabold text-ink-700 inline-flex items-center gap-1 transition"><svg class="w-3.5 h-3.5 text-leaf-600" aria-hidden="true"><use href="#i-turtle"/></svg> 0.7x</button>
            </div>
          </div>

          ${sess.flipped ? `
            <div class="space-y-4 pt-4 border-t border-dashed border-cream-border animate-fade-slide">
              <div class="text-2xl sm:text-3xl font-extrabold text-leaf-600">${escapeHtml(card.vi)}</div>
              ${card.contrast ? `<div class="px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs sm:text-sm font-bold text-amber-900">⚠️ ${escapeHtml(card.contrast)}</div>` : ""}
              <div class="p-4 rounded-2xl bg-[#FAF6EC] border border-[#E6DAC0] flex items-start justify-between gap-3">
                <div class="space-y-1">
                  <p class="text-base text-ink-900 leading-relaxed">${highlightWordInSentence(primaryEx, card.en)}</p>
                  <p class="text-sm text-ink-600 font-medium">→ ${escapeHtml(exVi)}</p>
                </div>
                <button type="button" id="srsSpeakExBtn" class="p-2 rounded-full bg-white border border-cream-border text-honey-600 shrink-0"><svg class="w-4 h-4" aria-hidden="true"><use href="#i-audio-lines"/></svg></button>
              </div>
            </div>
          ` : `
            <button id="srsFlipCardBtn" type="button" class="w-full py-10 text-center rounded-2xl bg-cream-sand/50 border-2 border-dashed border-[#D6C5A0] hover:bg-honey-50/70 transition cursor-pointer">
              <div class="text-base font-extrabold text-honey-700">Bấm vào đây hoặc nhấn <span class="keycap">Space</span> để lật thẻ kiểm tra nghĩa</div>
            </button>
          `}
        `}
      </div>

      <!-- Attached Bottom Action / Rating Dock -->
      <div class="px-5 sm:px-7 py-4 bg-cream-bg border-t border-cream-border">
        ${showRatingDock ? `
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            ${btnMeta.map((b, i) => `
              <button type="button" data-srs-q="${b.q}" class="srs-rate-btn p-3 rounded-2xl border-2 text-center transition shadow-xs ${b.cls} ${
                suggestedQ === b.q ? "ring-2 ring-offset-1 ring-ink-900/35 scale-[1.02]" : ""
              }">
                <div class="flex items-center justify-center gap-1.5 font-extrabold text-sm">
                  <span class="keycap">${b.key}</span><span>${b.title}</span>
                </div>
                <div class="text-xs font-extrabold mt-1 opacity-90">${previews[i].label} → Cấp ${previews[i].level}</div>
              </button>
            `).join("")}
          </div>
        ` : (bothMode && cardMode === "flashcard" && sess.flipped) ? `
          <div class="flex flex-wrap items-center justify-between gap-2.5 text-xs font-bold text-ink-500">
            <span class="hidden sm:inline">Đã nhớ nghĩa xong? Nhấn <span class="keycap">Enter</span> hoặc <span class="keycap">Space</span> để sang Bước 2 (Gõ lại từ)</span>
            <button id="srsNextTypingStepBtn" type="button" class="ml-auto tactile-btn-honey px-5 py-2.5 rounded-xl text-sm font-extrabold inline-flex items-center gap-1.5">
              <span>Tiếp Bước 2: Gõ lại từ →</span>
            </button>
          </div>
        ` : cardMode === "typing" ? `
          <div class="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-ink-500">
            <span class="hidden sm:inline">Gõ từ tiếng Anh rồi nhấn <span class="keycap">Enter</span> để kiểm tra</span>
            <div class="ml-auto flex items-center gap-2">
              <button id="srsTypingRevealGiveUpBtn" type="button" class="min-h-[40px] px-3.5 py-2 rounded-xl bg-white hover:bg-rose-50 border border-cream-border text-xs font-extrabold text-ink-700">Xem đáp án</button>
              <button id="srsTypingCheckBtn" type="button" class="min-h-[40px] tactile-btn-honey px-5 py-2 rounded-xl text-sm font-extrabold">Kiểm tra <span class="hidden sm:inline">(Enter)</span></button>
            </div>
          </div>
        ` : `
          <div class="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-ink-500">
            <span class="hidden sm:inline">${bothMode ? "Bước 1/2: Lật thẻ xem nghĩa trước, rồi gõ lại từ tiếng Anh" : `Lật thẻ rồi tự chấm mức độ nhớ bằng phím <span class="keycap">1</span>–<span class="keycap">4</span>`}</span>
            <button id="srsFlipDockBtn" type="button" class="ml-auto min-h-[40px] tactile-btn-honey px-5 py-2 rounded-xl text-sm font-extrabold">Hiện nghĩa <span class="hidden sm:inline">(Space)</span></button>
          </div>
        `}
      </div>
    </div>
  `;

  document.getElementById("srsBackHubBtn")?.addEventListener("click", () => { uiState.fcState.subView = "hub"; renderFlashcards(); });
  el.querySelectorAll(".srs-mode-btn").forEach(btn => btn.addEventListener("click", () => {
    playKeyClick();
    uiState.fcState.srsReviewMode = btn.dataset.srsMode;
    resetSrsCardInteraction(sess);
    renderFlashcards();
    autoSpeakCardIfEnabled(card);
  }));
  document.getElementById("srsNextTypingStepBtn")?.addEventListener("click", advanceSrsToTypingStep);

  document.getElementById("srsSpeakIpaBtn")?.addEventListener("click", () => speakEnglish(card.en, appState.accent, 0.94));
  document.getElementById("srsSpeakUsBtn")?.addEventListener("click", () => speakEnglish(card.en, "en-US", 0.94));
  document.getElementById("srsSpeakUkBtn")?.addEventListener("click", () => speakEnglish(card.en, "en-GB", 0.94));
  document.getElementById("srsSpeakSlowBtn")?.addEventListener("click", () => speakEnglish(card.en, appState.accent, 0.65));
  document.getElementById("srsSpeakExBtn")?.addEventListener("click", () => speakEnglish(primaryEx, appState.accent, 0.92));
  document.getElementById("srsFlipCardBtn")?.addEventListener("click", flipCurrentSrsCard);
  document.getElementById("srsFlipDockBtn")?.addEventListener("click", flipCurrentSrsCard);
  el.querySelectorAll(".srs-rate-btn").forEach(btn => btn.addEventListener("click", () => {
    rateCurrentSrsCard(Number(btn.dataset.srsQ));
  }));

  if (cardMode === "typing") {
    document.getElementById("srsTypingHintBtn")?.addEventListener("click", () => {
      playKeyClick();
      sess.typingHint = !sess.typingHint;
      renderFlashcards();
    });
    document.getElementById("srsTypingCheckBtn")?.addEventListener("click", submitSrsTypingCheck);
    document.getElementById("srsTypingRevealGiveUpBtn")?.addEventListener("click", () => {
      sess.typingResult = "wrong";
      sess.flipped = true;
      playWrongSound();
      renderFlashcards();
    });
    document.getElementById("srsTypingRetryBtn")?.addEventListener("click", () => {
      playFlipSound();
      sess.typingInput = "";
      sess.typingCaretPos = 0;
      sess.typingResult = null;
      sess.flipped = false;
      renderFlashcards();
    });

    const stageEl = document.getElementById("srsDirectStage");
    const hiddenInp = document.getElementById("srsDirectHiddenInput");
    const slotsEl = document.getElementById("srsDirectSlots");
    if (hiddenInp && slotsEl && sess.typingResult === null) {
      const syncCaretVisual = () => {
        sess.typingInput = hiddenInp.value;
        sess.typingCaretPos = typeof hiddenInp.selectionStart === "number" ? hiddenInp.selectionStart : hiddenInp.value.length;
        slotsEl.innerHTML = buildDirectCaretHtml(card.en, sess.typingInput, sess.typingCaretPos, false);
      };
      hiddenInp.focus();
      const initPos = Math.max(0, Math.min(hiddenInp.value.length, sess.typingCaretPos || hiddenInp.value.length));
      hiddenInp.setSelectionRange(initPos, initPos);

      stageEl.addEventListener("mousedown", e => {
        e.preventDefault();
        hiddenInp.focus();
        const chEl = e.target.closest("[data-cidx]");
        const slEl = e.target.closest("[data-slot-end]");
        let targetIdx = hiddenInp.value.length;
        if (chEl) {
          const idx = Number(chEl.dataset.cidx);
          const rect = chEl.getBoundingClientRect();
          targetIdx = (e.clientX > rect.left + rect.width / 2) ? Math.min(hiddenInp.value.length, idx + 1) : Math.min(hiddenInp.value.length, idx);
        } else if (slEl) {
          targetIdx = Math.min(hiddenInp.value.length, Number(slEl.dataset.slotEnd));
        }
        hiddenInp.setSelectionRange(targetIdx, targetIdx);
        syncCaretVisual();
      });

      hiddenInp.addEventListener("input", syncCaretVisual);
      hiddenInp.addEventListener("keyup", e => {
        if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) syncCaretVisual();
      });
      hiddenInp.addEventListener("keydown", e => {
        if (e.key === "Enter") { e.preventDefault(); submitSrsTypingCheck(); }
        else if (e.key === "Control") { speakEnglish(card.en, appState.accent, 0.94); }
        else if (e.key.length === 1 || e.key === "Backspace" || e.key === "Delete" || e.key === " ") { playKeyClick(e.key); }
        if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) requestAnimationFrame(syncCaretVisual);
      });
    }
  }
}

function render4StageStudyCard(card) {
  const fc = uiState.fcState;
  const st = getActiveCardDisplayStage(card.id); // 1 | 2 | 3 | 4
  const primaryEx = getAcceptedSentences(card.ex)[0];
  const exVi = getSimpleExVi(card);
  const prog = getBatch4StageProgress();

  // Standardized 4-Stage Stepper (Spec Section 3 — NO 3A/3B!)
  const steps = [
    { num: 1, label: "Chặng 1/4 • Ghi nhớ", short: "1. Ghi nhớ", active: st === 1, done: st > 1 },
    { num: 2, label: "Chặng 2/4 • Trắc nghiệm", short: "2. Trắc nghiệm", active: st === 2, done: st > 2 },
    { num: 3, label: "Chặng 3/4 • Nhập từ", short: "3. Nhập từ", active: st === 3, done: st > 3 },
    { num: 4, label: "Chặng 4/4 • Nhập câu", short: "4. Nhập câu", active: st === 4, done: false }
  ];

  const stageNames = { 1: "Chặng 1/4 (Ghi nhớ)", 2: "Chặng 2/4 (Trắc nghiệm)", 3: "Chặng 3/4 (Nhập từ)", 4: "Chặng 4/4 (Nhập câu)", 5: "Đã hoàn thành 4/4" };

  const baseDeckCards = getKindScopedDeckCards(fc.deckFilter, fc.kindFilter);
  const deckLearnedCnt = baseDeckCards.filter(c => isCardLearned(c.id)).length;
  const deckTotalCnt = baseDeckCards.length;
  const deckPct = deckTotalCnt ? Math.round((deckLearnedCnt / deckTotalCnt) * 100) : 0;
  const remainingInQueue = (fc.queue || []).filter(id => (fc.wordStages?.[id] || 1) < 5).length;

  const integratedRibbonHtml = `
    <div class="px-4 sm:px-6 py-2.5 sm:py-3 bg-[#FAF5E9] border-b border-[#E5DAC2] space-y-2">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-1 sm:gap-1.5">
          ${steps.map((s, si) => `
            <span class="px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full text-[11px] font-extrabold transition inline-flex items-center gap-1 ${
              s.active
                ? "bg-honey-500 text-white shadow-xs"
                : s.done
                  ? "bg-leaf-100 text-leaf-600"
                  : "bg-white/80 text-ink-500 border border-[#E5DAC2]"
            }">${s.done ? "✓ " : ""}${s.short}</span>
            ${si < steps.length - 1 ? `<span class="text-ink-300 text-xs font-bold">›</span>` : ""}
          `).join("")}
        </div>
        <div class="flex items-center gap-2 text-xs font-extrabold text-ink-500 tabular-nums">
          <span>Còn <strong class="text-ink-800">${remainingInQueue}</strong> từ trong phiên</span>
          <span class="text-leaf-600">${deckPct}%</span>
        </div>
      </div>

      <div class="h-1.5 rounded-full bg-[#E9DEC7] overflow-hidden">
        <div class="h-full bg-leaf-500 rounded-full transition-all duration-300" style="width:${Math.max(deckPct > 0 ? 3 : 0, deckPct)}%"></div>
      </div>
    </div>
  `;

  // ===== CHẶNG 1/4: GHI NHỚ (TANGOCHŌ JAPANESE PAPER INDEX CARD) =====
  if (st === 1) {
    return `
      <div class="animate-fade-slide">
        ${integratedRibbonHtml}
        <div class="nyan-tangocho-rings pt-3 pb-1 bg-[#FFFDF8]" aria-hidden="true">
          <span class="nyan-tangocho-ring"></span><span class="nyan-tangocho-ring"></span><span class="nyan-tangocho-ring"></span><span class="nyan-tangocho-ring"></span><span class="nyan-tangocho-ring"></span>
        </div>
        <div class="p-6 sm:p-9 bg-[#FFFDF8] nyan-tangocho-shell !border-0 !shadow-none space-y-6 min-h-[320px] flex flex-col justify-between">
          <div class="space-y-4">
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div class="space-y-2.5">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="px-3 py-0.5 rounded-full bg-honey-100 text-honey-700 text-xs font-extrabold">Chặng 1/4 • Thẻ Tangochō</span>
                  <span class="px-3 py-0.5 rounded-full bg-cream-sand text-ink-600 text-xs font-extrabold">Unit ${card.unit}</span>
                  ${renderKindBadge(card)}
                  <span class="px-3 py-0.5 rounded-full bg-[#E5EBFA] text-[#45569B] text-xs font-bold">${card.cat}</span>
                </div>
                <h2 class="font-display text-3xl sm:text-5xl font-extrabold text-[#2B3318] tracking-tight">${formatEnWithPosHtml(card)}</h2>
              </div>
              <div class="flex items-center gap-2 shrink-0">
                ${renderNyanSticker("happy", "w-10 h-10 hidden sm:block")}
                <button id="toggleHideMeaningBtn" type="button" class="min-h-[34px] px-3 py-1 rounded-full bg-white border border-cream-border text-xs font-bold text-ink-700 hover:bg-honey-50 shadow-xs shrink-0">
                  ${fc.hideMeaningFlip ? "Hiện sẵn nghĩa" : `Che nghĩa<span class="hidden sm:inline"> (Space)</span>`}
                </button>
              </div>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <button type="button" id="fcSpeakFrontIpaBtn" class="px-3.5 py-1.5 rounded-full bg-honey-50 hover:bg-honey-100 border border-honey-200 text-base sm:text-lg font-mono text-honey-700 font-extrabold inline-flex items-center gap-1.5 transition">${card.ipa} <svg class="w-4 h-4" aria-hidden="true"><use href="#i-volume-2"/></svg></button>
              <button type="button" id="fcSpeakFrontUsBtn" class="px-3 py-1.5 rounded-full bg-white hover:bg-honey-50 border border-cream-border text-xs font-extrabold text-ink-900 inline-flex items-center gap-1 shadow-xs transition"><svg class="w-3.5 h-3.5 text-honey-600" aria-hidden="true"><use href="#i-volume-2"/></svg> US</button>
              <button type="button" id="fcSpeakFrontUkBtn" class="px-3 py-1.5 rounded-full bg-white hover:bg-honey-50 border border-cream-border text-xs font-extrabold text-ink-900 inline-flex items-center gap-1 shadow-xs transition"><svg class="w-3.5 h-3.5 text-[#2A5E8F]" aria-hidden="true"><use href="#i-volume-2"/></svg> UK</button>
              <button type="button" id="fcSpeakFrontSlowBtn" class="px-3 py-1.5 rounded-full bg-cream-sand hover:bg-honey-100 text-xs font-extrabold text-ink-700 inline-flex items-center gap-1 transition"><svg class="w-3.5 h-3.5 text-leaf-600" aria-hidden="true"><use href="#i-turtle"/></svg> 0.7x</button>
            </div>
          </div>

          ${(!fc.hideMeaningFlip || fc.flipped) ? `
            <div class="space-y-4 pt-3 border-t border-dashed border-cream-border">
              <div class="text-2xl sm:text-3xl font-extrabold text-leaf-600">${escapeHtml(card.vi)}</div>
              ${card.contrast ? `<div class="px-4 py-2.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs sm:text-sm font-bold text-amber-900 leading-relaxed">⚠️ ${escapeHtml(card.contrast)}</div>` : ""}
              <div class="p-4 sm:p-5 rounded-2xl bg-[#FAF6EC] border border-[#E6DAC0] flex items-start justify-between gap-3">
                <div class="space-y-1">
                  <p class="text-base sm:text-lg text-ink-900 leading-relaxed">${highlightWordInSentence(primaryEx, card.en)}</p>
                  <p class="text-sm text-ink-600 font-medium">→ ${escapeHtml(exVi)}</p>
                </div>
                <button type="button" id="fcSpeakExBackBtn" class="p-2.5 rounded-full bg-white hover:bg-honey-50 border border-cream-border text-honey-600 transition shrink-0 shadow-xs" title="Nghe cả câu ví dụ">
                  <svg class="w-5 h-5" aria-hidden="true"><use href="#i-audio-lines"/></svg>
                </button>
              </div>
            </div>
          ` : `
            <div id="fcRevealBtn" class="py-10 text-center rounded-2xl bg-cream-sand/50 border border-dashed border-[#D6C5A0] cursor-pointer hover:bg-honey-50/60 transition">
              <div class="text-base font-extrabold text-honey-600">Bấm vào đây hoặc nhấn Space để hiện nghĩa & ví dụ</div>
            </div>
          `}
        </div>

        <div class="px-4 sm:px-7 py-3.5 bg-[#F7F1E3] border-t border-[#E5DAC2] flex flex-wrap items-center gap-2">
          <button type="button" data-r1-act="again" class="fc-r1-btn tactile-btn py-2.5 sm:py-3 px-3.5 sm:px-4 rounded-2xl flex items-center justify-center gap-1.5 text-ink-900 font-bold text-xs sm:text-sm">
            <span class="keycap hidden sm:inline-flex">1</span><span>Xem lại sau</span>
          </button>
          <button type="button" id="fcMarkKnownNowBtn" class="py-2.5 sm:py-3 px-3.5 sm:px-4 rounded-2xl bg-leaf-50 hover:bg-leaf-600 hover:text-white border border-leaf-300 text-leaf-700 font-extrabold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 transition">
            <span>✓ Đã biết từ này</span>
          </button>
          <button type="button" data-r1-act="next" class="fc-r1-btn tactile-btn-honey flex-1 min-w-[200px] py-2.5 sm:py-3 px-4 rounded-2xl flex items-center justify-center gap-2 font-extrabold text-sm sm:text-base">
            <span class="keycap hidden sm:inline-flex !bg-white/20 !border-white/40 !text-white">2</span><span>Đã ghi nhớ → Chặng 2</span>
          </button>
        </div>
      </div>
    `;
  }

  // ===== CHẶNG 2/4: TRẮC NGHIỆM (CHỌN NGHĨA) =====
  if (st === 2) {
    const isEnVi = fc.direction === "en_vi";
    const isAudioIpa = fc.direction === "audio_ipa";
    const answered = fc.mcqSelected !== null;
    const isRight = answered && fc.mcqOptions[fc.mcqSelected]?.id === card.id;
    const dirLabel = isEnVi ? "Anh → Việt" : isAudioIpa ? "Nghe âm + IPA" : "Việt → Anh";

    return `
      <div class="animate-fade-slide">
        ${integratedRibbonHtml}
        <div class="p-6 sm:p-9 bg-[#FFFDF9] space-y-5 min-h-[320px]">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="px-3 py-1 rounded-full bg-[#EBF4FC] text-[#2A5E8F] text-xs font-extrabold uppercase">Chặng 2/4 • Trắc nghiệm chọn nghĩa</span>
            <button id="toggleMcqDirBtn" type="button" class="px-3.5 py-1.5 rounded-full bg-white border border-cream-border text-xs font-extrabold text-ink-900 hover:bg-honey-50 shadow-xs">
              Chiều: ${dirLabel} ↻
            </button>
          </div>

          <div class="space-y-3">
            ${isAudioIpa ? `
              <div class="flex flex-wrap items-center gap-2.5">
                <button type="button" id="fcMcqSpeakBtn" class="tactile-btn-honey px-5 py-2.5 rounded-2xl font-extrabold text-sm inline-flex items-center gap-2"><svg class="w-4 h-4" aria-hidden="true"><use href="#i-volume-2"/></svg> Nghe phát âm (US)</button>
                <button type="button" id="fcMcqSpeakUkBtn" class="tactile-btn px-4 py-2.5 rounded-2xl font-bold text-sm text-ink-900 inline-flex items-center gap-1.5"><svg class="w-4 h-4 text-[#2A5E8F]" aria-hidden="true"><use href="#i-volume-2"/></svg> UK</button>
                <button type="button" id="fcMcqSpeakSlowBtn" class="tactile-btn px-4 py-2.5 rounded-2xl font-bold text-sm text-ink-700 inline-flex items-center gap-1.5"><svg class="w-4 h-4 text-leaf-600" aria-hidden="true"><use href="#i-turtle"/></svg> 0.7x</button>
              </div>
              <div class="flex flex-wrap items-center gap-2">
                ${renderKindBadge(card)}
                ${renderPosBadge(card, "Từ loại: ")}
                <span class="px-3 py-1 rounded-full bg-[#E5EBFA] text-[#45569B] text-xs font-bold">${card.cat}</span>
                <button type="button" id="fcMcqIpaBtn" class="px-4 py-1 rounded-full bg-honey-50 hover:bg-honey-100 border border-honey-200 text-xl font-mono text-honey-700 font-extrabold inline-flex items-center gap-1.5">${card.ipa} <svg class="w-4 h-4" aria-hidden="true"><use href="#i-volume-2"/></svg></button>
                ${answered ? `<span class="text-xl font-extrabold text-ink-900">= ${escapeHtml(formatEnWithPosPlain(card))}</span>` : ""}
              </div>
            ` : `
              <h2 class="text-3xl sm:text-5xl font-extrabold text-ink-900 tracking-tight">${isEnVi ? formatEnWithPosHtml(card) : escapeHtml(card.vi)}</h2>
              <div class="flex flex-wrap items-center gap-2">
                ${renderKindBadge(card)}
                ${!isEnVi ? renderPosBadge(card, "Từ loại: ") : ""}
                <span class="px-3 py-1 rounded-full bg-[#E5EBFA] text-[#45569B] text-xs font-bold">${card.cat}</span>
                ${isEnVi ? `
                  <button type="button" id="fcMcqIpaBtn" class="px-3.5 py-1 rounded-full bg-honey-50 hover:bg-honey-100 border border-honey-200 text-base sm:text-lg font-mono text-honey-700 font-extrabold inline-flex items-center gap-1.5">${card.ipa} <svg class="w-4 h-4" aria-hidden="true"><use href="#i-volume-2"/></svg></button>
                  <button type="button" id="fcMcqSpeakBtn" class="px-3 py-1 rounded-full bg-white hover:bg-honey-50 border border-cream-border text-xs font-extrabold text-ink-900">US</button>
                  <button type="button" id="fcMcqSpeakUkBtn" class="px-3 py-1 rounded-full bg-white hover:bg-honey-50 border border-cream-border text-xs font-extrabold text-ink-900">UK</button>
                  <button type="button" id="fcMcqSpeakSlowBtn" class="px-3 py-1 rounded-full bg-cream-sand hover:bg-honey-100 text-xs font-extrabold text-ink-700">0.7x</button>
                ` : `<span class="text-xs font-bold text-ink-500">Chọn từ tiếng Anh + từ loại khớp với nghĩa trên</span>`}
              </div>
            `}
          </div>

          <div class="border-t border-dashed border-cream-border pt-4">
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              ${fc.mcqOptions.map((opt, oi) => {
                let cls = "bg-white border-cream-border hover:border-honey-400 hover:bg-honey-50/40 text-ink-900 shadow-xs";
                let kCls = "bg-[#F6F1E6] border-[#DCD0B6] text-[#5C5649]";
                if (answered) {
                  if (opt.id === card.id) { cls = "border-leaf-500 bg-leaf-50 text-ink-900 font-extrabold"; kCls = "bg-leaf-500 border-leaf-500 text-white"; }
                  else if (oi === fc.mcqSelected) { cls = "border-rose-400 bg-rose-50 text-rose-900 font-bold"; kCls = "bg-rose-500 border-rose-500 text-white"; }
                  else { cls = "border-cream-border bg-white/70 text-ink-400 opacity-65"; }
                }
                return `
                  <button type="button" data-fcmcq="${oi}" ${answered ? "disabled" : ""}
                    class="fc-mcq-btn text-left p-4 rounded-2xl border-2 transition flex items-center gap-3 ${cls}">
                    <span class="w-7 h-7 rounded-lg border flex items-center justify-center text-xs font-extrabold shrink-0 ${kCls}">${oi + 1}</span>
                    <span class="min-w-0">
                      <span class="block text-base font-bold">${(isEnVi || isAudioIpa) ? escapeHtml(opt.vi) : formatEnWithPosHtml(opt, "text-xs font-bold text-honey-700 ml-1")}</span>
                      ${(!isEnVi && !isAudioIpa) ? `<span class="block text-xs font-mono text-honey-600 font-bold mt-0.5">${opt.ipa}</span>` : ""}
                    </span>
                  </button>
                `;
              }).join("")}
            </div>
          </div>

          ${answered ? `
            <div class="p-4 rounded-2xl border animate-fade-slide ${isRight ? "bg-leaf-50 border-leaf-500/40" : "bg-rose-50 border-rose-300"} space-y-2">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="font-extrabold text-sm sm:text-base ${isRight ? "text-leaf-600" : "text-rose-700"}">
                  ${isRight ? `✓ Chính xác! Lên Chặng 3 (Nhập từ điền khuyết) — ${escapeHtml(formatEnWithPosPlain(card))} ${card.ipa}` : `✗ Chưa đúng — Đáp án: ${escapeHtml(formatEnWithPosPlain(card))} (${card.ipa}) = ${escapeHtml(card.vi)}. Từ này đã xếp xuống cuối Chặng 2!`}
                </div>
                <button id="fcMcqSpeakAfterBtn" type="button" class="px-3 py-1 rounded-full bg-white border border-cream-border text-xs font-bold text-ink-700 hover:bg-honey-50 inline-flex items-center gap-1">
                  <svg class="w-3.5 h-3.5 text-honey-600" aria-hidden="true"><use href="#i-volume-2"/></svg> Nghe lại
                </button>
              </div>
              <p class="text-sm text-ink-700 italic">"${escapeHtml(primaryEx)}" — ${escapeHtml(exVi)}</p>
            </div>
          ` : ""}
        </div>

        <div class="px-5 sm:px-7 py-3.5 bg-[#F7F1E3] border-t border-[#E5DAC2] flex flex-wrap items-center justify-between gap-3">
          <span class="text-xs font-bold text-ink-500">Phím tắt: <span class="keycap">1</span>–<span class="keycap">4</span> chọn đáp án • <span class="keycap">S</span> nghe lại</span>
          ${answered ? `
            <button id="fcNextAfterMcqBtn" type="button" class="tactile-btn-honey px-6 py-2.5 rounded-2xl font-extrabold text-sm flex items-center gap-2">
              <span class="keycap !bg-white/20 !border-white/40 !text-white">Enter</span>
              <span>Tiếp tục →</span>
            </button>
          ` : `<span class="text-xs font-extrabold text-honey-700">Chọn 1 trong 4 đáp án phía trên</span>`}
        </div>
      </div>
    `;
  }

  // ===== CHẶNG 3/4: NHẬP TỪ (ĐIỀN KHUYẾT) =====
  if (st === 3) {
    const checked = fc.rewriteResult !== null;
    const isRight = fc.rewriteResult === "correct";
    const targetStr = card.en;
    const firstLetterHint = buildFirstLetterOnlyHint(targetStr);
    const accPct = fc.attemptCount > 0 ? `${Math.round((fc.correctAttemptCount / fc.attemptCount) * 100)}%` : "—";

    return `
      <div class="animate-fade-slide">
        ${integratedRibbonHtml}
        <div class="p-6 sm:p-9 bg-[#FFFDF9] space-y-5 min-h-[320px]">
          <div class="flex flex-wrap items-center justify-between gap-2.5">
            <div class="flex flex-wrap items-center gap-2">
              <span class="px-3 py-1 rounded-full bg-honey-600 text-white text-xs font-extrabold uppercase">Chặng 3/4 • Nhập từ (Điền khuyết)</span>
              ${renderKindBadge(card)}
              <span class="px-3 py-1 rounded-full bg-[#E5EBFA] text-[#45569B] text-xs font-bold">${card.cat}</span>
            </div>
            <div class="flex items-center gap-2">
              <button type="button" id="fcOpenSoundMixerBtn" class="px-2.5 py-1 rounded-full bg-cream-bg hover:bg-honey-50 border border-cream-border text-xs font-extrabold text-ink-700 inline-flex items-center gap-1 transition">
                <svg class="w-3.5 h-3.5 text-honey-600" aria-hidden="true"><use href="#i-sliders-horizontal"/></svg>
                <span>Âm ${appState.typingVolume ?? 100}%</span>
              </button>
              <span class="px-3 py-1 rounded-full bg-[#4E8BC4] text-white text-xs font-extrabold">COMBO ${fc.combo}</span>
              <span class="px-3 py-1 rounded-full bg-[#EBF4FC] text-[#2F6191] text-xs font-extrabold">${accPct}</span>
            </div>
          </div>

          <div class="text-center space-y-2.5 pt-1">
            <div class="flex flex-wrap items-center justify-center gap-2">
              <span class="text-3xl sm:text-4xl font-extrabold text-ink-900">${escapeHtml(card.vi)}</span>
              ${renderPosBadge(card, "Từ loại: ")}
            </div>
            <div class="flex flex-wrap items-center justify-center gap-2">
              <button type="button" id="fcRwIpaSpeakBtn" class="px-3.5 py-1 rounded-full bg-honey-50 hover:bg-honey-100 border border-honey-200 font-mono text-sm sm:text-base font-extrabold text-honey-700 inline-flex items-center gap-1.5">${card.ipa} <svg class="w-4 h-4" aria-hidden="true"><use href="#i-volume-2"/></svg></button>
              <button type="button" id="fcRewriteSpeakSlowBtn" class="px-3 py-1 rounded-full bg-cream-sand hover:bg-honey-100 text-xs font-extrabold text-ink-700 inline-flex items-center gap-1"><svg class="w-3.5 h-3.5 text-leaf-600" aria-hidden="true"><use href="#i-turtle"/></svg> 0.7x</button>
            </div>
            <p class="text-sm sm:text-base text-ink-700 max-w-2xl mx-auto leading-relaxed">${blankWordInSentence(primaryEx, card.en)}</p>
          </div>

          <div id="fcDirectStage" class="relative px-5 py-6 sm:px-8 sm:py-7 rounded-2xl bg-white border-2 ${checked ? (isRight ? "border-leaf-500 bg-leaf-50/35" : "border-rose-400 bg-rose-50/35") : "border-[#DFD2B5] focus-within:border-honey-500 focus-within:ring-4 focus-within:ring-honey-500/10"} cursor-text transition shadow-inner">
            <input id="fcDirectHiddenInput" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"
              ${checked ? "disabled" : ""} value="${fc.rewriteInput.replace(/"/g, "&quot;")}"
              aria-label="Nhập từ khóa tại đây"
              class="absolute opacity-0 w-px h-px top-4 left-4 pointer-events-none" />
            <div id="fcDirectSlots" class="min-h-[60px] flex flex-wrap items-baseline justify-center gap-x-5 sm:gap-x-6 gap-y-3">
              ${buildDirectCaretHtml(targetStr, fc.rewriteInput, fc.caretPos, checked)}
            </div>
            ${!checked ? `<div class="text-center text-[11.5px] font-semibold text-ink-400 mt-4 pt-2.5 border-t border-dashed border-cream-border/70">Gõ chính tả từ khóa • <span class="font-mono text-ink-600">← / →</span> dời con trỏ • <span class="font-mono text-ink-600">Enter</span> kiểm tra</div>` : ""}
          </div>

          ${fc.rewriteHint ? `<div class="p-3 rounded-xl bg-cream-sand/60 border border-cream-border text-center font-mono text-sm font-bold text-ink-700">Gợi ý chữ cái đầu: <span class="text-honey-700 text-base">${escapeHtml(firstLetterHint)}</span></div>` : ""}
          ${fc.rewriteShowModel ? `<div class="p-3.5 rounded-xl bg-honey-50 border border-honey-200 text-center text-sm sm:text-base font-extrabold text-ink-900">Đáp án: ${escapeHtml(targetStr)}</div>` : ""}

          ${checked ? `
            <div class="p-4 rounded-2xl border animate-fade-slide ${isRight ? "bg-leaf-50 border-leaf-500/40" : "bg-rose-50 border-rose-300"} space-y-2.5">
              <div class="font-extrabold text-sm sm:text-base ${isRight ? "text-leaf-600" : "text-rose-700"}">
                ${isRight ? `✓ Chính xác chính tả! (${escapeHtml(formatEnWithPosPlain(card))}) — Chuyển sang Chặng 4.` : `✗ Chưa đúng chính tả — Đáp án là "${escapeHtml(formatEnWithPosPlain(card))}". Từ này sẽ quay lại ở cuối Chặng 3!`}
              </div>
              <div class="p-3 rounded-xl bg-white border border-cream-border">${buildWordDiffHtml(fc.rewriteInput, targetStr)}</div>
            </div>
          ` : ""}
        </div>

        <div class="px-5 sm:px-7 py-3.5 bg-[#F7F1E3] border-t border-[#E5DAC2] flex flex-wrap items-center justify-between gap-2.5">
          <div class="flex flex-wrap items-center gap-2">
            <button id="fcRewriteSpeakSentenceBtn" type="button" class="tactile-btn px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold text-ink-900 flex items-center gap-1.5">
              <span class="keycap">Ctrl</span> <span>Nghe từ</span>
            </button>
            <button id="fcRewriteHintBtn" type="button" class="tactile-btn px-3 py-2 rounded-xl text-xs sm:text-sm font-bold text-ink-900 flex items-center gap-1.5">
              <svg class="w-4 h-4 text-honey-600" aria-hidden="true"><use href="#i-lightbulb"/></svg> <span>Gợi ý chữ đầu</span>
            </button>
            <button id="fcRewriteModelBtn" type="button" class="tactile-btn px-3 py-2 rounded-xl text-xs sm:text-sm font-bold text-ink-900 flex items-center gap-1.5">
              <span class="keycap">Alt</span> <span>Đáp án</span>
            </button>
          </div>
          <div>
            ${!checked ? `
              <button id="fcSubmitRewriteBtn" type="button" class="tactile-btn-honey px-6 py-2.5 rounded-xl text-sm sm:text-base font-extrabold flex items-center gap-2">
                <svg class="w-4 h-4" aria-hidden="true"><use href="#i-check"/></svg> <span>Kiểm tra (Enter)</span>
              </button>
            ` : `
              <button id="fcNextAfterRewriteBtn" type="button" class="tactile-btn-honey px-6 py-2.5 rounded-xl text-sm sm:text-base font-extrabold flex items-center gap-2">
                <span class="keycap !bg-white/20 !border-white/40 !text-white">Enter</span>
                <span>Tiếp tục →</span>
              </button>
            `}
          </div>
        </div>
      </div>
    `;
  }

  // ===== CHẶNG 4/4: TỰ NHẬP CÂU (DIRECT-CARET SENTENCE TYPING — Gợi ý 1–3 từ & Sai tối đa 4 lần) =====
  if (!fc.tileState || fc.tileState.cardId !== card.id) {
    fc.tileState = buildTileStateForCard(card);
  }
  const ts = fc.tileState;
  const isFinished = ts.result !== null;
  const isRight = ts.result === "correct";
  const targetBody = ts.targetWords.join(" ");

  return `
    <div class="animate-fade-slide">
      ${integratedRibbonHtml}
      <div class="p-6 sm:p-9 bg-[#FFFDF9] space-y-5 min-h-[340px]">
        <!-- Stage 4 Top Status: Badge + Attempts (4/4) -->
        <div class="flex flex-wrap items-center justify-between gap-2.5">
          <div class="flex flex-wrap items-center gap-2">
            <span class="px-3 py-1 rounded-full bg-honey-600 text-white text-xs font-extrabold uppercase">Chặng 4/4 • Tự nhập câu (Tùy chọn)</span>
            ${renderKindBadge(card)}
            <span class="px-3 py-1 rounded-full bg-honey-50 border border-honey-200 text-xs font-extrabold text-honey-700">Từ khóa: ${escapeHtml(formatEnWithPosPlain(card))}</span>
          </div>
          <div class="flex items-center gap-2">
            <span id="fcTileAttemptsBadge" class="px-3 py-1 rounded-full border text-xs font-extrabold inline-flex items-center gap-1.5 ${
              ts.attemptsLeft >= 3 ? "bg-leaf-50 border-leaf-500/35 text-leaf-600"
                : ts.attemptsLeft >= 1 ? "bg-amber-50 border-amber-300 text-amber-900"
                : "bg-rose-100 border-rose-300 text-rose-700"
            }">
              <span>Lượt thử: ${ts.attemptsLeft}/4</span>
              <span class="inline-flex gap-0.5 ml-0.5">
                ${[0, 1, 2, 3].map(idx => `<span class="w-2 h-2 rounded-full ${idx < ts.attemptsLeft ? "bg-current" : "bg-current opacity-20"}"></span>`).join("")}
              </span>
            </span>
          </div>
        </div>

        <!-- Vietnamese Sentence Prompt + Audio Controls -->
        <div class="text-center space-y-3">
          <div class="text-xl sm:text-2xl font-extrabold text-ink-900 leading-snug max-w-2xl mx-auto">“${escapeHtml(exVi)}”</div>
          <div class="flex flex-wrap items-center justify-center gap-2">
            <button type="button" id="fcTileSpeakBtn" class="px-3.5 py-1.5 rounded-full bg-honey-50 hover:bg-honey-100 border border-honey-200 text-xs font-extrabold text-honey-700 inline-flex items-center gap-1.5">
              <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-volume-2"/></svg> Nghe câu mẫu (Ctrl)
            </button>
            <button type="button" id="fcTileSpeakSlowBtn" class="px-3 py-1.5 rounded-full bg-cream-sand hover:bg-honey-100 text-xs font-extrabold text-ink-700 inline-flex items-center gap-1">
              <svg class="w-3.5 h-3.5 text-leaf-600" aria-hidden="true"><use href="#i-turtle"/></svg> 0.7x
            </button>
          </div>
        </div>

        <!-- DIRECT-CARET FULL SENTENCE TYPING STAGE -->
        <div id="fcStage4DirectStage" class="relative px-5 py-6 sm:px-7 sm:py-7 rounded-2xl bg-white border-2 ${
          isFinished
            ? (isRight ? "border-leaf-500 bg-leaf-50/35" : "border-rose-400 bg-rose-50/35")
            : ts.lastWrongAttemptInput
              ? "border-amber-400 bg-amber-50/20 focus-within:border-honey-500 focus-within:ring-4 focus-within:ring-honey-500/10"
              : "border-[#DFD2B5] focus-within:border-honey-500 focus-within:ring-4 focus-within:ring-honey-500/10"
        } cursor-text transition shadow-inner space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2 text-[11px] font-extrabold uppercase tracking-wider text-ink-400">
            <span>Tự nhập câu để luyện thêm (${ts.targetWords.length} từ — không bắt buộc):</span>
            <span class="normal-case font-semibold">Không cần gõ dấu câu cuối (${escapeHtml(ts.endPunct)})</span>
          </div>
          <input id="fcStage4HiddenInput" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"
            ${isFinished ? "disabled" : ""} value="${escapeHtml(ts.input || "")}"
            aria-label="Nhập câu tiếng Anh hoàn chỉnh"
            class="absolute opacity-0 w-px h-px top-4 left-4 pointer-events-none" />
          <div id="fcStage4Slots" class="min-h-[60px] flex flex-wrap items-baseline justify-center gap-x-3.5 gap-y-3 pt-1">
            ${buildDirectCaretHtml(targetBody, ts.input || "", ts.caretPos || 0, isFinished, true)}
            <span class="text-xl font-extrabold text-ink-500 select-none self-end pb-1.5" title="Dấu câu cuối tự động giữ sẵn">${escapeHtml(ts.endPunct)}</span>
          </div>
          ${!isFinished ? `<div class="text-center text-[11.5px] font-semibold text-ink-400 pt-2 border-t border-dashed border-cream-border/70">Không bắt buộc nhập hết câu • Bấm <strong class="text-leaf-700">Qua từ tiếp</strong> (hoặc <span class="font-mono text-ink-600">Enter</span> khi ô trống) để lưu Đã học • <span class="font-mono text-ink-600">Ctrl</span> nghe lại • <span class="font-mono text-ink-600">Enter</span> kiểm tra khi đã gõ</div>` : ""}
        </div>

        <!-- LIVE WORD-BY-WORD DIFF ON WRONG ATTEMPT (Attempts 1-3) -->
        ${!isFinished && ts.lastWrongAttemptInput ? `
          <div class="p-3.5 rounded-2xl bg-amber-50/90 border border-amber-300 space-y-2 animate-fade-slide">
            <div class="text-xs sm:text-sm font-extrabold text-amber-900">
              ✗ Chưa khớp hoàn toàn — Bạn còn <strong>${ts.attemptsLeft} lượt thử</strong>. Các từ màu xanh đã đúng, sửa lại phần gạch sóng màu đỏ nhé:
            </div>
            <div class="p-2.5 rounded-xl bg-white border border-amber-200">${buildWordDiffHtml(ts.lastWrongAttemptInput, ts.fullSentence)}</div>
          </div>
        ` : ""}

        <!-- RESULT BANNER (Correct OR Failed all 4 attempts) -->
        ${isFinished ? `
          <div class="p-4 rounded-2xl border animate-fade-slide ${isRight ? "bg-leaf-50 border-leaf-500/45" : "bg-rose-50 border-rose-300"} space-y-2">
            <div class="font-extrabold text-sm sm:text-base ${isRight ? "text-leaf-600" : "text-rose-700"}">
              ${isRight
                ? `✓ Xuất sắc! Từ "${card.en}" đã vượt qua đủ 4/4 chặng (Đạt 1/1) và kích hoạt lịch SRS!`
                : `✗ Hết 4 lượt thử — Đã thêm "${card.en}" vào Từ hay quên & xếp xuống cuối Chặng 4 để nhập lại!`}
            </div>
            <div class="p-3 rounded-xl bg-white border border-leaf-500/40 text-sm sm:text-base font-extrabold text-leaf-700">
              Đáp án đúng: ${escapeHtml(ts.fullSentence)}
            </div>
          </div>
        ` : ""}
      </div>

      <!-- Attached Stage 4 Action Dock -->
      <div class="px-5 sm:px-7 py-3.5 bg-[#F7F1E3] border-t border-[#E5DAC2] flex flex-wrap items-center justify-between gap-2.5">
        <div class="flex flex-wrap items-center gap-2">
          <button id="fcTileHintBtn" type="button" ${isFinished || ts.hintsLeft <= 0 ? "disabled" : ""}
            class="tactile-btn disabled:opacity-45 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-extrabold text-ink-900 flex items-center gap-1.5">
            <svg class="w-4 h-4 text-honey-600" aria-hidden="true"><use href="#i-lightbulb"/></svg>
            <span>${ts.hintsLeft > 0 ? `Gợi ý từ tiếp (${ts.hintsLeft}/3)` : "Hết gợi ý (0/3)"}</span>
          </button>
          <button id="fcTileResetBtn" type="button" ${isFinished ? "disabled" : ""}
            class="tactile-btn disabled:opacity-45 px-3 py-2 rounded-xl text-xs sm:text-sm font-bold text-ink-700 flex items-center gap-1">
            <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-rotate-ccw"/></svg> Nhập lại
          </button>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          ${!isFinished ? `
            <button id="fcTileSkipBtn" type="button"
              title="Bỏ qua nhập câu — vẫn đánh dấu từ này là Đã học"
              class="tactile-btn !bg-leaf-50 !border-leaf-500/40 text-leaf-700 hover:!bg-leaf-100 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold flex items-center gap-1.5">
              <span>Qua từ tiếp (Đã học)</span>
              <svg class="w-4 h-4" aria-hidden="true"><use href="#i-arrow-right"/></svg>
            </button>
            <button id="fcTileCheckBtn" type="button"
              class="tactile-btn-honey px-5 py-2.5 rounded-xl text-sm sm:text-base font-extrabold flex items-center gap-2">
              <svg class="w-4 h-4" aria-hidden="true"><use href="#i-check"/></svg> <span>Kiểm tra (Enter)</span>
            </button>
          ` : `
            <button id="fcNextAfterTileBtn" type="button" class="tactile-btn-honey px-6 py-2.5 rounded-xl text-sm sm:text-base font-extrabold flex items-center gap-2">
              <span class="keycap !bg-white/20 !border-white/40 !text-white">Enter</span>
              <span>Tiếp tục →</span>
            </button>
          `}
        </div>
      </div>
    </div>
  `;
}

function renderBatchOrUnitCompletionHtml(batches, batchTotal) {
  const fc = uiState.fcState;
  const deckTitle = getDeckTitle(fc.deckFilter);
  const hardCount = (fc.sessionHardIds || []).length;
  const instantCount = Math.max(0, batchTotal - hardCount);
  const durStr = formatElapsed(fc.completedDurationSec || 1);
  const hasNextBatch = fc.batchIdx < batches.length - 1;
  const nextStart = (fc.batchIdx + 1) * BATCH_SIZE + 1;
  const nextEnd = hasNextBatch ? nextStart + batches[fc.batchIdx + 1].length - 1 : 0;

  // LEVEL 2: 100% UNIT COMPLETION VIEW (Spec Section 5.3)
  if (fc.unitCompletedInfo) {
    const uInfo = fc.unitCompletedInfo;
    return `
      <div class="p-8 sm:p-11 text-center bg-[#FFFDF9] space-y-6 animate-fade-slide">
        <div class="flex justify-center">
          ${renderNyanIllustration("celebrate", { framed: true, className: "w-36 h-36 object-contain" })}
        </div>
        <div class="space-y-2.5 max-w-2xl mx-auto">
          <span class="px-4 py-1 rounded-full bg-leaf-500 text-white text-xs font-extrabold uppercase tracking-wider">✓ Hoàn thành 100% Bộ từ</span>
          <div class="font-hand text-base text-[#C2592B]">Tuyệt vời ông mặt trời! Nyan đội vương miện chúc mừng bạn ~</div>
          <h2 class="font-display text-2xl sm:text-3xl font-extrabold text-ink-900">Chúc mừng! Bạn đã hoàn thành 100% ${escapeHtml(uInfo.unitName)} (${uInfo.totalWords}/${uInfo.totalWords} từ)</h2>
          <p class="text-sm sm:text-base text-ink-700 leading-relaxed">
            Tất cả <strong>${uInfo.totalWords} từ</strong> đã được lưu vào kho <strong>Ôn tập ngắt quãng (SRS 5 Cấp độ)</strong> và sẽ tự động nhắc ôn lại vào <strong>04:00 sáng ngày mai</strong>.
          </p>
        </div>

        <div class="grid grid-cols-3 gap-3 max-w-lg mx-auto text-center">
          <div class="p-3.5 rounded-2xl bg-leaf-50 border border-leaf-500/30">
            <div class="text-2xl font-extrabold text-leaf-600">${instantCount}</div>
            <div class="text-xs font-bold text-ink-600">Thuộc ngay</div>
          </div>
          <div class="p-3.5 rounded-2xl bg-rose-50 border border-rose-200">
            <div class="text-2xl font-extrabold text-rose-700">${hardCount}</div>
            <div class="text-xs font-bold text-ink-600">Từ hay quên</div>
          </div>
          <div class="p-3.5 rounded-2xl bg-honey-50 border border-honey-200">
            <div class="text-2xl font-extrabold text-honey-700">${durStr}</div>
            <div class="text-xs font-bold text-ink-600">Thời gian đợt</div>
          </div>
        </div>

        ${uInfo.nextUnit ? `
          <div class="max-w-lg mx-auto p-4 rounded-2xl bg-[#FAF5E9] border border-[#DFD2B5] flex flex-col sm:flex-row items-center justify-between gap-3 text-left">
            <div>
              <div class="text-[11px] font-extrabold uppercase tracking-wider text-honey-700">Gợi ý học tiếp thông minh</div>
              <div class="font-extrabold text-base text-ink-900">Unit ${uInfo.nextUnit.unit}: ${escapeHtml(uInfo.nextUnit.shortName)} • ${uInfo.nextUnit.total} từ</div>
            </div>
            <button id="fcJumpNextUnitBtn" data-next-unit="${uInfo.nextUnit.unit}" type="button" class="tactile-btn-honey px-5 py-2.5 rounded-2xl font-extrabold text-sm whitespace-nowrap flex items-center gap-1.5">
              <span>Học tiếp Unit ${uInfo.nextUnit.unit} →</span>
            </button>
          </div>
        ` : ""}

        <div class="flex flex-wrap justify-center gap-3 pt-1">
          <button id="fcCompBackHubBtn" type="button" class="tactile-btn px-6 py-3 rounded-2xl text-ink-900 font-extrabold text-sm sm:text-base">Quay về Kho bộ từ vựng</button>
          <button id="fcRepeatBatchBtn" type="button" class="px-5 py-3 rounded-2xl bg-cream-sand hover:bg-[#E7DEC9] text-ink-800 font-bold text-sm">Luyện lại Đợt này</button>
        </div>
      </div>
    `;
  }

  // LEVEL 1: BATCH COMPLETION VIEW (Spec Section 5.2)
  return `
    <div class="p-8 sm:p-11 text-center bg-[#FFFDF9] space-y-6 animate-fade-slide">
      <div class="flex justify-center">
        ${renderNyanIllustration("celebrate", { framed: true, className: "w-32 h-32 object-contain" })}
      </div>
      <div class="space-y-2 max-w-xl mx-auto">
        <span class="px-3.5 py-1 rounded-full bg-honey-50 border border-honey-200 text-honey-700 text-xs font-extrabold uppercase">Hoàn thành Đợt ${fc.batchIdx + 1} (${batchTotal}/${batchTotal} từ) • ${escapeHtml(deckTitle)}</span>
        <div class="font-hand text-base text-[#C2592B]">Xịn xò quá! Nyan chấm 10 điểm chăm chỉ ~</div>
        <h2 class="font-display text-2xl sm:text-3xl font-extrabold text-ink-900">Xuất sắc! Toàn bộ ${batchTotal} từ đã vượt qua đủ 4/4 chặng!</h2>
        <p class="text-sm sm:text-base text-ink-600">Mọi từ trong đợt đã chuyển vào kho <strong>Đã học</strong> và cập nhật lịch ôn SRS 5 Cấp độ.</p>
      </div>

      <div class="grid grid-cols-3 gap-3 max-w-lg mx-auto text-center">
        <div class="p-3.5 rounded-2xl bg-leaf-50 border border-leaf-500/30">
          <div class="text-2xl font-extrabold text-leaf-600">${instantCount}</div>
          <div class="text-xs font-bold text-ink-600">Thuộc ngay</div>
        </div>
        <div class="p-3.5 rounded-2xl bg-rose-50 border border-rose-200">
          <div class="text-2xl font-extrabold text-rose-700">${hardCount}</div>
          <div class="text-xs font-bold text-ink-600">Cần lưu ý</div>
        </div>
        <div class="p-3.5 rounded-2xl bg-honey-50 border border-honey-200">
          <div class="text-2xl font-extrabold text-honey-700">${durStr}</div>
          <div class="text-xs font-bold text-ink-600">Thời gian đợt</div>
        </div>
      </div>

      <div class="flex flex-wrap justify-center gap-3 pt-2">
        ${hasNextBatch ? `
          <button id="fcNextBatchBtn" type="button" class="tactile-btn-honey px-7 py-3.5 rounded-2xl font-extrabold text-base flex items-center gap-2">
            <span class="keycap !bg-white/20 !border-white/40 !text-white">Enter</span>
            <span>Học tiếp Đợt ${fc.batchIdx + 2} (${nextStart}–${nextEnd}) →</span>
          </button>
        ` : ""}
        <button id="fcRepeatBatchBtn" type="button" class="tactile-btn px-5 py-3 rounded-2xl text-ink-900 font-bold text-sm sm:text-base">Luyện lại Đợt này</button>
        <button id="fcCompBackHubBtn" type="button" class="px-5 py-3 rounded-2xl bg-cream-sand hover:bg-[#E7DEC9] text-ink-800 font-bold text-sm sm:text-base">Danh sách bộ từ</button>
      </div>
    </div>
  `;
}

function bindVocabBannerControls(el, activeCard) {
  el.querySelectorAll(".fc-subview-btn").forEach(btn => btn.addEventListener("click", () => {
    playKeyClick();
    uiState.fcState.subView = btn.dataset.vsub;
    renderFlashcards();
  }));
  const autoBtn = document.getElementById("fcToggleAutoSpeakBtn");
  if (autoBtn) autoBtn.addEventListener("click", () => {
    playKeyClick();
    appState.autoSpeak = !appState.autoSpeak;
    saveState();
    renderFlashcards();
  });
  const accBtn = document.getElementById("fcToggleAccentBtn");
  if (accBtn) accBtn.addEventListener("click", () => {
    playKeyClick();
    appState.accent = appState.accent === "en-GB" ? "en-US" : "en-GB";
    saveState();
    renderFlashcards();
    if (activeCard) speakEnglish(activeCard.en, appState.accent);
  });
  const testBtn = document.getElementById("fcTestMechSoundBtn");
  if (testBtn) testBtn.addEventListener("click", () => {
    playKeyClick("a");
    setTimeout(() => playKeyClick("b"), 110);
    setTimeout(() => playKeyClick(" "), 230);
    setTimeout(() => playCorrectSound(), 420);
  });
  const addBtn = document.getElementById("openAddCustomVocabBtn");
  if (addBtn) addBtn.addEventListener("click", () => {
    const m = document.getElementById("customVocabModal");
    if (m) { m.classList.remove("hidden"); m.classList.add("flex"); document.getElementById("cvEnInput")?.focus(); }
  });
}

export function renderFlashcards() {
  const el = document.getElementById("view-flashcards");
  if (!el) return;
  appHooks.syncSidebarSubNav?.();
  const allCards = getAllVocabCards();
  const learnedCards = allCards.filter(c => isCardLearned(c.id));
  const unlearnedCards = allCards.filter(c => !isCardLearned(c.id));
  const bannerHtml = renderVocabBanner(learnedCards.length, unlearnedCards.length, allCards.length);

  // DICTIONARY SUB-TAB
  if (uiState.fcState.subView === "dictionary") {
    el.innerHTML = bannerHtml + '<div id="fcEmbeddedDictHost" class="space-y-6 mt-2"></div>';
    bindVocabBannerControls(el, null);
    renderDictionary(document.getElementById("fcEmbeddedDictHost"));
    return;
  }

  // DEDICATED 5-LEVEL SRS REVIEW SESSION
  if (uiState.fcState.subView === "srs_review") {
    renderSrsReviewView(el);
    return;
  }

  // HUB VIEW
  if (uiState.fcState.subView === "hub") {
    el.innerHTML = bannerHtml + renderVocabHubBody(allCards, learnedCards, unlearnedCards);
    bindVocabBannerControls(el, null);
    document.getElementById("fcScrollProgressBtn")?.addEventListener("click", () => {
      playKeyClick();
      document.getElementById("fcStatsTableAnchor")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    document.getElementById("fcStartSrsReviewBtn")?.addEventListener("click", (e) => {
      playKeyClick();
      const wantEarly = e.currentTarget?.dataset?.early === "1";
      openSrsReviewSession(wantEarly);
    });
    document.getElementById("fcStartSrsReviewBtn2")?.addEventListener("click", () => {
      playKeyClick();
      openSrsReviewSession(false);
    });
    document.getElementById("fcInlineEnableEarlyBtn")?.addEventListener("click", () => {
      playKeyClick();
      uiState.fcState.inlineSrsForceEarly = true;
      uiState.fcState.inlineSrsIdx = 0;
      uiState.fcState.inlineSrsRevealed = false;
      renderFlashcards();
    });

    // Inline Mini-Review Card controls inside Card 3 ("Hôm nay cần ôn")
    document.getElementById("fcInlineRevealBtn")?.addEventListener("click", () => {
      uiState.fcState.inlineSrsRevealed = true;
      playFlipSound();
      renderFlashcards();
    });
    document.getElementById("fcInlineSpeakBtn")?.addEventListener("click", (e) => {
      const txt = e.currentTarget?.dataset?.inlineSpeak;
      if (txt) speakEnglish(txt, appState.accent, 0.94);
    });
    el.querySelectorAll(".fc-inline-dot").forEach(btn => btn.addEventListener("click", () => {
      uiState.fcState.inlineSrsIdx = Number(btn.dataset.inlineDot);
      uiState.fcState.inlineSrsRevealed = false;
      playKeyClick();
      renderFlashcards();
    }));
    el.querySelectorAll(".fc-inline-rate-btn").forEach(btn => btn.addEventListener("click", () => {
      const q = Number(btn.dataset.inlineRate);
      const cid = btn.dataset.inlineCard;
      const next = applySrsRating(cid, q);
      if (q === 0) playWrongSound(); else playCorrectSound();
      if (q === 0 || uiState.fcState.inlineSrsForceEarly) {
        uiState.fcState.inlineSrsIdx = (uiState.fcState.inlineSrsIdx || 0) + 1;
      }
      uiState.fcState.inlineSrsRevealed = false;
      showToast(q === 0 ? `Hạ về Cấp ${next.level} (nhắc sau 10 phút)` : `Đã lưu vào Đã học & SRS → Cấp ${next.level}`, q === 0 ? "info" : "success");
      renderFlashcards();
    }));

    el.querySelectorAll(".fc-hub-tab-btn").forEach(btn => btn.addEventListener("click", () => {
      playKeyClick();
      uiState.fcState.hubViewTab = btn.dataset.hubTab;
      renderFlashcards();
    }));

    el.querySelectorAll(".fc-hub-kind-btn").forEach(btn => btn.addEventListener("click", () => {
      playKeyClick();
      uiState.fcState.hubKindFilter = btn.dataset.hubKind || "all";
      renderFlashcards();
    }));

    el.querySelectorAll(".fc-browse-kind-btn").forEach(btn => btn.addEventListener("click", () => {
      playKeyClick();
      uiState.fcState.bucketKindFilter = btn.dataset.browseKind || "all";
      uiState.fcState.bucketUnit = "all";
      uiState.fcState.subView = "unlearned";
      renderFlashcards();
      window.scrollTo({ top: 0, behavior: "smooth" });
    }));

    el.querySelectorAll(".hub-deck-btn").forEach(btn => btn.addEventListener("click", () => {
      playKeyClick();
      const kf = btn.dataset.openKind || uiState.fcState.hubKindFilter || "all";
      openDeckToStudy(btn.dataset.openDeck, null, { kindFilter: kf });
    }));
    return;
  }

  // LEARNED / UNLEARNED UNIFIED WORD LIST (Screenshot 2)
  if (uiState.fcState.subView === "learned" || uiState.fcState.subView === "unlearned") {
    const list = uiState.fcState.subView === "learned" ? learnedCards : unlearnedCards;
    el.innerHTML = bannerHtml + renderVocabBucketList(uiState.fcState.subView, list);
    bindVocabBannerControls(el, null);

    // Inline Quick-Add Input ("word = nghĩa tiếng Việt" OR open modal pre-filled!)
    const qaInp = document.getElementById("fcQuickAddInput");
    if (qaInp) {
      qaInp.addEventListener("keydown", e => {
        if (e.key.length === 1 || e.key === "Backspace" || e.key === " ") playKeyClick(e.key);
        if (e.key === "Enter") {
          e.preventDefault();
          const rawVal = qaInp.value.trim();
          if (!rawVal) return;
          if (rawVal.includes("=")) {
            const [enPart, ...viParts] = rawVal.split("=");
            const en = enPart.trim();
            const vi = viParts.join("=").trim();
            if (en && vi) {
              if (!Array.isArray(appState.customVocab)) appState.customVocab = [];
              const uVal = uiState.fcState.bucketUnit !== "all" ? Number(uiState.fcState.bucketUnit) : 1;
              const newId = `custom_${Date.now()}`;
              appState.customVocab.unshift({
                id: newId,
                unit: uVal,
                cat: "Tự tạo",
                en,
                ipa: "/.../",
                audio_url_us: "",
                audio_url_uk: "",
                vi,
                ex: `Example sentence with ${en}.`
              });
              touchStreak();
              saveState();
              playCorrectSound();
              showToast(`Đã thêm nhanh "${en}" = ${vi}!`, "success");
              renderFlashcards();
              // Background 1-time IPA + external audio URL lookup & cache
              lookupVocabAudioAndIpa(en).then(found => {
                if (!found) return;
                const target = (appState.customVocab || []).find(c => c.id === newId);
                if (!target) return;
                target.ipa = found.ipa_us || found.ipa_uk || target.ipa;
                target.audio_url_us = found.audio_url_us || "";
                target.audio_url_uk = found.audio_url_uk || "";
                saveState();
                if (uiState.currentTab === "flashcards") renderFlashcards();
              });
              return;
            }
          }
          // Open modal pre-filled with the typed English word
          const m = document.getElementById("customVocabModal");
          const enEl = document.getElementById("cvEnInput");
          const viEl = document.getElementById("cvViInput");
          if (m && enEl) {
            enEl.value = rawVal;
            m.classList.remove("hidden");
            m.classList.add("flex");
            (viEl || enEl).focus();
          }
        }
      });
    }

    el.querySelectorAll(".fc-bucket-status-pill").forEach(btn => btn.addEventListener("click", () => {
      playKeyClick();
      uiState.fcState.bucketStatusFilter = btn.dataset.bstatus;
      renderFlashcards();
    }));

    el.querySelectorAll(".fc-bucket-kind-pill").forEach(btn => btn.addEventListener("click", () => {
      playKeyClick();
      uiState.fcState.bucketKindFilter = btn.dataset.bkind || "all";
      renderFlashcards();
    }));

    const sInp = document.getElementById("fcBucketSearchInput");
    if (sInp) {
      sInp.addEventListener("keydown", e => { if (e.key.length === 1 || e.key === "Backspace" || e.key === " ") playKeyClick(e.key); });
      sInp.addEventListener("input", e => {
        uiState.fcState.bucketQuery = e.target.value;
        renderFlashcards();
        const fresh = document.getElementById("fcBucketSearchInput");
        if (fresh) { fresh.focus(); fresh.selectionStart = fresh.selectionEnd = fresh.value.length; }
      });
    }
    document.getElementById("fcBucketUnitSelect")?.addEventListener("change", e => { uiState.fcState.bucketUnit = e.target.value; renderFlashcards(); });
    document.getElementById("fcStartBucketStudyBtn")?.addEventListener("click", () => {
      playKeyClick();
      if (uiState.fcState.subView === "learned") {
        openSrsReviewSession();
      } else {
        const targetDeck = uiState.fcState.bucketUnit !== "all" ? `unit_${uiState.fcState.bucketUnit}` : "unlearned";
        openDeckToStudy(targetDeck, "unlearned", { kindFilter: uiState.fcState.bucketKindFilter || "all" });
      }
    });
    el.querySelectorAll(".ipa-speak-btn").forEach(btn => btn.addEventListener("click", () => {
      speakEnglish(btn.dataset.ipaSpeak, btn.dataset.lang || appState.accent, btn.dataset.rate ? Number(btn.dataset.rate) : undefined);
    }));
    el.querySelectorAll(".toggle-learned-btn").forEach(btn => btn.addEventListener("click", () => {
      playFlipSound();
      markCardLearnedManual(btn.dataset.toggleLearned, btn.dataset.targetLearned === "1");
      renderFlashcards();
    }));
    el.querySelectorAll(".fc-delete-custom-btn").forEach(btn => btn.addEventListener("click", () => {
      const id = btn.dataset.delCustom;
      appState.customVocab = (appState.customVocab || []).filter(c => c.id !== id);
      delete appState.srs[id];
      saveState();
      showToast("Đã xóa từ tự tạo.", "info");
      renderFlashcards();
    }));
    el.querySelectorAll(".fc-row-expand-btn").forEach(btn => btn.addEventListener("click", () => {
      const id = btn.dataset.expandWord;
      uiState.fcState.expandedBucketId = uiState.fcState.expandedBucketId === id ? null : id;
      renderFlashcards();
    }));
    return;
  }

  // ===== UNIFIED FULL-UNIT RANDOM 4-STAGE STUDY ROOM (NO BATCH 1/2/3 SPLITTING!) =====
  const counts = getSrsCounts();
  const fullDeckCards = getBaseDeckCards(uiState.fcState.deckFilter);
  const deckWordCnt = fullDeckCards.filter(c => getCardKind(c) === "word").length;
  const deckPhraseCnt = fullDeckCards.filter(c => getCardKind(c) === "phrase").length;
  const activeKindFilter = uiState.fcState.kindFilter || "all";
  const baseDeckCards = getKindScopedDeckCards(uiState.fcState.deckFilter, activeKindFilter);
  const deckLearnedCnt = baseDeckCards.filter(c => isCardLearned(c.id)).length;
  const deckUnlearnedCnt = Math.max(0, baseDeckCards.length - deckLearnedCnt);
  const deckPool = getDeckPool(uiState.fcState.deckFilter);
  const batches = getBatchesForDeck(uiState.fcState.deckFilter);
  const card = allCards.find(c => c.id === uiState.fcState.activeCardId);
  const batchTotal = uiState.fcState.batchIds.length;
  const activeDeckTitle = getDeckTitle(uiState.fcState.deckFilter);
  const activeFilter = uiState.fcState.studyStatusFilter || "unlearned";

  let bodyHtml = "";
  if (batchTotal === 0) {
    const isAllUnitLearned = activeFilter === "unlearned" && baseDeckCards.length > 0 && deckUnlearnedCnt === 0;
    bodyHtml = isAllUnitLearned ? `
      <div class="p-8 sm:p-12 text-center bg-[#FFFDF9] space-y-5 animate-fade-slide">
        <div class="w-16 h-16 rounded-full bg-leaf-100 text-leaf-600 flex items-center justify-center mx-auto">
          <svg class="w-9 h-9" aria-hidden="true"><use href="#i-trophy"/></svg>
        </div>
        <div class="space-y-1.5 max-w-lg mx-auto">
          <span class="px-3 py-1 rounded-full bg-leaf-500 text-white text-xs font-extrabold uppercase">✓ Hoàn thành 100%</span>
          <h2 class="text-2xl font-extrabold text-ink-900">Bạn đã học hết ${baseDeckCards.length}/${baseDeckCards.length} từ trong bộ này!</h2>
          <p class="text-sm text-ink-600">Mọi từ đã được lưu vào kho <strong>Đã học</strong> và Hộp SRS 5 Cấp độ. Bạn có thể ôn SRS (Thẻ + Gõ) hoặc học lại ngẫu nhiên cả bộ.</p>
        </div>
        <div class="flex flex-wrap justify-center gap-2.5">
          <button id="fcUnitDoneSrsBtn" type="button" class="tactile-btn-honey px-5 py-2.5 rounded-2xl text-sm font-extrabold">Ôn SRS (Thẻ + Gõ) →</button>
          <button id="fcUnitStudyAllAgainBtn" type="button" class="tactile-btn px-5 py-2.5 rounded-2xl text-sm font-extrabold text-ink-900">Học lại cả ${baseDeckCards.length} từ (Ngẫu nhiên)</button>
          <button id="fcEmptyBackHubBtn" type="button" class="px-5 py-2.5 rounded-2xl bg-cream-sand text-ink-800 text-sm font-bold">← Về bảng thống kê</button>
        </div>
      </div>
    ` : `
      <div class="p-10 sm:p-12 text-center bg-[#FFFDF9] space-y-4">
        <div class="text-xl font-extrabold text-ink-900">Chưa có từ vựng nào trong mục lọc này!</div>
        <p class="text-sm text-ink-500 max-w-md mx-auto">Hãy chuyển sang mục <strong>Chưa học (${deckUnlearnedCnt})</strong> hoặc <strong>Tất cả (${baseDeckCards.length})</strong>.</p>
        <div class="flex flex-wrap justify-center gap-2">
          <button id="fcUnitStudyAllAgainBtn" type="button" class="tactile-btn-honey px-5 py-2.5 rounded-2xl text-sm font-extrabold">Xem tất cả (${baseDeckCards.length} từ)</button>
          <button id="fcEmptyBackHubBtn" type="button" class="tactile-btn px-5 py-2.5 rounded-2xl text-sm font-extrabold text-ink-900">← Về Kho từ vựng</button>
        </div>
      </div>
    `;
  } else if (uiState.fcState.batchDone) {
    bodyHtml = renderBatchOrUnitCompletionHtml(batches, batchTotal);
  } else if (card) {
    bodyHtml = render4StageStudyCard(card);
  }

  el.innerHTML = `
    <div class="max-w-4xl mx-auto rounded-[28px] border border-cream-border bg-white shadow-nyan overflow-hidden">
      <!-- Band 1: Strictly Synced Context Header (Single Unit Selector + Concise Learned Progress Pill) -->
      <div class="px-3.5 sm:px-5 py-2.5 sm:py-3 bg-cream-bg border-b border-cream-border flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2 min-w-0">
          <button id="fcBackToHubBtn" type="button" class="min-h-[34px] px-3 py-1 rounded-full bg-white hover:bg-honey-50 border border-cream-border text-xs sm:text-[13px] font-extrabold text-ink-900 inline-flex items-center gap-1.5 shadow-xs transition shrink-0">
            <svg class="w-4 h-4" aria-hidden="true"><use href="#i-arrow-left"/></svg> Kho từ
          </button>
          <select id="fcDeckSelect" aria-label="Đổi nhanh bộ từ vựng" class="min-h-[34px] max-w-[185px] sm:max-w-[260px] rounded-full border border-cream-border bg-white px-3 py-1 text-xs font-extrabold text-ink-900 focus:outline-none focus:border-honey-500 shadow-xs">
            ${UNIT_DECK_META.map(m => {
              const uCards = allCards.filter(v => v.unit === m.unit);
              const uL = uCards.filter(v => isCardLearned(v.id)).length;
              return `<option value="unit_${m.unit}" ${uiState.fcState.deckFilter === "unit_" + m.unit ? "selected" : ""}>U${m.unit}: ${m.shortName} (${uL}/${uCards.length})</option>`;
            }).join("")}
            <option value="unlearned" ${uiState.fcState.deckFilter === "unlearned" ? "selected" : ""}>Tất cả chưa học (${unlearnedCards.length})</option>
            <option value="learned" ${uiState.fcState.deckFilter === "learned" ? "selected" : ""}>Tất cả đã học (${learnedCards.length})</option>
            <option value="lapses" ${uiState.fcState.deckFilter === "lapses" ? "selected" : ""}>Từ hay quên</option>
            <option value="all" ${uiState.fcState.deckFilter === "all" ? "selected" : ""}>Tổng hợp ${counts.total} từ</option>
          </select>
        </div>

        <div class="flex items-center gap-1.5">
          <span id="fcActiveDeckContextLabel" class="px-2.5 py-1 rounded-full bg-leaf-50 border border-leaf-500/35 text-leaf-700 text-xs font-extrabold tabular-nums whitespace-nowrap">
            Đã học ${deckLearnedCnt}/${baseDeckCards.length}
          </span>
          <button id="fcToggleAutoSpeakBtn" type="button" title="Bật/tắt tự đọc" class="min-h-[34px] px-2.5 py-1 rounded-full border text-xs font-extrabold transition inline-flex items-center gap-1 ${appState.autoSpeak ? "bg-white border-leaf-500/40 text-leaf-600" : "bg-white/75 border-cream-border text-ink-500"}">
            <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-volume-2"/></svg>
          </button>
          <button id="fcToggleAccentBtn" type="button" class="min-h-[34px] px-2.5 py-1 rounded-full bg-white border border-cream-border text-xs font-extrabold text-ink-900 hover:bg-honey-50">
            ${appState.accent === "en-GB" ? "UK" : "US"}
          </button>
        </div>
      </div>

      <!-- Band 2: Full-Unit Controls (NO Batch 1/2/3! Status Filter + Shuffle + Visual Unit Tracker Table) -->
      <div class="px-4 sm:px-6 py-2.5 bg-white border-b border-cream-border space-y-2.5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-2">
            <div class="inline-flex rounded-full bg-cream-bg p-0.5 border border-cream-border">
              ${[
                ["all", `Tất cả (${fullDeckCards.length})`],
                ["word", `Từ vựng (${deckWordCnt})`],
                ["phrase", `Cụm từ (${deckPhraseCnt})`]
              ].map(([val, lbl]) => `
                <button type="button" data-kindfilter="${val}" class="fc-kindfilter-btn min-h-[34px] px-3 py-1 rounded-full text-xs font-extrabold transition ${
                  activeKindFilter === val ? "bg-honey-500 text-white shadow-xs" : "text-ink-600 hover:text-ink-900"
                }">${lbl}</button>
              `).join("")}
            </div>
            <div class="inline-flex rounded-full bg-cream-bg p-0.5 border border-cream-border">
              ${[
                ["unlearned", `Chưa học (${deckUnlearnedCnt})`],
                ["learned", `Đã học (${deckLearnedCnt})`],
                ["all", `Tất cả (${baseDeckCards.length})`]
              ].map(([val, lbl]) => `
                <button type="button" data-stfilter="${val}" class="fc-stfilter-btn min-h-[34px] px-3 py-1 rounded-full text-xs font-extrabold transition ${
                  activeFilter === val ? "bg-ink-900 text-white shadow-xs" : "text-ink-600 hover:text-ink-900"
                }">${lbl}</button>
              `).join("")}
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <button id="fcShuffleUnitBtn" type="button" class="min-h-[36px] px-3 py-1 rounded-full bg-honey-50 hover:bg-honey-100 border border-honey-200 text-honey-700 text-xs font-extrabold inline-flex items-center gap-1.5 transition" title="Trộn ngẫu nhiên thứ tự các từ trong phiên">
              <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-shuffle"/></svg>
              <span>Trộn ngẫu nhiên</span>
            </button>
            <button id="toggleBatchPreviewBtn" type="button" class="min-h-[36px] px-3.5 py-1 rounded-full ${uiState.fcState.showBatchPreview ? "bg-ink-900 text-white" : "bg-cream-sand hover:bg-[#E7DEC9] text-ink-900"} text-xs font-extrabold inline-flex items-center gap-1.5 transition">
              <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-list"/></svg>
              <span>${uiState.fcState.showBatchPreview ? "Ẩn bảng theo dõi" : `Bảng theo dõi (${baseDeckCards.length} từ)`}</span>
            </button>
          </div>
        </div>

        ${uiState.fcState.showBatchPreview ? `
          <div id="fcUnitWordTracker" class="pt-2 border-t border-dashed border-cream-border space-y-2 animate-fade-slide">
            <div class="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-ink-500">
              <span>Bấm <strong>Học</strong> để nhảy thẳng tới từ đó, hoặc bấm trạng thái để đánh dấu Đã học / Chưa học thủ công.</span>
              <span class="tabular-nums text-leaf-700 font-extrabold">Đã học: ${deckLearnedCnt}/${baseDeckCards.length} • Chưa học: ${deckUnlearnedCnt}</span>
            </div>
            <div class="max-h-[320px] overflow-y-auto custom-scroll rounded-2xl border border-cream-border divide-y divide-cream-border/75">
              ${baseDeckCards.map((w, wi) => {
                const learned = isCardLearned(w.id);
                const srsW = learned ? getCardSrs(w.id) : null;
                const isCur = card && w.id === card.id;
                const curStage = uiState.fcState.wordStages?.[w.id] || 1;
                return `
                  <div class="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs ${isCur ? "bg-honey-50/85" : learned ? "bg-leaf-50/35" : "bg-white"}">
                    <div class="flex items-center gap-2 min-w-0 flex-1">
                      <button type="button" data-pspeak="${escapeHtml(w.en)}" class="preview-speak-btn p-1.5 rounded-full bg-honey-50 text-honey-600 hover:bg-honey-100 shrink-0"><svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-volume-2"/></svg></button>
                      <span class="text-[11px] font-bold text-ink-400 w-5 tabular-nums">${wi + 1}.</span>
                      <div class="min-w-0">
                        <div class="flex flex-wrap items-center gap-1.5">
                          <span class="font-extrabold text-ink-900">${formatEnWithPosHtml(w, "text-[11px] font-bold text-honey-700 ml-1")}</span>
                          ${renderKindBadge(w)}
                          <span class="font-mono text-[11px] text-honey-700">${w.ipa}</span>
                          ${isCur ? `<span class="px-1.5 py-0.5 rounded bg-honey-500 text-white text-[10px] font-extrabold">Đang học • Chặng ${curStage}/4</span>` : ""}
                        </div>
                        <div class="text-[11.5px] text-ink-500 truncate">${escapeHtml(w.vi)}</div>
                      </div>
                    </div>
                    <div class="flex items-center gap-1.5 shrink-0">
                      <button type="button" data-tracker-toggle="${w.id}" data-tracker-learned="${learned ? "1" : "0"}"
                        class="fc-tracker-toggle-btn px-2.5 py-1 rounded-full text-[11px] font-extrabold border transition ${
                          learned
                            ? "bg-leaf-100 hover:bg-rose-50 border-leaf-300 text-leaf-700 hover:text-rose-700"
                            : "bg-white hover:bg-leaf-50 border-cream-border text-ink-600 hover:text-leaf-700"
                        }" title="${learned ? "Bấm để chuyển lại Chưa học" : "Bấm để đánh dấu Đã học"}">
                        ${learned ? `✓ Đã học (C${srsW?.level || 1})` : "Chưa học"}
                      </button>
                      ${!isCur ? `<button type="button" data-tracker-jump="${w.id}" class="fc-tracker-jump-btn px-2.5 py-1 rounded-full bg-white hover:bg-honey-500 hover:text-white border border-cream-border text-ink-800 text-[11px] font-extrabold transition">Học →</button>` : ""}
                    </div>
                  </div>
                `;
              }).join("")}
            </div>
          </div>
        ` : ""}
      </div>

      ${bodyHtml}
    </div>
  `;

  // Bind common controls
  bindVocabBannerControls(el, card);
  document.getElementById("fcBackToHubBtn")?.addEventListener("click", () => { playKeyClick(); uiState.fcState.subView = "hub"; renderFlashcards(); });
  document.getElementById("fcEmptyBackHubBtn")?.addEventListener("click", () => { uiState.fcState.subView = "hub"; renderFlashcards(); });
  document.getElementById("fcUnitDoneSrsBtn")?.addEventListener("click", () => { playKeyClick(); openSrsReviewSession(true); });
  document.getElementById("fcUnitStudyAllAgainBtn")?.addEventListener("click", () => {
    playKeyClick();
    uiState.fcState.studyStatusFilter = "all";
    buildFlashcardQueue(true, { reshuffle: true });
    renderFlashcards();
    const nextC = getAllVocabCards().find(c => c.id === uiState.fcState.activeCardId);
    autoSpeakCardIfEnabled(nextC);
  });
  el.querySelectorAll(".fc-kindfilter-btn").forEach(btn => btn.addEventListener("click", () => {
    playKeyClick();
    uiState.fcState.kindFilter = btn.dataset.kindfilter || "all";
    buildFlashcardQueue(false);
    renderFlashcards();
    const nextC = getAllVocabCards().find(c => c.id === uiState.fcState.activeCardId);
    autoSpeakCardIfEnabled(nextC);
  }));
  el.querySelectorAll(".fc-stfilter-btn").forEach(btn => btn.addEventListener("click", () => {
    playKeyClick();
    uiState.fcState.studyStatusFilter = btn.dataset.stfilter;
    buildFlashcardQueue(false);
    renderFlashcards();
    const nextC = getAllVocabCards().find(c => c.id === uiState.fcState.activeCardId);
    autoSpeakCardIfEnabled(nextC);
  }));
  document.getElementById("fcDeckSelect")?.addEventListener("change", e => {
    openDeckToStudy(e.target.value, null, { kindFilter: uiState.fcState.kindFilter || "all" });
  });
  document.getElementById("fcShuffleUnitBtn")?.addEventListener("click", () => {
    playKeyClick();
    uiState.fcState.shuffleEnabled = true;
    buildFlashcardQueue(true, { reshuffle: true });
    showToast("Đã trộn ngẫu nhiên toàn bộ từ trong phiên!", "info");
    renderFlashcards();
    const nextC = getAllVocabCards().find(c => c.id === uiState.fcState.activeCardId);
    autoSpeakCardIfEnabled(nextC);
  });
  document.getElementById("toggleBatchPreviewBtn")?.addEventListener("click", () => {
    uiState.fcState.showBatchPreview = !uiState.fcState.showBatchPreview;
    renderFlashcards();
  });
  el.querySelectorAll(".preview-speak-btn").forEach(btn => btn.addEventListener("click", () => speakEnglish(btn.dataset.pspeak)));
  el.querySelectorAll(".fc-tracker-toggle-btn").forEach(btn => btn.addEventListener("click", () => {
    const id = btn.dataset.trackerToggle;
    const wasLearned = btn.dataset.trackerLearned === "1";
    markCardLearnedManual(id, !wasLearned);
    playKeyClick();
    if (!wasLearned) {
      uiState.fcState.wordStages[id] = 5;
      uiState.fcState.queue = (uiState.fcState.queue || []).filter(x => x !== id);
      if (uiState.fcState.activeCardId === id) {
        pickNextStageCard(id);
      } else {
        persistVocabStudySession();
      }
      showToast("Đã lưu vào kho Đã học!", "success");
    } else {
      buildFlashcardQueue(false);
      showToast("Đã chuyển lại vào kho Chưa học.", "info");
    }
    renderFlashcards();
  }));
  el.querySelectorAll(".fc-tracker-jump-btn").forEach(btn => btn.addEventListener("click", () => {
    const targetId = btn.dataset.trackerJump;
    const learned = isCardLearned(targetId);
    if (learned && uiState.fcState.studyStatusFilter === "unlearned") {
      uiState.fcState.studyStatusFilter = "all";
    }
    playKeyClick();
    buildFlashcardQueue(false, { jumpToCardId: targetId });
    renderFlashcards();
    const nextC = getAllVocabCards().find(c => c.id === uiState.fcState.activeCardId);
    autoSpeakCardIfEnabled(nextC);
  }));

  // Completion Screen Bindings
  if (uiState.fcState.batchDone) {
    document.getElementById("fcRepeatBatchBtn")?.addEventListener("click", () => {
      uiState.fcState.studyStatusFilter = "all";
      buildFlashcardQueue(true, { reshuffle: true });
      renderFlashcards();
      const nextC = getAllVocabCards().find(c => c.id === uiState.fcState.activeCardId);
      autoSpeakCardIfEnabled(nextC);
    });
    document.getElementById("fcCompBackHubBtn")?.addEventListener("click", () => {
      uiState.fcState.subView = "hub";
      renderFlashcards();
    });
    const jumpNextU = document.getElementById("fcJumpNextUnitBtn");
    if (jumpNextU) {
      jumpNextU.addEventListener("click", () => {
        openDeckToStudy(`unit_${jumpNextU.dataset.nextUnit}`);
      });
    }
    return;
  }
  if (!card) return;

  const st = getActiveCardDisplayStage(card.id);

  // ===== STAGE 1 BINDINGS =====
  if (st === 1) {
    document.getElementById("toggleHideMeaningBtn")?.addEventListener("click", () => {
      uiState.fcState.hideMeaningFlip = !uiState.fcState.hideMeaningFlip; uiState.fcState.flipped = false; renderFlashcards();
    });
    document.getElementById("fcSpeakFrontIpaBtn")?.addEventListener("click", () => speakEnglish(card.en, appState.accent, 0.94));
    document.getElementById("fcSpeakFrontUsBtn")?.addEventListener("click", () => speakEnglish(card.en, "en-US", 0.94));
    document.getElementById("fcSpeakFrontUkBtn")?.addEventListener("click", () => speakEnglish(card.en, "en-GB", 0.94));
    document.getElementById("fcSpeakFrontSlowBtn")?.addEventListener("click", () => speakEnglish(card.en, appState.accent, 0.65));
    document.getElementById("fcSpeakExBackBtn")?.addEventListener("click", () => speakEnglish(getAcceptedSentences(card.ex)[0]));
    document.getElementById("fcRevealBtn")?.addEventListener("click", () => { uiState.fcState.flipped = true; playFlipSound(); renderFlashcards(); });
    document.getElementById("fcMarkKnownNowBtn")?.addEventListener("click", () => {
      markCardLearnedManual(card.id, true);
      uiState.fcState.wordStages[card.id] = 5;
      playCorrectSound();
      showToast(`✓ Đã lưu "${card.en}" vào Đã học & SRS!`, "success");
      advanceSeamlessFlow();
    });
    el.querySelectorAll(".fc-r1-btn").forEach(btn => btn.addEventListener("click", () => {
      if (btn.dataset.r1Act === "again") {
        pushWordToEndOfStage(card.id, 1, null);
        playFlipSound();
      } else {
        uiState.fcState.wordStages[card.id] = 2;
        playFlipSound();
      }
      advanceSeamlessFlow();
    }));
    return;
  }

  // ===== STAGE 2 (MCQ) BINDINGS =====
  if (st === 2) {
    document.getElementById("toggleMcqDirBtn")?.addEventListener("click", () => {
      const order = ["en_vi", "vi_en", "audio_ipa"];
      uiState.fcState.direction = order[(order.indexOf(uiState.fcState.direction) + 1) % order.length];
      resetActiveCardUi(); renderFlashcards(); autoSpeakCardIfEnabled(card);
    });
    document.getElementById("fcMcqSpeakBtn")?.addEventListener("click", () => speakEnglish(card.en, "en-US", 0.94));
    document.getElementById("fcMcqSpeakUkBtn")?.addEventListener("click", () => speakEnglish(card.en, "en-GB", 0.94));
    document.getElementById("fcMcqSpeakSlowBtn")?.addEventListener("click", () => speakEnglish(card.en, appState.accent, 0.65));
    document.getElementById("fcMcqIpaBtn")?.addEventListener("click", () => speakEnglish(card.en, appState.accent, 0.94));
    document.getElementById("fcMcqSpeakAfterBtn")?.addEventListener("click", () => speakEnglish(card.en, appState.accent, 0.94));

    el.querySelectorAll(".fc-mcq-btn").forEach(btn => btn.addEventListener("click", () => {
      if (uiState.fcState.mcqSelected !== null) return;
      const idx = Number(btn.dataset.fcmcq);
      uiState.fcState.checkedStage = 2;
      uiState.fcState.mcqSelected = idx;
      const isRight = uiState.fcState.mcqOptions[idx]?.id === card.id;
      if (isRight) {
        uiState.fcState.mcqCorrectCount += 1;
        uiState.fcState.combo += 1;
        uiState.fcState.wordStages[card.id] = 3;
        playCorrectSound();
      } else {
        pushWordToEndOfStage(card.id, 2, null);
        playWrongSound();
      }
      renderFlashcards();
      autoSpeakCardIfEnabled(card, card.en, 0.94);
    }));

    const nextBtn = document.getElementById("fcNextAfterMcqBtn");
    if (nextBtn) {
      nextBtn.addEventListener("click", () => advanceSeamlessFlow());
      nextBtn.focus();
    }
    return;
  }

  // ===== STAGE 3 (WORD TYPING) BINDINGS =====
  if (st === 3) {
    const targetStr = card.en;
    document.getElementById("fcOpenSoundMixerBtn")?.addEventListener("click", ev => { ev.stopPropagation(); toggleSoundPopover(true); });
    document.getElementById("fcRwIpaSpeakBtn")?.addEventListener("click", () => speakEnglish(card.en, appState.accent, 0.94));
    document.getElementById("fcRewriteSpeakSlowBtn")?.addEventListener("click", () => speakEnglish(targetStr, appState.accent, 0.65));
    document.getElementById("fcRewriteSpeakSentenceBtn")?.addEventListener("click", () => speakEnglish(targetStr, appState.accent, 0.94));
    document.getElementById("fcRewriteHintBtn")?.addEventListener("click", () => { uiState.fcState.rewriteHint = !uiState.fcState.rewriteHint; renderFlashcards(); });
    document.getElementById("fcRewriteModelBtn")?.addEventListener("click", () => { uiState.fcState.rewriteShowModel = !uiState.fcState.rewriteShowModel; renderFlashcards(); });

    const submitWordTyping = () => {
      if (uiState.fcState.rewriteResult !== null) return;
      const userNorm = normalizeSentence(uiState.fcState.rewriteInput);
      const isCorrect = userNorm.length > 0 && userNorm === normalizeSentence(card.en);
      uiState.fcState.checkedStage = 3;
      uiState.fcState.rewriteResult = isCorrect ? "correct" : "wrong";
      uiState.fcState.attemptCount += 1;
      if (isCorrect) {
        uiState.fcState.correctAttemptCount += 1;
        uiState.fcState.combo += 1;
        uiState.fcState.wordStages[card.id] = 4; // Advance to Stage 4 (Self Sentence Typing)!
        playCorrectSound();
      } else {
        pushWordToEndOfStage(card.id, 3, null);
        playWrongSound();
      }
      renderFlashcards();
      autoSpeakCardIfEnabled(card, card.en, 0.94);
    };

    document.getElementById("fcSubmitRewriteBtn")?.addEventListener("click", submitWordTyping);
    const nextBtn = document.getElementById("fcNextAfterRewriteBtn");
    if (nextBtn) {
      nextBtn.addEventListener("click", () => advanceSeamlessFlow());
      nextBtn.focus();
    }

    const stageEl = document.getElementById("fcDirectStage");
    const hiddenInp = document.getElementById("fcDirectHiddenInput");
    const slotsEl = document.getElementById("fcDirectSlots");
    if (hiddenInp && slotsEl && uiState.fcState.rewriteResult === null) {
      const syncCaretVisual = () => {
        uiState.fcState.rewriteInput = hiddenInp.value;
        uiState.fcState.caretPos = typeof hiddenInp.selectionStart === "number" ? hiddenInp.selectionStart : hiddenInp.value.length;
        slotsEl.innerHTML = buildDirectCaretHtml(targetStr, uiState.fcState.rewriteInput, uiState.fcState.caretPos, false);
      };
      hiddenInp.focus();
      const initPos = Math.max(0, Math.min(hiddenInp.value.length, uiState.fcState.caretPos || hiddenInp.value.length));
      hiddenInp.setSelectionRange(initPos, initPos);

      stageEl.addEventListener("mousedown", e => {
        e.preventDefault();
        hiddenInp.focus();
        const chEl = e.target.closest("[data-cidx]");
        const slEl = e.target.closest("[data-slot-end]");
        let targetIdx = hiddenInp.value.length;
        if (chEl) {
          const idx = Number(chEl.dataset.cidx);
          const rect = chEl.getBoundingClientRect();
          targetIdx = (e.clientX > rect.left + rect.width / 2) ? Math.min(hiddenInp.value.length, idx + 1) : Math.min(hiddenInp.value.length, idx);
        } else if (slEl) {
          targetIdx = Math.min(hiddenInp.value.length, Number(slEl.dataset.slotEnd));
        }
        hiddenInp.setSelectionRange(targetIdx, targetIdx);
        syncCaretVisual();
      });

      hiddenInp.addEventListener("input", syncCaretVisual);
      hiddenInp.addEventListener("keyup", e => {
        if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) syncCaretVisual();
      });
      hiddenInp.addEventListener("keydown", e => {
        if (e.key === "Enter") { e.preventDefault(); submitWordTyping(); }
        else if (e.key === "Control") { speakEnglish(targetStr, appState.accent, 0.94); }
        else if (e.key === "Alt") { e.preventDefault(); uiState.fcState.rewriteShowModel = !uiState.fcState.rewriteShowModel; renderFlashcards(); }
        else if (e.key.length === 1 || e.key === "Backspace" || e.key === "Delete" || e.key === " ") { playKeyClick(e.key); }
        if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) requestAnimationFrame(syncCaretVisual);
      });
    }
    return;
  }

  // ===== STAGE 4 (SELF SENTENCE TYPING) BINDINGS =====
  const ts = uiState.fcState.tileState;
  const targetBody = ts.targetWords.join(" ");
  document.getElementById("fcTileSpeakBtn")?.addEventListener("click", () => speakEnglish(ts.fullSentence, appState.accent, 0.92));
  document.getElementById("fcTileSpeakSlowBtn")?.addEventListener("click", () => speakEnglish(ts.fullSentence, appState.accent, 0.68));
  document.getElementById("fcTileHintBtn")?.addEventListener("click", useTileHint);
  document.getElementById("fcTileResetBtn")?.addEventListener("click", () => {
    if (!ts || ts.result !== null) return;
    ts.input = "";
    ts.caretPos = 0;
    ts.lastWrongAttemptInput = null;
    playFlipSound();
    renderFlashcards();
  });
  document.getElementById("fcTileSkipBtn")?.addEventListener("click", skipTileSentenceAsLearned);
  document.getElementById("fcTileCheckBtn")?.addEventListener("click", checkTileSentence);
  const nextTileBtn = document.getElementById("fcNextAfterTileBtn");
  if (nextTileBtn) {
    nextTileBtn.addEventListener("click", () => advanceSeamlessFlow());
    nextTileBtn.focus();
  }

  const s4Stage = document.getElementById("fcStage4DirectStage");
  const s4Hidden = document.getElementById("fcStage4HiddenInput");
  const s4Slots = document.getElementById("fcStage4Slots");
  if (s4Stage && s4Hidden && s4Slots && ts.result === null) {
    const syncS4Caret = () => {
      ts.input = s4Hidden.value;
      ts.caretPos = typeof s4Hidden.selectionStart === "number" ? s4Hidden.selectionStart : s4Hidden.value.length;
      s4Slots.innerHTML = buildDirectCaretHtml(targetBody, ts.input, ts.caretPos, false, true)
        + `<span class="text-xl font-extrabold text-ink-500 select-none self-end pb-1.5" title="Dấu câu cuối tự động giữ sẵn">${escapeHtml(ts.endPunct)}</span>`;
    };
    s4Hidden.focus();
    const initPos = Math.max(0, Math.min(s4Hidden.value.length, ts.caretPos || s4Hidden.value.length));
    s4Hidden.setSelectionRange(initPos, initPos);

    s4Stage.addEventListener("mousedown", e => {
      e.preventDefault();
      s4Hidden.focus();
      const chEl = e.target.closest("[data-cidx]");
      const slEl = e.target.closest("[data-slot-end]");
      let targetIdx = s4Hidden.value.length;
      if (chEl) {
        const idx = Number(chEl.dataset.cidx);
        const rect = chEl.getBoundingClientRect();
        targetIdx = (e.clientX > rect.left + rect.width / 2) ? Math.min(s4Hidden.value.length, idx + 1) : Math.min(s4Hidden.value.length, idx);
      } else if (slEl) {
        targetIdx = Math.min(s4Hidden.value.length, Number(slEl.dataset.slotEnd));
      }
      s4Hidden.setSelectionRange(targetIdx, targetIdx);
      syncS4Caret();
    });

    s4Hidden.addEventListener("input", syncS4Caret);
    s4Hidden.addEventListener("keyup", e => {
      if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) syncS4Caret();
    });
    s4Hidden.addEventListener("keydown", e => {
      if (e.key === "Enter") {
        e.preventDefault();
        if (!String(s4Hidden.value || "").trim()) skipTileSentenceAsLearned();
        else checkTileSentence();
      }
      else if (e.key === "Control") { speakEnglish(ts.fullSentence, appState.accent, 0.92); }
      else if (e.key.length === 1 || e.key === "Backspace" || e.key === "Delete" || e.key === " ") { playKeyClick(e.key); }
      if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) requestAnimationFrame(syncS4Caret);
    });
  }
}

/* ============================================================================
   DICTIONARY & COLLOCATIONS VIEW
   ============================================================================ */
export function renderDictionary(hostEl = null) {
  const el = hostEl || document.getElementById("fcEmbeddedDictHost") || document.getElementById("view-dictionary");
  if (!el) return;
  const q = uiState.dictState.query.trim().toLowerCase();
  const dKind = uiState.dictState.kindFilter || "all";
  const allDictCards = getAllVocabCards();
  const unitScopedDict = allDictCards.filter(v => uiState.dictState.unitFilter === "all" || String(v.unit) === uiState.dictState.unitFilter);
  const dictWordCnt = unitScopedDict.filter(v => getCardKind(v) === "word").length;
  const dictPhraseCnt = unitScopedDict.filter(v => getCardKind(v) === "phrase").length;
  let filtered = unitScopedDict.filter(v => {
    if (dKind !== "all" && getCardKind(v) !== dKind) return false;
    if (!q) return true;
    return v.en.toLowerCase().includes(q) || v.vi.toLowerCase().includes(q) || v.cat.toLowerCase().includes(q) || v.ex.toLowerCase().includes(q) || (v.pos || "").toLowerCase().includes(q);
  });
  if (filtered.length === 0) filtered = [];
  let selected = filtered.find(v => v.id === uiState.dictState.selectedId) || filtered[0] || allDictCards[0];
  if (selected) uiState.dictState.selectedId = selected.id;

  const sameUnitWords = selected ? db.VOCAB_CARDS.filter(v => v.unit === selected.unit && v.id !== selected.id).slice(0, 6) : [];
  const sameCatWords = selected ? db.VOCAB_CARDS.filter(v => v.cat === selected.cat && v.id !== selected.id).slice(0, 6) : [];
  const srs = selected ? getCardSrs(selected.id) : null;
  const primaryEx = selected ? getAcceptedSentences(selected.ex)[0] : "";

  el.innerHTML = `
    <div class="paper-card-tan p-5 sm:p-6 space-y-4">
      <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div class="flex items-center gap-2.5 shrink-0">
          <div class="w-10 h-10 rounded-xl bg-white border border-cream-border flex items-center justify-center text-honey-600 shadow-sm">
            <svg class="w-5 h-5" aria-hidden="true"><use href="#i-book-open"/></svg>
          </div>
          <h1 class="text-2xl sm:text-3xl font-extrabold text-ink-900 tracking-tight">Từ điển<span class="text-honey-500">.</span></h1>
        </div>
        <div class="relative flex-1">
          <svg class="w-5 h-5 text-ink-400 absolute left-4 top-1/2 -translate-y-1/2" aria-hidden="true"><use href="#i-search"/></svg>
          <input id="dictSearchInput" type="text" value="${escapeHtml(uiState.dictState.query)}"
            placeholder="Gõ từ tiếng Anh hoặc tiếng Việt trong PEN301..."
            class="w-full pl-11 pr-4 py-3 rounded-full bg-white border border-cream-border text-sm sm:text-base font-medium text-ink-900 focus:outline-none focus:border-honey-500 shadow-sm" />
        </div>
        <button id="dictClearBtn" type="button" class="tactile-btn px-5 py-2.5 rounded-2xl text-sm font-extrabold text-ink-900 shrink-0">
          ${q ? "Xóa lọc" : `${filtered.length} từ`}
        </button>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-2">
          ${[["all", `Tất cả (${allDictCards.length})`], ["1", "U1"], ["2", "U2"], ["3", "U3"], ["4", "U4"], ["5", "U5"], ["6", "U6"], ["7", "U7"], ["8", "U8"], ["9", "U9"], ["10", "U10"]].map(([val, lbl]) => `
            <button type="button" data-dunit="${val}" class="dict-unit-btn px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-bold transition ${
              uiState.dictState.unitFilter === val ? "bg-ink-900 text-white shadow-sm" : "bg-white/90 text-ink-700 hover:bg-white border border-cream-border"
            }">${lbl}</button>
          `).join("")}
        </div>
        <div class="inline-flex rounded-full bg-white p-0.5 border border-cream-border shadow-xs">
          ${[
            ["all", `Tất cả (${unitScopedDict.length})`],
            ["word", `Từ vựng (${dictWordCnt})`],
            ["phrase", `Cụm từ (${dictPhraseCnt})`]
          ].map(([val, lbl]) => `
            <button type="button" data-dkind="${val}" class="dict-kind-btn px-3 py-1 rounded-full text-xs font-extrabold transition ${
              dKind === val ? "bg-honey-500 text-white shadow-xs" : "text-ink-600 hover:text-ink-900"
            }">${lbl}</button>
          `).join("")}
        </div>
      </div>
    </div>

    ${filtered.length === 0 ? `
      <div class="paper-card p-10 text-center text-ink-500">
        Không tìm thấy từ nào khớp với "<strong>${escapeHtml(uiState.dictState.query)}</strong>". Hãy thử từ khóa khác.
      </div>
    ` : `
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div class="lg:col-span-8 paper-card p-6 sm:p-9 space-y-6 mt-2">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div class="space-y-2">
              <div class="flex flex-wrap items-center gap-2.5">
                <h2 class="text-3xl sm:text-5xl font-extrabold text-ink-900 tracking-tight">${formatEnWithPosHtml(selected)}</h2>
                ${renderKindBadge(selected)}
                <span class="px-3 py-1 rounded-full bg-cream-sand text-ink-700 text-xs font-extrabold">Unit ${selected.unit}</span>
                <span class="px-3 py-1 rounded-full bg-leaf-100 text-leaf-600 text-xs font-extrabold">${selected.cat}</span>
              </div>
            </div>
            <button id="dictPracticeUnitBtn" type="button" class="tactile-btn-honey px-4 py-2 rounded-xl text-xs sm:text-sm font-extrabold flex items-center gap-1.5">
              <svg class="w-4 h-4" aria-hidden="true"><use href="#i-sparkles"/></svg> Luyện Unit ${selected.unit}
            </button>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <button type="button" id="dictSpeakUkBtn" class="flex items-center justify-between gap-2 px-4 py-3 rounded-2xl bg-cream-bg border border-cream-border hover:border-honey-400 transition">
              <span class="flex items-center gap-2 min-w-0">
                <span class="px-2 py-0.5 rounded-full border border-ink-400 text-[11px] font-extrabold text-ink-700">UK</span>
                <span class="font-mono text-xs sm:text-sm font-bold text-ink-700 truncate">${selected.ipa}</span>
              </span>
              <svg class="w-4 h-4 text-ink-500 shrink-0" aria-hidden="true"><use href="#i-volume-2"/></svg>
            </button>
            <button type="button" id="dictSpeakUsBtn" class="flex items-center justify-between gap-2 px-4 py-3 rounded-2xl bg-cream-bg border border-cream-border hover:border-honey-400 transition">
              <span class="flex items-center gap-2 min-w-0">
                <span class="px-2 py-0.5 rounded-full border border-honey-500 text-[11px] font-extrabold text-honey-600">US</span>
                <span class="font-mono text-xs sm:text-sm font-bold text-ink-700 truncate">${selected.ipa}</span>
              </span>
              <svg class="w-4 h-4 text-honey-600 shrink-0" aria-hidden="true"><use href="#i-volume-2"/></svg>
            </button>
            <button type="button" id="dictSpeakSlowBtn" class="flex items-center justify-between gap-2 px-4 py-3 rounded-2xl bg-leaf-50 border border-leaf-100 hover:border-leaf-500 transition">
              <span class="flex items-center gap-2 min-w-0">
                <span class="px-2 py-0.5 rounded-full bg-leaf-500 text-white text-[11px] font-extrabold">0.7x</span>
                <span class="text-xs sm:text-sm font-extrabold text-leaf-600 truncate">Đọc chậm IPA</span>
              </span>
              <svg class="w-4 h-4 text-leaf-600 shrink-0" aria-hidden="true"><use href="#i-turtle"/></svg>
            </button>
          </div>

          <div class="space-y-2">
            <div class="text-2xl sm:text-3xl font-extrabold text-ink-900">${escapeHtml(selected.vi)}</div>
            ${selected.contrast ? `<div class="px-4 py-2.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs sm:text-sm font-bold text-amber-900 leading-relaxed">⚠️ ${escapeHtml(selected.contrast)}</div>` : ""}
            <p class="text-sm sm:text-base text-ink-700 leading-relaxed">Từ vựng nhóm <strong>${selected.cat}</strong> — <strong>Connectivity 2 Unit ${selected.unit}</strong>. Trạng thái SRS: <strong>${srs?.lastReviewed ? `Cấp ${srs.level}/5 (giãn cách ${srs.interval_days} ngày)` : "Chưa học"}</strong>.</p>
          </div>

          <div class="p-5 rounded-2xl bg-white border border-cream-border space-y-3.5">
            <div class="flex items-center gap-2.5">
              <span class="w-7 h-7 rounded-full border-2 border-ink-900 flex items-center justify-center text-xs font-extrabold text-ink-900">1</span>
              <span class="font-extrabold text-base sm:text-lg text-ink-900">${escapeHtml(selected.vi)}</span>
            </div>
            <div class="p-4 rounded-xl bg-cream-bg border border-cream-border/80 flex items-start justify-between gap-3">
              <p class="text-sm sm:text-base text-ink-900 leading-relaxed">${highlightWordInSentence(primaryEx, selected.en)}</p>
              <button type="button" id="dictSpeakExBtn" class="p-2 rounded-full bg-honey-50 hover:bg-honey-100 text-honey-600 shrink-0" title="Nghe câu ví dụ">
                <svg class="w-4 h-4" aria-hidden="true"><use href="#i-volume-2"/></svg>
              </button>
            </div>
          </div>

          <div class="pt-2 border-t border-cream-border space-y-2.5">
            <div class="text-xs font-extrabold uppercase text-ink-400">Danh sách từ đang lọc (${filtered.length} từ)</div>
            <div class="flex flex-wrap gap-2 max-h-44 overflow-y-auto custom-scroll pr-1">
              ${filtered.map(w => `
                <button type="button" data-dsel="${w.id}" class="cv-auto-card dict-pick-btn px-3 py-1.5 rounded-xl text-xs sm:text-sm font-bold border transition ${
                  w.id === selected.id ? "bg-honey-500 text-white border-honey-500" : "bg-white text-ink-700 border-cream-border hover:bg-honey-50"
                }">${escapeHtml(w.en)}${w.pos ? ` <span class="text-[11px] opacity-80">(${escapeHtml(w.pos)})</span>` : ""}</button>
              `).join("")}
            </div>
          </div>
        </div>

        <div class="lg:col-span-4 space-y-5 mt-2">
          <div class="paper-card-tan p-5 space-y-3">
            <div class="flex items-center gap-2">
              <svg class="w-5 h-5 text-honey-600" aria-hidden="true"><use href="#i-layers"/></svg>
              <h3 class="font-extrabold text-lg text-ink-900">Cùng Unit ${selected.unit}<span class="text-honey-500">.</span></h3>
            </div>
            <div class="space-y-2">
              ${sameUnitWords.map(w => `
                <button type="button" data-dsel="${w.id}" class="cv-auto-card dict-pick-btn w-full text-left p-3 rounded-2xl bg-white/95 hover:bg-white border border-cream-border transition flex items-center justify-between gap-2">
                  <div class="min-w-0">
                    <div class="font-extrabold text-sm text-ink-900 truncate">${formatEnWithPosHtml(w, "text-[11px] font-bold text-honey-700 ml-1")} <span class="font-mono text-xs text-honey-600 font-semibold">${w.ipa}</span></div>
                    <div class="text-xs text-ink-500 truncate">${escapeHtml(w.vi)}</div>
                  </div>
                  <svg class="w-4 h-4 text-ink-400 shrink-0" aria-hidden="true"><use href="#i-chevron-right"/></svg>
                </button>
              `).join("")}
            </div>
          </div>

          <div class="paper-card-sky p-5 space-y-3">
            <div class="flex items-center gap-2">
              <svg class="w-5 h-5 text-[#3B76AD]" aria-hidden="true"><use href="#i-sparkles"/></svg>
              <h3 class="font-extrabold text-lg text-ink-900">Cùng nhóm ${selected.cat}<span class="text-[#3B76AD]">.</span></h3>
            </div>
            <div class="space-y-2">
              ${(sameCatWords.length ? sameCatWords : db.VOCAB_CARDS.slice(0, 5)).map(w => `
                <button type="button" data-dsel="${w.id}" class="cv-auto-card dict-pick-btn w-full text-left p-3 rounded-2xl bg-white/95 hover:bg-white border border-[#CFE1F0] transition flex items-center justify-between gap-2">
                  <div class="min-w-0">
                    <div class="font-extrabold text-sm text-ink-900 truncate">${formatEnWithPosHtml(w, "text-[11px] font-bold text-honey-700 ml-1")}</div>
                    <div class="text-xs text-ink-500 truncate">${escapeHtml(w.vi)}</div>
                  </div>
                  <svg class="w-4 h-4 text-ink-400 shrink-0" aria-hidden="true"><use href="#i-chevron-right"/></svg>
                </button>
              `).join("")}
            </div>
          </div>
        </div>
      </div>
    `}
  `;

  const inp = document.getElementById("dictSearchInput");
  inp.addEventListener("keydown", e => { if (e.key.length === 1 || e.key === "Backspace" || e.key === " ") playKeyClick(e.key); });
  inp.addEventListener("input", e => {
    uiState.dictState.query = e.target.value;
    renderDictionary();
    const fresh = document.getElementById("dictSearchInput");
    if (fresh) { fresh.focus(); fresh.selectionStart = fresh.selectionEnd = fresh.value.length; }
  });
  document.getElementById("dictClearBtn").addEventListener("click", () => {
    uiState.dictState.query = "";
    uiState.dictState.unitFilter = "all";
    uiState.dictState.kindFilter = "all";
    renderDictionary();
  });
  el.querySelectorAll(".dict-unit-btn").forEach(btn => btn.addEventListener("click", () => {
    uiState.dictState.unitFilter = btn.dataset.dunit;
    renderDictionary();
  }));
  el.querySelectorAll(".dict-kind-btn").forEach(btn => btn.addEventListener("click", () => {
    uiState.dictState.kindFilter = btn.dataset.dkind || "all";
    renderDictionary();
  }));
  el.querySelectorAll(".dict-pick-btn").forEach(btn => btn.addEventListener("click", () => {
    uiState.dictState.selectedId = btn.dataset.dsel;
    renderDictionary();
  }));
  document.getElementById("dictSpeakUkBtn")?.addEventListener("click", () => speakEnglish(selected.en, "en-GB"));
  document.getElementById("dictSpeakUsBtn")?.addEventListener("click", () => speakEnglish(selected.en, "en-US"));
  document.getElementById("dictSpeakSlowBtn")?.addEventListener("click", () => speakEnglish(selected.en, appState.accent, 0.65));
  document.getElementById("dictSpeakExBtn")?.addEventListener("click", () => speakEnglish(primaryEx, "en-US"));
  document.getElementById("dictPracticeUnitBtn")?.addEventListener("click", () => {
    openDeckToStudy(`unit_${selected.unit}`, "all");
  });
}
