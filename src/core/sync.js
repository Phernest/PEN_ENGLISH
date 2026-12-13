import { ensureSupabaseClient, getSupabaseClient, isSupabaseConfigured, getCurrentUser } from "./supabase.js";
import { appState, replaceAppState, saveState } from "./store.js";

const SYNC_DEBOUNCE_MS = 1600;

export const syncStatus = {
  mode: isSupabaseConfigured ? "guest" : "local_only", // local_only | guest | syncing | synced | offline | error
  lastSyncedAt: null,
  lastError: ""
};

const statusListeners = new Set();
let syncTimer = null;
let isPullingOrPushing = false;
let pendingAfterBusy = false;

// Lightweight per-entity signature snapshots of what is currently confirmed in Supabase
let syncedSnap = createEmptySnap();

function createEmptySnap() {
  return {
    profile: "",
    srs: new Map(),
    quiz: new Map(),
    reading: new Map(),
    writing: new Map(),
    examIds: new Set(),
    notes: new Map(),
    guided: new Map(),
    customVocab: new Map()
  };
}

export function subscribeSyncStatus(fn) {
  statusListeners.add(fn);
  return () => statusListeners.delete(fn);
}

function setSyncStatus(mode, extra = {}) {
  syncStatus.mode = mode;
  if (extra.lastSyncedAt !== undefined) syncStatus.lastSyncedAt = extra.lastSyncedAt;
  if (extra.lastError !== undefined) syncStatus.lastError = extra.lastError;
  statusListeners.forEach(fn => {
    try { fn({ ...syncStatus }); } catch (e) {}
  });
}

function profileSignature(st) {
  return JSON.stringify({
    n: st.studentProfile?.fullName || "",
    c: st.studentProfile?.classCode || "",
    sc: st.streak?.count || 0,
    sl: st.streak?.lastDate || null,
    pm: st.planMode || "cram3",
    ac: st.accent || "en-US",
    sr: st.speechRate || 0.92,
    lb: !!st.leaderboardOptIn,
    pc: st.planChecks || {},
    cc: st.cramChecks || {},
    dr: st.diagnosticResult || null,
    cb: st.completedBatches || {},
    rl: st.srsReviewLog || {}
  });
}

function srsSignature(rec) {
  return `${rec.level || 1}|${rec.interval_days ?? rec.interval ?? 0}|${rec.ease_factor ?? rec.ease ?? 2.5}|${rec.due_at ?? rec.due ?? 0}|${rec.wrong_count ?? rec.lapses ?? 0}|${rec.status || ""}|${rec.reps || 0}|${rec.lastReviewed || 0}`;
}

function progSignature(rec) {
  return `${rec.selected}|${rec.correct ? 1 : 0}|${rec.updatedAt || 0}`;
}

function writingSignature(rec) {
  return `${rec.updatedAt || 0}|${(rec.text || "").length}|${JSON.stringify(rec.checkedBullets || {})}|${JSON.stringify(rec.rubric || {})}`;
}

function customVocabSignature(c) {
  return `${c.unit}|${c.cat || ""}|${c.en}|${c.ipa || ""}|${c.audio_url_us || ""}|${c.audio_url_uk || ""}|${c.vi}|${c.ex || ""}`;
}

function toIso(ts) {
  const n = Number(ts);
  return Number.isFinite(n) && n > 0 ? new Date(n).toISOString() : new Date().toISOString();
}

function fromIso(iso) {
  const t = Date.parse(iso || "");
  return Number.isFinite(t) ? t : 0;
}

function countWords(str) {
  const clean = String(str || "").trim();
  return clean ? clean.split(/\s+/).filter(Boolean).length : 0;
}

export function resetSyncSession() {
  if (syncTimer) { clearTimeout(syncTimer); syncTimer = null; }
  syncedSnap = createEmptySnap();
  setSyncStatus(isSupabaseConfigured ? "guest" : "local_only", { lastError: "" });
}

/**
 * Pull all normalized tables for `user`, smart-merge with local Guest `appState`
 * (newest `updated_at` / `lastReviewed` wins per row!), save locally, and push
 * any newer local rows back up to Supabase.
 */
export async function pullAndMergeFromCloud(user) {
  const supabase = await ensureSupabaseClient();
  if (!supabase || !user) return false;
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    setSyncStatus("offline");
    return false;
  }

  isPullingOrPushing = true;
  setSyncStatus("syncing", { lastError: "" });

  try {
    const uid = user.id;
    const [
      profRes,
      srsRes,
      quizRes,
      readRes,
      writeRes,
      examRes,
      notesRes,
      guidedRes,
      cvRes
    ] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", uid).maybeSingle(),
      supabase.from("user_srs_progress").select("*").eq("user_id", uid),
      supabase.from("user_quiz_progress").select("*").eq("user_id", uid),
      supabase.from("user_reading_progress").select("*").eq("user_id", uid),
      supabase.from("user_writing_drafts").select("*").eq("user_id", uid),
      supabase.from("user_exam_history").select("*").eq("user_id", uid).order("taken_at", { ascending: false }).limit(50),
      supabase.from("user_theory_notes").select("*").eq("user_id", uid),
      supabase.from("user_guided_progress").select("*").eq("user_id", uid),
      supabase.from("custom_vocab").select("*").eq("user_id", uid)
    ]);

    const firstErr = [profRes, srsRes, quizRes, readRes, writeRes, examRes, notesRes, guidedRes, cvRes].find(r => r.error)?.error;
    if (firstErr) throw firstErr;

    const merged = JSON.parse(JSON.stringify(appState));
    const snap = createEmptySnap();

    // 1. Profile merge (union checkboxes & batches, keep stronger streak, fill display name)
    const p = profRes.data;
    if (p) {
      if (!merged.studentProfile) merged.studentProfile = { fullName: "", classCode: "", dateStr: "" };
      if (!merged.studentProfile.fullName && p.display_name) merged.studentProfile.fullName = p.display_name;
      if (!merged.studentProfile.classCode && p.class_code) merged.studentProfile.classCode = p.class_code;
      if (typeof p.leaderboard_opt_in === "boolean") merged.leaderboardOptIn = p.leaderboard_opt_in;
      if (p.plan_mode === "cram3" || p.plan_mode === "full7") merged.planMode = p.plan_mode;
      if (p.accent === "en-US" || p.accent === "en-GB") merged.accent = p.accent;
      if (Number(p.speech_rate) > 0) merged.speechRate = Number(p.speech_rate);

      // Union planChecks, cramChecks, completedBatches (true wins)
      if (p.plan_checks && typeof p.plan_checks === "object") {
        merged.planChecks = { ...merged.planChecks };
        Object.entries(p.plan_checks).forEach(([k, v]) => { if (v) merged.planChecks[k] = true; });
      }
      if (p.cram_checks && typeof p.cram_checks === "object") {
        merged.cramChecks = { ...merged.cramChecks };
        Object.entries(p.cram_checks).forEach(([k, v]) => { if (v) merged.cramChecks[k] = true; });
      }
      if (p.completed_batches && typeof p.completed_batches === "object") {
        merged.completedBatches = { ...merged.completedBatches };
        Object.entries(p.completed_batches).forEach(([k, v]) => { if (v) merged.completedBatches[k] = true; });
      }
      if (p.diagnostic_result && (!merged.diagnosticResult || (p.diagnostic_result.completedAt || 0) > (merged.diagnosticResult.completedAt || 0))) {
        merged.diagnosticResult = p.diagnostic_result;
      }
      if (p.srs_review_log && (!merged.srsReviewLog?.date || (p.srs_review_log.date || "") > (merged.srsReviewLog.date || ""))) {
        merged.srsReviewLog = p.srs_review_log;
      } else if (p.srs_review_log && p.srs_review_log.date === merged.srsReviewLog?.date) {
        const unionIds = Array.from(new Set([...(merged.srsReviewLog.cardIds || []), ...(p.srs_review_log.cardIds || [])]));
        merged.srsReviewLog = {
          date: p.srs_review_log.date,
          cardIds: unionIds,
          totalRatings: Math.max(merged.srsReviewLog.totalRatings || 0, p.srs_review_log.totalRatings || 0)
        };
      }
      // Streak: keep newer lastDate, or max count on same date
      const locDate = merged.streak?.lastDate || "";
      const remDate = p.streak_last_date || "";
      if (remDate > locDate) {
        merged.streak = { count: p.streak_count || 0, lastDate: remDate };
      } else if (remDate === locDate && (p.streak_count || 0) > (merged.streak?.count || 0)) {
        merged.streak = { count: p.streak_count || 0, lastDate: remDate || null };
      }
      snap.profile = profileSignature({
        studentProfile: { fullName: p.display_name || "", classCode: p.class_code || "" },
        streak: { count: p.streak_count || 0, lastDate: p.streak_last_date || null },
        planMode: p.plan_mode,
        accent: p.accent,
        speechRate: Number(p.speech_rate || 0.92),
        leaderboardOptIn: !!p.leaderboard_opt_in,
        planChecks: p.plan_checks || {},
        cramChecks: p.cram_checks || {},
        diagnosticResult: p.diagnostic_result || null,
        completedBatches: p.completed_batches || {},
        srsReviewLog: p.srs_review_log || {}
      });
    }

    // 2. SRS Progress merge (newest lastReviewed wins)
    for (const r of (srsRes.data || [])) {
      const remoteObj = {
        level: r.level,
        interval_days: Number(r.interval_days || 0),
        ease_factor: Number(r.ease_factor || 2.5),
        due_at: Number(r.due_at || 0),
        wrong_count: Number(r.wrong_count || 0),
        status: r.status || "learning",
        reps: Number(r.reps || 0),
        interval: Number(r.interval_days || 0),
        ease: Number(r.ease_factor || 2.5),
        due: Number(r.due_at || 0),
        lapses: Number(r.wrong_count || 0),
        lastReviewed: Number(r.last_reviewed || 0)
      };
      snap.srs.set(r.card_id, srsSignature(remoteObj));
      const loc = merged.srs[r.card_id];
      if (!loc || (remoteObj.lastReviewed || 0) >= (loc.lastReviewed || 0)) {
        merged.srs[r.card_id] = remoteObj;
      }
    }

    // 3. Quiz Progress merge (newest updatedAt wins)
    for (const r of (quizRes.data || [])) {
      const rem = { selected: r.selected, correct: !!r.correct, updatedAt: fromIso(r.updated_at) };
      snap.quiz.set(r.question_id, progSignature(rem));
      const loc = merged.quizProgress[r.question_id];
      if (!loc || rem.updatedAt >= (loc.updatedAt || 0)) {
        merged.quizProgress[r.question_id] = rem;
      }
    }

    // 4. Reading Progress merge
    for (const r of (readRes.data || [])) {
      const rem = { selected: r.selected, correct: !!r.correct, updatedAt: fromIso(r.updated_at) };
      snap.reading.set(r.question_id, progSignature(rem));
      const loc = merged.readingProgress[r.question_id];
      if (!loc || rem.updatedAt >= (loc.updatedAt || 0)) {
        merged.readingProgress[r.question_id] = rem;
      }
    }

    // 5. Writing Drafts merge
    for (const r of (writeRes.data || [])) {
      const rem = {
        text: r.text || "",
        checkedBullets: r.checked_bullets || {},
        rubric: r.rubric || {},
        updatedAt: fromIso(r.updated_at)
      };
      snap.writing.set(r.topic_id, writingSignature(rem));
      const loc = merged.writingDrafts[r.topic_id];
      if (!loc || rem.updatedAt >= (loc.updatedAt || 0)) {
        merged.writingDrafts[r.topic_id] = rem;
      }
    }

    // 6. Exam History union by exam_id
    const examById = new Map();
    for (const h of (merged.examHistory || [])) {
      if (h && h.id) examById.set(h.id, h);
    }
    for (const r of (examRes.data || [])) {
      snap.examIds.add(r.exam_id);
      if (!examById.has(r.exam_id)) {
        examById.set(r.exam_id, {
          id: r.exam_id,
          title: r.title,
          date: Number(r.taken_at || 0),
          total: r.total,
          correct: r.correct,
          pct: r.pct,
          score10: Number(r.score10 || 0),
          elapsedMs: r.elapsed_ms,
          skillStats: r.skill_stats || {},
          unitStats: r.unit_stats || {}
        });
      }
    }
    merged.examHistory = Array.from(examById.values())
      .sort((a, b) => (b.date || 0) - (a.date || 0))
      .slice(0, 50);

    // 7. Theory Notes merge
    for (const r of (notesRes.data || [])) {
      const key = String(r.unit);
      snap.notes.set(key, r.note || "");
      const loc = (merged.theoryNotes[key] || "").trim();
      if (!loc && r.note) merged.theoryNotes[key] = r.note;
    }

    // 8. Guided Progress merge
    for (const r of (guidedRes.data || [])) {
      const rem = r.state && typeof r.state === "object" ? r.state : {};
      snap.guided.set(r.module_id, JSON.stringify(rem));
      const loc = merged.guidedProgress[r.module_id];
      if (!loc || (rem.completed && !loc.completed) || (rem.finalBestScore || 0) > (loc.finalBestScore || 0) || (rem.completedSteps?.length || 0) > (loc.completedSteps?.length || 0)) {
        merged.guidedProgress[r.module_id] = rem;
      }
    }

    // 9. Custom Vocab merge (respecting remote soft-delete)
    const cvById = new Map();
    const remoteDeleted = new Set();
    for (const r of (cvRes.data || [])) {
      if (r.deleted) {
        remoteDeleted.add(r.id);
        snap.customVocab.set(r.id, "__DELETED__");
        continue;
      }
      const card = {
        id: r.id,
        unit: r.unit,
        cat: r.cat || "Tự tạo",
        en: r.en,
        ipa: r.ipa || "/.../",
        audio_url_us: r.audio_url_us || "",
        audio_url_uk: r.audio_url_uk || "",
        vi: r.vi,
        ex: r.ex || `Example with ${r.en}.`
      };
      snap.customVocab.set(r.id, customVocabSignature(card));
      cvById.set(r.id, card);
    }
    for (const loc of (merged.customVocab || [])) {
      if (loc && loc.id && !remoteDeleted.has(loc.id) && !cvById.has(loc.id)) {
        cvById.set(loc.id, loc);
      }
    }
    merged.customVocab = Array.from(cvById.values());

    syncedSnap = snap;
    // Apply merged state locally WITHOUT re-triggering recursive pull
    replaceAppState(merged, { skipSync: true });
    isPullingOrPushing = false;

    // Immediately push any local Guest progress that is newer/missing on cloud!
    await pushDeltaToCloud(true);
    return true;
  } catch (err) {
    isPullingOrPushing = false;
    setSyncStatus("error", { lastError: err?.message || "Lỗi đồng bộ Supabase" });
    return false;
  }
}

/**
 * Push ONLY changed rows (delta diff against `syncedSnap`) to Supabase.
 */
export async function pushDeltaToCloud(forceImmediate = false) {
  const supabase = await ensureSupabaseClient();
  if (!supabase) return;
  const user = getCurrentUser();
  if (!user) {
    setSyncStatus("guest");
    return;
  }
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    setSyncStatus("offline");
    return;
  }
  if (isPullingOrPushing) {
    pendingAfterBusy = true;
    return;
  }

  const uid = user.id;
  const ops = [];
  const nextSnapUpdates = [];

  // 1. Profile delta
  const pSig = profileSignature(appState);
  if (pSig !== syncedSnap.profile) {
    const profilePayload = {
      id: uid,
      display_name: (appState.studentProfile?.fullName || user.user_metadata?.full_name || user.email?.split("@")[0] || "").slice(0, 60),
      class_code: (appState.studentProfile?.classCode || "").slice(0, 32),
      streak_count: appState.streak?.count || 0,
      streak_last_date: appState.streak?.lastDate || null,
      plan_mode: appState.planMode === "full7" ? "full7" : "cram3",
      accent: appState.accent === "en-GB" ? "en-GB" : "en-US",
      speech_rate: Number(appState.speechRate || 0.92),
      leaderboard_opt_in: !!appState.leaderboardOptIn,
      plan_checks: appState.planChecks || {},
      cram_checks: appState.cramChecks || {},
      diagnostic_result: appState.diagnosticResult || null,
      completed_batches: appState.completedBatches || {},
      srs_review_log: appState.srsReviewLog || { date: "", cardIds: [], totalRatings: 0 },
      updated_at: new Date().toISOString()
    };
    ops.push(supabase.from("profiles").upsert(profilePayload, { onConflict: "id" }));
    nextSnapUpdates.push(() => { syncedSnap.profile = pSig; });
  }

  // 2. SRS delta
  const srsRows = [];
  const srsSigs = [];
  for (const [cardId, rec] of Object.entries(appState.srs || {})) {
    if (!rec || !rec.lastReviewed) continue;
    const sig = srsSignature(rec);
    if (syncedSnap.srs.get(cardId) !== sig) {
      srsRows.push({
        user_id: uid,
        card_id: cardId,
        level: Math.max(1, Math.min(5, Number(rec.level || 1))),
        interval_days: Number(rec.interval_days ?? rec.interval ?? 0),
        ease_factor: Number(rec.ease_factor ?? rec.ease ?? 2.5),
        due_at: Number(rec.due_at ?? rec.due ?? 0),
        wrong_count: Number(rec.wrong_count ?? rec.lapses ?? 0),
        status: ["unlearned", "learning", "mastered"].includes(rec.status) ? rec.status : (rec.level >= 4 ? "mastered" : "learning"),
        reps: Number(rec.reps || 0),
        last_reviewed: Number(rec.lastReviewed || 0),
        updated_at: toIso(rec.lastReviewed)
      });
      srsSigs.push([cardId, sig]);
    }
  }
  if (srsRows.length) {
    ops.push(supabase.from("user_srs_progress").upsert(srsRows, { onConflict: "user_id,card_id" }));
    nextSnapUpdates.push(() => srsSigs.forEach(([k, v]) => syncedSnap.srs.set(k, v)));
  }

  // 3. Quiz delta
  const quizRows = [];
  const quizSigs = [];
  for (const [qid, rec] of Object.entries(appState.quizProgress || {})) {
    if (!rec) continue;
    const sig = progSignature(rec);
    if (syncedSnap.quiz.get(qid) !== sig) {
      quizRows.push({
        user_id: uid,
        question_id: qid,
        selected: Number(rec.selected ?? 0),
        correct: !!rec.correct,
        updated_at: toIso(rec.updatedAt)
      });
      quizSigs.push([qid, sig]);
    }
  }
  if (quizRows.length) {
    ops.push(supabase.from("user_quiz_progress").upsert(quizRows, { onConflict: "user_id,question_id" }));
    nextSnapUpdates.push(() => quizSigs.forEach(([k, v]) => syncedSnap.quiz.set(k, v)));
  }

  // 4. Reading delta
  const readRows = [];
  const readSigs = [];
  for (const [rqid, rec] of Object.entries(appState.readingProgress || {})) {
    if (!rec) continue;
    const sig = progSignature(rec);
    if (syncedSnap.reading.get(rqid) !== sig) {
      readRows.push({
        user_id: uid,
        question_id: rqid,
        selected: Number(rec.selected ?? 0),
        correct: !!rec.correct,
        updated_at: toIso(rec.updatedAt)
      });
      readSigs.push([rqid, sig]);
    }
  }
  if (readRows.length) {
    ops.push(supabase.from("user_reading_progress").upsert(readRows, { onConflict: "user_id,question_id" }));
    nextSnapUpdates.push(() => readSigs.forEach(([k, v]) => syncedSnap.reading.set(k, v)));
  }

  // 5. Writing drafts delta
  const writeRows = [];
  const writeSigs = [];
  for (const [tid, rec] of Object.entries(appState.writingDrafts || {})) {
    if (!rec) continue;
    const sig = writingSignature(rec);
    if (syncedSnap.writing.get(tid) !== sig) {
      writeRows.push({
        user_id: uid,
        topic_id: tid,
        text: rec.text || "",
        checked_bullets: rec.checkedBullets || {},
        rubric: rec.rubric || {},
        word_count: countWords(rec.text),
        updated_at: toIso(rec.updatedAt)
      });
      writeSigs.push([tid, sig]);
    }
  }
  if (writeRows.length) {
    ops.push(supabase.from("user_writing_drafts").upsert(writeRows, { onConflict: "user_id,topic_id" }));
    nextSnapUpdates.push(() => writeSigs.forEach(([k, v]) => syncedSnap.writing.set(k, v)));
  }

  // 6. Exam history delta (append-only by exam_id)
  const examRows = [];
  const newExamIds = [];
  for (const h of (appState.examHistory || [])) {
    if (!h || !h.id || syncedSnap.examIds.has(h.id)) continue;
    examRows.push({
      user_id: uid,
      exam_id: h.id,
      title: h.title || "PEN301 Mock Exam",
      taken_at: Number(h.date || Date.now()),
      total: Number(h.total || 0),
      correct: Number(h.correct || 0),
      pct: Number(h.pct || 0),
      score10: Number(h.score10 || 0),
      elapsed_ms: Number(h.elapsedMs || 0),
      skill_stats: h.skillStats || {},
      unit_stats: h.unitStats || {},
      updated_at: toIso(h.date)
    });
    newExamIds.push(h.id);
  }
  if (examRows.length) {
    ops.push(supabase.from("user_exam_history").upsert(examRows, { onConflict: "user_id,exam_id" }));
    nextSnapUpdates.push(() => newExamIds.forEach(id => syncedSnap.examIds.add(id)));
  }

  // 7. Theory notes delta
  const noteRows = [];
  const noteSigs = [];
  for (const [unitStr, noteVal] of Object.entries(appState.theoryNotes || {})) {
    const unitNum = Number(unitStr);
    if (!Number.isInteger(unitNum) || unitNum < 1 || unitNum > 10) continue;
    const val = String(noteVal || "");
    if (syncedSnap.notes.get(unitStr) !== val) {
      noteRows.push({ user_id: uid, unit: unitNum, note: val, updated_at: new Date().toISOString() });
      noteSigs.push([unitStr, val]);
    }
  }
  if (noteRows.length) {
    ops.push(supabase.from("user_theory_notes").upsert(noteRows, { onConflict: "user_id,unit" }));
    nextSnapUpdates.push(() => noteSigs.forEach(([k, v]) => syncedSnap.notes.set(k, v)));
  }

  // 8. Guided progress delta
  const guidedRows = [];
  const guidedSigs = [];
  for (const [modId, gState] of Object.entries(appState.guidedProgress || {})) {
    if (!gState) continue;
    const sig = JSON.stringify(gState);
    if (syncedSnap.guided.get(modId) !== sig) {
      guidedRows.push({
        user_id: uid,
        module_id: modId,
        state: gState,
        completed: !!gState.completed,
        final_best_score: Number(gState.finalBestScore || 0),
        updated_at: new Date().toISOString()
      });
      guidedSigs.push([modId, sig]);
    }
  }
  if (guidedRows.length) {
    ops.push(supabase.from("user_guided_progress").upsert(guidedRows, { onConflict: "user_id,module_id" }));
    nextSnapUpdates.push(() => guidedSigs.forEach(([k, v]) => syncedSnap.guided.set(k, v)));
  }

  // 9. Custom Vocab delta (+ soft-deletes if user removed a custom word)
  const cvRows = [];
  const cvSigs = [];
  const presentCvIds = new Set();
  for (const c of (appState.customVocab || [])) {
    if (!c || !c.id) continue;
    presentCvIds.add(c.id);
    const sig = customVocabSignature(c);
    if (syncedSnap.customVocab.get(c.id) !== sig) {
      cvRows.push({
        user_id: uid,
        id: c.id,
        unit: Math.max(1, Math.min(10, Number(c.unit || 1))),
        cat: c.cat || "Tự tạo",
        en: c.en,
        ipa: c.ipa || "/.../",
        audio_url_us: c.audio_url_us || "",
        audio_url_uk: c.audio_url_uk || "",
        vi: c.vi,
        ex: c.ex || "",
        deleted: false,
        updated_at: new Date().toISOString()
      });
      cvSigs.push([c.id, sig]);
    }
  }
  for (const [oldId, oldSig] of syncedSnap.customVocab.entries()) {
    if (oldSig !== "__DELETED__" && !presentCvIds.has(oldId)) {
      cvRows.push({
        user_id: uid,
        id: oldId,
        unit: 1,
        cat: "Tự tạo",
        en: "",
        vi: "",
        deleted: true,
        updated_at: new Date().toISOString()
      });
      cvSigs.push([oldId, "__DELETED__"]);
    }
  }
  if (cvRows.length) {
    ops.push(supabase.from("custom_vocab").upsert(cvRows, { onConflict: "user_id,id" }));
    nextSnapUpdates.push(() => cvSigs.forEach(([k, v]) => syncedSnap.customVocab.set(k, v)));
  }

  if (ops.length === 0) {
    if (forceImmediate || syncStatus.mode !== "synced") {
      setSyncStatus("synced", { lastSyncedAt: syncStatus.lastSyncedAt || Date.now(), lastError: "" });
    }
    return;
  }

  isPullingOrPushing = true;
  setSyncStatus("syncing", { lastError: "" });
  try {
    const results = await Promise.all(ops);
    const err = results.find(r => r.error)?.error;
    if (err) throw err;
    nextSnapUpdates.forEach(fn => fn());
    setSyncStatus("synced", { lastSyncedAt: Date.now(), lastError: "" });
  } catch (err) {
    setSyncStatus("error", { lastError: err?.message || "Lỗi đẩy dữ liệu" });
  } finally {
    isPullingOrPushing = false;
    if (pendingAfterBusy) {
      pendingAfterBusy = false;
      scheduleCloudSync();
    }
  }
}

export function scheduleCloudSync() {
  if (!isSupabaseConfigured || !getCurrentUser()) return;
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    setSyncStatus("offline");
    return;
  }
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncTimer = null;
    pushDeltaToCloud(false);
  }, SYNC_DEBOUNCE_MS);
}

/**
 * Fetch opt-in study leaderboard via privacy-safe SECURITY DEFINER RPC.
 */
export async function fetchStudyLeaderboard(limit = 15) {
  if (!isSupabaseConfigured) return { configured: false, rows: [], error: null };
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return { configured: true, rows: [], error: "offline" };
  }
  const supabase = await ensureSupabaseClient();
  if (!supabase) return { configured: false, rows: [], error: null };
  try {
    const { data, error } = await supabase.rpc("get_study_leaderboard", { limit_n: limit });
    if (error) return { configured: true, rows: [], error: error.message };
    return { configured: true, rows: Array.isArray(data) ? data : [], error: null };
  } catch (e) {
    return { configured: true, rows: [], error: e?.message || "network_error" };
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("online", () => {
    if (getSupabaseClient() && getCurrentUser()) pushDeltaToCloud(true);
  });
  window.addEventListener("offline", () => {
    if (getSupabaseClient() && getCurrentUser()) setSyncStatus("offline");
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && getSupabaseClient() && getCurrentUser()) {
      if (syncTimer) { clearTimeout(syncTimer); syncTimer = null; }
      pushDeltaToCloud(false);
    }
  });
}
