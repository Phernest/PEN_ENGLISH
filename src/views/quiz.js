import { db, DATASET_META } from "../core/data-loader.js";
import { appState, uiState, appHooks, touchStreak, saveState } from "../core/store.js";
import { playCorrectSound, playWrongSound, playKeyClick } from "../core/audio.js";
import { showToast } from "../core/dom.js";
import { renderNyanIllustration, renderNyanSticker, renderSkillSticker, renderWashiTape } from "../core/nyan-art.js";

const SET_SIZE = 25;
const LIST_PAGE_SIZE = 25;

function getUnitLabel(u) {
  const th = db.THEORY_UNITS.find(x => x.unit === u);
  if (th) return `${th.code}: ${th.title}`;
  const su = db.UNIT_SUMMARY.find(x => x.unit === u);
  return su ? `${su.code}: ${su.title}` : `Unit ${u}`;
}

function getBaseFilteredQuizQuestions() {
  if (!uiState.quizOrder.length && db.QUIZ_QUESTIONS.length) {
    uiState.quizOrder = db.QUIZ_QUESTIONS.map(q => q.id);
  }
  const byId = new Map(db.QUIZ_QUESTIONS.map(q => [q.id, q]));
  const ordered = uiState.quizOrder.map(id => byId.get(id)).filter(Boolean);
  // Append any newly added questions not yet in quizOrder
  if (ordered.length < db.QUIZ_QUESTIONS.length) {
    const seen = new Set(ordered.map(q => q.id));
    db.QUIZ_QUESTIONS.forEach(q => {
      if (!seen.has(q.id)) {
        ordered.push(q);
        uiState.quizOrder.push(q.id);
      }
    });
  }

  return ordered.filter(q => {
    if (q.type === "pronunciation") return false;
    if (uiState.quizFilter.unit !== "all" && String(q.unit) !== uiState.quizFilter.unit) return false;
    if (uiState.quizFilter.type === "grammar" && q.type !== "grammar") return false;
    if (uiState.quizFilter.type === "vocab" && q.type !== "vocab") return false;
    if (uiState.quizFilter.type === "writing" && q.type !== "writing") return false;
    if (uiState.quizFilter.type === "trap" && !q.trap) return false;
    if (uiState.quizFilter.type === "wrong") {
      const p = appState.quizProgress[q.id];
      return p && !p.correct;
    }
    if (uiState.quizFilter.type === "unanswered") return !appState.quizProgress[q.id];
    return true;
  });
}

function applySetSlice(list) {
  const setVal = uiState.quizFilter.set || "all";
  if (setVal === "all" || list.length <= SET_SIZE) return list;
  const setIdx = Number(setVal);
  if (!Number.isFinite(setIdx) || setIdx < 0) return list;
  const start = setIdx * SET_SIZE;
  const sliced = list.slice(start, start + SET_SIZE);
  return sliced.length ? sliced : list;
}

function buildQuestionCardMarkup(q, idx, total, isFocusMode = false) {
  const prog = appState.quizProgress[q.id];
  const isAnswered = !!prog;
  const letters = ["A", "B", "C", "D"];
  const typeLabel = q.type === "grammar"
    ? "Ngữ pháp"
    : q.type === "writing"
      ? "Kỹ năng Viết"
      : "Từ vựng (EN)";
  const typeCls = q.type === "grammar"
    ? "bg-[#EBF4FC] text-[#2A5E8F]"
    : q.type === "writing"
      ? "bg-[#F4F0FA] text-[#5A4496]"
      : "bg-leaf-50 text-leaf-600";

  return `
    <article class="nyan-stationery-card ${isFocusMode ? "" : "cv-auto-card"} p-6 sm:p-8 space-y-5">
      ${isFocusMode ? renderWashiTape(q.trap ? "coral" : "olive", "absolute -top-2 left-8 -rotate-2") : ""}
      <div class="flex flex-wrap items-center justify-between gap-2.5">
        <div class="flex flex-wrap items-center gap-2">
          <span class="px-3.5 py-1 rounded-full bg-[#2B3318] text-[#FFFAF0] font-display text-xs sm:text-sm font-extrabold">Câu ${idx + 1}/${total}</span>
          <span class="px-3 py-1 rounded-full bg-honey-50 text-honey-700 border border-honey-200/70 text-xs sm:text-sm font-bold">Unit ${q.unit}</span>
          <span class="px-3 py-1 rounded-full text-xs sm:text-sm font-bold ${typeCls}">${typeLabel}</span>
          ${q.trap ? `<span class="px-3 py-1 rounded-full bg-amber-100 text-amber-900 text-xs sm:text-sm font-bold">⚠ Bẫy thi</span>` : ""}
        </div>
        <button type="button" data-open-theory-unit="${q.unit}" class="open-theory-link px-3.5 py-1.5 rounded-full bg-cream-sand hover:bg-honey-100 text-ink-900 text-xs sm:text-sm font-bold flex items-center gap-1.5 transition">
          <svg class="w-4 h-4 text-honey-600" aria-hidden="true"><use href="#i-book-open"/></svg> Lý thuyết Unit ${q.unit}
        </button>
      </div>

      <p class="font-display text-lg sm:text-[21px] font-extrabold text-[#2B3318] leading-relaxed">${q.question}</p>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        ${q.options.map((opt, oi) => {
          let btnClass = "border-cream-border bg-cream-bg/60 hover:bg-honey-50 hover:border-honey-400 text-ink-900";
          let badgeClass = "bg-white border-cream-border text-ink-700";
          if (isAnswered) {
            if (oi === q.answer) {
              btnClass = "border-leaf-500 bg-leaf-50 text-ink-900 font-bold";
              badgeClass = "bg-leaf-500 border-leaf-500 text-white";
            } else if (oi === prog.selected && !prog.correct) {
              btnClass = "border-rose-400 bg-rose-50 text-rose-900 font-semibold";
              badgeClass = "bg-rose-500 border-rose-500 text-white";
            } else {
              btnClass = "border-cream-border bg-white text-ink-600 opacity-85";
              badgeClass = "bg-cream-bg border-cream-border text-ink-500";
            }
          }
          return `
            <button type="button" data-qid="${q.id}" data-opt="${oi}" ${isAnswered ? "disabled" : ""}
              class="quiz-opt-btn text-left p-4 sm:p-5 rounded-2xl border-2 transition flex items-center gap-3.5 ${btnClass} ${isAnswered ? "cursor-default" : "cursor-pointer"}">
              <span class="w-9 h-9 rounded-full border-2 flex items-center justify-center text-sm font-extrabold shrink-0 ${badgeClass}">${letters[oi]}</span>
              <span class="text-base leading-snug">${opt}</span>
            </button>
          `;
        }).join("")}
      </div>

      ${isAnswered ? `
        <div class="rounded-2xl border border-cream-border overflow-hidden animate-fade-slide">
          <div class="px-5 py-3.5 flex flex-wrap items-center justify-between gap-2 ${prog.correct ? "bg-leaf-50 text-leaf-700" : "bg-rose-50 text-rose-700"}">
            <div class="flex items-center gap-2.5 font-extrabold text-base">
              ${renderNyanSticker(prog.correct ? "cheer" : "think", "w-9 h-9")}
              <div>
                <div class="font-display leading-tight">${prog.correct ? `Chính xác! Đáp án đúng là ${letters[q.answer]}` : `Chưa chính xác — Đáp án đúng là ${letters[q.answer]}`}</div>
                <div class="font-hand text-[13.5px] ${prog.correct ? "text-leaf-700" : "text-rose-800"}">${prog.correct ? "Nyan khen bạn làm chuẩn bài!" : "Ghi chú nhanh vào Bảng vẽ để lần sau né bẫy nhé ~"}</div>
              </div>
            </div>
            <div class="flex items-center gap-2 shrink-0">
              <button type="button" data-retry-qid="${q.id}" class="retry-q-btn min-h-[34px] px-3.5 py-1 rounded-full bg-white border border-cream-border text-ink-700 hover:text-ink-900 text-xs font-bold">Làm lại câu này</button>
              ${isFocusMode && idx < total - 1 ? `
                <button id="quizInlineNextBtn" type="button" class="min-h-[34px] px-4 py-1 rounded-full bg-honey-500 hover:bg-honey-600 text-white text-xs font-extrabold inline-flex items-center gap-1 shadow-xs transition">
                  <span>Câu tiếp theo</span>
                  <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-arrow-right"/></svg>
                </button>
              ` : ""}
            </div>
          </div>
          <div class="grid grid-cols-1 md:grid-cols-12 border-t border-cream-border bg-white">
            <div class="md:col-span-3 bg-cream-sand/70 px-5 py-4 font-extrabold text-sm text-ink-900">Giải thích chi tiết</div>
            <div class="md:col-span-9 px-5 py-4 text-sm sm:text-base text-ink-700 leading-relaxed">${q.explanation}</div>
          </div>
          <div class="grid grid-cols-1 md:grid-cols-12 border-t border-cream-border bg-white">
            <div class="md:col-span-3 bg-honey-50 px-5 py-4 font-extrabold text-sm text-honey-600 flex items-center gap-1.5">
              <svg class="w-4 h-4" aria-hidden="true"><use href="#i-lightbulb"/></svg> Lý thuyết áp dụng
            </div>
            <div class="md:col-span-9 px-5 py-4 text-sm sm:text-base text-ink-900 font-medium leading-relaxed">${q.theory}</div>
          </div>
        </div>
      ` : ""}
    </article>
  `;
}

export function renderQuiz() {
  const el = document.getElementById("view-quiz");
  if (!el) return;

  // Normalize away legacy pronunciation filter if persisted in uiState
  if (uiState.quizFilter.type === "pronunciation") uiState.quizFilter.type = "all";

  const allBank = db.QUIZ_QUESTIONS.filter(q => q.type !== "pronunciation");
  const baseFiltered = getBaseFilteredQuizQuestions();
  const totalSets = Math.ceil(baseFiltered.length / SET_SIZE);
  if (uiState.quizFilter.set !== "all" && Number(uiState.quizFilter.set) >= totalSets) {
    uiState.quizFilter.set = "all";
  }

  const filtered = applySetSlice(baseFiltered);
  if (uiState.quizCurrentIdx >= filtered.length) uiState.quizCurrentIdx = Math.max(0, filtered.length - 1);

  const totalListPages = Math.max(1, Math.ceil(filtered.length / LIST_PAGE_SIZE));
  if ((uiState.quizListPage || 0) >= totalListPages) uiState.quizListPage = 0;

  const answeredInFilter = filtered.filter(q => appState.quizProgress[q.id]).length;
  const correctInFilter = filtered.filter(q => appState.quizProgress[q.id]?.correct).length;
  const progressPct = filtered.length ? Math.round((answeredInFilter / filtered.length) * 100) : 0;

  const vocabCnt = baseFiltered.filter(q => q.type === "vocab").length;
  const gramCnt = baseFiltered.filter(q => q.type === "grammar").length;
  const writeCnt = baseFiltered.filter(q => q.type === "writing").length;
  const trapCnt = baseFiltered.filter(q => q.trap).length;

  const activeQ = filtered[uiState.quizCurrentIdx];
  const activeUnitObj = db.THEORY_UNITS.find(u => u.unit === (activeQ ? activeQ.unit : 1)) || db.THEORY_UNITS[0];

  const unitsList = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const listPageStart = (uiState.quizListPage || 0) * LIST_PAGE_SIZE;
  const listPageItems = filtered.slice(listPageStart, listPageStart + LIST_PAGE_SIZE);

  el.innerHTML = `
    <div class="space-y-4 pt-1 scroll-mt-24">
      <!-- Unified 3-Skill Practice Switcher Bar (Clear on Desktop & Mobile) -->
      <div class="flex flex-wrap items-center justify-between gap-2.5">
        <div class="flex items-center gap-2.5">
          ${renderSkillSticker("quiz", "w-10 h-10 hidden sm:block")}
          <div class="inline-flex items-center p-1 rounded-2xl bg-white border border-cream-border shadow-xs">
            <button type="button" class="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-extrabold bg-[#435622] text-[#FFFAF0] shadow-xs inline-flex items-center gap-1.5">
              <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-check-square"/></svg> Trắc nghiệm (${allBank.length})
            </button>
            <button type="button" id="quizSwitchToReadingBtn" class="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold text-ink-600 hover:bg-cream-bg hover:text-ink-900 transition inline-flex items-center gap-1.5">
              <svg class="w-3.5 h-3.5 text-leaf-600" aria-hidden="true"><use href="#i-book-open-text"/></svg> Đọc hiểu (${db.READING_PASSAGES.length || DATASET_META.readingCount})
            </button>
            <button type="button" id="quizSwitchToWritingBtn" class="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold text-ink-600 hover:bg-cream-bg hover:text-ink-900 transition inline-flex items-center gap-1.5">
              <svg class="w-3.5 h-3.5 text-lavender-600" aria-hidden="true"><use href="#i-pen-tool"/></svg> Luyện Viết (${DATASET_META.writingCount})
            </button>
          </div>
        </div>
        <div class="flex items-center gap-2">
          <button type="button" id="quizGoVirtualExamBtn" class="hidden sm:inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-full bg-white hover:bg-honey-50 border border-cream-border text-ink-800 text-xs font-extrabold transition">
            <svg class="w-3.5 h-3.5 text-honey-600" aria-hidden="true"><use href="#i-timer"/></svg> Thi thử 25p →
          </button>
          <button id="toggleInlineTheoryBtn" type="button" class="hidden xl:inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-full border text-xs font-extrabold transition ${uiState.quizInlineTheory ? "bg-honey-500 text-white border-honey-500 shadow-xs" : "bg-white text-ink-900 border-cream-border hover:bg-honey-50 shadow-xs"}">
            <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-columns-2"/></svg> ${uiState.quizInlineTheory ? "Ẩn Lý thuyết" : "Lý thuyết song song"}
          </button>
        </div>
      </div>

      <!-- Zone 2: Single Streamlined Control Card (Warm Playful Modern Sheet) -->
      <div class="bg-white rounded-[26px] p-3.5 sm:p-4 shadow-nyan-sm border border-cream-border space-y-3">
        <!-- Mobile-only 1-Row Filter Toggle Bar -->
        <div class="flex md:hidden items-center justify-between gap-2">
          <button id="toggleQuizFilterMobileBtn" type="button" aria-expanded="${!!uiState.quizFiltersExpanded}"
            class="min-h-[42px] flex-1 px-3.5 py-2 rounded-2xl bg-cream-bg hover:bg-honey-50 border border-cream-border text-xs font-extrabold text-ink-900 flex items-center justify-between gap-2">
            <span>Bộ lọc: <strong class="text-honey-700">${uiState.quizFilter.unit === "all" ? "Tất cả 10 Unit" : "Unit " + uiState.quizFilter.unit}</strong> • ${filtered.length} câu</span>
            <span class="text-honey-700">${uiState.quizFiltersExpanded ? "Thu gọn ▴" : "Chọn Unit / Lọc ▾"}</span>
          </button>
          <button id="shuffleQuizMobileBtn" type="button" aria-label="Xáo trộn" class="min-h-[42px] px-3 rounded-2xl bg-cream-sand text-ink-900 text-xs font-extrabold inline-flex items-center gap-1 shrink-0">
            <svg class="w-4 h-4" aria-hidden="true"><use href="#i-shuffle"/></svg>
          </button>
        </div>

        <div class="${uiState.quizFiltersExpanded ? "block" : "hidden md:block"} space-y-3">
          <!-- Row 1: Quick Unit 1-10 Pills -->
          <div class="flex flex-wrap items-center gap-1.5">
            <button type="button" data-qunit-pill="all" class="q-unit-pill min-h-[40px] md:min-h-[34px] px-3.5 py-1.5 rounded-full text-xs font-extrabold border transition ${
              uiState.quizFilter.unit === "all" ? "bg-ink-900 text-white border-ink-900 shadow-xs" : "bg-cream-bg text-ink-700 border-cream-border hover:bg-honey-50"
            }">Tất cả (${allBank.length})</button>
            ${unitsList.map(u => {
              const uQs = allBank.filter(x => x.unit === u);
              const uDone = uQs.filter(x => appState.quizProgress[x.id]).length;
              const active = uiState.quizFilter.unit === String(u);
              return `
                <button type="button" data-qunit-pill="${u}" class="q-unit-pill min-h-[40px] md:min-h-[34px] px-3 py-1.5 rounded-full text-xs font-extrabold border transition inline-flex items-center gap-1 ${
                  active ? "bg-honey-500 text-white border-honey-500 shadow-xs" : "bg-cream-bg/70 text-ink-700 border-cream-border hover:bg-honey-50"
                }">
                  <span>U${u}</span>
                  <span class="text-[10px] px-1.5 py-0.2 rounded-full ${active ? "bg-white/25 text-white" : uDone >= uQs.length && uQs.length ? "bg-leaf-100 text-leaf-600" : "bg-white text-ink-600"}">${uDone}/${uQs.length}</span>
                </button>
              `;
            }).join("")}
          </div>

          <!-- Row 2: Single Compact Toolbar (Filter + Mode + Set + Actions + Collapsible Map Toggle) -->
          <div class="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-dashed border-cream-border">
            <div class="flex flex-wrap items-center gap-2">
              <select id="quizTypeSelect" aria-label="Phân loại câu hỏi" class="min-h-[40px] md:min-h-[36px] rounded-xl border border-cream-border bg-cream-bg px-3 py-1.5 text-xs sm:text-sm font-bold text-ink-900 focus:outline-none focus:border-honey-500">
                <option value="all" ${uiState.quizFilter.type === "all" ? "selected" : ""}>Tất cả loại (${baseFiltered.length})</option>
                <option value="vocab" ${uiState.quizFilter.type === "vocab" ? "selected" : ""}>Từ vựng — Vocab (${vocabCnt})</option>
                <option value="grammar" ${uiState.quizFilter.type === "grammar" ? "selected" : ""}>Ngữ pháp — Grammar (${gramCnt})</option>
                <option value="writing" ${uiState.quizFilter.type === "writing" ? "selected" : ""}>Kỹ năng Viết (${writeCnt})</option>
                <option value="trap" ${uiState.quizFilter.type === "trap" ? "selected" : ""}>⚠ Chỉ câu Bẫy thi (${trapCnt})</option>
                <option value="wrong" ${uiState.quizFilter.type === "wrong" ? "selected" : ""}>Câu đã làm sai</option>
                <option value="unanswered" ${uiState.quizFilter.type === "unanswered" ? "selected" : ""}>Câu chưa làm</option>
              </select>

              <div class="inline-flex rounded-xl bg-cream-bg p-0.5 border border-cream-border">
                <button type="button" id="quizFocusModeBtn" class="min-h-[38px] md:min-h-[32px] px-3 py-1 rounded-lg text-xs font-extrabold transition ${uiState.quizViewMode === "focus" ? "bg-white text-honey-600 shadow-xs" : "text-ink-500 hover:text-ink-900"}">Từng câu</button>
                <button type="button" id="quizListModeBtn" class="min-h-[38px] md:min-h-[32px] px-3 py-1 rounded-lg text-xs font-extrabold transition ${uiState.quizViewMode === "list" ? "bg-white text-honey-600 shadow-xs" : "text-ink-500 hover:text-ink-900"}">Danh sách</button>
              </div>

              ${totalSets > 1 && totalSets <= 4 ? `
                <div class="inline-flex items-center gap-1">
                  <button type="button" data-qset="all" class="q-set-btn min-h-[38px] md:min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-extrabold border transition ${uiState.quizFilter.set === "all" ? "bg-honey-500 text-white border-honey-500" : "bg-cream-bg text-ink-600 border-cream-border hover:bg-honey-50"}">Cả ${baseFiltered.length}</button>
                  ${Array.from({ length: totalSets }, (_, si) => {
                    const active = String(uiState.quizFilter.set) === String(si);
                    return `<button type="button" data-qset="${si}" class="q-set-btn min-h-[38px] md:min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-extrabold border transition ${active ? "bg-honey-500 text-white border-honey-500" : "bg-cream-bg text-ink-600 border-cream-border hover:bg-honey-50"}">Đề ${si + 1}</button>`;
                  }).join("")}
                </div>
              ` : ""}
            </div>

            <div class="flex flex-wrap items-center gap-1.5">
              ${uiState.quizViewMode === "focus" && filtered.length > 0 ? `
                <button id="toggleQuizMapBtn" type="button" class="min-h-[40px] md:min-h-[34px] px-3 py-1.5 rounded-xl border text-xs font-extrabold inline-flex items-center gap-1 transition ${
                  uiState.quizShowMap ? "bg-ink-900 text-white border-ink-900" : "bg-white hover:bg-honey-50 text-ink-800 border-cream-border"
                }">
                  <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-layout-grid"/></svg>
                  <span>Bản đồ (${filtered.length})</span>
                </button>
              ` : ""}
              <button id="shuffleQuizBtn" type="button" class="min-h-[40px] md:min-h-[34px] py-1.5 px-3 rounded-xl bg-cream-sand hover:bg-[#E7DEC9] text-ink-900 text-xs font-bold inline-flex items-center gap-1">
                <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-shuffle"/></svg> Xáo trộn
              </button>
              <button id="resetFilterQuizBtn" type="button" class="min-h-[40px] md:min-h-[34px] py-1.5 px-3 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold inline-flex items-center gap-1">
                <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-rotate-ccw"/></svg> Làm lại
              </button>
            </div>
          </div>
        </div>

        <!-- Slim Progress Strip -->
        <div class="flex items-center gap-3 text-xs font-bold text-ink-500">
          <span class="shrink-0"><strong class="text-ink-900">${answeredInFilter}/${filtered.length}</strong> (${progressPct}%)</span>
          <div class="flex-1 h-1.5 rounded-full bg-cream-sand overflow-hidden">
            <div class="h-full bg-leaf-500 rounded-full transition-all" style="width:${progressPct}%"></div>
          </div>
          <span class="shrink-0"><strong class="text-leaf-600">✓ ${correctInFilter}</strong> • <strong class="text-rose-600">✗ ${answeredInFilter - correctInFilter}</strong></span>
        </div>

        <!-- Collapsible Question Map (Hidden by default to keep Question #1 immediately visible!) -->
        ${uiState.quizViewMode === "focus" && uiState.quizShowMap && filtered.length > 0 ? `
          <div id="quizQuestionMapBox" class="pt-3 border-t border-dashed border-cream-border space-y-2 animate-fade-slide">
            <div class="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-ink-500">
              <span class="uppercase font-extrabold text-ink-400">Chọn nhanh câu hỏi</span>
              <span class="flex items-center gap-3">
                <span class="flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-leaf-500 inline-block"></span>Đúng</span>
                <span class="flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-rose-500 inline-block"></span>Sai</span>
                <span class="flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-cream-sand inline-block"></span>Chưa làm</span>
              </span>
            </div>
            <div class="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto custom-scroll pr-1">
              ${filtered.map((q, i) => {
                const p = appState.quizProgress[q.id];
                const isCurrent = i === uiState.quizCurrentIdx;
                let cls = "bg-cream-sand text-ink-700 border-cream-border hover:bg-honey-100";
                if (p) cls = p.correct ? "bg-leaf-100 text-leaf-600 border-leaf-500/40" : "bg-rose-100 text-rose-700 border-rose-300";
                if (isCurrent) cls = "bg-honey-500 text-white border-honey-500 shadow-sm scale-105";
                return `<button type="button" data-jump-q="${i}" class="q-jump-btn w-8 h-8 rounded-full border text-xs font-extrabold transition ${cls}">${i + 1}</button>`;
              }).join("")}
            </div>
          </div>
        ` : ""}
      </div>
    </div>

    ${filtered.length === 0 ? `
      <div class="nyan-stationery-card p-10 sm:p-12 text-center space-y-3">
        <div class="flex justify-center">${renderNyanIllustration("teaRest", { framed: true, className: "w-32 h-32 object-contain" })}</div>
        <div class="font-display text-xl font-extrabold text-ink-900">Không có câu hỏi nào trong bộ lọc này!</div>
        <p class="font-hand text-base text-ink-500">Nghỉ tay ngụm trà rồi chọn lại "Tất cả" để tiếp tục luyện tập nhé ~</p>
      </div>
    ` : `
      <div class="grid grid-cols-1 ${uiState.quizInlineTheory ? "xl:grid-cols-12" : ""} gap-6 items-start">
        <div class="${uiState.quizInlineTheory ? "xl:col-span-7" : ""} space-y-5">
          ${uiState.quizViewMode === "focus" ? `
            ${buildQuestionCardMarkup(activeQ, uiState.quizCurrentIdx, filtered.length, true)}

            <div class="flex items-center justify-between gap-3">
              <button id="quizPrevBtn" type="button" ${uiState.quizCurrentIdx === 0 ? "disabled" : ""}
                class="px-6 py-3.5 rounded-full bg-white hover:bg-cream-sand disabled:opacity-40 border border-cream-border text-ink-900 font-bold text-base shadow-nyan-sm flex items-center gap-2 transition">
                <svg class="w-5 h-5" aria-hidden="true"><use href="#i-arrow-left"/></svg> Câu trước
              </button>
              <button id="quizNextBtn" type="button" ${uiState.quizCurrentIdx >= filtered.length - 1 ? "disabled" : ""}
                class="px-7 py-3.5 rounded-full bg-honey-500 hover:bg-honey-600 disabled:opacity-40 text-white font-extrabold text-base shadow-nyan-sm flex items-center gap-2 transition">
                Câu tiếp theo <svg class="w-5 h-5" aria-hidden="true"><use href="#i-arrow-right"/></svg>
              </button>
            </div>
          ` : `
            ${totalListPages > 1 ? `
              <div class="flex flex-wrap items-center justify-between gap-2 bg-white rounded-2xl border border-cream-border px-4 py-3 shadow-nyan-sm">
                <span class="text-xs sm:text-sm font-bold text-ink-600">Trang ${(uiState.quizListPage || 0) + 1}/${totalListPages} (Câu ${listPageStart + 1}–${Math.min(filtered.length, listPageStart + LIST_PAGE_SIZE)})</span>
                <div class="flex items-center gap-1.5">
                  <button id="quizListPrevPage" type="button" ${(uiState.quizListPage || 0) === 0 ? "disabled" : ""} class="min-h-[38px] px-3 py-1.5 rounded-xl bg-cream-sand hover:bg-honey-100 disabled:opacity-40 text-xs font-extrabold text-ink-900">← Trang trước</button>
                  <button id="quizListNextPage" type="button" ${(uiState.quizListPage || 0) >= totalListPages - 1 ? "disabled" : ""} class="min-h-[38px] px-3 py-1.5 rounded-xl bg-honey-500 hover:bg-honey-600 disabled:opacity-40 text-xs font-extrabold text-white">Trang sau →</button>
                </div>
              </div>
            ` : ""}
            <div class="space-y-5">
              ${listPageItems.map((q, idx) => buildQuestionCardMarkup(q, listPageStart + idx, filtered.length)).join("")}
            </div>
            ${totalListPages > 1 ? `
              <div class="flex items-center justify-between gap-2 pt-2">
                <button id="quizListPrevPageBottom" type="button" ${(uiState.quizListPage || 0) === 0 ? "disabled" : ""} class="px-5 py-2.5 rounded-full bg-white border border-cream-border hover:bg-cream-sand disabled:opacity-40 text-sm font-bold text-ink-900">← Trang trước</button>
                <span class="text-xs font-extrabold text-ink-500">Trang ${(uiState.quizListPage || 0) + 1} / ${totalListPages}</span>
                <button id="quizListNextPageBottom" type="button" ${(uiState.quizListPage || 0) >= totalListPages - 1 ? "disabled" : ""} class="px-5 py-2.5 rounded-full bg-honey-500 hover:bg-honey-600 disabled:opacity-40 text-sm font-extrabold text-white">Trang sau →</button>
              </div>
            ` : ""}
          `}
        </div>

        ${uiState.quizInlineTheory && activeUnitObj ? `
          <div class="xl:col-span-5 bg-white rounded-3xl border border-cream-border p-6 shadow-nyan sticky top-24 max-h-[80vh] overflow-y-auto custom-scroll">
            <div class="flex items-center justify-between pb-3 mb-4 border-b border-cream-border">
              <span class="text-xs font-extrabold uppercase tracking-wider text-honey-600">Lý thuyết song song</span>
              <span class="px-3 py-1 rounded-full bg-honey-50 text-honey-600 text-xs font-extrabold">${activeUnitObj.code}</span>
            </div>
            ${appHooks.buildTheoryUnitMarkup(activeUnitObj, true, "grammar")}
          </div>
        ` : ""}
      </div>
    `}
  `;

  document.getElementById("quizSwitchToReadingBtn").addEventListener("click", () => appHooks.switchTab("reading"));
  document.getElementById("quizSwitchToWritingBtn").addEventListener("click", () => appHooks.switchTab("writing"));
  document.getElementById("quizGoVirtualExamBtn").addEventListener("click", () => appHooks.switchTab("exam"));
  document.getElementById("quizFocusModeBtn").addEventListener("click", () => { uiState.quizViewMode = "focus"; renderQuiz(); });
  document.getElementById("quizListModeBtn").addEventListener("click", () => { uiState.quizViewMode = "list"; uiState.quizListPage = 0; renderQuiz(); });
  document.getElementById("toggleInlineTheoryBtn").addEventListener("click", async () => {
    uiState.quizInlineTheory = !uiState.quizInlineTheory;
    if (uiState.quizInlineTheory) await appHooks.ensureTheoryModule();
    renderQuiz();
  });

  document.getElementById("toggleQuizFilterMobileBtn")?.addEventListener("click", () => {
    playKeyClick();
    uiState.quizFiltersExpanded = !uiState.quizFiltersExpanded;
    renderQuiz();
  });
  document.getElementById("shuffleQuizMobileBtn")?.addEventListener("click", () => {
    document.getElementById("shuffleQuizBtn")?.click();
  });

  el.querySelectorAll(".q-unit-pill").forEach(btn => btn.addEventListener("click", () => {
    playKeyClick();
    uiState.quizFilter.unit = btn.dataset.qunitPill;
    uiState.quizFilter.set = "all";
    uiState.quizCurrentIdx = 0;
    uiState.quizListPage = 0;
    uiState.quizFiltersExpanded = false;
    renderQuiz();
  }));
  el.querySelectorAll(".q-set-btn").forEach(btn => btn.addEventListener("click", () => {
    playKeyClick();
    uiState.quizFilter.set = btn.dataset.qset;
    uiState.quizCurrentIdx = 0;
    uiState.quizListPage = 0;
    renderQuiz();
  }));

  document.getElementById("toggleQuizMapBtn")?.addEventListener("click", () => {
    playKeyClick();
    uiState.quizShowMap = !uiState.quizShowMap;
    renderQuiz();
  });
  document.getElementById("quizTypeSelect")?.addEventListener("change", e => {
    uiState.quizFilter.type = e.target.value;
    uiState.quizFilter.set = "all";
    uiState.quizCurrentIdx = 0;
    uiState.quizListPage = 0;
    renderQuiz();
  });

  document.getElementById("shuffleQuizBtn").addEventListener("click", () => {
    for (let i = uiState.quizOrder.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [uiState.quizOrder[i], uiState.quizOrder[j]] = [uiState.quizOrder[j], uiState.quizOrder[i]];
    }
    uiState.quizCurrentIdx = 0;
    uiState.quizListPage = 0;
    showToast("Đã xáo trộn thứ tự câu hỏi!", "info");
    renderQuiz();
  });
  document.getElementById("resetFilterQuizBtn").addEventListener("click", () => {
    filtered.forEach(q => delete appState.quizProgress[q.id]);
    saveState();
    showToast(`Đã làm mới ${filtered.length} câu trong bộ lọc hiện tại.`, "info");
    renderQuiz();
  });

  el.querySelectorAll(".q-jump-btn").forEach(btn => btn.addEventListener("click", () => {
    uiState.quizCurrentIdx = Number(btn.dataset.jumpQ);
    renderQuiz();
  }));
  const prevBtn = document.getElementById("quizPrevBtn");
  if (prevBtn) prevBtn.addEventListener("click", () => { if (uiState.quizCurrentIdx > 0) { uiState.quizCurrentIdx--; renderQuiz(); } });
  const nextBtn = document.getElementById("quizNextBtn");
  if (nextBtn) nextBtn.addEventListener("click", () => { if (uiState.quizCurrentIdx < filtered.length - 1) { uiState.quizCurrentIdx++; renderQuiz(); } });
  const inlineNextBtn = document.getElementById("quizInlineNextBtn");
  if (inlineNextBtn) inlineNextBtn.addEventListener("click", () => { if (uiState.quizCurrentIdx < filtered.length - 1) { uiState.quizCurrentIdx++; renderQuiz(); } });

  const goPage = delta => {
    uiState.quizListPage = Math.max(0, Math.min(totalListPages - 1, (uiState.quizListPage || 0) + delta));
    renderQuiz();
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  document.getElementById("quizListPrevPage")?.addEventListener("click", () => goPage(-1));
  document.getElementById("quizListNextPage")?.addEventListener("click", () => goPage(1));
  document.getElementById("quizListPrevPageBottom")?.addEventListener("click", () => goPage(-1));
  document.getElementById("quizListNextPageBottom")?.addEventListener("click", () => goPage(1));

  el.querySelectorAll(".quiz-opt-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const qid = btn.dataset.qid;
      const opt = Number(btn.dataset.opt);
      const q = db.QUIZ_QUESTIONS.find(x => x.id === qid);
      if (!q || appState.quizProgress[qid]) return;
      const isRight = opt === q.answer;
      appState.quizProgress[qid] = { selected: opt, correct: isRight, updatedAt: Date.now() };
      if (isRight) playCorrectSound(); else playWrongSound();
      touchStreak();
      saveState();
      renderQuiz();
    });
  });

  el.querySelectorAll(".retry-q-btn").forEach(btn => btn.addEventListener("click", () => {
    delete appState.quizProgress[btn.dataset.retryQid];
    saveState();
    renderQuiz();
  }));
  el.querySelectorAll(".open-theory-link").forEach(btn => btn.addEventListener("click", () => {
    appHooks.openTheoryDrawer(Number(btn.dataset.openTheoryUnit));
  }));
}
