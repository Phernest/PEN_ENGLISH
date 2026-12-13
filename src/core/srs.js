import { db } from "./data-loader.js";
import { appState, DAY_MS, getTodayStr, getAllVocabCards, getTotalVocabCount, touchStreak, saveState, updateDynamicNavCounts, appendVocabHistory } from "./store.js";

export const SRS_SESSION_MAX = 25; // Anti-burnout cap: 20–30 cards per review session
const TEN_MIN_MS = 10 * 60 * 1000;
const TWELVE_HR_MS = 12 * 3600 * 1000;

/**
 * Normalize legacy or partial SRS records into the unified 5-level Leitner schema
 * while preserving legacy keys (reps, interval, ease, due, lapses, lastReviewed)
 * for 100% backward compatibility with existing localStorage & JSON backups.
 */
export function normalizeSrsRecord(raw) {
  if (!raw || typeof raw !== "object" || !raw.lastReviewed) {
    return {
      level: 1,
      interval_days: 0,
      ease_factor: 2.5,
      due_at: 0,
      wrong_count: 0,
      status: "unlearned",
      // Legacy aliases
      reps: 0,
      interval: 0,
      ease: 2.5,
      due: 0,
      lapses: 0,
      lastReviewed: 0
    };
  }
  const ease = Math.max(1.3, Number(raw.ease_factor ?? raw.ease ?? 2.5));
  const intervalDays = Number(raw.interval_days ?? raw.interval ?? 0);
  const wrongCount = Number(raw.wrong_count ?? raw.lapses ?? 0);
  const dueAt = Number(raw.due_at ?? raw.due ?? 0);
  let level = Number(raw.level);
  if (!Number.isFinite(level) || level < 1 || level > 5) {
    if (intervalDays >= 18) level = 5;
    else if (intervalDays >= 7) level = 4;
    else if (intervalDays >= 3) level = 3;
    else if (intervalDays >= 1) level = 2;
    else level = 1;
  }
  const status = raw.status === "mastered" || level >= 4 ? "mastered" : "learning";
  return {
    level,
    interval_days: intervalDays,
    ease_factor: +ease.toFixed(2),
    due_at: dueAt,
    wrong_count: wrongCount,
    status,
    reps: Number(raw.reps ?? level),
    interval: intervalDays,
    ease: +ease.toFixed(2),
    due: dueAt,
    lapses: wrongCount,
    lastReviewed: Number(raw.lastReviewed || 0)
  };
}

export function getCardSrs(cardId) {
  return normalizeSrsRecord(appState.srs[cardId]);
}

/**
 * Snap a long-term due date (>= 1 day) to 04:00:00 AM local time so cards are always
 * ready the next morning instead of drifting to late-night timestamps.
 */
export function computeLocal4amDue(daysAhead, nowMs = Date.now()) {
  const roundedDays = Math.max(1, Math.round(daysAhead));
  const d = new Date(nowMs);
  // If studying after midnight before 04:00 AM, treat "today" as the previous study day
  // so 1 day ahead still lands on the upcoming 04:00 AM (+1 calendar day from study day).
  const baseDate = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 4, 0, 0, 0);
  if (d.getHours() < 4) {
    baseDate.setDate(baseDate.getDate() - 1);
  }
  baseDate.setDate(baseDate.getDate() + roundedDays);
  return baseDate.getTime();
}

/**
 * Compute next 5-level SRS state for quality:
 * 0 = Quên rồi | 1 = Mơ hồ | 2 = Đã nhớ | 3 = Quá dễ
 * Options: { applyFuzz: boolean, nowMs: number }
 */
export function computeNextSrs(cardState, quality, opts = {}) {
  const now = opts.nowMs || Date.now();
  const applyFuzz = opts.applyFuzz !== false;
  const cur = normalizeSrsRecord(cardState);
  const curLevel = cur.lastReviewed ? cur.level : 1;
  const curInterval = cur.interval_days || 0;
  const ease = cur.ease_factor || 2.5;
  const wrongCount = cur.wrong_count || 0;

  let nextLevel = curLevel;
  let nextInterval = 0;
  let nextEase = ease;
  let nextWrong = wrongCount;
  let dueAt = now;

  if (quality === 0) {
    // Quên rồi
    nextLevel = curLevel >= 4 ? 2 : 1;
    nextInterval = 0;
    nextEase = Math.max(1.3, +(ease - 0.2).toFixed(2));
    nextWrong = wrongCount + 1;
    dueAt = now + TEN_MIN_MS;
  } else if (quality === 1) {
    // Mơ hồ
    nextLevel = curLevel;
    nextEase = Math.max(1.3, +(ease - 0.15).toFixed(2));
    if (curLevel === 1) {
      nextInterval = 0.5; // 12 hours
      dueAt = now + TWELVE_HR_MS;
    } else {
      const baseInt = Math.max(1, curInterval || (curLevel === 2 ? 1 : curLevel === 3 ? 3 : curLevel === 4 ? 7 : 18));
      nextInterval = Math.max(1, Math.round(baseInt * 1.2));
      const fuzzed = applyFuzz && nextInterval >= 4 ? Math.max(1, nextInterval + (Math.floor(Math.random() * 3) - 1)) : nextInterval;
      nextInterval = fuzzed;
      dueAt = computeLocal4amDue(nextInterval, now);
    }
  } else if (quality === 2) {
    // Đã nhớ
    nextLevel = Math.min(5, curLevel + 1);
    nextEase = ease;
    if (curLevel === 1) nextInterval = 1;
    else if (curLevel === 2) nextInterval = 3;
    else if (curLevel === 3) nextInterval = 7;
    else if (curLevel === 4) nextInterval = 18;
    else nextInterval = Math.max(18, Math.round(Math.max(18, curInterval) * ease));

    if (applyFuzz && nextInterval >= 4) {
      nextInterval = Math.max(2, nextInterval + (Math.floor(Math.random() * 3) - 1));
    }
    dueAt = computeLocal4amDue(nextInterval, now);
  } else {
    // 3 = Quá dễ
    nextLevel = curLevel === 1 ? 3 : Math.min(5, curLevel + 1);
    nextEase = +(ease + 0.15).toFixed(2);
    if (curLevel === 1) nextInterval = 3;
    else if (curLevel === 2) nextInterval = 6;
    else if (curLevel === 3) nextInterval = 14;
    else if (curLevel === 4) nextInterval = 35;
    else nextInterval = Math.max(35, Math.round(Math.max(35, curInterval) * ease * 1.3));

    if (applyFuzz && nextInterval >= 4) {
      nextInterval = Math.max(3, nextInterval + (Math.floor(Math.random() * 3) - 1));
    }
    dueAt = computeLocal4amDue(nextInterval, now);
  }

  const nextStatus = nextLevel >= 4 ? "mastered" : "learning";
  return {
    level: nextLevel,
    interval_days: nextInterval,
    ease_factor: +nextEase.toFixed(2),
    due_at: dueAt,
    wrong_count: nextWrong,
    status: nextStatus,
    // Legacy aliases kept strictly synchronized
    reps: quality === 0 ? 0 : Math.max(1, (cur.reps || 0) + 1),
    interval: nextInterval,
    ease: +nextEase.toFixed(2),
    due: dueAt,
    lapses: nextWrong,
    lastReviewed: now
  };
}

export function formatIntervalLabel(intervalDays, quality) {
  if (quality === 0 || intervalDays === 0) return "10 phút";
  if (intervalDays === 0.5) return "12 giờ";
  if (intervalDays < 1) return `${Math.max(1, Math.round(intervalDays * 24))} giờ`;
  const d = Math.round(intervalDays);
  if (d === 7) return "1 tuần";
  if (d === 14) return "2 tuần";
  if (d === 21) return "3 tuần";
  if (d === 30) return "1 tháng";
  return `${d} ngày`;
}

/**
 * Deterministic preview labels (no fuzz) for the 4 SRS rating buttons.
 */
export function previewSrsLabels(cardState) {
  return [0, 1, 2, 3].map(q => {
    const next = computeNextSrs(cardState, q, { applyFuzz: false });
    return {
      quality: q,
      level: next.level,
      interval_days: next.interval_days,
      label: formatIntervalLabel(next.interval_days, q)
    };
  });
}

/**
 * Mark a word as having passed all 4 learning stages of a batch.
 * Words with <= 1 mistake activate cleanly at Level 2 (due 04:00 AM tomorrow);
 * words with heavy mistakes start at Level 1 (due 04:00 AM tomorrow) with wrong_count incremented.
 */
export function graduateCardFromStudy(cardId, sessionMistakes = 0) {
  const cur = getCardSrs(cardId);
  const now = Date.now();
  const isClean = sessionMistakes <= 1;
  const targetLevel = cur.lastReviewed ? Math.min(5, Math.max(isClean ? 2 : 1, cur.level)) : (isClean ? 2 : 1);
  const intervalDays = targetLevel === 1 ? 1 : (cur.lastReviewed && cur.interval_days >= 3 ? cur.interval_days : 1);
  const dueAt = computeLocal4amDue(intervalDays, now);
  const nextWrong = cur.wrong_count + (sessionMistakes >= 2 ? 1 : 0);

  appState.srs[cardId] = {
    level: targetLevel,
    interval_days: intervalDays,
    ease_factor: cur.ease_factor || 2.5,
    due_at: dueAt,
    wrong_count: nextWrong,
    status: targetLevel >= 4 ? "mastered" : "learning",
    reps: Math.max(1, (cur.reps || 0) + 1),
    interval: intervalDays,
    ease: cur.ease_factor || 2.5,
    due: dueAt,
    lapses: nextWrong,
    lastReviewed: now
  };
  appendVocabHistory(cardId, "learned", { level: targetLevel });
  touchStreak();
  saveState();
}

/**
 * Record a mistake (e.g. failed all 4 attempts in Stage 4) so the word automatically
 * surfaces inside the "Từ hay quên" deck without breaking existing progress.
 */
export function recordVocabWrong(cardId) {
  const cur = getCardSrs(cardId);
  const now = Date.now();
  const nextWrong = (cur.wrong_count || 0) + 1;
  const nextLevel = cur.lastReviewed ? (cur.level >= 4 ? 2 : 1) : 1;
  appState.srs[cardId] = {
    ...cur,
    level: nextLevel,
    ease_factor: Math.max(1.3, +((cur.ease_factor || 2.5) - 0.15).toFixed(2)),
    ease: Math.max(1.3, +((cur.ease_factor || 2.5) - 0.15).toFixed(2)),
    wrong_count: nextWrong,
    lapses: nextWrong,
    status: cur.lastReviewed ? "learning" : cur.status,
    due_at: cur.lastReviewed ? now + TEN_MIN_MS : cur.due_at,
    due: cur.lastReviewed ? now + TEN_MIN_MS : cur.due
  };
  saveState();
}

/**
 * Ensure every card in a completed Unit is active in SRS (default level >= 2, due 04:00 AM tomorrow
 * unless marked with mistakes).
 */
export function activateUnitInSrs(unitCardIds, hardIdsSet = new Set()) {
  const now = Date.now();
  const tomorrow4am = computeLocal4amDue(1, now);
  let changed = false;
  unitCardIds.forEach(id => {
    const raw = appState.srs[id];
    const cur = normalizeSrsRecord(raw);
    if (!cur.lastReviewed) {
      const isHard = hardIdsSet.has(id);
      appState.srs[id] = {
        level: isHard ? 1 : 2,
        interval_days: 1,
        ease_factor: 2.5,
        due_at: tomorrow4am,
        wrong_count: isHard ? Math.max(1, cur.wrong_count) : cur.wrong_count,
        status: "learning",
        reps: 1,
        interval: 1,
        ease: 2.5,
        due: tomorrow4am,
        lapses: isHard ? Math.max(1, cur.wrong_count) : cur.wrong_count,
        lastReviewed: now
      };
      changed = true;
    }
  });
  if (changed) {
    touchStreak();
    saveState();
  }
}

export function getTodaySrsReviewedSet() {
  const today = getTodayStr();
  const log = appState.srsReviewLog;
  if (!log || log.date !== today || !Array.isArray(log.cardIds)) return new Set();
  return new Set(log.cardIds);
}

export function recordSrsReviewedToday(cardId) {
  const today = getTodayStr();
  if (!appState.srsReviewLog || appState.srsReviewLog.date !== today) {
    appState.srsReviewLog = { date: today, cardIds: [], totalRatings: 0 };
  }
  if (!appState.srsReviewLog.cardIds.includes(cardId)) {
    appState.srsReviewLog.cardIds.push(cardId);
  }
  appState.srsReviewLog.totalRatings = (appState.srsReviewLog.totalRatings || 0) + 1;
}

/**
 * Build a prioritized anti-burnout SRS review queue (capped at SRS_SESSION_MAX = 25):
 * 1) Due cards (due_at <= now) sorted by lowest level (Level 1 -> Level 5), then oldest due_at first.
 * 2) If none due and includeUpcomingFallback is true:
 *    - Prefer learned cards NOT yet reviewed in SRS today (so just-finished cards never repeat immediately!).
 *    - Only if includeAlreadyReviewedToday is true (explicit "Ôn sớm thêm"), include cards already reviewed today.
 */
export function buildPrioritizedSrsQueue(allCards, maxCount = SRS_SESSION_MAX, includeUpcomingFallback = false, includeAlreadyReviewedToday = false) {
  const now = Date.now();
  const reviewedToday = getTodaySrsReviewedSet();
  const due = [];
  const learnedNotToday = [];
  const learnedAll = [];
  allCards.forEach(c => {
    const raw = appState.srs[c.id];
    if (!raw || !raw.lastReviewed) return;
    const s = normalizeSrsRecord(raw);
    learnedAll.push({ card: c, s });
    if (s.due_at <= now) due.push({ card: c, s });
    else if (!reviewedToday.has(c.id)) learnedNotToday.push({ card: c, s });
  });

  const sorter = (a, b) => (a.s.level - b.s.level) || (a.s.due_at - b.s.due_at);
  due.sort(sorter);
  if (due.length > 0) return due.slice(0, maxCount).map(x => x.card);
  if (includeUpcomingFallback) {
    if (learnedNotToday.length > 0) {
      learnedNotToday.sort(sorter);
      return learnedNotToday.slice(0, maxCount).map(x => x.card);
    }
    if (includeAlreadyReviewedToday && learnedAll.length > 0) {
      learnedAll.sort(sorter);
      return learnedAll.slice(0, maxCount).map(x => x.card);
    }
  }
  return [];
}

export function getSrsCounts() {
  let due = 0, fresh = 0, learning = 0, mastered = 0;
  const levels = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  const now = Date.now();

  if (db.VOCAB_CARDS.length > 0) {
    const all = getAllVocabCards();
    all.forEach(c => {
      const raw = appState.srs[c.id];
      if (!raw || !raw.lastReviewed) {
        fresh++;
      } else {
        const s = normalizeSrsRecord(raw);
        levels[s.level] = (levels[s.level] || 0) + 1;
        if (s.due_at <= now) due++;
        if (s.status === "mastered" || s.level >= 4) mastered++;
        else learning++;
      }
    });
    return { due, fresh, learning, mastered, learned: learning + mastered, total: all.length, levels };
  }

  // Fast zero-JSON boot path
  const total = getTotalVocabCount();
  Object.values(appState.srs).forEach(raw => {
    if (!raw || !raw.lastReviewed) return;
    const s = normalizeSrsRecord(raw);
    levels[s.level] = (levels[s.level] || 0) + 1;
    if (s.due_at <= now) due++;
    if (s.status === "mastered" || s.level >= 4) mastered++;
    else learning++;
  });
  fresh = Math.max(0, total - learning - mastered);
  return { due, fresh, learning, mastered, learned: learning + mastered, total, levels };
}

export function updateNavDueBadge() {
  const counts = getSrsCounts();
  const badge = document.getElementById("navDueBadge");
  if (badge) {
    badge.textContent = String(counts.due);
    badge.classList.toggle("hidden", counts.due <= 0);
  }
  updateDynamicNavCounts();
}

export function applySrsRating(cardId, quality) {
  const next = computeNextSrs(getCardSrs(cardId), quality, { applyFuzz: true });
  appState.srs[cardId] = next;
  if (quality >= 1) recordSrsReviewedToday(cardId);
  appendVocabHistory(cardId, "reviewed", { level: next.level, quality });
  touchStreak();
  saveState();
  return next;
}

const UNIT_FALLBACK_TITLES = {
  1: "Making New Friends",
  2: "Sharing Life Experiences",
  3: "Talking about Movies",
  4: "Away from Home",
  5: "Looking Good",
  6: "Eating Well",
  7: "Driving Around",
  8: "Doing the Right Thing",
  9: "Enjoying the Arts",
  10: "Technology"
};

export function getWeakUnitsAnalytics() {
  const unitStats = {};
  for (let u = 1; u <= 10; u++) {
    const tu = db.THEORY_UNITS.find(x => x.unit === u);
    const su = db.UNIT_SUMMARY.find(x => x.unit === u);
    unitStats[u] = {
      unit: u,
      title: tu?.title || su?.title || UNIT_FALLBACK_TITLES[u] || `Unit ${u}`,
      total: 0,
      correct: 0
    };
  }

  db.QUIZ_QUESTIONS.forEach(q => {
    const rec = appState.quizProgress[q.id];
    if (rec && unitStats[q.unit]) {
      unitStats[q.unit].total++;
      if (rec.correct || rec.isCorrect) unitStats[q.unit].correct++;
    }
  });
  (appState.examHistory || []).forEach(h => {
    const map = h.unitStats || h.byUnit || {};
    Object.entries(map).forEach(([u, st]) => {
      const un = Number(u);
      if (unitStats[un]) {
        unitStats[un].total += st.total || 0;
        unitStats[un].correct += st.correct || 0;
      }
    });
  });

  return Object.values(unitStats)
    .filter(x => x.total > 0)
    .map(x => {
      const accuracy = Math.round((x.correct / x.total) * 100);
      return { ...x, attempted: x.total, accuracy, pct: accuracy };
    })
    .sort((a, b) => a.accuracy - b.accuracy || a.unit - b.unit);
}
