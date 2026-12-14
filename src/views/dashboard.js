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
  const totalR = db.TOTAL_READING_QUESTIONS || 50;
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
    const wbDone = !!appState.workbookProgress?.completedUnits?.[uObj.unit];
    const tasksDone = (wbDone ? 1 : 0) + (uVocabDone >= Math.ceil(uVocabIds.length * 0.5) && uVocabIds.length > 0 ? 1 : 0) + (uQuizDone >= 10 ? 1 : 0) + (uReadDone >= uReadQIds.length && uReadQIds.length > 0 ? 1 : 0);
    return { uObj, idx, uQuizIds, uQuizDone, uVocabIds, uVocabDone, uReadQIds, uReadDone, wbDone, tasksDone, overallPct: uPct, isMastered, diagWeak };
  });

  const filteredUnits = unitRows.filter(r =>
    unitFilter === "all" ? true : unitFilter === "mastered" ? r.isMastered : !r.isMastered
  );
  const masteredUnitCnt = unitRows.filter(r => r.isMastered).length;
  const needReviewUnitCnt = unitRows.length - masteredUnitCnt;

  const weakUnitFirst = appState.diagnosticResult?.weakUnits?.[0];
  const nextUnfinishedUnit = weakUnitFirst
    || (unitRows.find(r => !r.isMastered)?.uObj?.unit)
    || 1;
  const nextUnitTitle = (unitRows.find(r => r.uObj.unit === nextUnfinishedUnit)?.uObj?.title) || "Making New Friends";

  // Today's vocab count (live from vocabHistory)
  const todayStartMs = new Date().setHours(0, 0, 0, 0);
  const todayNewCount = (appState.vocabHistory || []).filter(h => (h.at || 0) >= todayStartMs && (h.action === "learned" || h.action === "known")).length;
  const dailyVocabGoal = 10;
  const dailyVocabPct = Math.min(100, Math.round((todayNewCount / dailyVocabGoal) * 100));

  // Weekday flags for Blue Streak Card (Mon=0 .. Sun=6)
  const jsDay = new Date().getDay(); // 0=Sun..6=Sat
  const todayMonIdx = jsDay === 0 ? 6 : jsDay - 1;
  const streakCount = appState.streak?.count || 0;
  const studiedToday = appState.streak?.lastDate === new Date().toLocaleDateString("en-CA");
  const weekDays = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

  const diagRes = appState.diagnosticResult;
  if (uiState.dashboardOpenUnit === undefined) uiState.dashboardOpenUnit = nextUnfinishedUnit;

  // Cat cup fill height (0..52 inside SVG)
  const cupFillY = Math.round(76 - (overallPct / 100) * 44);

  el.innerHTML = `
    <!-- NYAN ENGLISH INSPIRED 5-CARD COLOR-BLOCKED BENTO GRID -->
    <section class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
      <!-- CARD 1 (4 cols): SUNSHINE YELLOW — Mục tiêu & Chẩn đoán -->
      <div class="nyan-bento-tile lg:col-span-4 relative overflow-hidden bg-[#F6D05C] text-[#2B3318] p-5 sm:p-6 flex flex-col justify-between min-h-[290px] shadow-nyan-sm">
        <!-- Decorative Clouds & Parachute Cat -->
        <div class="pointer-events-none select-none">
          <div class="absolute top-5 right-5 px-3 py-1.5 rounded-full bg-[#FFFAF0]/95 text-[11px] font-extrabold text-[#2B3318] shadow-xs">
            ${diagRes ? `Chẩn đoán ${diagRes.totalRight}/${diagRes.total}` : "10 Unit • Full"}
          </div>
          <div class="absolute top-[68px] right-9 px-2.5 py-0.5 rounded-full bg-white/85 border border-dashed border-[#2B3318]/25 text-[10.5px] font-extrabold text-[#2B3318] -rotate-3">
            Target 8.5+
          </div>
          <!-- Parachute Cat SVG -->
          <svg viewBox="0 0 140 130" class="w-32 h-32 absolute -bottom-2 -right-1 opacity-95" aria-hidden="true">
            <path d="M22 44 C26 14, 108 14, 112 44 Q90 36, 67 44 Q44 36, 22 44 Z" fill="#D94A38"/>
            <path d="M44 42 C46 18, 67 16, 67 44 Q55 38, 44 42 Z" fill="#FFFAF0"/>
            <path d="M67 44 C67 16, 88 18, 90 42 Q78 38, 67 44 Z" fill="#FFFAF0"/>
            <line x1="30" y1="44" x2="67" y2="74" stroke="#5A4A28" stroke-width="1.4"/>
            <line x1="67" y1="44" x2="67" y2="74" stroke="#5A4A28" stroke-width="1.4"/>
            <line x1="104" y1="44" x2="67" y2="74" stroke="#5A4A28" stroke-width="1.4"/>
            <polygon points="44,88 50,70 61,81" fill="#84878D"/>
            <polygon points="94,88 88,70 77,81" fill="#84878D"/>
            <ellipse cx="69" cy="103" rx="33" ry="27" fill="#84878D"/>
            <circle cx="57" cy="98" r="3" fill="#2B3318"/>
            <circle cx="81" cy="98" r="3" fill="#2B3318"/>
            <ellipse cx="50" cy="105" rx="4.5" ry="2.4" fill="#F28C28" opacity="0.7"/>
            <ellipse cx="88" cy="105" rx="4.5" ry="2.4" fill="#F28C28" opacity="0.7"/>
            <path d="M63 103 Q66 107 69 103 Q72 107 75 103" fill="none" stroke="#FFFAF0" stroke-width="2" stroke-linecap="round"/>
          </svg>
        </div>

        <div class="relative z-10 space-y-1.5 pr-20">
          <div class="text-xs font-extrabold uppercase tracking-wider text-[#5B4913]">Mục tiêu.</div>
          <h1 class="text-xl sm:text-[22px] font-black leading-tight tracking-tight text-[#2B3318]">
            Chinh phục PEN301
          </h1>
          <p class="text-xs font-bold text-[#4A3B0E]/90 leading-relaxed pt-1">
            Chúc bạn đạt target!<br/>Aim cao lên, có mèo đỡ.
          </p>
        </div>

        <div class="relative z-10 flex flex-col items-start gap-2 pt-5">
          <button id="openDiagnosticBtn" type="button" class="nyan-olive-btn px-3.5 py-2 rounded-full text-xs font-extrabold inline-flex items-center gap-1.5">
            <svg class="w-3.5 h-3.5 text-[#F6D05C]" aria-hidden="true"><use href="#i-stethoscope"/></svg>
            <span>${diagRes ? `Chẩn đoán lại (${diagRes.totalRight}/${diagRes.total})` : "Chẩn đoán 5p"}</span>
          </button>
          <button id="dashQuickRoadmapBtn" type="button" class="px-3.5 py-1.5 rounded-full bg-[#FFFAF0]/90 hover:bg-white text-[#2B3318] text-xs font-extrabold border border-[#2B3318]/10 transition inline-flex items-center gap-1.5">
            <svg class="w-3.5 h-3.5 text-[#B45A08]" aria-hidden="true"><use href="#i-calendar-clock"/></svg>
            <span>Lộ trình ${isCram3 ? "3 ngày" : "7 ngày"} (${planPct}%)</span>
          </button>
        </div>
      </div>

      <!-- CARD 2 (4 cols): CRISP WHITE — Học gì tiếp (Cat-Eared Banner + Pastel Skill Grid) -->
      <div class="nyan-bento-tile lg:col-span-4 bg-white border border-[#E5DEC9] p-5 flex flex-col justify-between gap-3.5 shadow-nyan-sm">
        <div class="space-y-2.5">
          <div class="flex items-center justify-between gap-2">
            <div>
              <div class="text-base font-black text-[#2B3318] leading-tight">Học gì tiếp.</div>
              <div class="text-[11px] font-bold text-ink-500">Từ mới hôm nay ${todayNewCount}/${dailyVocabGoal}</div>
            </div>
            <span class="px-2.5 py-1 rounded-full bg-[#FAF4E1] border border-[#EADBB6] text-[11px] font-extrabold text-[#7B5A12] tabular-nums">
              ${learnedV}/${srs.total} từ
            </span>
          </div>
          <div class="h-1.5 rounded-full bg-[#EFE9DA] overflow-hidden">
            <div class="h-full bg-[#4E9456] rounded-full transition-all" style="width:${Math.max(todayNewCount > 0 ? 12 : 4, dailyVocabPct)}%"></div>
          </div>

          <!-- Cat-Eared Warm Caramel Primary CTA Banner -->
          <div class="relative pt-2.5">
            <span class="pointer-events-none absolute top-0 left-5 w-4 h-3.5 bg-[#A5854D] rounded-t-full border-t-2 border-l-2 border-r-2 border-[#E3B4A7]/80" aria-hidden="true"></span>
            <span class="pointer-events-none absolute top-0 right-5 w-4 h-3.5 bg-[#A5854D] rounded-t-full border-t-2 border-l-2 border-r-2 border-[#E3B4A7]/80" aria-hidden="true"></span>
            <button id="dashSmartPrimaryBtn" type="button" data-smart-type="${srs.due > 0 ? "srs" : "unit"}" data-smart-unit="${nextUnfinishedUnit}"
              class="w-full text-left px-4 py-3 rounded-2xl bg-[#A5854D] hover:bg-[#957641] text-[#FFFAF0] flex items-center justify-between gap-3 shadow-xs transition group">
              <div class="min-w-0">
                <div class="text-sm font-extrabold leading-tight truncate">${srs.due > 0 ? `Ôn ngay ${Math.min(25, srs.due)} từ đến hạn` : `Học tiếp Unit ${nextUnfinishedUnit}`}</div>
                <div class="text-[11px] font-semibold text-[#F6ECD6] truncate mt-0.5">${srs.due > 0 ? "Thẻ lật IPA + Gõ tay SRS" : nextUnitTitle}</div>
              </div>
              <span class="w-8 h-8 rounded-full bg-[#FFFAF0] text-[#2B3318] inline-flex items-center justify-center shrink-0 font-black group-hover:translate-x-0.5 transition">→</span>
            </button>
          </div>

          ${srs.due > 0 ? `
            <div class="p-3 rounded-2xl bg-[#FFFDF7] border border-[#EAE0C8] flex items-center justify-between gap-2">
              <div class="text-xs leading-snug text-[#2B3318] min-w-0">
                <strong>${srs.due} từ đang chờ bạn ôn</strong>
                <div class="text-[11px] text-ink-500">Ôn vài phút để giữ trí nhớ sâu.</div>
              </div>
              <button id="dashInlineSrsBtn" type="button" class="nyan-amber-btn px-3 py-1.5 rounded-xl text-xs font-extrabold shrink-0">Ôn ngay</button>
            </div>
          ` : ""}
        </div>

        <!-- 2x3 Pastel Skill Shortcuts Grid (Exact Nyan English pastel palette) -->
        <div class="grid grid-cols-2 gap-2">
          <button type="button" data-step-tab="theory" class="dash-step-card px-3 py-2.5 rounded-2xl bg-[#E7F3E5] hover:bg-[#DBECDA] text-[#2B3318] text-xs font-extrabold flex items-center justify-center gap-1.5 transition">
            <svg class="w-3.5 h-3.5 text-[#377740]" aria-hidden="true"><use href="#i-library"/></svg>
            <span>Lý thuyết</span>
          </button>
          <button type="button" data-step-tab="flashcards" class="dash-step-card px-3 py-2.5 rounded-2xl bg-[#FDEFE0] hover:bg-[#FAE4CD] text-[#2B3318] text-xs font-extrabold flex items-center justify-center gap-1.5 transition">
            <svg class="w-3.5 h-3.5 text-[#C8670E]" aria-hidden="true"><use href="#i-layers"/></svg>
            <span>Từ vựng</span>
          </button>
          <button type="button" data-step-tab="quiz" class="dash-step-card px-3 py-2.5 rounded-2xl bg-[#E5EFF9] hover:bg-[#D8E7F6] text-[#2B3318] text-xs font-extrabold flex items-center justify-center gap-1.5 transition">
            <svg class="w-3.5 h-3.5 text-[#1E568E]" aria-hidden="true"><use href="#i-check-square"/></svg>
            <span>Trắc nghiệm</span>
          </button>
          <button type="button" data-step-tab="reading" class="dash-step-card px-3 py-2.5 rounded-2xl bg-[#E4F4EA] hover:bg-[#D6ECD9] text-[#2B3318] text-xs font-extrabold flex items-center justify-center gap-1.5 transition">
            <svg class="w-3.5 h-3.5 text-[#2D7A4D]" aria-hidden="true"><use href="#i-book-open-text"/></svg>
            <span>Đọc hiểu</span>
          </button>
          <button type="button" data-step-tab="writing" class="dash-step-card px-3 py-2.5 rounded-2xl bg-[#FBEAE8] hover:bg-[#F7DCDA] text-[#2B3318] text-xs font-extrabold flex items-center justify-center gap-1.5 transition">
            <svg class="w-3.5 h-3.5 text-[#BE3455]" aria-hidden="true"><use href="#i-pen-tool"/></svg>
            <span>Luyện Viết</span>
          </button>
          <button type="button" data-step-tab="speaking" class="dash-step-card px-3 py-2.5 rounded-2xl bg-[#F3EDFD] hover:bg-[#E8DDFB] text-[#2B3318] text-xs font-extrabold flex items-center justify-center gap-1.5 transition">
            <svg class="w-3.5 h-3.5 text-[#6D3EC4]" aria-hidden="true"><use href="#i-mic"/></svg>
            <span>Speaking</span>
          </button>
        </div>
      </div>

      <!-- CARD 3 (4 cols): PLAYFUL COBALT BLUE — Chuỗi ngày học & Cờ mèo T2-CN -->
      <div class="nyan-bento-tile lg:col-span-4 bg-[#3B6CB7] text-white p-5 sm:p-6 flex flex-col justify-between min-h-[290px] shadow-nyan-sm">
        <div class="flex items-center justify-between gap-2">
          <div class="text-base font-black tracking-tight">Chuỗi ngày học.</div>
          <span class="px-2.5 py-0.5 rounded-full bg-white/15 text-[11px] font-bold text-white/95">
            ${studiedToday ? "✓ Đã điểm danh" : "Chờ bài đầu"}
          </span>
        </div>

        <div class="flex items-center justify-center gap-4 my-2">
          <!-- Giant Cat Face Streak Badge -->
          <div class="relative w-24 h-24 shrink-0 flex items-center justify-center">
            <svg viewBox="0 0 100 96" class="w-24 h-24" aria-hidden="true">
              <polygon points="16,32 22,8 40,22" fill="#F6D05C"/>
              <polygon points="84,32 78,8 60,22" fill="#F6D05C"/>
              <rect x="14" y="22" width="72" height="62" rx="22" fill="#FFFAF0"/>
              <path d="M82 64 C94 64, 94 46, 86 44" fill="none" stroke="#F6D05C" stroke-width="6" stroke-linecap="round"/>
              <line x1="6" y1="48" x2="14" y2="50" stroke="#FFFAF0" stroke-width="2.5" stroke-linecap="round"/>
              <line x1="6" y1="58" x2="14" y2="57" stroke="#FFFAF0" stroke-width="2.5" stroke-linecap="round"/>
            </svg>
            <span class="absolute text-3xl font-black text-[#2B3318] tabular-nums pt-2">${streakCount}</span>
          </div>
          <div class="space-y-1.5 min-w-0">
            <div class="px-3 py-2 rounded-2xl bg-[#FFFAF0] text-[#2B3318] text-xs font-extrabold leading-snug shadow-xs">
              ${studiedToday ? "Hôm nay đã học, giữ nhịp nhé!" : "Học 1 bài hôm nay để nối chuỗi mới!"}
            </div>
            <div class="text-xs font-extrabold text-white/95 pl-1">
              ${streakCount} ngày liên tiếp
            </div>
          </div>
        </div>

        <!-- 7 Hanging Cat Flags (T2 -> CN) -->
        <div class="relative pt-3">
          <div class="absolute top-3.5 left-2 right-2 h-px bg-white/35"></div>
          <div class="grid grid-cols-7 gap-1 relative z-10">
            ${weekDays.map((wd, idx) => {
              const isToday = idx === todayMonIdx;
              const isLit = isToday && studiedToday;
              const isPastLit = streakCount > 1 && idx < todayMonIdx && (todayMonIdx - idx) < streakCount;
              return `
                <div class="flex flex-col items-center">
                  <div class="w-full max-w-[34px] h-9 rounded-b-lg rounded-t-sm flex items-center justify-center text-[10.5px] font-extrabold transition ${
                    isLit
                      ? "bg-[#F6D05C] text-[#2B3318] shadow-xs"
                      : isToday
                        ? "bg-white text-[#2B3318] ring-2 ring-[#F6D05C]"
                        : isPastLit
                          ? "bg-[#F6D05C]/80 text-[#2B3318]"
                          : "bg-white/20 text-white/90"
                  }">${wd}</div>
                </div>
              `;
            }).join("")}
          </div>
        </div>
      </div>

      <!-- CARD 4 (4 cols): DEEP EMERALD TEAL — Tiến độ tổng & Cốc mèo -->
      <div class="nyan-bento-tile lg:col-span-4 bg-[#3E8B70] text-white p-5 sm:p-6 flex flex-col justify-between gap-4 shadow-nyan-sm">
        <div class="flex items-start justify-between gap-2">
          <div>
            <div class="text-base font-black leading-tight">Hôm nay.</div>
            <div class="text-xs font-bold text-white/80 mt-0.5">${answeredQ}/${totalQ} Quiz • ${answeredR}/${totalR} Reading</div>
          </div>
          <button id="dashGoExamPillBtn" type="button" class="nyan-amber-btn px-3 py-1.5 rounded-xl text-xs font-extrabold shrink-0">
            Thi thử 25p →
          </button>
        </div>

        <div class="flex items-center gap-4">
          <!-- Cute Cat Milk Cup SVG with Dynamic Progress Fill -->
          <svg viewBox="0 0 96 86" class="w-20 h-20 shrink-0" aria-hidden="true">
            <path d="M68 38 C82 38, 82 62, 68 62" fill="none" stroke="#FFFAF0" stroke-width="6" stroke-linecap="round"/>
            <polygon points="16,28 20,10 34,24" fill="#FFFAF0"/>
            <polygon points="64,28 60,10 46,24" fill="#FFFAF0"/>
            <polygon points="20,25 23,15 31,23" fill="#F2A4B5"/>
            <polygon points="60,25 57,15 49,23" fill="#F2A4B5"/>
            <rect x="14" y="24" width="52" height="54" rx="16" fill="#FFFAF0"/>
            <clipPath id="catCupClip"><rect x="16" y="26" width="48" height="50" rx="14"/></clipPath>
            <rect x="16" y="${cupFillY}" width="48" height="54" fill="#CBEAE0" clip-path="url(#catCupClip)"/>
            <circle cx="40" cy="44" r="5" fill="#F2A4B5"/>
            <circle cx="33" cy="38" r="2.6" fill="#F2A4B5"/>
            <circle cx="40" cy="35" r="2.6" fill="#F2A4B5"/>
            <circle cx="47" cy="38" r="2.6" fill="#F2A4B5"/>
            <text x="40" y="66" text-anchor="middle" fill="#2B3318" font-size="13" font-weight="900" font-family="Be Vietnam Pro, sans-serif">${overallPct}%</text>
          </svg>
          <div class="space-y-1 min-w-0">
            <div class="text-lg font-black tabular-nums leading-tight">${overallPct}% PEN301</div>
            <p class="text-xs font-semibold text-white/85 leading-relaxed">
              ${overallPct >= 75 ? "Đỉnh cao! Bạn đã sẵn sàng vào Phòng Thi Ảo." : overallPct > 0 ? "Rót thêm chút kiến thức nữa nào!" : "Cốc đang chờ bài học đầu tiên của bạn."}
            </p>
          </div>
        </div>
      </div>

      <!-- CARD 5 (8 cols): WARM SUNSET GRADIENT — Chặng đường 10 Unit (or Active Exam Banner) -->
      <div class="nyan-bento-tile lg:col-span-8 relative overflow-hidden p-5 sm:p-6 text-[#2B3318] flex flex-col justify-between gap-4 shadow-nyan-sm"
        style="background: linear-gradient(135deg, #D98E4E 0%, #E7B374 58%, #F1C98C 100%);">
        <!-- Decorative Sunset Sun & Clouds -->
        <svg viewBox="0 0 120 70" class="w-28 h-16 absolute top-3 right-4 opacity-85 pointer-events-none" aria-hidden="true">
          <circle cx="72" cy="30" r="14" fill="#FFF7D6"/>
          <g stroke="#FFF7D6" stroke-width="2.5" stroke-linecap="round">
            <line x1="72" y1="8" x2="72" y2="12"/><line x1="72" y1="48" x2="72" y2="52"/>
            <line x1="50" y1="30" x2="54" y2="30"/><line x1="90" y1="30" x2="94" y2="30"/>
            <line x1="57" y1="15" x2="60" y2="18"/><line x1="84" y1="42" x2="87" y2="45"/>
            <line x1="87" y1="15" x2="84" y2="18"/><line x1="60" y1="42" x2="57" y2="45"/>
          </g>
          <rect x="76" y="14" width="28" height="10" rx="5" fill="#FFFAF0" opacity="0.8"/>
        </svg>

        ${activeEx ? `
          <div class="relative z-10 flex flex-wrap items-center justify-between gap-4 my-auto">
            <div class="space-y-1">
              <span class="inline-block px-2.5 py-0.5 rounded-full bg-[#2B3318] text-[#F6D05C] text-[11px] font-extrabold uppercase">Đang có bài thi ảo làm dở</span>
              <div class="text-xl font-black text-[#2B3318] tabular-nums">${activeEx.title}</div>
              <div class="text-xs font-extrabold text-[#4A2E10] tabular-nums">Đã làm ${Object.keys(activeEx.answers).length}/${activeEx.items.length} câu • Còn lại ${formatCountdown(getExamRemainingMs(activeEx))}</div>
            </div>
            <button id="dashResumeExamBtn" type="button" class="nyan-olive-btn px-5 py-3 rounded-2xl text-sm font-extrabold shrink-0">
              Tiếp tục làm bài →
            </button>
          </div>
        ` : `
          <div class="relative z-10 pr-24 space-y-1">
            <div class="text-lg sm:text-xl font-black text-[#2B3318] leading-tight">Chặng đường 10 Unit Connectivity 2</div>
            <div class="text-xs font-bold text-[#4D3012]/90">
              Đã nắm vững <strong>${masteredUnitCnt}/10</strong> Unit • Hoàn thành <strong>${exHistCount}</strong> đề thi thử • Bấm trực tiếp Unit để vào học
            </div>
          </div>

          <!-- 10-Unit Interactive Sunset Progress Bar -->
          <div class="relative z-10 space-y-2">
            <div class="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
              ${unitRows.map(r => `
                <button type="button" data-map-act="theory" data-map-unit="${r.uObj.unit}"
                  class="map-row-btn py-2 px-1 rounded-xl text-center transition border ${
                    r.isMastered
                      ? "bg-[#3E8B70] text-white border-[#2E6E58] shadow-xs"
                      : r.diagWeak
                        ? "bg-[#D94A38] text-white border-[#B93A2B] shadow-xs"
                        : r.uObj.unit === nextUnfinishedUnit
                          ? "bg-[#2B3318] text-[#F6D05C] border-[#1D2310] shadow-xs"
                          : "bg-[#FFFAF0]/85 hover:bg-white text-[#2B3318] border-white/60"
                  }">
                  <div class="text-xs font-black leading-none">U${r.uObj.unit}</div>
                  <div class="text-[9.5px] font-bold opacity-85 mt-1 tabular-nums">${r.overallPct}%</div>
                </button>
              `).join("")}
            </div>
            <div class="h-1.5 rounded-full bg-[#6B3F17]/25 overflow-hidden">
              <div class="h-full bg-[#2B3318] rounded-full transition-all" style="width:${Math.max(4, overallPct)}%"></div>
            </div>
          </div>
        `}
      </div>
    </section>

    <!-- BLOCK 2: NYAN ENGLISH SESSION ACCORDION LIST ([Lộ trình 10 Unit] | [Kế hoạch 3N / 7N]) -->
    <section class="space-y-3.5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="inline-flex rounded-full bg-white p-1 border border-[#E3DCC7] shadow-xs">
          <button type="button" data-dash-tab="units" class="dash-view-tab-btn px-4 py-1.5 rounded-full text-xs sm:text-sm font-extrabold transition ${
            dashTab === "units" ? "bg-[#435622] text-[#FFFAF0] shadow-xs" : "text-ink-600 hover:text-ink-900"
          }">Lộ trình 10 Unit</button>
          <button type="button" data-dash-tab="roadmap" class="dash-view-tab-btn px-4 py-1.5 rounded-full text-xs sm:text-sm font-extrabold transition ${
            dashTab === "roadmap" ? "bg-[#435622] text-[#FFFAF0] shadow-xs" : "text-ink-600 hover:text-ink-900"
          }">Kế hoạch ${isCram3 ? "3 ngày" : "7 ngày"} (${planPct}%)</button>
        </div>

        ${dashTab === "units" ? `
          <div class="inline-flex rounded-full bg-white p-1 border border-[#E3DCC7] shadow-xs">
            ${[
              ["all", `Tất cả (${unitRows.length})`],
              ["weak", `Cần ôn (${needReviewUnitCnt})`],
              ["mastered", `Đã nắm (${masteredUnitCnt})`]
            ].map(([val, lbl]) => `
              <button type="button" data-duf="${val}" class="dash-unit-filter-btn px-3 py-1 rounded-full text-xs font-extrabold transition ${
                unitFilter === val ? "bg-[#F4C055] text-[#2B3318] shadow-xs" : "text-ink-600 hover:text-ink-900"
              }">${lbl}</button>
            `).join("")}
          </div>
        ` : `
          <div class="inline-flex rounded-full bg-white p-1 border border-[#E3DCC7] shadow-xs">
            <button type="button" data-plan-mode="cram3" class="plan-mode-btn px-3 py-1 rounded-full text-xs font-extrabold transition ${isCram3 ? "bg-[#F4C055] text-[#2B3318] shadow-xs" : "text-ink-600 hover:text-ink-900"}">Cấp tốc 3 ngày</button>
            <button type="button" data-plan-mode="full7" class="plan-mode-btn px-3 py-1 rounded-full text-xs font-extrabold transition ${!isCram3 ? "bg-[#435622] text-[#FFFAF0] shadow-xs" : "text-ink-600 hover:text-ink-900"}">Đầy đủ 7 ngày</button>
          </div>
        `}
      </div>

      ${dashTab === "units" ? `
        <!-- SCREENSHOT 2 STYLE: CLEAN COLLAPSIBLE SESSION ACCORDION CARDS -->
        <div class="space-y-2.5">
          ${filteredUnits.length ? filteredUnits.map(r => {
            const isOpen = uiState.dashboardOpenUnit === r.uObj.unit;
            return `
              <div class="rounded-2xl bg-white border ${r.diagWeak ? "border-rose-300" : "border-[#E5DEC9]"} overflow-hidden shadow-xs transition">
                <button type="button" data-toggle-unit="${r.uObj.unit}" class="dash-acc-toggle w-full px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-[#FCF8EE] transition text-left">
                  <div class="flex items-center gap-3 min-w-0">
                    <span class="w-5 h-5 rounded-full border-2 flex items-center justify-center text-[10px] font-black shrink-0 ${
                      r.isMastered ? "bg-[#3E8B70] border-[#3E8B70] text-white" : r.diagWeak ? "border-rose-400 text-rose-600" : "border-[#D6CEBA] text-ink-500"
                    }">${r.isMastered ? "✓" : ""}</span>
                    <div class="min-w-0">
                      <div class="font-extrabold text-sm sm:text-[15px] text-[#2B3318] truncate">
                        Unit ${r.uObj.unit} · ${escapeHtml(r.uObj.title)}
                        ${r.diagWeak ? `<span class="ml-2 px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[10px] font-extrabold align-middle">Ưu tiên ôn</span>` : ""}
                      </div>
                      <div class="text-xs text-ink-500 truncate">${escapeHtml(r.uObj.subtitle)}</div>
                    </div>
                  </div>
                  <div class="flex items-center gap-2.5 shrink-0 text-xs font-bold text-ink-500">
                    <span class="tabular-nums">${r.tasksDone}/4 nhiệm vụ</span>
                    <svg class="w-4 h-4 transition-transform ${isOpen ? "rotate-180" : ""}" aria-hidden="true"><use href="#i-chevron-down"/></svg>
                  </div>
                </button>

                ${isOpen ? `
                  <div class="border-t border-[#EFE8D6] divide-y divide-[#F2ECDD] bg-[#FFFDF9]">
                    <button type="button" data-map-act="theory" data-map-unit="${r.uObj.unit}" class="map-row-btn w-full px-6 py-3 flex items-center justify-between gap-3 hover:bg-[#F7F1E2] text-left transition">
                      <span class="flex items-center gap-3 text-sm font-semibold text-[#2B3318]">
                        <svg class="w-4 h-4 text-[#377740] shrink-0" aria-hidden="true"><use href="#i-library"/></svg>
                        <span>Lý thuyết &amp; Thực hành 3 cấp độ Unit ${r.uObj.unit}</span>
                      </span>
                      <span class="text-xs font-extrabold ${r.wbDone ? "text-[#3E8B70]" : "text-ink-400"}">${r.wbDone ? "Hoàn thành ✓" : "Vào học →"}</span>
                    </button>
                    <button type="button" data-map-act="vocab" data-map-unit="${r.uObj.unit}" class="map-row-btn w-full px-6 py-3 flex items-center justify-between gap-3 hover:bg-[#F7F1E2] text-left transition">
                      <span class="flex items-center gap-3 text-sm font-semibold text-[#2B3318]">
                        <svg class="w-4 h-4 text-[#C8670E] shrink-0" aria-hidden="true"><use href="#i-layers"/></svg>
                        <span>Từ vựng IPA: Học mới &amp; Luyện 4 chặng (${r.uVocabDone}/${r.uVocabIds.length} từ)</span>
                      </span>
                      <span class="text-xs font-extrabold text-[#B45A08]">Học ngay →</span>
                    </button>
                    <button type="button" data-map-act="quiz" data-map-unit="${r.uObj.unit}" class="map-row-btn w-full px-6 py-3 flex items-center justify-between gap-3 hover:bg-[#F7F1E2] text-left transition">
                      <span class="flex items-center gap-3 text-sm font-semibold text-[#2B3318]">
                        <svg class="w-4 h-4 text-[#1E568E] shrink-0" aria-hidden="true"><use href="#i-check-square"/></svg>
                        <span>Trắc nghiệm Vocab &amp; Grammar (${r.uQuizDone}/${r.uQuizIds.length} câu đúng)</span>
                      </span>
                      <span class="text-xs font-extrabold text-[#1E568E]">Luyện tập →</span>
                    </button>
                    <button type="button" data-map-act="reading" data-map-unit="${r.uObj.unit}" class="map-row-btn w-full px-6 py-3 flex items-center justify-between gap-3 hover:bg-[#F7F1E2] text-left transition">
                      <span class="flex items-center gap-3 text-sm font-semibold text-[#2B3318]">
                        <svg class="w-4 h-4 text-[#BE3455] shrink-0" aria-hidden="true"><use href="#i-book-open-text"/></svg>
                        <span>Đọc hiểu (${r.uReadDone}/${r.uReadQIds.length} câu) &amp; 5 đề Writing Unit ${r.uObj.unit}</span>
                      </span>
                      <span class="text-xs font-extrabold text-[#BE3455]">Mở bài đọc →</span>
                    </button>
                  </div>
                ` : ""}
              </div>
            `;
          }).join("") : `<div class="p-6 rounded-2xl bg-white border border-[#E5DEC9] text-center text-xs font-bold text-ink-500">Chưa có Unit nào trong mục lọc này.</div>`}

          <!-- Dashed-Border Final Exam Review Card -->
          <div class="rounded-2xl border-2 border-dashed border-[#D9CEB4] bg-[#FCF9F1] overflow-hidden mt-3">
            <div class="px-5 py-3.5 flex flex-wrap items-center justify-between gap-2 border-b border-[#EDE6D5]">
              <div class="flex items-center gap-2 font-extrabold text-sm sm:text-[15px] text-[#2B3318]">
                <svg class="w-4 h-4 text-[#D49424]" aria-hidden="true"><use href="#i-trophy"/></svg>
                <span>Tổng duyệt cuối kỳ PEN301</span>
              </div>
              <span class="text-xs font-bold text-ink-500">Chẩn đoán 5p • Speaking U1–8 • PT2 &amp; FE 25 phút</span>
            </div>
            <div class="divide-y divide-[#EFE8D6]">
              <button type="button" id="dashDiagRowBtn" class="w-full px-6 py-3 flex items-center justify-between gap-3 hover:bg-[#F5EFE0] text-left transition">
                <span class="text-sm font-semibold text-[#2B3318]">Chẩn đoán đầu vào 20 câu (tìm 3 Unit hổng nhất)</span>
                <span class="text-xs font-extrabold text-[#435622]">Làm test 5p →</span>
              </button>
              <button type="button" data-step-tab="speaking" class="dash-step-card w-full px-6 py-3 flex items-center justify-between gap-3 hover:bg-[#F5EFE0] text-left transition">
                <span class="text-sm font-semibold text-[#2B3318]">Phòng Speaking PEN301 (Role-Play U1–8, Hội thoại mẫu &amp; Công thức Wh-Question)</span>
                <span class="text-xs font-extrabold text-[#6D3EC4]">Luyện nói →</span>
              </button>
              <button type="button" id="dashTrapQuizRowBtn" class="w-full px-6 py-3 flex items-center justify-between gap-3 hover:bg-[#F5EFE0] text-left transition">
                <span class="text-sm font-semibold text-[#2B3318]">Trắc nghiệm chuyên sâu: Lọc nhanh các câu Bẫy thi (10 Unit)</span>
                <span class="text-xs font-extrabold text-[#B45A08]">Luyện bẫy thi →</span>
              </button>
              <button type="button" data-step-tab="exam" class="dash-step-card w-full px-6 py-3 flex items-center justify-between gap-3 hover:bg-[#F5EFE0] text-left transition">
                <span class="text-sm font-semibold text-[#2B3318]">Phòng Thi Ảo PEN301 (PT2 Unit 1–8 &amp; Final FE Unit 1–10 • 25 phút/đề)</span>
                <span class="text-xs font-extrabold text-[#BE3455]">Vào thi thử →</span>
              </button>
            </div>
          </div>
        </div>
      ` : `
        <!-- CLEAN ROADMAP TAB (3-Day / 7-Day Checklist + Optional Leaderboard) -->
        <div class="bento-card p-5 sm:p-6 space-y-4">
          <div class="flex items-center gap-2 overflow-x-auto custom-scroll pb-1">
            ${activePlanArr.map(dObj => {
              const dDone = dObj.tasks.filter(t => appState.planChecks[t.id]).length;
              const isDone = dDone === dObj.tasks.length;
              const isSelected = dObj.day === uiState.selectedPlanDay;
              return `
                <button type="button" data-rday="${dObj.day}" class="roadmap-node shrink-0 px-3.5 py-2 rounded-2xl border text-left transition flex items-center gap-2 ${
                  isSelected
                    ? "bg-[#435622] text-[#FFFAF0] border-[#435622] shadow-xs"
                    : isDone
                      ? "bg-leaf-50 text-leaf-600 border-leaf-100 hover:bg-leaf-100/70"
                      : "bg-cream-bg/70 text-ink-700 border-cream-border hover:bg-honey-50"
                }">
                  <span class="w-5 h-5 rounded-full text-[11px] font-extrabold inline-flex items-center justify-center shrink-0 ${
                    isSelected ? "bg-[#F4C055] text-[#2B3318]" : isDone ? "bg-leaf-500 text-white" : "bg-white text-ink-700 border border-cream-border"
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
                        class="plan-go-btn min-h-[34px] px-3 py-1 rounded-full bg-white hover:bg-[#435622] hover:text-white border border-cream-border text-ink-900 text-[11.5px] font-extrabold shadow-xs transition whitespace-nowrap">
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
  document.getElementById("dashGoExamPillBtn")?.addEventListener("click", () => appHooks.switchTab("exam"));
  document.getElementById("openDiagnosticBtn")?.addEventListener("click", openDiagnosticModal);
  document.getElementById("dashQuickRoadmapBtn")?.addEventListener("click", () => {
    playKeyClick();
    uiState.dashboardViewTab = "roadmap";
    renderDashboard();
  });
  document.getElementById("dashInlineSrsBtn")?.addEventListener("click", () => {
    uiState.fcState.deckFilter = "srs_due";
    uiState.fcState.subView = "study";
    appHooks.switchTab("flashcards");
  });
  document.getElementById("dashDiagRowBtn")?.addEventListener("click", openDiagnosticModal);
  document.getElementById("dashTrapQuizRowBtn")?.addEventListener("click", () => {
    uiState.quizFilter = { unit: "all", type: "trap", set: "all" };
    uiState.quizCurrentIdx = 0;
    uiState.quizListPage = 0;
    appHooks.switchTab("quiz");
  });
  el.querySelectorAll(".dash-acc-toggle").forEach(btn => btn.addEventListener("click", () => {
    playKeyClick();
    const u = Number(btn.dataset.toggleUnit);
    uiState.dashboardOpenUnit = uiState.dashboardOpenUnit === u ? null : u;
    renderDashboard();
  }));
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
      else if (act === "reading") {
        const us = db.UNIT_SUMMARY.find(x => x.unit === u);
        uiState.activePassageId = us?.readingId || `r${u}`;
        appHooks.switchTab("reading");
      }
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

