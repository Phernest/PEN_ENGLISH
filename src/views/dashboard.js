import { db, DATASET_META, ensureDatasets } from "../core/data-loader.js";
import { appState, uiState, appHooks, touchStreak, saveState } from "../core/store.js";
import { getSrsCounts } from "../core/srs.js";
import { playKeyClick, playCorrectSound, playWrongSound, playStageCompleteSound } from "../core/audio.js";
import { escapeHtml, formatCountdown, getExamRemainingMs } from "../core/dom.js";
import { isSupabaseConfigured, getCurrentUser } from "../core/supabase.js";
import { fetchStudyLeaderboard } from "../core/sync.js";
import { openAuthModal } from "../core/auth-ui.js";

// ============================================================================
let diagSession = {
  open: false,
  idx: 0,
  answers: {}, // qid -> originalOptionIdx
  optOrders: {} // qid -> shuffled array of original indices [0..3]
};

function shuffleIndices(n) {
  const arr = Array.from({ length: n }, (_, i) => i);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export async function openDiagnosticModal() {
  await ensureDatasets(["diagnostic"]);
  const optOrders = {};
  (db.DIAGNOSTIC_QUESTIONS || []).forEach(q => {
    optOrders[q.id] = shuffleIndices(q.options.length);
  });
  diagSession = { open: true, idx: 0, answers: {}, optOrders };
  renderDiagnosticModal();
}

export function closeDiagnosticModal() {
  diagSession.open = false;
  const m = document.getElementById("diagnosticModal");
  if (m) { m.classList.add("hidden"); m.classList.remove("flex"); }
}

function renderDiagnosticModal() {
  const m = document.getElementById("diagnosticModal");
  const body = document.getElementById("diagnosticModalBody");
  if (!m || !body) return;
  m.classList.remove("hidden");
  m.classList.add("flex");

  const total = db.DIAGNOSTIC_QUESTIONS.length;
  const isDone = diagSession.idx >= total;

  if (!isDone) {
    const q = db.DIAGNOSTIC_QUESTIONS[diagSession.idx];
    const order = diagSession.optOrders[q.id] || q.options.map((_, i) => i);
    const pct = Math.round(((diagSession.idx) / total) * 100);
    body.innerHTML = `
      <div class="space-y-5 animate-fade-slide">
        <div class="flex items-center justify-between gap-2 text-xs font-extrabold">
          <span class="px-3 py-1 rounded-full bg-honey-100 text-honey-700">Câu ${diagSession.idx + 1}/${total} • Unit ${q.unit}</span>
          <span class="text-ink-400">Không gợi ý — chọn nhanh theo phản xạ</span>
        </div>
        <div class="h-2 rounded-full bg-cream-sand overflow-hidden">
          <div class="h-full bg-honey-500 rounded-full transition-all" style="width:${Math.max(5, pct)}%"></div>
        </div>
        <p class="text-lg sm:text-xl font-extrabold text-ink-900 leading-relaxed">${escapeHtml(q.prompt)}</p>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          ${order.map((origIdx, dispIdx) => `
            <button type="button" data-diag-opt="${origIdx}" class="diag-opt-btn text-left p-4 rounded-2xl border-2 border-cream-border bg-white hover:border-honey-500 hover:bg-honey-50/50 transition flex items-center gap-3 min-h-[52px]">
              <span class="w-8 h-8 rounded-full bg-cream-sand text-ink-800 text-xs font-extrabold inline-flex items-center justify-center shrink-0">${["A","B","C","D"][dispIdx]}</span>
              <span class="text-sm sm:text-base font-bold text-ink-900">${escapeHtml(q.options[origIdx])}</span>
            </button>
          `).join("")}
        </div>
      </div>
    `;
    body.querySelectorAll(".diag-opt-btn").forEach(btn => btn.addEventListener("click", () => {
      const chosen = Number(btn.dataset.diagOpt);
      diagSession.answers[q.id] = chosen;
      playKeyClick("a");
      diagSession.idx += 1;
      if (diagSession.idx >= total) {
        // Compute per-unit mastery scores & save to appState.diagnosticResult!
        const unitScores = {};
        for (let u = 1; u <= 10; u++) unitScores[u] = { correct: 0, total: 0 };
        let totalRight = 0;
        db.DIAGNOSTIC_QUESTIONS.forEach(dq => {
          unitScores[dq.unit].total++;
          if (diagSession.answers[dq.id] === dq.answer) {
            unitScores[dq.unit].correct++;
            totalRight++;
          }
        });
        const rankedWeak = Object.entries(unitScores)
          .map(([u, st]) => ({ unit: Number(u), correct: st.correct, total: st.total, pct: Math.round((st.correct / st.total) * 100) }))
          .sort((a, b) => a.pct - b.pct || a.unit - b.unit);
        const top3Weak = rankedWeak.filter(x => x.pct < 100).slice(0, 3);
        appState.diagnosticResult = {
          completedAt: Date.now(),
          totalRight,
          total,
          unitScores,
          weakUnits: top3Weak.length ? top3Weak.map(x => x.unit) : [rankedWeak[0].unit]
        };
        playStageCompleteSound();
        touchStreak();
        saveState();
      }
      renderDiagnosticModal();
    }));
    return;
  }

  // Diagnostic Result Screen -> Top 3 Weakest Units + Direct Jump Buttons!
  const res = appState.diagnosticResult;
  const weakList = res.weakUnits || [];
  body.innerHTML = `
    <div class="space-y-5 animate-fade-slide">
      <div class="text-center space-y-2">
        <span class="inline-block px-3.5 py-1 rounded-full bg-leaf-100 text-leaf-600 text-xs font-extrabold uppercase">Kết quả Chẩn đoán đầu vào</span>
        <h3 class="text-3xl font-extrabold text-ink-900">${res.totalRight}/${res.total} câu đúng (${Math.round((res.totalRight / res.total) * 100)}%)</h3>
        <p class="text-sm text-ink-600">
          ${weakList.length && res.totalRight < res.total
            ? `Hệ thống phát hiện bạn đang hổng nhất ở <strong>Unit ${weakList.join(", Unit ")}</strong> — hãy nhảy thẳng vào ôn nhóm này trước để tối đa hóa điểm thi!`
            : "Xuất sắc! Bạn nắm rất vững cả 10 Unit — có thể vào thẳng Phòng Thi Ảo 45 phút!"}
        </p>
      </div>

      <div class="grid grid-cols-2 sm:grid-cols-5 gap-2">
        ${[1,2,3,4,5,6,7,8,9,10].map(u => {
          const st = res.unitScores[u] || { correct: 0, total: 2 };
          const cls = st.correct === st.total ? "bg-leaf-50 border-leaf-500/40 text-leaf-600" : st.correct === 1 ? "bg-amber-50 border-amber-300 text-amber-800" : "bg-rose-50 border-rose-300 text-rose-700";
          return `
            <div class="p-2.5 rounded-2xl border text-center ${cls}">
              <div class="text-xs font-extrabold">Unit ${u}</div>
              <div class="text-sm font-extrabold mt-0.5">${st.correct}/${st.total}</div>
            </div>
          `;
        }).join("")}
      </div>

      <div class="space-y-2 pt-2 border-t border-dashed border-cream-border">
        <div class="text-xs font-extrabold uppercase text-ink-500">Hành động ưu tiên ngay bây giờ:</div>
        <div class="flex flex-wrap gap-2">
          ${weakList.map(u => `
            <button type="button" data-diag-go-unit="${u}" data-diag-mode="guided" class="diag-go-btn tactile-btn-honey px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-extrabold">
              Học từng bước Unit ${u} →
            </button>
            <button type="button" data-diag-go-unit="${u}" data-diag-mode="unit" class="diag-go-btn tactile-btn px-3.5 py-2.5 rounded-2xl text-xs sm:text-sm font-bold text-ink-900">
              Sổ tay cấp tốc U${u}
            </button>
          `).join("")}
          <button type="button" id="diagGoExamBtn" class="px-4 py-2.5 rounded-2xl bg-ink-900 text-white text-xs sm:text-sm font-extrabold">
            Vào Phòng Thi Ảo →
          </button>
        </div>
      </div>
    </div>
  `;
  body.querySelectorAll(".diag-go-btn").forEach(btn => btn.addEventListener("click", () => {
    uiState.activeTheoryUnit = Number(btn.dataset.diagGoUnit);
    uiState.theoryViewMode = btn.dataset.diagMode || "guided";
    closeDiagnosticModal();
    appHooks.switchTab("theory");
  }));
  const exB = document.getElementById("diagGoExamBtn");
  if (exB) exB.addEventListener("click", () => { closeDiagnosticModal(); appHooks.switchTab("exam"); });
  renderDashboard();
}

function renderDiagnosticFocusPanel() {
  const res = appState.diagnosticResult;
  if (!res) {
    return `
      <div class="space-y-3">
        <div class="flex items-start gap-3">
          <div class="w-11 h-11 rounded-2xl bg-honey-50 border border-honey-200 flex items-center justify-center shrink-0">
            <svg viewBox="0 0 40 40" class="w-8 h-8" aria-hidden="true">
              <path d="M18 11 C15 6, 12 6, 11 9 C14 10, 16 11, 18 12" fill="#4E9456"/>
              <path d="M21 11 C24 5, 28 6, 28 9 C25 10, 23 11, 21 12" fill="#6BB172"/>
              <rect x="19.2" y="10" width="1.8" height="4" rx="1" fill="#377740"/>
              <polygon points="10,16 13,10 17,14" fill="#8C8F94"/>
              <polygon points="30,16 27,10 23,14" fill="#8C8F94"/>
              <ellipse cx="20" cy="24" rx="12" ry="10.5" fill="#8C8F94"/>
              <circle cx="15.5" cy="22.5" r="1.4" fill="#FFFFFF"/>
              <circle cx="24.5" cy="22.5" r="1.4" fill="#FFFFFF"/>
              <ellipse cx="13" cy="25.5" rx="1.8" ry="1.1" fill="#F28C28" opacity="0.85"/>
              <ellipse cx="27" cy="25.5" rx="1.8" ry="1.1" fill="#F28C28" opacity="0.85"/>
              <path d="M17.5 24.5 Q18.8 26.2 20 24.5 Q21.2 26.2 22.5 24.5" fill="none" stroke="#FFFFFF" stroke-width="1.4" stroke-linecap="round"/>
            </svg>
          </div>
          <div class="min-w-0">
            <div class="text-[10.5px] font-extrabold uppercase tracking-wider text-honey-700">Chẩn đoán 5 phút • 20 câu</div>
            <h3 class="text-sm sm:text-[15px] font-extrabold text-ink-900 leading-snug mt-0.5">Tìm nhanh 3 Unit bạn đang hổng nhất</h3>
          </div>
        </div>
        <p class="text-xs text-ink-600 leading-relaxed">Kiểm tra 2 câu bẫy/Unit trên toàn bộ Unit 1–10 để hệ thống tô đỏ đúng nhánh cần ôn trên Sơ đồ tư duy.</p>
        <button id="openDiagnosticBtn" type="button" class="w-full py-2.5 px-4 rounded-xl tactile-btn-honey text-xs sm:text-sm font-extrabold">
          Chẩn đoán đầu vào (5p) →
        </button>
      </div>
    `;
  }
  const weak = res.weakUnits || [];
  return `
    <div class="space-y-3">
      <div class="flex items-center justify-between gap-2">
        <span class="px-2.5 py-0.5 rounded-full bg-leaf-100 text-leaf-600 text-[11px] font-extrabold">Đã chẩn đoán: ${res.totalRight}/${res.total}</span>
        <button id="openDiagnosticBtn" type="button" class="text-xs font-extrabold text-honey-700 hover:underline">Làm lại</button>
      </div>
      <div class="text-xs font-bold text-ink-600">Ưu tiên ôn trước: <strong class="text-rose-700">${weak.map(u => "Unit " + u).join(" • ")}</strong></div>
      <div class="flex flex-wrap gap-1.5">
        ${weak.map(u => `
          <button type="button" data-dash-weak-unit="${u}" class="dash-weak-btn min-h-[36px] px-3 py-1 rounded-full bg-rose-50 hover:bg-rose-600 hover:text-white border border-rose-200 text-xs font-extrabold text-rose-700 transition">
            Ôn Unit ${u} →
          </button>
        `).join("")}
      </div>
    </div>
  `;
}

export function renderDashboard() {
  const el = document.getElementById("view-dashboard");
  const totalQ = db.QUIZ_QUESTIONS.length || DATASET_META.quizCount;
  const answeredQ = Object.keys(appState.quizProgress).length;
  const totalR = db.TOTAL_READING_QUESTIONS || 40;
  const answeredR = Object.keys(appState.readingProgress).length;

  const srs = getSrsCounts();
  const learnedV = srs.mastered + srs.learning;
  const doneTotal = answeredQ + learnedV + answeredR;
  const denomTotal = Math.max(1, totalQ + Math.max(1, srs.total) + totalR);
  const rawPct = Math.round((doneTotal / denomTotal) * 100);
  const overallPct = doneTotal > 0 && rawPct === 0 ? 1 : Math.min(100, rawPct);

  const isCram3 = (appState.planMode || "cram3") === "cram3";
  const activePlanArr = isCram3 ? db.STUDY_PLAN_CRAM : db.STUDY_PLAN;
  if (uiState.selectedPlanDay > activePlanArr.length) uiState.selectedPlanDay = 1;
  const totalTasks = activePlanArr.reduce((s, d) => s + d.tasks.length, 0);
  const doneTasks = activePlanArr.flatMap(d => d.tasks).filter(t => appState.planChecks[t.id]).length;
  const planPct = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;
  const activeDayObj = activePlanArr.find(d => d.day === uiState.selectedPlanDay) || activePlanArr[0];

  const activeEx = appState.activeExam && appState.activeExam.status === "in_progress" ? appState.activeExam : null;
  const exHistCount = (appState.examHistory || []).length;
  const unitFilter = uiState.dashboardUnitFilter || "all";
  const dashTab = uiState.dashboardViewTab || "units";

  const unitRows = (db.UNIT_SUMMARY || []).map((uObj, idx) => {
    const uQuizIds = uObj.quizIds || [];
    const uQuizDone = uQuizIds.filter(id => appState.quizProgress[id]?.correct).length;
    const uVocabIds = uObj.vocabIds || [];
    const uVocabDone = uVocabIds.filter(id => !!(appState.srs[id] && appState.srs[id].lastReviewed)).length;
    const uReadQIds = uObj.readingQIds || [];
    const uReadDone = uReadQIds.filter(id => appState.readingProgress[id]?.correct).length;
    const totalUnitItems = Math.max(1, uQuizIds.length + uVocabIds.length + uReadQIds.length);
    const uPct = Math.round(((uQuizDone + uVocabDone + uReadDone) / totalUnitItems) * 100);
    const diagWeak = Array.isArray(appState.diagnosticResult?.weakUnits) && appState.diagnosticResult.weakUnits.includes(uObj.unit);
    const isMastered = uPct >= 75;
    return { uObj, idx, uQuizIds, uQuizDone, uVocabIds, uVocabDone, overallPct: uPct, isMastered, diagWeak };
  });

  const filteredUnits = unitRows.filter(r =>
    unitFilter === "all" ? true : unitFilter === "mastered" ? r.isMastered : !r.isMastered
  );
  const masteredUnitCnt = unitRows.filter(r => r.isMastered).length;
  const needReviewUnitCnt = unitRows.length - masteredUnitCnt;

  // Smart single "Next Step" recommendation so user NEVER wonders what to click first
  const weakUnitFirst = appState.diagnosticResult?.weakUnits?.[0];
  const nextUnfinishedUnit = weakUnitFirst
    || (unitRows.find(r => !r.isMastered)?.uObj?.unit)
    || 1;
  const smartAction = srs.due > 0
    ? {
        eyebrow: "Gợi ý việc nên làm ngay",
        title: `Ôn ${srs.due} từ vựng đến hạn hôm nay`,
        desc: "Mỗi từ đi qua 2 bước: Lật thẻ nghe IPA → Nhập tay tiếng Anh để nhớ lâu.",
        btnLabel: `Ôn ngay ${Math.min(25, srs.due)} từ (Thẻ + Gõ) →`,
        actionType: "srs"
      }
    : {
        eyebrow: weakUnitFirst ? `Ưu tiên theo kết quả chẩn đoán • Unit ${weakUnitFirst}` : "Bắt đầu hoặc học tiếp",
        title: `Học Unit ${nextUnfinishedUnit}: ${(unitRows.find(r => r.uObj.unit === nextUnfinishedUnit)?.uObj?.title) || "Making New Friends"}`,
        desc: "Đọc sách lý thuyết 2 trang chuẩn PEN301, sau đó học từ vựng và làm bài luyện tập.",
        btnLabel: `Vào học Unit ${nextUnfinishedUnit} →`,
        actionType: "unit",
        unit: nextUnfinishedUnit
      };

  const diagRes = appState.diagnosticResult;

  el.innerHTML = `
    ${activeEx ? `
      <div class="p-4 sm:p-5 rounded-[22px] bg-ink-900 text-white shadow-nyan flex flex-wrap items-center justify-between gap-3 animate-fade-slide">
        <div class="flex items-center gap-3">
          <span class="w-10 h-10 rounded-xl bg-honey-500 text-white flex items-center justify-center shrink-0"><svg class="w-5 h-5" aria-hidden="true"><use href="#i-timer"/></svg></span>
          <div>
            <div class="text-[11px] font-extrabold uppercase tracking-wider text-honey-400">Đang có bài thi ảo làm dở</div>
            <div class="font-extrabold text-sm sm:text-base tabular-nums">${activeEx.title} • ${Object.keys(activeEx.answers).length}/${activeEx.items.length} câu • Còn ${formatCountdown(getExamRemainingMs(activeEx))}</div>
          </div>
        </div>
        <button id="dashResumeExamBtn" type="button" class="px-5 py-2.5 rounded-full bg-honey-500 hover:bg-honey-600 text-white text-xs sm:text-sm font-extrabold transition">Tiếp tục làm bài →</button>
      </div>
    ` : ""}

    <!-- BLOCK 1: CLEAN "HỌC TIẾP HÔM NAY" HERO CARD -->
    <section class="bento-card p-5 sm:p-7 space-y-5">
      <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div class="space-y-2 max-w-2xl">
          <div class="flex flex-wrap items-center gap-2">
            <span class="px-2.5 py-0.5 rounded-full bg-honey-50 border border-honey-200 text-honey-700 text-[11px] font-extrabold uppercase tracking-wider">${smartAction.eyebrow}</span>
            <span class="px-2.5 py-0.5 rounded-full bg-leaf-50 border border-leaf-100 text-leaf-600 text-[11px] font-extrabold tabular-nums">Tiến độ ${overallPct}% • Chuỗi ${appState.streak.count} ngày</span>
          </div>
          <h1 class="text-2xl sm:text-3xl font-extrabold text-ink-900 tracking-tight leading-tight">
            ${smartAction.title}
          </h1>
          <p class="text-sm text-ink-600 leading-relaxed">${smartAction.desc}</p>
        </div>

        <div class="flex flex-wrap items-center gap-2.5 shrink-0">
          <button id="dashSmartPrimaryBtn" type="button" data-smart-type="${smartAction.actionType}" data-smart-unit="${smartAction.unit || 1}"
            class="tactile-btn-honey px-5 py-3 rounded-2xl text-sm font-extrabold inline-flex items-center gap-2 whitespace-nowrap">
            <span>${smartAction.btnLabel}</span>
          </button>
          <button id="openDiagnosticBtn" type="button"
            class="tactile-btn px-4 py-3 rounded-2xl text-xs sm:text-sm font-extrabold text-ink-800 inline-flex items-center gap-1.5 whitespace-nowrap">
            <svg class="w-4 h-4 text-honey-600" aria-hidden="true"><use href="#i-stethoscope"/></svg>
            <span>${diagRes ? `Chẩn đoán (${diagRes.totalRight}/${diagRes.total})` : "Chẩn đoán 5p"}</span>
          </button>
        </div>
      </div>

      <!-- 4-STEP CLEAR STUDY FLOW BAR (Makes the whole website self-explanatory in 3 seconds!) -->
      <div class="pt-4 border-t border-cream-border grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button type="button" data-step-tab="theory" class="dash-step-card text-left p-3.5 rounded-2xl bg-cream-bg/75 hover:bg-skysoft-50 border border-cream-border hover:border-skysoft-200 transition space-y-1">
          <div class="flex items-center justify-between">
            <span class="text-[11px] font-extrabold uppercase tracking-wider text-skysoft-600">Bước 1</span>
            <svg class="w-4 h-4 text-skysoft-600" aria-hidden="true"><use href="#i-library"/></svg>
          </div>
          <div class="font-extrabold text-sm sm:text-base text-ink-900">Lý thuyết</div>
          <div class="text-xs text-ink-500">Sách 2 trang • Sơ đồ tư duy</div>
        </button>

        <button type="button" data-step-tab="flashcards" class="dash-step-card text-left p-3.5 rounded-2xl bg-cream-bg/75 hover:bg-honey-50 border border-cream-border hover:border-honey-200 transition space-y-1">
          <div class="flex items-center justify-between">
            <span class="text-[11px] font-extrabold uppercase tracking-wider text-honey-700">Bước 2</span>
            <span class="text-[11px] font-extrabold px-2 py-0.5 rounded-full ${srs.due > 0 ? "bg-honey-100 text-honey-700" : "bg-leaf-100 text-leaf-600"} tabular-nums">${srs.due > 0 ? `${srs.due} ôn` : `${learnedV}/${srs.total}`}</span>
          </div>
          <div class="font-extrabold text-sm sm:text-base text-ink-900">Từ vựng &amp; SRS</div>
          <div class="text-xs text-ink-500">Học mới • Ôn Thẻ + Gõ tay</div>
        </button>

        <button type="button" data-step-tab="quiz" class="dash-step-card text-left p-3.5 rounded-2xl bg-cream-bg/75 hover:bg-leaf-50 border border-cream-border hover:border-leaf-200 transition space-y-1">
          <div class="flex items-center justify-between">
            <span class="text-[11px] font-extrabold uppercase tracking-wider text-leaf-600">Bước 3</span>
            <span class="text-[11px] font-bold text-ink-500 tabular-nums">${answeredQ}/${totalQ}</span>
          </div>
          <div class="font-extrabold text-sm sm:text-base text-ink-900">Luyện tập</div>
          <div class="text-xs text-ink-500">Trắc nghiệm • Đọc • Viết</div>
        </button>

        <button type="button" data-step-tab="exam" class="dash-step-card text-left p-3.5 rounded-2xl bg-cream-bg/75 hover:bg-rose-50 border border-cream-border hover:border-rose-200 transition space-y-1">
          <div class="flex items-center justify-between">
            <span class="text-[11px] font-extrabold uppercase tracking-wider text-rose-700">Bước 4</span>
            <span class="text-[11px] font-bold text-ink-500 tabular-nums">${exHistCount} đề</span>
          </div>
          <div class="font-extrabold text-sm sm:text-base text-ink-900">Thi thử 45p</div>
          <div class="text-xs text-ink-500">Phòng Thi Ảo chấm điểm thật</div>
        </button>
      </div>
    </section>

    <!-- BLOCK 2: CLEAN 2-TAB STUDY WORKSPACE ([Chọn theo 10 Unit] | [Lộ trình 3N / 7N]) -->
    <section class="bento-card p-5 sm:p-6 space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-cream-border">
        <div class="inline-flex rounded-full bg-cream-bg p-1 border border-cream-border">
          <button type="button" data-dash-tab="units" class="dash-view-tab-btn px-4 py-1.5 rounded-full text-xs sm:text-sm font-extrabold transition ${
            dashTab === "units" ? "bg-white text-ink-900 shadow-nyan-pill" : "text-ink-600 hover:text-ink-900"
          }">Chọn nhanh 10 Unit</button>
          <button type="button" data-dash-tab="roadmap" class="dash-view-tab-btn px-4 py-1.5 rounded-full text-xs sm:text-sm font-extrabold transition ${
            dashTab === "roadmap" ? "bg-white text-ink-900 shadow-nyan-pill" : "text-ink-600 hover:text-ink-900"
          }">Lộ trình ${isCram3 ? "3 ngày" : "7 ngày"} (${planPct}%)</button>
        </div>

        ${dashTab === "units" ? `
          <div class="inline-flex rounded-full bg-cream-bg p-1 border border-cream-border">
            ${[
              ["all", `Tất cả (${unitRows.length})`],
              ["weak", `Cần ôn (${needReviewUnitCnt})`],
              ["mastered", `Đã nắm (${masteredUnitCnt})`]
            ].map(([val, lbl]) => `
              <button type="button" data-duf="${val}" class="dash-unit-filter-btn px-3 py-1 rounded-full text-xs font-extrabold transition ${
                unitFilter === val ? "bg-white text-ink-900 shadow-nyan-pill" : "text-ink-600 hover:text-ink-900"
              }">${lbl}</button>
            `).join("")}
          </div>
        ` : `
          <div class="inline-flex rounded-full bg-cream-bg p-1 border border-cream-border">
            <button type="button" data-plan-mode="cram3" class="plan-mode-btn px-3 py-1 rounded-full text-xs font-extrabold transition ${isCram3 ? "bg-honey-500 text-white shadow-xs" : "text-ink-600 hover:text-ink-900"}">Cấp tốc 3 ngày</button>
            <button type="button" data-plan-mode="full7" class="plan-mode-btn px-3 py-1 rounded-full text-xs font-extrabold transition ${!isCram3 ? "bg-ink-900 text-white shadow-xs" : "text-ink-600 hover:text-ink-900"}">Đầy đủ 7 ngày</button>
          </div>
        `}
      </div>

      ${dashTab === "units" ? `
        <!-- CLEAN 10-UNIT GRID (Only 3 clear actions per Unit: Lý thuyết / Từ vựng / Luyện tập) -->
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          ${filteredUnits.length ? filteredUnits.map(({ uObj, idx, uQuizIds, uQuizDone, uVocabIds, uVocabDone, overallPct: uPct, isMastered, diagWeak }) => {
            const chipCls = [
              "bg-honey-100 text-honey-700",
              "bg-skysoft-100 text-skysoft-600",
              "bg-leaf-100 text-leaf-600",
              "bg-lavender-100 text-lavender-600",
              "bg-rose-100 text-rose-700"
            ][idx % 5];
            return `
              <div class="p-4 rounded-2xl border ${diagWeak ? "border-rose-200 bg-rose-50/25" : "border-cream-border bg-cream-bg/35"} hover:bg-white transition flex flex-col justify-between gap-3">
                <div class="flex items-start justify-between gap-2.5">
                  <div class="flex items-center gap-3 min-w-0">
                    <span class="w-9 h-9 rounded-xl ${chipCls} font-extrabold text-xs inline-flex items-center justify-center shrink-0 tabular-nums">U${uObj.unit}</span>
                    <div class="min-w-0">
                      <div class="font-extrabold text-sm sm:text-[15px] text-ink-900 truncate">${uObj.title}</div>
                      <div class="text-xs text-ink-500 truncate">${uObj.subtitle}</div>
                    </div>
                  </div>
                  <span class="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold shrink-0 tabular-nums ${
                    isMastered ? "bg-leaf-100 text-leaf-600" : diagWeak ? "bg-rose-100 text-rose-700" : "bg-white border border-cream-border text-ink-600"
                  }">${diagWeak ? "Ưu tiên • " : ""}${uPct}%</span>
                </div>

                <div class="h-1.5 rounded-full bg-cream-sand overflow-hidden">
                  <div class="h-full ${isMastered ? "bg-leaf-500" : diagWeak ? "bg-rose-500" : "bg-honey-500"} rounded-full" style="width:${uPct}%"></div>
                </div>

                <div class="grid grid-cols-3 gap-2 pt-0.5">
                  <button type="button" data-map-act="theory" data-map-unit="${uObj.unit}" class="map-row-btn py-2 px-2.5 rounded-xl bg-white hover:bg-skysoft-600 hover:text-white border border-cream-border text-ink-800 text-xs font-extrabold transition text-center">1. Lý thuyết</button>
                  <button type="button" data-map-act="vocab" data-map-unit="${uObj.unit}" class="map-row-btn py-2 px-2.5 rounded-xl bg-white hover:bg-honey-500 hover:text-white border border-cream-border text-ink-800 text-xs font-extrabold transition text-center tabular-nums">2. Từ (${uVocabDone}/${uVocabIds.length})</button>
                  <button type="button" data-map-act="quiz" data-map-unit="${uObj.unit}" class="map-row-btn py-2 px-2.5 rounded-xl bg-white hover:bg-leaf-600 hover:text-white border border-cream-border text-ink-800 text-xs font-extrabold transition text-center tabular-nums">3. Luyện (${uQuizDone}/${uQuizIds.length})</button>
                </div>
              </div>
            `;
          }).join("") : `<div class="md:col-span-2 p-6 text-center text-xs font-bold text-ink-500">Chưa có Unit nào trong mục lọc này.</div>`}
        </div>
      ` : `
        <!-- CLEAN ROADMAP TAB (3-Day / 7-Day Checklist + Optional Leaderboard) -->
        <div class="space-y-4">
          <div class="flex items-center gap-2 overflow-x-auto custom-scroll pb-1">
            ${activePlanArr.map(dObj => {
              const dDone = dObj.tasks.filter(t => appState.planChecks[t.id]).length;
              const isDone = dDone === dObj.tasks.length;
              const isSelected = dObj.day === uiState.selectedPlanDay;
              return `
                <button type="button" data-rday="${dObj.day}" class="roadmap-node shrink-0 px-3.5 py-2 rounded-2xl border text-left transition flex items-center gap-2 ${
                  isSelected
                    ? "bg-honey-500 text-white border-honey-500 shadow-xs"
                    : isDone
                      ? "bg-leaf-50 text-leaf-600 border-leaf-100 hover:bg-leaf-100/70"
                      : "bg-cream-bg/70 text-ink-700 border-cream-border hover:bg-honey-50"
                }">
                  <span class="w-5 h-5 rounded-full text-[11px] font-extrabold inline-flex items-center justify-center shrink-0 ${
                    isSelected ? "bg-white/25 text-white" : isDone ? "bg-leaf-500 text-white" : "bg-white text-ink-700 border border-cream-border"
                  }">${isDone && !isSelected ? "✓" : dObj.day}</span>
                  <span class="text-xs font-extrabold whitespace-nowrap">${dObj.shortLabel}</span>
                </button>
              `;
            }).join("")}
          </div>

          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <div class="font-extrabold text-ink-900 text-base">${activeDayObj.title}</div>
              <p class="text-xs sm:text-sm text-ink-500 mt-0.5">${activeDayObj.focus}</p>
            </div>
            <span class="px-2.5 py-1 rounded-full bg-cream-bg border border-cream-border text-[11px] font-extrabold text-ink-600 shrink-0">${activeDayObj.duration}</span>
          </div>

          <div class="space-y-2.5">
            ${activeDayObj.tasks.map(task => {
              const checked = !!appState.planChecks[task.id];
              return `
                <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3.5 rounded-2xl border transition ${checked ? "bg-leaf-50/60 border-leaf-100" : "bg-cream-bg/60 border-cream-border"}">
                  <label class="flex items-start gap-2.5 cursor-pointer flex-1">
                    <input type="checkbox" data-plan-task="${task.id}" ${checked ? "checked" : ""}
                      class="plan-checkbox mt-0.5 w-4 h-4 rounded border-cream-border accent-honey-500 cursor-pointer shrink-0" />
                    <span class="text-xs sm:text-sm leading-snug ${checked ? "line-through text-ink-400" : "text-ink-900 font-semibold"}">${task.text}</span>
                  </label>
                  <div class="flex flex-wrap items-center justify-end gap-1.5 shrink-0 self-end sm:self-auto">
                    ${(task.actions ? task.actions : [task.action]).map(act => `
                      <button type="button" data-plan-action='${JSON.stringify(act)}'
                        class="plan-go-btn min-h-[34px] px-3 py-1 rounded-full bg-white hover:bg-honey-500 hover:text-white border border-cream-border hover:border-honey-500 text-ink-900 text-[11.5px] font-extrabold shadow-xs transition whitespace-nowrap">
                        ${act.label || "Vào học"} →
                      </button>
                    `).join("")}
                  </div>
                </div>
              `;
            }).join("")}
          </div>

          ${isSupabaseConfigured ? `
            <div class="pt-4 mt-2 border-t border-cream-border space-y-3">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2">
                  <svg class="w-4 h-4 text-honey-600" aria-hidden="true"><use href="#i-trophy"/></svg>
                  <h3 class="text-sm font-extrabold text-ink-900">Bảng xếp hạng nhóm (Tự nguyện)</h3>
                </div>
                <button id="dashOpenLbSettingsBtn" type="button" class="px-3 py-1 rounded-full bg-cream-bg hover:bg-honey-50 border border-cream-border text-xs font-extrabold text-ink-800 transition">
                  ${getCurrentUser() ? (appState.leaderboardOptIn ? "✓ Đang tham gia" : "Tham gia") : "Đăng nhập"}
                </button>
              </div>
              <div id="dashLeaderboardBody" class="text-xs text-ink-500 font-semibold">Đang tải bảng xếp hạng...</div>
            </div>
          ` : ""}
        </div>
      `}
    </section>
  `;

  document.getElementById("dashResumeExamBtn")?.addEventListener("click", () => appHooks.switchTab("exam"));
  document.getElementById("openDiagnosticBtn")?.addEventListener("click", openDiagnosticModal);
  document.getElementById("dashSmartPrimaryBtn")?.addEventListener("click", e => {
    const t = e.currentTarget.dataset.smartType;
    if (t === "srs") {
      uiState.fcState.deckFilter = "srs_due";
      uiState.fcState.subView = "study";
      appHooks.switchTab("flashcards");
    } else {
      uiState.activeTheoryUnit = Number(e.currentTarget.dataset.smartUnit || 1);
      uiState.theoryViewMode = "book";
      appHooks.switchTab("theory");
    }
  });
  el.querySelectorAll(".dash-step-card").forEach(btn => btn.addEventListener("click", () => {
    playKeyClick();
    appHooks.switchTab(btn.dataset.stepTab);
  }));
  el.querySelectorAll(".dash-view-tab-btn").forEach(btn => btn.addEventListener("click", () => {
    playKeyClick();
    uiState.dashboardViewTab = btn.dataset.dashTab;
    renderDashboard();
  }));
  el.querySelectorAll(".plan-mode-btn").forEach(btn => btn.addEventListener("click", () => {
    appState.planMode = btn.dataset.planMode;
    uiState.selectedPlanDay = 1;
    saveState();
    playKeyClick();
    renderDashboard();
  }));
  el.querySelectorAll(".dash-unit-filter-btn").forEach(btn => btn.addEventListener("click", () => {
    uiState.dashboardUnitFilter = btn.dataset.duf;
    renderDashboard();
  }));
  el.querySelectorAll(".roadmap-node").forEach(node => {
    node.addEventListener("click", () => {
      uiState.selectedPlanDay = Number(node.dataset.rday);
      renderDashboard();
    });
  });
  el.querySelectorAll(".plan-checkbox").forEach(cb => {
    cb.addEventListener("change", () => {
      appState.planChecks[cb.dataset.planTask] = cb.checked;
      touchStreak();
      saveState();
      renderDashboard();
    });
  });
  el.querySelectorAll(".plan-go-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const act = JSON.parse(btn.dataset.planAction);
      if (act.tab === "diagnostic") { openDiagnosticModal(); }
      else if (act.tab === "theory") {
        if (act.unit) uiState.activeTheoryUnit = act.unit;
        if (act.mode) uiState.theoryViewMode = act.mode;
        appHooks.switchTab("theory");
      }
      else if (act.tab === "quiz") {
        uiState.quizFilter = {
          unit: act.unit ? String(act.unit) : "all",
          type: act.filterWrong ? "wrong" : act.filterTrap ? "trap" : "all",
          set: "all"
        };
        uiState.quizCurrentIdx = 0;
        uiState.quizListPage = 0;
        appHooks.switchTab("quiz");
      }
      else if (act.tab === "reading") { uiState.activePassageId = act.passageId || "r5"; appHooks.switchTab("reading"); }
      else if (act.tab === "flashcards") {
        uiState.fcState.deckFilter = act.unit ? `unit_${act.unit}` : "srs_due";
        uiState.fcState.studyStatusFilter = "unlearned";
        uiState.fcState.subView = "study";
        appHooks.buildFlashcardQueue(false);
        appHooks.switchTab("flashcards");
      }
      else if (act.tab === "writing") {
        uiState.activeWritingUnit = act.unit || 1;
        const us = db.UNIT_SUMMARY.find(x => x.unit === uiState.activeWritingUnit);
        uiState.activeWritingTopicId = act.topicId || (us ? us.firstWritingTopicId : "w1_1");
        appHooks.switchTab("writing");
      }
      else if (act.tab === "exam") { appHooks.switchTab("exam"); }
    });
  });
  el.querySelectorAll(".map-row-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const act = btn.dataset.mapAct;
      const u = Number(btn.dataset.mapUnit || 1);
      if (act === "theory") { uiState.activeTheoryUnit = u; uiState.theoryViewMode = "book"; appHooks.switchTab("theory"); }
      else if (act === "quiz") { uiState.quizFilter = { unit: String(u), type: "all", set: "all" }; uiState.quizCurrentIdx = 0; uiState.quizListPage = 0; appHooks.switchTab("quiz"); }
      else if (act === "vocab") {
        uiState.fcState.deckFilter = `unit_${u}`;
        uiState.fcState.studyStatusFilter = "unlearned";
        uiState.fcState.subView = "study";
        appHooks.buildFlashcardQueue(false);
        appHooks.switchTab("flashcards");
      }
    });
  });

  if (isSupabaseConfigured) {
    document.getElementById("dashOpenLbSettingsBtn")?.addEventListener("click", openAuthModal);
    const lbBody = document.getElementById("dashLeaderboardBody");
    if (lbBody) {
      fetchStudyLeaderboard(15).then(({ rows, error }) => {
        const curEl = document.getElementById("dashLeaderboardBody");
        if (!curEl) return;
        if (error === "offline") {
          curEl.innerHTML = `<p class="text-xs text-ink-500">Đang ngoại tuyến — bảng xếp hạng sẽ tự cập nhật khi có mạng.</p>`;
          return;
        }
        if (error || !rows.length) {
          curEl.innerHTML = `<p class="text-xs text-ink-500">Chưa có thành viên nào bật chế độ tham gia bảng xếp hạng. Hãy bấm <strong>Bật tham gia xếp hạng</strong> để mở màn nhé!</p>`;
          return;
        }
        curEl.innerHTML = `
          <div class="divide-y divide-cream-border/70">
            ${rows.map((r, i) => `
              <div class="py-2.5 flex items-center justify-between gap-3 ${r.is_me ? "bg-honey-50/70 -mx-2 px-2 rounded-xl" : ""}">
                <div class="flex items-center gap-2.5 min-w-0">
                  <span class="w-7 h-7 rounded-full text-xs font-extrabold inline-flex items-center justify-center shrink-0 ${
                    i === 0 ? "bg-honey-500 text-white" : i === 1 ? "bg-ink-900 text-white" : i === 2 ? "bg-leaf-600 text-white" : "bg-cream-sand text-ink-700"
                  }">${i + 1}</span>
                  <div class="min-w-0">
                    <div class="text-sm font-extrabold text-ink-900 truncate">${escapeHtml(r.display_name)}${r.is_me ? ' <span class="text-[10px] px-1.5 py-0.5 rounded-full bg-honey-100 text-honey-700">Bạn</span>' : ""}</div>
                    <div class="text-[11px] text-ink-500 font-semibold">${r.learned_words} từ đã học (${r.mastered_words} thuộc sâu) • ${r.exam_count} đề thi</div>
                  </div>
                </div>
                <div class="flex items-center gap-2 shrink-0 text-xs font-extrabold">
                  <span class="px-2.5 py-1 rounded-full bg-honey-50 text-honey-700 border border-honey-200">🔥 ${r.streak_count}N</span>
                  <span class="px-2.5 py-1 rounded-full bg-leaf-50 text-leaf-600 border border-leaf-500/30">${Number(r.best_exam_score || 0).toFixed(1)}/10</span>
                </div>
              </div>
            `).join("")}
          </div>
        `;
      });
    }
  }
}

