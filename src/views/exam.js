import { db } from "../core/data-loader.js";
import { appState, uiState, appHooks, touchStreak, saveState } from "../core/store.js";
import { getWeakUnitsAnalytics } from "../core/srs.js";
import { playKeyClick, playCorrectSound, playWrongSound, playStageCompleteSound } from "../core/audio.js";
import { escapeHtml, showToast, formatCountdown, getExamRemainingMs, formatElapsed } from "../core/dom.js";
import { renderNyanIllustration, renderSkillSticker, renderWashiTape } from "../core/nyan-art.js";

let examTimerInterval = null;
let examMobileNavOpen = false;
let examReviewFilter = "all"; // all | wrong | flagged
let examCancelArmed = false;
let examCustomConfig = {
  units: [1, 2, 3, 4, 5, 6, 7, 8],
  vgCount: 30,
  readingCount: 0,
  durationMin: 25,
  shuffle: true
};

function fisherYatesClone(arr) {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}


function updateExamHeaderBadge() {
  const active = appState.activeExam && appState.activeExam.status === "in_progress";
  const badge = document.getElementById("navExamLiveBadge");
  if (badge) {
    if (active) {
      badge.classList.remove("hidden");
      badge.textContent = formatCountdown(getExamRemainingMs(appState.activeExam));
    } else {
      badge.classList.add("hidden");
    }
  }
  const timerEl = document.getElementById("examLiveTimer");
  if (timerEl && active) {
    const rem = getExamRemainingMs(appState.activeExam);
    timerEl.textContent = formatCountdown(rem);
    timerEl.className = `font-mono text-base sm:text-lg font-extrabold px-3.5 py-1.5 rounded-full border transition ${
      rem <= 60000 ? "bg-rose-600 text-white border-rose-600 animate-pulse"
      : rem <= 300000 ? "bg-amber-100 text-amber-900 border-amber-300"
      : "bg-ink-900 text-white border-ink-900"
    }`;
    if (rem <= 0) {
      gradeAndFinishExam(true);
    }
  }
}

export function syncExamTimer() {
  if (examTimerInterval) { clearInterval(examTimerInterval); examTimerInterval = null; }
  const active = appState.activeExam && appState.activeExam.status === "in_progress";
  const catBtn = document.getElementById("floatingCatBtn");
  if (active && uiState.currentTab === "exam") {
    if (catBtn) catBtn.style.display = "none";
  } else {
    if (catBtn) catBtn.style.display = "";
  }
  updateExamHeaderBadge();
  if (active) {
    examTimerInterval = setInterval(() => {
      updateExamHeaderBadge();
    }, 500);
  }
}

function buildExamQuestionItem(q, section, passageId, shouldShuffleOpts) {
  const indices = q.options.map((_, i) => i);
  const optOrder = shouldShuffleOpts ? fisherYatesClone(indices) : indices;
  return {
    qid: q.id,
    unit: q.unit,
    section, // "vg" | "reading"
    skill: section === "reading" ? "reading" : q.type, // "grammar" | "vocab" | "reading"
    passageId: passageId || null,
    optOrder // maps displayed index -> original index in q.options
  };
}

function startVirtualExam(preset) {
  const units = preset.units && preset.units.length ? preset.units : [1,2,3,4,5,6,7,8,9,10];
  const shouldShuffle = preset.shuffle !== false;

  // Prioritize exclusive unseen Virtual Exam questions FIRST, then supplement from db.QUIZ_QUESTIONS!
  let exclusivePool = db.EXAM_EXCLUSIVE_VG.filter(q => units.includes(q.unit));
  let practicePool = db.QUIZ_QUESTIONS.filter(q => units.includes(q.unit));
  if (shouldShuffle) {
    exclusivePool = fisherYatesClone(exclusivePool);
    practicePool = fisherYatesClone(practicePool);
  }
  const chosenVg = [...exclusivePool, ...practicePool].slice(0, Math.min(preset.vgCount, exclusivePool.length + practicePool.length));

  // Prioritize exclusive unseen db.EXAM_EXCLUSIVE_READING passages FIRST (strictly respecting selected unit scope!)
  let exRPool = db.EXAM_EXCLUSIVE_READING.filter(p => units.includes(p.unit));
  let pracRPool = db.READING_PASSAGES.filter(p => units.includes(p.unit));
  if (shouldShuffle) {
    exRPool = fisherYatesClone(exRPool);
    pracRPool = fisherYatesClone(pracRPool);
  }
  const chosenPassages = preset.readingCount > 0
    ? [...exRPool, ...pracRPool].slice(0, Math.min(preset.readingCount, exRPool.length + pracRPool.length))
    : [];

  const items = [];
  chosenVg.forEach(q => items.push(buildExamQuestionItem(q, "vg", null, shouldShuffle)));
  chosenPassages.forEach(p => {
    p.questions.forEach(q => items.push(buildExamQuestionItem({ ...q, unit: p.unit }, "reading", p.id, shouldShuffle)));
  });

  if (items.length === 0) {
    showToast("Không đủ câu hỏi trong phạm vi Unit đã chọn.", "error");
    return;
  }

  const now = Date.now();
  const durationMs = preset.durationMin * 60 * 1000;
  appState.activeExam = {
    id: `exam_${now}`,
    title: preset.title,
    status: "in_progress", // "in_progress" | "review"
    startedAt: now,
    endsAt: now + durationMs,
    durationMs,
    configUnits: units.slice(),
    finishedAt: null,
    activeSection: chosenVg.length > 0 ? "vg" : "reading",
    currentIdx: 0,
    activeReadingPassageIdx: 0,
    vgViewMode: "focus", // "focus" | "list"
    passageIds: chosenPassages.map(p => p.id),
    items,
    answers: {}, // qid -> displayedOptionIndex
    flags: {}    // qid -> true
  };
  examReviewFilter = "all";
  examMobileNavOpen = false;
  examCancelArmed = false;
  appHooks.closeTheoryDrawer();
  saveState();
  appHooks.syncSidebarExamFocus?.();
  renderExam();
  syncExamTimer();
  window.scrollTo({ top: 0, behavior: "smooth" });
  showToast(`Bắt đầu ${preset.title} (${items.length} câu • ${preset.durationMin} phút)!`, "info");
}

function startCloneExam(cloneExam) {
  if (!cloneExam || !Array.isArray(cloneExam.questions) || !cloneExam.questions.length) {
    showToast("Không tìm thấy dữ liệu đề Clone FE này.", "error");
    return;
  }

  // Keep authentic FPT FE Final 2-block structure: Q1–20 Grammar + Q21–40 Vocabulary/Idioms
  // while shuffling A/B/C/D option order via Fisher-Yates (persisted in optOrder for F5 reload!)
  const items = cloneExam.questions.map(q => buildExamQuestionItem(q, "vg", null, true));
  const now = Date.now();
  const durationMin = cloneExam.durationMin || 25;
  const durationMs = durationMin * 60 * 1000;

  appState.activeExam = {
    id: `exam_${now}`,
    cloneId: cloneExam.id,
    cloneCode: cloneExam.code,
    title: cloneExam.title,
    status: "in_progress",
    startedAt: now,
    endsAt: now + durationMs,
    durationMs,
    configUnits: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    finishedAt: null,
    activeSection: "vg",
    currentIdx: 0,
    activeReadingPassageIdx: 0,
    vgViewMode: "focus",
    passageIds: [],
    items,
    answers: {},
    flags: {}
  };
  examReviewFilter = "all";
  examMobileNavOpen = false;
  examCancelArmed = false;
  appHooks.closeTheoryDrawer();
  saveState();
  appHooks.syncSidebarExamFocus?.();
  renderExam();
  syncExamTimer();
  window.scrollTo({ top: 0, behavior: "smooth" });
  showToast(`Bắt đầu ${cloneExam.code} (${items.length} câu: 20 Grammar + 20 Vocab • ${durationMin} phút)!`, "info");
}

function getOriginalQuestionObj(item) {
  if (item.section === "vg") {
    return (db.FE_CLONE_QMAP && db.FE_CLONE_QMAP[item.qid])
      || db.EXAM_EXCLUSIVE_VG.find(q => q.id === item.qid)
      || db.QUIZ_QUESTIONS.find(q => q.id === item.qid);
  }
  const p = db.EXAM_EXCLUSIVE_READING.find(x => x.id === item.passageId) || db.READING_PASSAGES.find(x => x.id === item.passageId);
  if (!p) return null;
  const q = p.questions.find(x => x.id === item.qid);
  return q ? { ...q, unit: p.unit, passageTitle: p.title } : null;
}

export function gradeAndFinishExam(autoSubmitted = false) {
  const exam = appState.activeExam;
  if (!exam || exam.status !== "in_progress") return;

  const finishedAt = Date.now();
  const elapsedMs = Math.min(exam.durationMs, Math.max(1000, finishedAt - exam.startedAt));
  let correctCount = 0;
  const skillStats = {
    vocab: { total: 0, correct: 0 },
    grammar: { total: 0, correct: 0 },
    writing: { total: 0, correct: 0 },
    reading: { total: 0, correct: 0 }
  };
  const unitStats = {};
  const compactItems = [];

  exam.items.forEach(item => {
    const orig = getOriginalQuestionObj(item);
    if (!orig) return;
    const chosenDisp = exam.answers[item.qid];
    const chosenOrig = chosenDisp !== undefined ? item.optOrder[chosenDisp] : null;
    const isRight = chosenOrig === orig.answer;
    if (isRight) correctCount++;

    const sk = skillStats[item.skill] || skillStats.grammar;
    sk.total++;
    if (isRight) sk.correct++;

    if (!unitStats[item.unit]) unitStats[item.unit] = { total: 0, correct: 0 };
    unitStats[item.unit].total++;
    if (isRight) unitStats[item.unit].correct++;

    // Sync wrong/right back to practice progress only for items in practice db.QUIZ_QUESTIONS (keeps Dashboard % <= 100%)
    if (chosenOrig !== null) {
      if (item.section === "vg") {
        if (db.QUIZ_QUESTIONS.some(q => q.id === item.qid)) {
          appState.quizProgress[item.qid] = { selected: chosenOrig, correct: isRight, updatedAt: finishedAt };
        }
      } else {
        if (db.READING_PASSAGES.some(p => p.questions.some(q => q.id === item.qid))) {
          appState.readingProgress[item.qid] = { selected: chosenOrig, correct: isRight, updatedAt: finishedAt };
        }
      }
    }
    compactItems.push({ qid: item.qid, correct: isRight, chosen: chosenOrig });
  });

  const total = exam.items.length;
  const pct = total ? Math.round((correctCount / total) * 100) : 0;
  const score10 = total ? +(correctCount / total * 10).toFixed(1) : 0;

  exam.status = "review";
  exam.finishedAt = finishedAt;
  exam.result = { total, correct: correctCount, pct, score10, elapsedMs, skillStats, unitStats, autoSubmitted };

  if (!Array.isArray(appState.examHistory)) appState.examHistory = [];
  appState.examHistory.unshift({
    id: exam.id,
    cloneId: exam.cloneId || null,
    cloneCode: exam.cloneCode || null,
    title: exam.title,
    date: finishedAt,
    total,
    correct: correctCount,
    pct,
    score10,
    elapsedMs,
    skillStats,
    unitStats
  });
  if (appState.examHistory.length > 50) appState.examHistory = appState.examHistory.slice(0, 50);

  touchStreak();
  saveState();
  appHooks.syncSidebarExamFocus?.();
  syncExamTimer();
  if (pct >= 70) playStageCompleteSound();
  else playWrongSound();
  renderExam();
  window.scrollTo({ top: 0, behavior: "smooth" });
  showToast(autoSubmitted ? "Hết giờ làm bài! Hệ thống đã tự động nộp & chấm điểm." : `Đã nộp bài! Điểm của bạn: ${score10}/10 (${correctCount}/${total} câu đúng).`, pct >= 70 ? "success" : "info");
}


function openExamSubmitModal() {
  const exam = appState.activeExam;
  if (!exam || exam.status !== "in_progress") return;
  const total = exam.items.length;
  const answered = Object.keys(exam.answers).length;
  const unanswered = total - answered;
  const flagged = Object.values(exam.flags).filter(Boolean).length;
  const modal = document.getElementById("examSubmitModal");
  document.getElementById("examSubmitStats").innerHTML = `
    <div class="grid grid-cols-3 gap-2.5 text-center">
      <div class="p-3 rounded-2xl bg-leaf-50 border border-leaf-100">
        <div class="text-xl font-extrabold text-leaf-600">${answered}</div>
        <div class="text-xs font-bold text-ink-600">Đã trả lời</div>
      </div>
      <div class="p-3 rounded-2xl ${unanswered > 0 ? 'bg-rose-50 border-rose-200' : 'bg-cream-bg border-cream-border'} border">
        <div class="text-xl font-extrabold ${unanswered > 0 ? 'text-rose-600' : 'text-ink-900'}">${unanswered}</div>
        <div class="text-xs font-bold text-ink-600">Chưa làm</div>
      </div>
      <div class="p-3 rounded-2xl bg-amber-50 border border-amber-200">
        <div class="text-xl font-extrabold text-amber-700">${flagged}</div>
        <div class="text-xs font-bold text-ink-600">Đánh dấu</div>
      </div>
    </div>
    ${unanswered > 0 ? `<p class="text-sm font-bold text-rose-700 bg-rose-50 p-3 rounded-xl border border-rose-200">Cảnh báo: Bạn vẫn còn <strong>${unanswered} câu chưa chọn đáp án</strong>. Bạn có chắc muốn nộp bài ngay không?</p>` : `<p class="text-sm font-semibold text-leaf-600 bg-leaf-50 p-3 rounded-xl border border-leaf-100">Tuyệt vời! Bạn đã chọn đáp án cho toàn bộ ${total} câu hỏi.</p>`}
  `;
  modal.classList.remove("hidden");
  modal.classList.add("flex");
}

export function closeExamSubmitModal() {
  const modal = document.getElementById("examSubmitModal");
  if (!modal) return;
  modal.classList.add("hidden");
  modal.classList.remove("flex");
}

function renderExamLobby(el) {
  const history = appState.examHistory || [];
  const avgScore = history.length ? (history.reduce((s, h) => s + h.score10, 0) / history.length).toFixed(1) : "—";
  const bestScore = history.length ? Math.max(...history.map(h => h.score10)).toFixed(1) : "—";
  const weakUnits = getWeakUnitsAnalytics().slice(0, 4);
  const wrongCount = Object.values(appState.quizProgress).filter(x => !x.correct).length;

  const presets = [
    {
      id: "pt2_vg",
      group: "PT2",
      badge: "PT2 • Unit 1–8",
      color: "sky",
      title: "PT2 — Vocab & Grammar (Unit 1–8)",
      desc: "30 câu trắc nghiệm Từ vựng & Ngữ pháp gộp chung, giới hạn chặt trong phạm vi Unit 1–8 • Xáo trộn câu & đáp án A/B/C/D.",
      summaryText: "30 câu Vocab & Grammar • Unit 1–8",
      units: [1, 2, 3, 4, 5, 6, 7, 8],
      vgCount: 30,
      readingCount: 0,
      durationMin: 25
    },
    {
      id: "pt2_reading",
      group: "PT2",
      badge: "PT2 • Unit 1–8",
      color: "leaf",
      title: "PT2 — Reading Comprehension (Unit 1–8)",
      desc: "2 bài đọc hiểu chuẩn định dạng (5 câu/bài = 10 câu), giới hạn phạm vi Unit 1–8 • Ẩn hoàn toàn gợi ý & đáp án khi làm bài.",
      summaryText: "2 bài Reading (10 câu) • Unit 1–8",
      units: [1, 2, 3, 4, 5, 6, 7, 8],
      vgCount: 0,
      readingCount: 2,
      durationMin: 25
    },
    {
      id: "fe_vg",
      group: "FE",
      badge: "Final Exam (FE) • Unit 1–10",
      color: "honey",
      title: "Final Exam (FE) — Đề Random 40 câu (Unit 1–10)",
      desc: "40 câu tổng hợp Từ vựng & Ngữ pháp toàn bộ giáo trình Connectivity 2 (Unit 1–10), ưu tiên câu đề độc quyền chưa từng gặp.",
      summaryText: "40 câu Vocab & Grammar • Unit 1–10",
      units: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
      vgCount: 40,
      readingCount: 0,
      durationMin: 25
    },
    {
      id: "fe_reading",
      group: "FE",
      badge: "Final Exam (FE) • Unit 1–10",
      color: "tan",
      title: "Final Exam (FE) — Reading Comprehension (Unit 1–10)",
      desc: "2 bài đọc hiểu độc quyền toàn khóa (5 câu/bài = 10 câu), bao phủ chủ điểm Unit 1–10 • Rèn tốc độ đọc tìm dẫn chứng trong 25 phút.",
      summaryText: "2 bài Reading (10 câu) • Unit 1–10",
      units: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
      vgCount: 0,
      readingCount: 2,
      durationMin: 25
    }
  ];

  const cloneExams = Array.isArray(db.FE_CLONE_EXAMS) ? db.FE_CLONE_EXAMS : [];
  const cloneBestMap = {};
  history.forEach(h => {
    if (h.cloneId) {
      const prev = cloneBestMap[h.cloneId];
      if (!prev || h.score10 > prev.score10) {
        cloneBestMap[h.cloneId] = { score10: h.score10, correct: h.correct, total: h.total };
      }
    }
  });
  const completedCloneCount = Object.keys(cloneBestMap).length;

  el.innerHTML = `
    <div class="space-y-6">
      <!-- Top Hero Header (Cozy Focus Exam Lobby with Nyan Watercolor Art) -->
      <div class="nyan-stationery-card nyan-desk-paper p-6 sm:p-8 mt-2">
        ${renderWashiTape("honey", "absolute -top-2 left-8 -rotate-2")}
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
          <div class="lg:col-span-7 space-y-2.5">
            <div class="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-[#2B3318] text-[#FFFAF0] text-xs font-extrabold uppercase tracking-wider">
              <svg class="w-3.5 h-3.5 text-[#F4C055]" aria-hidden="true"><use href="#i-shield-check"/></svg> Phòng Thi Ảo PEN_ENGLISH • PT2 &amp; Final Exam (FE)
            </div>
            <h1 class="font-display text-3xl sm:text-4xl font-extrabold text-[#2B3318] tracking-tight leading-tight">
              Thi mô phỏng <span class="nyan-hand-underline">PT2 &amp; 10 Đề FE Final</span>
            </h1>
            <p class="text-sm sm:text-base text-ink-700 leading-relaxed">
              Chuẩn cấu trúc đề thi thật <strong>25 phút</strong>: gồm <strong>10 Bộ Đề Clone FE Final (400 câu độc lập • 20 Grammar C1–20 + 20 Vocab &amp; Idioms C21–40 • Full 10 Unit)</strong> và các đề PT2 / Reading. Đồng hồ thời gian thực, <strong>ẩn đáp án trước khi nộp</strong> và tự lưu khi bấm F5.
            </p>
          </div>
          <div class="lg:col-span-5 flex flex-col sm:flex-row lg:flex-col xl:flex-row items-center justify-end gap-4">
            <div class="shrink-0">
              ${renderNyanIllustration("examFocus", { className: "w-32 h-32 sm:w-36 sm:h-36 object-contain" })}
            </div>
            <div class="grid grid-cols-3 gap-2 shrink-0 tabular-nums w-full sm:w-auto">
              <div class="px-3.5 py-3 rounded-2xl bg-white border border-[#E5DEC9] text-center shadow-xs">
                <div class="font-display text-2xl font-extrabold text-[#2B3318]">${history.length}</div>
                <div class="text-[11px] font-bold text-ink-500">Đề đã thi</div>
              </div>
              <div class="px-3.5 py-3 rounded-2xl bg-honey-50 border border-honey-200/80 text-center">
                <div class="font-display text-2xl font-extrabold text-honey-700">${avgScore}</div>
                <div class="text-[11px] font-bold text-ink-500">Điểm TB /10</div>
              </div>
              <div class="px-3.5 py-3 rounded-2xl bg-leaf-50 border border-leaf-100 text-center">
                <div class="font-display text-2xl font-extrabold text-leaf-600">${bestScore}</div>
                <div class="text-[11px] font-bold text-ink-500">Cao nhất</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 10 Fixed FE Final Clone Exams (Full 10 Units • 400 Unique Questions) -->
      ${cloneExams.length ? `
        <div id="exFeClonesSection" class="space-y-3.5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2.5">
              ${renderSkillSticker("exam", "w-10 h-10 hidden sm:block")}
              <div>
                <h2 class="font-display text-xl font-extrabold text-ink-900">
                  Bộ 10 Đề Clone FE Final — Chuẩn PEN301 (Unit 1–10)
                </h2>
                <p class="text-xs sm:text-sm text-ink-600 mt-0.5">
                  Đúng form đề chính thức: <strong>C1–20 Grammar</strong> (có hội thoại A–B &amp; đổi câu bị động) + <strong>C21–40 Vocab &amp; Idioms</strong> (400 câu độc lập không trùng lặp).
                </p>
              </div>
            </div>
            <span class="px-3.5 py-1.5 rounded-full bg-[#F0FDFA] border border-[#CCFBF1] text-[#0F766E] text-xs font-extrabold tabular-nums">
              Đã chinh phục ${completedCloneCount}/${cloneExams.length} đề
            </span>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-2 gap-3.5">
            ${cloneExams.map(cx => {
              const best = cloneBestMap[cx.id] || null;
              return `
                <div class="bg-white rounded-[24px] border ${best ? (best.score10 >= 8 ? "border-leaf-500/50" : "border-honey-400/60") : "border-cream-border"} p-4 sm:p-5 shadow-nyan-sm nyan-card-lift flex flex-col justify-between gap-3">
                  <div class="space-y-1.5">
                    <div class="flex items-center justify-between gap-2">
                      <div class="inline-flex items-center gap-1.5">
                        <span class="px-2.5 py-0.5 rounded-full bg-ink-900 text-white font-mono text-[11px] font-black">${escapeHtml(cx.code)}</span>
                        <span class="px-2.5 py-0.5 rounded-full bg-honey-50 text-honey-700 border border-honey-200/80 text-[11px] font-extrabold">Full Unit 1–10</span>
                      </div>
                      ${best ? `
                        <span class="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold tabular-nums ${best.score10 >= 8 ? "bg-leaf-100 text-leaf-700" : best.score10 >= 5 ? "bg-honey-100 text-honey-700" : "bg-rose-100 text-rose-700"}">
                          Cao nhất: ${best.score10}/10 (${best.correct}/${best.total})
                        </span>
                      ` : `
                        <span class="text-[11px] font-bold text-ink-400 flex items-center gap-1"><svg class="w-3 h-3" aria-hidden="true"><use href="#i-clock"/></svg> ${cx.durationMin || 25} phút</span>
                      `}
                    </div>
                    <h3 class="text-[15.5px] font-extrabold text-ink-900 leading-snug">${escapeHtml(cx.title)}</h3>
                    <p class="text-xs text-ink-600 leading-relaxed">${escapeHtml(cx.focus || cx.subtitle || "")}</p>
                  </div>
                  <div class="flex items-center justify-between gap-2 pt-2.5 border-t border-cream-border/70">
                    <span class="text-[11.5px] font-extrabold text-ink-500">20 Grammar + 20 Vocab • 40 câu</span>
                    <button type="button" data-clone-id="${escapeHtml(cx.id)}" class="start-clone-btn ${best ? "tactile-btn text-ink-900" : "tactile-btn-honey"} px-4 py-2 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 shrink-0">
                      ${best ? `Thi lại ${escapeHtml(cx.code)}` : `Thi đề ${escapeHtml(cx.code)}`} <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-arrow-right"/></svg>
                    </button>
                  </div>
                </div>
              `;
            }).join("")}
          </div>
        </div>
      ` : ""}

      <!-- 4 Ready Exam Presets -->
      <div class="space-y-3">
        <h2 class="text-xl font-extrabold text-ink-900 flex items-center gap-2">
          <svg class="w-5 h-5 text-honey-600" aria-hidden="true"><use href="#i-file-check-2"/></svg> Chọn đề thi có sẵn (bắt đầu ngay)
        </h2>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          ${presets.map((p, idx) => `
            <div class="bg-white rounded-[28px] border border-cream-border p-5 sm:p-6 shadow-nyan-sm nyan-card-lift flex flex-col justify-between gap-4">
              <div class="space-y-2">
                <div class="flex items-center justify-between gap-2">
                  <span class="px-3 py-1 rounded-full text-xs font-extrabold ${
                    p.color === 'honey' ? 'bg-honey-100 text-honey-600'
                    : p.color === 'sky' ? 'bg-[#E0F0FD] text-[#1E4E79]'
                    : p.color === 'leaf' ? 'bg-leaf-100 text-leaf-600'
                    : 'bg-cream-sand text-ink-700'
                  }">${p.badge}</span>
                  <span class="text-xs font-extrabold text-ink-500 flex items-center gap-1"><svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-clock"/></svg> ${p.durationMin} phút</span>
                </div>
                <h3 class="text-lg font-extrabold text-ink-900">${p.title}</h3>
                <p class="text-sm text-ink-600 leading-relaxed">${p.desc}</p>
              </div>
              <div class="flex items-center justify-between pt-3 border-t border-cream-border/70">
                <span class="text-xs font-extrabold text-ink-500">${p.summaryText}</span>
                <button type="button" data-exam-preset="${idx}" class="start-preset-btn tactile-btn-honey px-5 py-2.5 rounded-2xl text-sm font-extrabold flex items-center gap-1.5">
                  Vào phòng thi <svg class="w-4 h-4" aria-hidden="true"><use href="#i-arrow-right"/></svg>
                </button>
              </div>
            </div>
          `).join("")}
        </div>
      </div>

      <!-- Custom Exam Builder + Analytics/History -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <!-- Custom Exam Builder -->
        <div class="lg:col-span-7 paper-card-tan p-6 space-y-4">
          <div class="flex items-center justify-between gap-2">
            <h2 class="text-lg font-extrabold text-ink-900 flex items-center gap-2">
              <svg class="w-5 h-5 text-honey-600" aria-hidden="true"><use href="#i-sliders-horizontal"/></svg> Tự tạo đề thi theo nhu cầu
            </h2>
            <div class="flex gap-1.5">
              <button type="button" id="exSelectAllUnitsBtn" class="min-h-[38px] px-3 py-1.5 rounded-full bg-white text-xs font-bold text-ink-700 border border-cream-border hover:bg-honey-50">Chọn hết</button>
              <button type="button" id="exClearUnitsBtn" class="min-h-[38px] px-3 py-1.5 rounded-full bg-white text-xs font-bold text-ink-700 border border-cream-border hover:bg-rose-50">Bỏ chọn</button>
            </div>
          </div>

          <div class="space-y-2">
            <div class="text-xs font-extrabold uppercase text-ink-500">Phạm vi Unit (${examCustomConfig.units.length}/10 Unit)</div>
            <div class="flex flex-wrap gap-2">
              ${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(u => {
                const on = examCustomConfig.units.includes(u);
                return `<button type="button" data-cunit="${u}" class="ex-cunit-btn min-h-[38px] px-3.5 py-1.5 rounded-full text-xs font-extrabold border transition ${on ? 'bg-ink-900 text-white border-ink-900 shadow-xs' : 'bg-white text-ink-700 border-cream-border hover:bg-honey-50'}">Unit ${u}</button>`;
              }).join("")}
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label class="block text-xs font-extrabold text-ink-500 mb-1">Số câu Vocab & Grammar</label>
              <select id="exCustomVg" class="w-full rounded-xl bg-white border border-cream-border px-3 py-2 text-sm font-bold text-ink-900">
                ${[0, 10, 15, 20, 30, 40, 50].map(n => `<option value="${n}" ${examCustomConfig.vgCount === n ? 'selected' : ''}>${n} câu</option>`).join("")}
              </select>
            </div>
            <div>
              <label class="block text-xs font-extrabold text-ink-500 mb-1">Số bài Reading</label>
              <select id="exCustomRead" class="w-full rounded-xl bg-white border border-cream-border px-3 py-2 text-sm font-bold text-ink-900">
                ${[0, 1, 2, 3].map(n => `<option value="${n}" ${examCustomConfig.readingCount === n ? 'selected' : ''}>${n} bài (${n * 5} câu)</option>`).join("")}
              </select>
            </div>
            <div>
              <label class="block text-xs font-extrabold text-ink-500 mb-1">Thời gian thi</label>
              <select id="exCustomTime" class="w-full rounded-xl bg-white border border-cream-border px-3 py-2 text-sm font-bold text-ink-900">
                ${[10, 15, 20, 25, 30, 45, 60].map(n => `<option value="${n}" ${examCustomConfig.durationMin === n ? 'selected' : ''}>${n} phút</option>`).join("")}
              </select>
            </div>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-3 pt-2">
            <label class="inline-flex items-center gap-2 text-sm font-bold text-ink-800 cursor-pointer">
              <input id="exCustomShuffle" type="checkbox" ${examCustomConfig.shuffle ? 'checked' : ''} class="w-4 h-4 accent-honey-500 rounded" />
              <span>Xáo trộn câu hỏi & thứ tự đáp án A/B/C/D</span>
            </label>
            <button id="exStartCustomBtn" type="button" class="tactile-btn-honey px-6 py-3 rounded-2xl text-sm font-extrabold flex items-center gap-2">
              <svg class="w-4 h-4" aria-hidden="true"><use href="#i-play"/></svg> Tạo đề & Bắt đầu thi
            </button>
          </div>
        </div>

        <!-- Right: Weakness Diagnosis + Exam History -->
        <div class="lg:col-span-5 space-y-4">
          <div class="paper-card-sky p-5 space-y-3">
            <div class="flex items-center justify-between">
              <h3 class="font-extrabold text-base text-ink-900 flex items-center gap-2">
                <svg class="w-4 h-4 text-[#2A5E8F]" aria-hidden="true"><use href="#i-target"/></svg> Phân tích điểm yếu & Sổ tay câu sai
              </h3>
              ${wrongCount > 0 ? `<button type="button" id="exGoMistakesBtn" class="px-3 py-1 rounded-full bg-rose-600 text-white text-xs font-extrabold hover:bg-rose-700">Ôn ${wrongCount} câu sai →</button>` : ''}
            </div>
            ${weakUnits.length === 0 ? `
              <p class="text-sm text-ink-600">Hãy hoàn thành một bài thi thử hoặc trắc nghiệm để hệ thống tự động phát hiện các Unit bạn còn hay sai.</p>
            ` : `
              <div class="space-y-2">
                ${weakUnits.map(w => `
                  <div class="p-3 rounded-2xl bg-white/95 border border-[#CFE1F0] flex items-center justify-between gap-2">
                    <div class="min-w-0">
                      <div class="text-sm font-extrabold text-ink-900 truncate">Unit ${w.unit}: ${w.title}</div>
                      <div class="text-xs text-ink-500">Đúng ${w.correct}/${w.attempted} câu</div>
                    </div>
                    <span class="px-2.5 py-1 rounded-full text-xs font-extrabold ${w.accuracy < 65 ? 'bg-rose-100 text-rose-700' : w.accuracy < 85 ? 'bg-amber-100 text-amber-800' : 'bg-leaf-100 text-leaf-600'}">${w.accuracy}%</span>
                  </div>
                `).join("")}
              </div>
            `}
          </div>

          <div class="bg-white rounded-3xl border border-cream-border p-5 shadow-nyan-sm space-y-3">
            <h3 class="font-extrabold text-base text-ink-900 flex items-center gap-2">
              <svg class="w-4 h-4 text-honey-600" aria-hidden="true"><use href="#i-history"/></svg> Lịch sử thi thử gần đây (${history.length})
            </h3>
            ${history.length === 0 ? `
              <p class="text-sm text-ink-500">Chưa có lịch sử bài thi nào. Chọn một đề ở trên để thử sức!</p>
            ` : `
              <div class="space-y-2 max-h-64 overflow-y-auto custom-scroll pr-1">
                ${history.slice(0, 8).map(h => `
                  <div class="p-3 rounded-2xl bg-cream-bg border border-cream-border flex items-center justify-between gap-2">
                    <div class="min-w-0">
                      <div class="text-sm font-extrabold text-ink-900 truncate">${h.title}</div>
                      <div class="text-xs text-ink-500">${new Date(h.date).toLocaleString("vi-VN")} • ${formatElapsed(h.elapsedMs)}</div>
                    </div>
                    <div class="text-right shrink-0">
                      <div class="text-base font-extrabold ${h.score10 >= 8 ? 'text-leaf-600' : h.score10 >= 5 ? 'text-honey-600' : 'text-rose-600'}">${h.score10}/10</div>
                      <div class="text-[11px] font-bold text-ink-500">${h.correct}/${h.total} câu</div>
                    </div>
                  </div>
                `).join("")}
              </div>
            `}
          </div>
        </div>
      </div>
    </div>
  `;

  el.querySelectorAll(".start-clone-btn").forEach(btn => btn.addEventListener("click", () => {
    const target = cloneExams.find(c => c.id === btn.dataset.cloneId);
    if (target) startCloneExam(target);
  }));
  el.querySelectorAll(".start-preset-btn").forEach(btn => btn.addEventListener("click", () => {
    startVirtualExam(presets[Number(btn.dataset.examPreset)]);
  }));
  el.querySelectorAll(".ex-cunit-btn").forEach(btn => btn.addEventListener("click", () => {
    const u = Number(btn.dataset.cunit);
    if (examCustomConfig.units.includes(u)) examCustomConfig.units = examCustomConfig.units.filter(x => x !== u);
    else examCustomConfig.units = [...examCustomConfig.units, u].sort((a,b) => a-b);
    renderExam();
  }));
  document.getElementById("exSelectAllUnitsBtn").addEventListener("click", () => { examCustomConfig.units = [1,2,3,4,5,6,7,8,9,10]; renderExam(); });
  document.getElementById("exClearUnitsBtn").addEventListener("click", () => { examCustomConfig.units = []; renderExam(); });
  document.getElementById("exCustomVg").addEventListener("change", e => { examCustomConfig.vgCount = Number(e.target.value); });
  document.getElementById("exCustomRead").addEventListener("change", e => { examCustomConfig.readingCount = Number(e.target.value); });
  document.getElementById("exCustomTime").addEventListener("change", e => { examCustomConfig.durationMin = Number(e.target.value); });
  document.getElementById("exCustomShuffle").addEventListener("change", e => { examCustomConfig.shuffle = e.target.checked; });
  document.getElementById("exStartCustomBtn").addEventListener("click", () => {
    if (examCustomConfig.units.length === 0) { showToast("Hãy chọn ít nhất 1 Unit!", "error"); return; }
    const uCount = examCustomConfig.units.length;
    const unitTag = uCount === 10
      ? "Full 10 Unit"
      : uCount > 4
        ? `${uCount} Unit`
        : `Unit ${examCustomConfig.units.join(", ")}`;
    startVirtualExam({
      title: `Đề Tự Chọn (${unitTag})`,
      units: examCustomConfig.units,
      vgCount: examCustomConfig.vgCount,
      readingCount: examCustomConfig.readingCount,
      durationMin: examCustomConfig.durationMin,
      shuffle: examCustomConfig.shuffle
    });
  });
  const mBtn = document.getElementById("exGoMistakesBtn");
  if (mBtn) mBtn.addEventListener("click", () => { uiState.quizFilter = { unit: "all", type: "wrong", set: "all" }; uiState.quizCurrentIdx = 0; uiState.quizListPage = 0; appHooks.switchTab("quiz"); });
}

function renderExamInProgress(el, exam) {
  const letters = ["A", "B", "C", "D"];
  const vgItems = exam.items.map((it, idx) => ({ ...it, globalIdx: idx })).filter(it => it.section === "vg");
  const readItems = exam.items.map((it, idx) => ({ ...it, globalIdx: idx })).filter(it => it.section === "reading");
  const total = exam.items.length;
  const answeredCount = Object.keys(exam.answers).length;
  const flaggedCount = Object.values(exam.flags).filter(Boolean).length;
  const remMs = getExamRemainingMs(exam);

  const hasBothSections = vgItems.length > 0 && readItems.length > 0;
  // Build left main stage depending on activeSection
  let mainStageHtml = "";
  if (exam.activeSection === "vg" && vgItems.length > 0) {
    const activeItem = exam.items[exam.currentIdx]?.section === "vg" ? { ...exam.items[exam.currentIdx], globalIdx: exam.currentIdx } : vgItems[0];
    exam.currentIdx = activeItem.globalIdx;
    const vgPos = vgItems.findIndex(x => x.globalIdx === activeItem.globalIdx);

    const renderVgCard = (item, pos) => {
      const orig = getOriginalQuestionObj(item);
      if (!orig) return "";
      const chosen = exam.answers[item.qid];
      const isFlagged = !!exam.flags[item.qid];
      return `
        <article class="paper-card p-6 sm:p-7 space-y-5 mt-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-2">
              <span class="px-3.5 py-1 rounded-full bg-ink-900 text-white text-xs sm:text-sm font-extrabold">Câu ${item.globalIdx + 1}/${total}</span>
              <span class="px-3 py-1 rounded-full bg-cream-sand text-ink-700 text-xs font-bold">${hasBothSections ? "Phần I • " : ""}${item.skill === 'grammar' ? 'Grammar' : item.skill === 'writing' ? 'Writing Skill' : 'Vocabulary'}</span>
            </div>
            <button type="button" data-flag-qid="${item.qid}" class="ex-flag-btn px-3.5 py-1.5 rounded-full text-xs font-extrabold border transition flex items-center gap-1.5 ${
              isFlagged ? 'bg-amber-100 border-amber-400 text-amber-900' : 'bg-white border-cream-border text-ink-600 hover:bg-amber-50'
            }">
              <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-flag"/></svg> ${isFlagged ? 'Đã đánh dấu' : 'Đánh dấu xem lại'}
            </button>
          </div>
          <p class="text-lg sm:text-xl font-extrabold text-ink-900 leading-relaxed whitespace-pre-line">${escapeHtml(orig.question)}</p>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            ${item.optOrder.map((origOptIdx, dispIdx) => {
              const selected = chosen === dispIdx;
              return `
                <button type="button" data-ex-qid="${item.qid}" data-ex-opt="${dispIdx}"
                  class="ex-opt-btn text-left p-4 rounded-2xl border-2 transition flex items-center gap-3.5 min-h-[56px] ${
                    selected ? 'border-honey-500 bg-honey-50 text-ink-900 font-extrabold shadow-sm ring-2 ring-honey-400/30' : 'border-cream-border bg-white hover:border-honey-400 hover:bg-honey-50/30 text-ink-900'
                  }">
                  <span class="w-8 h-8 rounded-full border-2 flex items-center justify-center text-xs sm:text-sm font-extrabold shrink-0 ${
                    selected ? 'bg-honey-500 border-honey-500 text-white' : 'bg-cream-bg border-cream-border text-ink-700'
                  }">${letters[dispIdx]}</span>
                  <span class="text-sm sm:text-base leading-snug">${orig.options[origOptIdx]}</span>
                </button>
              `;
            }).join("")}
          </div>
        </article>
      `;
    };

    mainStageHtml = `
      <div class="space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="text-sm font-extrabold text-ink-700">${hasBothSections ? "Phần I: " : ""}Vocabulary &amp; Grammar (${vgItems.length} câu)</div>
          <div class="inline-flex rounded-full bg-cream-sand p-1 border border-cream-border">
            <button type="button" data-ex-vmode="focus" class="ex-vmode-btn min-h-[36px] px-3.5 py-1 rounded-full text-xs font-extrabold ${exam.vgViewMode === 'focus' ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-500'}">Từng câu</button>
            <button type="button" data-ex-vmode="list" class="ex-vmode-btn min-h-[36px] px-3.5 py-1 rounded-full text-xs font-extrabold ${exam.vgViewMode === 'list' ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-500'}">Cả phần</button>
          </div>
        </div>
        ${exam.vgViewMode === "focus" ? `
          ${renderVgCard(activeItem, vgPos)}
          <div class="flex items-center justify-between gap-3 pt-1">
            <button id="exPrevBtn" type="button" ${vgPos === 0 ? 'disabled' : ''} class="px-5 py-3 rounded-full bg-white hover:bg-cream-sand disabled:opacity-40 border border-cream-border font-bold text-sm text-ink-900 flex items-center gap-1.5">
              <svg class="w-4 h-4" aria-hidden="true"><use href="#i-arrow-left"/></svg> Câu trước
            </button>
            ${vgPos < vgItems.length - 1 ? `
              <button id="exNextBtn" type="button" class="px-6 py-3 rounded-full bg-honey-500 hover:bg-honey-600 text-white font-extrabold text-sm flex items-center gap-1.5">
                Câu tiếp theo <svg class="w-4 h-4" aria-hidden="true"><use href="#i-arrow-right"/></svg>
              </button>
            ` : readItems.length > 0 ? `
              <button id="exGoReadingSecBtn" type="button" class="px-6 py-3 rounded-full bg-leaf-600 hover:bg-leaf-500 text-white font-extrabold text-sm flex items-center gap-1.5">
                Sang Phần II: Reading <svg class="w-4 h-4" aria-hidden="true"><use href="#i-arrow-right"/></svg>
              </button>
            ` : `
              <button id="exPromptSubmitBottomBtn" type="button" class="px-6 py-3 rounded-full bg-ink-900 text-white font-extrabold text-sm">Nộp bài thi →</button>
            `}
          </div>
        ` : `
          <div class="space-y-5">${vgItems.map((it, idx) => renderVgCard(it, idx)).join("")}</div>
        `}
      </div>
    `;
  } else if (readItems.length > 0) {
    const pIds = exam.passageIds || [];
    const pIdx = Math.min(exam.activeReadingPassageIdx || 0, Math.max(0, pIds.length - 1));
    const passage = db.EXAM_EXCLUSIVE_READING.find(p => p.id === pIds[pIdx]) || db.READING_PASSAGES.find(p => p.id === pIds[pIdx]);
    const pItems = readItems.filter(it => it.passageId === passage?.id);

    mainStageHtml = passage ? `
      <div class="space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="text-sm font-extrabold text-ink-700">${hasBothSections ? "Phần II: " : ""}Reading Comprehension (${pIds.length} bài đọc • ${readItems.length} câu)</div>
          ${pIds.length > 1 ? `
            <div class="flex flex-wrap gap-1.5">
              ${pIds.map((pid, i) => {
                return `<button type="button" data-ex-pidx="${i}" class="ex-pidx-btn min-h-[38px] px-3.5 py-1.5 rounded-full text-xs font-extrabold border transition ${i === pIdx ? 'bg-leaf-600 text-white border-leaf-600' : 'bg-white text-ink-700 border-cream-border hover:bg-leaf-50'}">Bài đọc ${i + 1}</button>`;
              }).join("")}
            </div>
          ` : ''}
        </div>

        <div class="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          <!-- Passage Text (NO summary/vocab hints in exam mode!) -->
          <div class="xl:col-span-6 bg-white rounded-3xl border border-cream-border p-5 sm:p-6 shadow-nyan-sm space-y-4 xl:sticky xl:top-36 max-h-[72vh] overflow-y-auto custom-scroll">
            <div class="border-b border-cream-border pb-3">
              <span class="text-xs font-extrabold uppercase text-leaf-600">Reading Passage ${pIdx + 1}</span>
              <h3 class="text-lg sm:text-xl font-extrabold text-ink-900 mt-0.5">${passage.title}</h3>
            </div>
            <div class="space-y-3.5 text-sm sm:text-base text-ink-700 leading-relaxed">
              ${passage.paragraphs.map((para, i) => `<p><span class="inline-block px-2 py-0.5 mr-1.5 rounded-md bg-cream-sand text-ink-900 text-xs font-extrabold">P${i + 1}</span>${para}</p>`).join("")}
            </div>
          </div>

          <!-- Reading Questions -->
          <div class="xl:col-span-6 space-y-4">
            ${pItems.map(item => {
              const orig = getOriginalQuestionObj(item);
              const chosen = exam.answers[item.qid];
              const isFlagged = !!exam.flags[item.qid];
              return `
                <article id="ex-qcard-${item.globalIdx}" class="bg-white rounded-3xl border border-cream-border p-5 shadow-nyan-sm space-y-3.5">
                  <div class="flex items-center justify-between gap-2">
                    <span class="px-3 py-1 rounded-full bg-leaf-600 text-white text-xs font-extrabold">Câu ${item.globalIdx + 1}/${total}</span>
                    <button type="button" data-flag-qid="${item.qid}" class="ex-flag-btn px-3 py-1 rounded-full text-xs font-bold border flex items-center gap-1 ${
                      isFlagged ? 'bg-amber-100 border-amber-400 text-amber-900' : 'bg-cream-bg border-cream-border text-ink-600'
                    }"><svg class="w-3 h-3" aria-hidden="true"><use href="#i-flag"/></svg> ${isFlagged ? 'Đã đánh dấu' : 'Đánh dấu'}</button>
                  </div>
                  <p class="font-extrabold text-ink-900 text-base leading-snug">${orig.question}</p>
                  <div class="space-y-2">
                    ${item.optOrder.map((origOptIdx, dispIdx) => {
                      const selected = chosen === dispIdx;
                      return `
                        <button type="button" data-ex-qid="${item.qid}" data-ex-opt="${dispIdx}"
                          class="ex-opt-btn w-full text-left p-3.5 rounded-2xl border-2 transition flex items-start gap-3 ${
                            selected ? 'border-honey-500 bg-honey-50 text-ink-900 font-bold' : 'border-cream-border bg-cream-bg/40 hover:border-honey-400 text-ink-900'
                          }">
                          <span class="w-7 h-7 rounded-full border-2 flex items-center justify-center text-xs font-extrabold shrink-0 ${
                            selected ? 'bg-honey-500 border-honey-500 text-white' : 'bg-white border-cream-border text-ink-700'
                          }">${letters[dispIdx]}</span>
                          <span class="text-sm leading-snug pt-0.5">${orig.options[origOptIdx]}</span>
                        </button>
                      `;
                    }).join("")}
                  </div>
                </article>
              `;
            }).join("")}
          </div>
        </div>
      </div>
    ` : "";
  }

  const renderNavGrid = (itemsList) => itemsList.map(it => {
    const isAns = exam.answers[it.qid] !== undefined;
    const isFlag = !!exam.flags[it.qid];
    const isCur = it.globalIdx === exam.currentIdx && exam.activeSection === it.section;
    let cls = "bg-cream-bg text-ink-700 border-cream-border hover:border-honey-400";
    if (isAns) cls = "bg-ink-900 text-white border-ink-900";
    if (isFlag) cls = isAns ? "bg-amber-500 text-white border-amber-600" : "bg-amber-100 text-amber-900 border-amber-400";
    if (isCur) cls += " ring-2 ring-honey-500 ring-offset-1";
    return `<button type="button" data-ex-jump="${it.globalIdx}" class="ex-jump-btn relative w-9 h-9 rounded-xl border text-xs font-extrabold transition ${cls}">
      ${it.globalIdx + 1}
      ${isFlag ? '<span class="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-500 border border-white"></span>' : ''}
    </button>`;
  }).join("");

  el.innerHTML = `
    <!-- Sticky Exam Control Bar -->
    <div class="sticky top-20 z-20 bg-white/95 rounded-3xl border border-cream-border p-3.5 sm:p-4 shadow-nyan flex flex-wrap items-center justify-between gap-3">
      <div class="flex flex-wrap items-center gap-2">
        <span class="font-extrabold text-sm sm:text-base text-ink-900 truncate max-w-[260px] sm:max-w-md">${exam.title}</span>
        ${hasBothSections ? `
          <div class="inline-flex rounded-full bg-cream-sand p-1 border border-cream-border">
            <button type="button" data-ex-sec="vg" class="ex-sec-btn min-h-[36px] px-3.5 py-1 rounded-full text-xs sm:text-sm font-extrabold transition ${exam.activeSection === 'vg' ? 'bg-honey-500 text-white shadow-sm' : 'text-ink-700'}">I. Vocab &amp; Grammar (${vgItems.length})</button>
            <button type="button" data-ex-sec="reading" class="ex-sec-btn min-h-[36px] px-3.5 py-1 rounded-full text-xs sm:text-sm font-extrabold transition ${exam.activeSection === 'reading' ? 'bg-leaf-600 text-white shadow-sm' : 'text-ink-700'}">II. Reading (${readItems.length})</button>
          </div>
        ` : `
          <span class="px-3 py-1 rounded-full text-xs font-extrabold ${vgItems.length > 0 ? 'bg-honey-100 text-honey-700' : 'bg-leaf-100 text-leaf-600'}">
            ${vgItems.length > 0 ? `Vocab & Grammar • ${vgItems.length} câu` : `Reading • ${(exam.passageIds || []).length} bài (${readItems.length} câu)`}
          </span>
        `}
      </div>

      <div class="flex items-center gap-2.5">
        <span class="hidden md:inline-block text-xs font-extrabold text-ink-500">Đã làm <strong class="text-ink-900">${answeredCount}/${total}</strong></span>
        <span id="examLiveTimer" class="font-mono text-base sm:text-lg font-extrabold px-3.5 py-1.5 rounded-full border ${remMs <= 60000 ? 'bg-rose-600 text-white border-rose-600 animate-pulse' : remMs <= 300000 ? 'bg-amber-100 text-amber-900 border-amber-300' : 'bg-ink-900 text-white border-ink-900'}">${formatCountdown(remMs)}</span>
        <button id="exOpenSubmitModalBtn" type="button" class="lg:hidden tactile-btn-honey px-4 py-2 rounded-full text-xs sm:text-sm font-extrabold flex items-center gap-1.5 whitespace-nowrap">
          <svg class="w-4 h-4" aria-hidden="true"><use href="#i-send"/></svg> Nộp bài
        </button>
      </div>
    </div>

    <!-- 2-Column Exam Workspace: Left Stage | Right Question Navigator -->
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <div class="lg:col-span-9 space-y-5">
        ${mainStageHtml}
      </div>

      <!-- Right Sticky Question Navigator (Phiếu làm bài) -->
      <aside class="lg:col-span-3 lg:sticky lg:top-40">
        <div class="bg-white rounded-3xl border border-cream-border p-4 sm:p-5 shadow-nyan-sm space-y-4">
          <div class="flex items-center justify-between border-b border-cream-border pb-3">
            <h3 class="font-extrabold text-sm text-ink-900 flex items-center gap-1.5">
              <svg class="w-4 h-4 text-honey-600" aria-hidden="true"><use href="#i-layout-grid"/></svg> Phiếu trả lời
            </h3>
            <span class="text-xs font-extrabold text-honey-600">${answeredCount}/${total}</span>
          </div>

          <div class="flex flex-wrap gap-2 text-[11px] font-bold text-ink-500">
            <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded bg-ink-900"></span>Đã chọn</span>
            <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded bg-amber-400"></span>Đánh dấu (${flaggedCount})</span>
            <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded bg-cream-bg border-2 border-ink-400"></span>Chưa làm</span>
          </div>

          ${vgItems.length > 0 ? `
            <div class="space-y-2">
              <div class="text-[11px] font-extrabold uppercase text-ink-400">${hasBothSections ? "Phần I: " : ""}Vocab &amp; Grammar</div>
              <div class="flex flex-wrap gap-1.5">${renderNavGrid(vgItems)}</div>
            </div>
          ` : ''}

          ${readItems.length > 0 ? `
            <div class="space-y-2 ${hasBothSections ? "pt-2 border-t border-cream-border" : ""}">
              <div class="text-[11px] font-extrabold uppercase text-leaf-600">${hasBothSections ? "Phần II: " : ""}Reading (${readItems.length} câu)</div>
              <div class="flex flex-wrap gap-1.5">${renderNavGrid(readItems)}</div>
            </div>
          ` : ''}

          <div class="pt-3 border-t border-cream-border space-y-2">
            <button id="exSideSubmitBtn" type="button" class="w-full min-h-[42px] py-2.5 rounded-2xl bg-honey-500 hover:bg-honey-600 text-white font-extrabold text-sm transition">Nộp bài & Chấm điểm</button>
            <button id="exCancelBtn" type="button" class="w-full min-h-[38px] py-2 rounded-xl text-xs font-bold transition ${
              examCancelArmed ? 'bg-rose-600 text-white shadow-xs' : 'text-rose-600 hover:bg-rose-50'
            }">${examCancelArmed ? 'Bấm lần nữa để xác nhận hủy bài!' : 'Hủy bài thi này'}</button>
          </div>
        </div>
      </aside>
    </div>
  `;

  // Bind Exam In-Progress Handlers
  el.querySelectorAll(".ex-sec-btn").forEach(btn => btn.addEventListener("click", () => {
    exam.activeSection = btn.dataset.exSec;
    saveState(); renderExam();
  }));
  el.querySelectorAll(".ex-vmode-btn").forEach(btn => btn.addEventListener("click", () => {
    exam.vgViewMode = btn.dataset.exVmode;
    saveState(); renderExam();
  }));
  el.querySelectorAll(".ex-pidx-btn").forEach(btn => btn.addEventListener("click", () => {
    exam.activeReadingPassageIdx = Number(btn.dataset.exPidx);
    saveState(); renderExam();
  }));
  el.querySelectorAll(".ex-opt-btn").forEach(btn => btn.addEventListener("click", () => {
    const qid = btn.dataset.exQid;
    const opt = Number(btn.dataset.exOpt);
    exam.answers[qid] = opt;
    playKeyClick();
    saveState();
    renderExam();
  }));
  el.querySelectorAll(".ex-flag-btn").forEach(btn => btn.addEventListener("click", () => {
    const qid = btn.dataset.flagQid;
    exam.flags[qid] = !exam.flags[qid];
    saveState();
    renderExam();
  }));
  el.querySelectorAll(".ex-jump-btn").forEach(btn => btn.addEventListener("click", () => {
    const idx = Number(btn.dataset.exJump);
    const target = exam.items[idx];
    if (!target) return;
    exam.currentIdx = idx;
    exam.activeSection = target.section;
    if (target.section === "reading") {
      const pi = (exam.passageIds || []).indexOf(target.passageId);
      if (pi >= 0) exam.activeReadingPassageIdx = pi;
    }
    saveState();
    renderExam();
    if (target.section === "reading") {
      const cardEl = document.getElementById(`ex-qcard-${idx}`);
      if (cardEl) cardEl.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }));
  const prevBtn = document.getElementById("exPrevBtn");
  if (prevBtn) prevBtn.addEventListener("click", () => {
    const pos = vgItems.findIndex(x => x.globalIdx === exam.currentIdx);
    if (pos > 0) { exam.currentIdx = vgItems[pos - 1].globalIdx; saveState(); renderExam(); }
  });
  const nextBtn = document.getElementById("exNextBtn");
  if (nextBtn) nextBtn.addEventListener("click", () => {
    const pos = vgItems.findIndex(x => x.globalIdx === exam.currentIdx);
    if (pos < vgItems.length - 1) { exam.currentIdx = vgItems[pos + 1].globalIdx; saveState(); renderExam(); }
  });
  const goReadBtn = document.getElementById("exGoReadingSecBtn");
  if (goReadBtn) goReadBtn.addEventListener("click", () => { exam.activeSection = "reading"; saveState(); renderExam(); window.scrollTo({ top: 0, behavior: "smooth" }); });

  document.getElementById("exOpenSubmitModalBtn").addEventListener("click", openExamSubmitModal);
  document.getElementById("exSideSubmitBtn").addEventListener("click", openExamSubmitModal);
  const btmSubmit = document.getElementById("exPromptSubmitBottomBtn");
  if (btmSubmit) btmSubmit.addEventListener("click", openExamSubmitModal);
  document.getElementById("exCancelBtn").addEventListener("click", () => {
    if (!examCancelArmed) {
      examCancelArmed = true;
      renderExam();
      setTimeout(() => {
        if (examCancelArmed && appState.activeExam?.status === "in_progress") {
          examCancelArmed = false;
          renderExam();
        }
      }, 4000);
      return;
    }
    examCancelArmed = false;
    appState.activeExam = null;
    saveState();
    appHooks.syncSidebarExamFocus?.();
    syncExamTimer();
    renderExam();
    showToast("Đã hủy bài thi đang làm.", "info");
  });
}

function renderExamReview(el, exam) {
  const letters = ["A", "B", "C", "D"];
  const r = exam.result;
  const skillCards = [
    { key: "vocab", label: "Vocabulary", color: "honey" },
    { key: "grammar", label: "Grammar", color: "ink" },
    { key: "writing", label: "Writing Skill", color: "purple" },
    { key: "reading", label: "Reading", color: "leaf" }
  ].filter(s => r.skillStats[s.key]?.total > 0);

  const reviewItems = exam.items.map((item, idx) => {
    const orig = getOriginalQuestionObj(item);
    const chosenDisp = exam.answers[item.qid];
    const chosenOrig = chosenDisp !== undefined ? item.optOrder[chosenDisp] : null;
    const isRight = orig && chosenOrig === orig.answer;
    const isFlagged = !!exam.flags[item.qid];
    return { item, orig, idx, chosenDisp, chosenOrig, isRight, isFlagged };
  }).filter(x => {
    if (!x.orig) return false;
    if (examReviewFilter === "wrong") return !x.isRight;
    if (examReviewFilter === "flagged") return x.isFlagged;
    return true;
  });

  el.innerHTML = `
    <div class="space-y-6">
      <!-- Score Summary Hero -->
      <div class="nyan-stationery-card p-6 sm:p-8 space-y-6 mt-2">
        ${renderWashiTape(r.score10 >= 8 ? "olive" : "honey", "absolute -top-2 left-8 -rotate-2")}
        <div class="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-dashed border-cream-border pb-5">
          <div class="flex items-center gap-4">
            <div class="hidden sm:block shrink-0">
              ${renderNyanIllustration(r.score10 >= 8 ? "celebrate" : "teaRest", { className: "w-28 h-28 object-contain" })}
            </div>
            <div class="space-y-1">
              <span class="px-3 py-1 rounded-full ${r.score10 >= 8 ? 'bg-leaf-100 text-leaf-600' : r.score10 >= 5 ? 'bg-honey-100 text-honey-600' : 'bg-rose-100 text-rose-700'} text-xs font-extrabold uppercase">
                ${r.autoSubmitted ? 'Hết giờ • Đã chấm tự động' : 'Kết quả bài thi ảo'}
              </span>
              <h1 class="font-display text-2xl sm:text-3xl font-extrabold text-ink-900">${exam.title}</h1>
              <p class="font-hand text-sm text-[#C2592B]">${r.score10 >= 8 ? "Đỉnh cao! Mèo Nyan đội vương miện chúc mừng bạn ~" : "Nghỉ tay ngụm trà rồi xem kỹ các câu sai bên dưới nhé ~"}</p>
              <p class="text-sm text-ink-500">Thời gian làm bài: <strong>${formatElapsed(r.elapsedMs)}</strong> • Đúng <strong>${r.correct}/${r.total} câu</strong></p>
            </div>
          </div>
          <div class="flex items-center gap-4">
            <div class="w-24 h-24 rounded-full border-4 ${r.score10 >= 8 ? 'border-leaf-500 bg-leaf-50 text-leaf-600' : r.score10 >= 5 ? 'border-honey-500 bg-honey-50 text-honey-600' : 'border-rose-500 bg-rose-50 text-rose-600'} flex flex-col items-center justify-center shadow-sm">
              <span class="text-3xl font-extrabold leading-none">${r.score10}</span>
              <span class="text-[10px] font-extrabold uppercase mt-0.5">/ 10 điểm</span>
            </div>
            <div class="space-y-2">
              <button id="exBackToLobbyBtn" type="button" class="tactile-btn-honey px-5 py-2.5 rounded-2xl text-sm font-extrabold block w-full">Thi đề khác</button>
              <button id="exRetakeSameBtn" type="button" class="tactile-btn px-5 py-2 rounded-2xl text-xs font-bold text-ink-900 block w-full">Làm đề tương tự</button>
            </div>
          </div>
        </div>

        <!-- Skill Breakdown + Unit Breakdown -->
        <div class="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div class="space-y-2.5">
            <div class="text-xs font-extrabold uppercase text-ink-400">Phân tích theo kỹ năng</div>
            ${skillCards.map(s => {
              const st = r.skillStats[s.key];
              const pct = Math.round((st.correct / st.total) * 100);
              return `
                <div class="p-3.5 rounded-2xl bg-cream-bg border border-cream-border space-y-1.5">
                  <div class="flex justify-between text-sm font-extrabold text-ink-900">
                    <span>${s.label}</span>
                    <span>${st.correct}/${st.total} (${pct}%)</span>
                  </div>
                  <div class="h-2 rounded-full bg-cream-sand overflow-hidden"><div class="h-full ${pct >= 75 ? 'bg-leaf-500' : pct >= 50 ? 'bg-honey-500' : 'bg-rose-500'}" style="width:${pct}%"></div></div>
                </div>
              `;
            }).join("")}
          </div>

          <div class="space-y-2.5">
            <div class="text-xs font-extrabold uppercase text-ink-400">Phân tích theo từng Unit</div>
            <div class="grid grid-cols-2 gap-2">
              ${Object.entries(r.unitStats).sort((a,b) => Number(a[0]) - Number(b[0])).map(([u, st]) => {
                const pct = Math.round((st.correct / st.total) * 100);
                return `
                  <button type="button" data-open-theory-unit="${u}" class="ex-rev-theory text-left p-3 rounded-2xl border transition hover:border-honey-400 ${pct < 65 ? 'bg-rose-50 border-rose-200' : 'bg-white border-cream-border'}">
                    <div class="flex items-center justify-between text-xs font-extrabold">
                      <span class="text-ink-900">Unit ${u}</span>
                      <span class="${pct < 65 ? 'text-rose-700' : 'text-leaf-600'}">${pct}%</span>
                    </div>
                    <div class="text-[11px] text-ink-500 mt-0.5">${st.correct}/${st.total} đúng • Xem lý thuyết →</div>
                  </button>
                `;
              }).join("")}
            </div>
          </div>
        </div>
      </div>

      <!-- Review Filter Bar -->
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h2 class="text-xl font-extrabold text-ink-900">Chữa chi tiết từng câu (${reviewItems.length})</h2>
        <div class="flex flex-wrap gap-2">
          ${[["all", `Tất cả (${r.total})`], ["wrong", `Chỉ câu sai (${r.total - r.correct})`], ["flagged", `Đã đánh dấu (${Object.values(exam.flags).filter(Boolean).length})`]].map(([val, lbl]) => `
            <button type="button" data-rev-filter="${val}" class="ex-rev-filter-btn min-h-[38px] px-4 py-2 rounded-full text-xs sm:text-sm font-extrabold border transition ${
              examReviewFilter === val ? 'bg-ink-900 text-white border-ink-900' : 'bg-white text-ink-700 border-cream-border hover:bg-honey-50'
            }">${lbl}</button>
          `).join("")}
        </div>
      </div>

      <!-- Review Cards -->
      <div class="space-y-4">
        ${reviewItems.length === 0 ? `<div class="paper-card p-8 text-center text-ink-500 font-bold">Không có câu hỏi nào trong mục lọc này!</div>` : reviewItems.map(({ item, orig, idx, chosenDisp, isRight, isFlagged }) => `
          <article class="bg-white rounded-3xl border-2 ${isRight ? 'border-leaf-500/40' : 'border-rose-300'} p-5 sm:p-6 shadow-nyan-sm space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex flex-wrap items-center gap-2">
                <span class="px-3 py-1 rounded-full ${isRight ? 'bg-leaf-600' : 'bg-rose-600'} text-white text-xs font-extrabold">Câu ${idx + 1} • ${isRight ? 'Đúng' : chosenDisp === undefined ? 'Bỏ trống' : 'Sai'}</span>
                <span class="px-2.5 py-1 rounded-full bg-honey-50 text-honey-600 text-xs font-bold">Unit ${item.unit} • ${item.skill === 'reading' ? 'Reading' : item.skill === 'grammar' ? 'Grammar' : item.skill === 'writing' ? 'Writing Skill' : 'Vocab'}</span>
                ${isFlagged ? `<span class="px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 text-xs font-bold">Đã đánh dấu</span>` : ''}
              </div>
              <button type="button" data-open-theory-unit="${item.unit}" class="ex-rev-theory px-3 py-1 rounded-full bg-cream-sand hover:bg-honey-100 text-xs font-bold text-ink-900">Tra Lý thuyết Unit ${item.unit}</button>
            </div>
            ${orig.passageTitle ? (() => {
              const pObj = db.EXAM_EXCLUSIVE_READING.find(x => x.id === item.passageId) || db.READING_PASSAGES.find(x => x.id === item.passageId);
              return `
                <div class="space-y-2">
                  <div class="text-xs font-extrabold text-leaf-600 uppercase">Bài đọc: ${escapeHtml(orig.passageTitle)}</div>
                  ${pObj && pObj.paragraphs ? `
                    <details class="rounded-2xl bg-cream-bg/75 border border-cream-border px-3.5 py-2.5 text-xs sm:text-sm text-ink-700">
                      <summary class="cursor-pointer font-extrabold text-leaf-600 select-none">Xem lại nội dung bài đọc để đối chiếu dẫn chứng ▾</summary>
                      <div class="mt-2.5 space-y-2 leading-relaxed border-t border-dashed border-cream-border pt-2.5">
                        ${pObj.paragraphs.map((para, pi) => `<p><strong class="text-ink-900">P${pi + 1}:</strong> ${escapeHtml(para)}</p>`).join("")}
                      </div>
                    </details>
                  ` : ''}
                </div>
              `;
            })() : ''}
            <p class="font-extrabold text-ink-900 text-base sm:text-lg leading-relaxed whitespace-pre-line">${escapeHtml(orig.question)}</p>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              ${item.optOrder.map((origOptIdx, dispIdx) => {
                const isTrueAns = origOptIdx === orig.answer;
                const isUserPick = chosenDisp === dispIdx;
                let cls = "border-cream-border bg-cream-bg/30 text-ink-500";
                if (isTrueAns) cls = "border-leaf-500 bg-leaf-50 text-ink-900 font-extrabold";
                else if (isUserPick && !isTrueAns) cls = "border-rose-400 bg-rose-50 text-rose-900 font-bold";
                return `
                  <div class="p-3.5 rounded-2xl border-2 flex items-center gap-3 ${cls}">
                    <span class="w-7 h-7 rounded-full flex items-center justify-center text-xs font-extrabold shrink-0 ${isTrueAns ? 'bg-leaf-500 text-white' : isUserPick ? 'bg-rose-500 text-white' : 'bg-white border border-cream-border text-ink-500'}">${letters[dispIdx]}</span>
                    <span class="text-sm leading-snug">${orig.options[origOptIdx]}</span>
                  </div>
                `;
              }).join("")}
            </div>
            <div class="p-4 rounded-2xl bg-cream-bg border border-cream-border space-y-1.5 text-sm">
              ${(() => {
                const dispAnsIdx = item.optOrder.indexOf(orig.answer);
                const dispLetter = letters[dispAnsIdx] || letters[orig.answer];
                const cleanExpl = String(orig.explanation || "").replace(/^Đáp án đúng là\s+[ABCD]\s*(\([^)]*\))?\.?\s*/i, "");
                return `
                  <p class="text-leaf-700 font-extrabold">Đáp án đúng: ${dispLetter}. ${orig.options[orig.answer]}</p>
                  <p class="text-ink-800"><strong class="text-ink-900">Giải thích:</strong> ${cleanExpl}</p>
                `;
              })()}
              <p class="text-honey-600 font-semibold"><strong>Lý thuyết / Dẫn chứng:</strong> ${orig.theory}</p>
            </div>
          </article>
        `).join("")}
      </div>
    </div>
  `;

  document.getElementById("exBackToLobbyBtn").addEventListener("click", () => {
    appState.activeExam = null;
    saveState();
    renderExam();
  });
  document.getElementById("exRetakeSameBtn").addEventListener("click", () => {
    if (exam.cloneId) {
      const target = (db.FE_CLONE_EXAMS || []).find(c => c.id === exam.cloneId);
      if (target) {
        startCloneExam(target);
        return;
      }
    }
    const units = Array.isArray(exam.configUnits) && exam.configUnits.length ? exam.configUnits : [...new Set(exam.items.map(i => i.unit))];
    const vgCount = exam.items.filter(i => i.section === "vg").length;
    const readingCount = (exam.passageIds || []).length;
    startVirtualExam({ title: exam.title, units, vgCount, readingCount, durationMin: Math.round(exam.durationMs / 60000), shuffle: true });
  });
  el.querySelectorAll(".ex-rev-filter-btn").forEach(btn => btn.addEventListener("click", () => {
    examReviewFilter = btn.dataset.revFilter;
    renderExam();
  }));
  el.querySelectorAll(".ex-rev-theory").forEach(btn => btn.addEventListener("click", () => appHooks.openTheoryDrawer(Number(btn.dataset.openTheoryUnit))));
}

export function renderExam() {
  const el = document.getElementById("view-exam");
  if (!el) return;
  const exam = appState.activeExam;
  if (!exam) {
    renderExamLobby(el);
    return;
  }
  if (exam.status === "in_progress") {
    if (getExamRemainingMs(exam) <= 0) {
      gradeAndFinishExam(true);
      return;
    }
    renderExamInProgress(el, exam);
    return;
  }
  renderExamReview(el, exam);
}


