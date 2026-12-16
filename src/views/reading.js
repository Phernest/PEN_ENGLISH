import { db, DATASET_META } from "../core/data-loader.js";
import { appState, uiState, appHooks, touchStreak, saveState } from "../core/store.js";
import { playCorrectSound, playWrongSound, playKeyClick, speakEnglish } from "../core/audio.js";
import { escapeHtml, showToast } from "../core/dom.js";
import { renderSkillSticker } from "../core/nyan-art.js";

// Per-session shuffled option order for Reading questions (maps displayed idx -> original idx)
const readingOptOrders = {};
function getReadingOptOrder(q) {
  if (!readingOptOrders[q.id] || readingOptOrders[q.id].length !== q.options.length) {
    const arr = q.options.map((_, i) => i);
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    readingOptOrders[q.id] = arr;
  }
  return readingOptOrders[q.id];
}

export function renderReading() {
  const el = document.getElementById("view-reading");
  const pIdx = Math.max(0, db.READING_PASSAGES.findIndex(p => p.id === uiState.activePassageId));
  const passage = db.READING_PASSAGES[pIdx] || db.READING_PASSAGES[0];
  const letters = ["A", "B", "C", "D"];
  const fontClasses = ["text-sm leading-7", "text-base sm:text-[17px] leading-8", "text-lg sm:text-xl leading-9"];
  const activeDone = passage.questions.filter(q => appState.readingProgress[q.id]).length;

  const rTab = uiState.readingHelperTab === "vocab" || uiState.readingHelperTab === "summary" ? uiState.readingHelperTab : "questions";

  el.innerHTML = `
    <div class="space-y-3">
      <!-- Unified 3-Skill Practice Switcher Bar -->
      <div class="flex flex-wrap items-center justify-between gap-2.5">
        <div class="flex items-center gap-2.5">
          ${renderSkillSticker("reading", "w-10 h-10 hidden sm:block")}
          <div class="inline-flex items-center p-1 rounded-2xl bg-white border border-[#E5DEC9] shadow-xs">
            <button type="button" id="readSwitchToQuizBtn" class="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold text-ink-600 hover:bg-cream-bg hover:text-ink-900 transition inline-flex items-center gap-1.5">
              <svg class="w-3.5 h-3.5 text-honey-600" aria-hidden="true"><use href="#i-check-square"/></svg> Trắc nghiệm (${db.QUIZ_QUESTIONS.length || DATASET_META.quizCount})
            </button>
            <button type="button" class="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-extrabold bg-[#435622] text-[#FFFAF0] shadow-xs inline-flex items-center gap-1.5">
              <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-book-open-text"/></svg> Đọc hiểu (${db.READING_PASSAGES.length || DATASET_META.readingCount})
            </button>
            <button type="button" id="readSwitchToWritingBtn" class="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold text-ink-600 hover:bg-cream-bg hover:text-ink-900 transition inline-flex items-center gap-1.5">
              <svg class="w-3.5 h-3.5 text-lavender-600" aria-hidden="true"><use href="#i-pen-tool"/></svg> Luyện Viết (${DATASET_META.writingCount})
            </button>
          </div>
        </div>
        <button type="button" id="readGoVirtualExamBtn" class="hidden sm:inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-full bg-white hover:bg-honey-50 border border-[#E5DEC9] text-[#2B3318] text-xs font-extrabold transition">
          <svg class="w-3.5 h-3.5 text-honey-600" aria-hidden="true"><use href="#i-timer"/></svg> Thi thử 25p →
        </button>
      </div>

      <!-- Compact Single-Row Active Passage Bar -->
      <div class="bg-white rounded-[22px] border border-[#E5DEC9] p-3 sm:p-3.5 shadow-xs space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-1.5 min-w-0 flex-1">
            <button id="readPrevPassageBtn" type="button" aria-label="Bài đọc trước" ${pIdx <= 0 ? "disabled" : ""}
              class="min-h-[38px] w-9 rounded-full bg-[#FFFAF0] hover:bg-[#F5EFE0] disabled:opacity-35 border border-[#E5DEC9] text-[#2B3318] font-extrabold inline-flex items-center justify-center shrink-0 transition">‹</button>
            <button id="toggleReadingGridBtn" type="button" aria-expanded="${!!uiState.readingSelectorOpen}"
              class="min-h-[38px] flex-1 min-w-0 overflow-hidden text-left px-3 sm:px-4 py-1.5 rounded-2xl bg-[#FAF4E4] hover:bg-[#F5ECD4] border border-[#E7DAC0] transition flex items-center justify-between gap-2">
              <div class="min-w-0 flex items-center gap-2 overflow-hidden">
                <span class="px-2 py-0.5 rounded-full bg-[#435622] text-[#FFFAF0] text-[11px] font-extrabold shrink-0">U${passage.unit}</span>
                <span class="font-extrabold text-xs sm:text-sm text-[#2B3318] truncate">${escapeHtml(passage.title)}</span>
                <span class="hidden sm:inline text-[11px] font-bold text-[#7B5A12] shrink-0 tabular-nums">(${activeDone}/${passage.questions.length} câu)</span>
              </div>
              <span class="text-xs font-extrabold text-[#435622] shrink-0 whitespace-nowrap">${uiState.readingSelectorOpen ? "Đóng ▴" : `<span class="hidden sm:inline">Chọn bài (10) </span>▾`}</span>
            </button>
            <button id="readNextPassageBtn" type="button" aria-label="Bài đọc sau" ${pIdx >= db.READING_PASSAGES.length - 1 ? "disabled" : ""}
              class="min-h-[38px] w-9 rounded-full bg-[#FFFAF0] hover:bg-[#F5EFE0] disabled:opacity-35 border border-[#E5DEC9] text-[#2B3318] font-extrabold inline-flex items-center justify-center shrink-0 transition">›</button>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <div class="flex items-center gap-0.5 bg-[#F5EFE0] p-1 rounded-full border border-[#E5DEC9]">
              <button id="fontDownBtn" type="button" class="px-2.5 py-1 rounded-full hover:bg-white text-xs font-extrabold text-[#2B3318]">A-</button>
              <button id="fontUpBtn" type="button" class="px-2.5 py-1 rounded-full hover:bg-white text-xs font-extrabold text-[#2B3318]">A+</button>
            </div>
            <button id="resetReadingPassageBtn" type="button" class="min-h-[38px] px-3.5 py-1.5 rounded-full bg-white hover:bg-rose-50 border border-[#E5DEC9] text-rose-700 text-xs font-bold flex items-center gap-1.5 shrink-0 transition">
              <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-rotate-ccw"/></svg> Làm lại
            </button>
          </div>
        </div>

        ${uiState.readingSelectorOpen ? `
          <div id="readingSelectorGrid" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 pt-2 border-t border-dashed border-[#E5DEC9] animate-fade-slide">
            ${db.READING_PASSAGES.map(p => {
              const done = p.questions.filter(q => appState.readingProgress[q.id]).length;
              const active = p.id === passage.id;
              return `
                <button type="button" data-pid="${p.id}"
                  class="reading-tab-btn min-h-[56px] text-left p-3 rounded-2xl border transition flex flex-col justify-between gap-1 ${
                    active ? 'bg-[#435622] text-[#FFFAF0] border-[#435622] shadow-xs' : 'bg-[#FFFDF8] text-[#2B3318] border-[#E5DEC9] hover:bg-[#FAF4E4]'
                  }">
                  <div class="flex items-center justify-between text-[11px] font-extrabold uppercase ${active ? 'text-[#F4C055]' : 'text-[#7B5A12]'}">
                    <span>Unit ${p.unit}</span>
                    <span>${done}/${p.questions.length} câu</span>
                  </div>
                  <div class="font-bold text-[12.5px] leading-snug break-words">${p.title.split(':')[0]}</div>
                </button>
              `;
            }).join("")}
          </div>
        ` : ""}
      </div>
    </div>

    <!-- NYAN ENGLISH SCREENSHOT 5 EDITORIAL READING STUDIO (Clean Paper Left + Tabbed Inspector Right) -->
    <div class="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      <!-- Left (7 cols): Pure Spacious Editorial Reading Paper -->
      <article class="xl:col-span-7 bg-[#FFFDF8] rounded-[26px] border border-[#E5DEC9] p-6 sm:p-8 shadow-xs space-y-5 xl:sticky xl:top-20">
        <div class="space-y-1.5 border-b border-[#EFE8D6] pb-4">
          <span class="text-[11px] font-extrabold text-[#B45A08] uppercase tracking-wider">${passage.source}</span>
          <h2 class="text-2xl sm:text-[26px] font-black text-[#2B3318] leading-snug tracking-tight">${passage.title}</h2>
        </div>

        <div class="space-y-4 text-[#2B3318]/90 ${fontClasses[uiState.readingFontScale]}">
          ${passage.paragraphs.map((para, i) => `
            <p class="leading-relaxed"><span class="inline-flex items-center justify-center px-2 py-0.5 mr-2 rounded-lg bg-[#F4EDE0] text-[#435622] text-[11px] font-extrabold align-middle">Đoạn ${i + 1}</span>${para}</p>
          `).join("")}
        </div>
      </article>

      <!-- Right (5 cols): Clean Underline-Tabbed Study Inspector (Câu hỏi | Từ vựng | Tóm tắt) -->
      <div class="xl:col-span-5 bg-white rounded-[26px] border border-[#E5DEC9] shadow-xs overflow-hidden">
        <!-- Screenshot 5 Underline Tab Strip -->
        <div class="px-4 pt-2 border-b border-[#EFE8D6] flex items-center gap-1 overflow-x-auto bg-[#FFFDF9]">
          <button type="button" id="rTabQuestions" class="px-3.5 py-2.5 text-xs sm:text-[13px] font-extrabold border-b-2 transition whitespace-nowrap inline-flex items-center gap-1.5 ${
            rTab === "questions" ? "border-[#D49424] text-[#2B3318]" : "border-transparent text-ink-500 hover:text-[#2B3318]"
          }">
            <span>Câu hỏi</span>
            <span class="px-1.5 py-0.5 rounded-full bg-[#F5EFE0] text-[10.5px] font-black text-[#7B5A12] tabular-nums">${activeDone}/${passage.questions.length}</span>
          </button>
          <button type="button" id="rTabVocab" class="px-3.5 py-2.5 text-xs sm:text-[13px] font-extrabold border-b-2 transition whitespace-nowrap inline-flex items-center gap-1.5 ${
            rTab === "vocab" ? "border-[#D49424] text-[#2B3318]" : "border-transparent text-ink-500 hover:text-[#2B3318]"
          }">
            <span>Từ vựng</span>
            <span class="px-1.5 py-0.5 rounded-full bg-[#F5EFE0] text-[10.5px] font-black text-[#435622] tabular-nums">${passage.vocabNotes.length}</span>
          </button>
          <button type="button" id="rTabSummary" class="px-3.5 py-2.5 text-xs sm:text-[13px] font-extrabold border-b-2 transition whitespace-nowrap inline-flex items-center gap-1.5 ${
            rTab === "summary" ? "border-[#D49424] text-[#2B3318]" : "border-transparent text-ink-500 hover:text-[#2B3318]"
          }">
            <span>Tóm tắt VI</span>
          </button>
        </div>

        <div class="p-4 sm:p-5 space-y-4">
          ${rTab === "summary" ? `
            <div class="space-y-3">
              <div class="text-xs font-extrabold uppercase tracking-wider text-[#B45A08]">Tóm tắt nội dung tiếng Việt</div>
              <p class="text-sm sm:text-[15px] text-[#2B3318] leading-relaxed bg-[#FFFDF7] p-4 rounded-2xl border border-[#EFE8D6]">${passage.summaryVi}</p>
            </div>
          ` : rTab === "vocab" ? `
            <div class="divide-y divide-[#EFE8D6]">
              ${passage.vocabNotes.map(v => `
                <div class="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-3">
                  <div class="flex items-start gap-2.5 min-w-0">
                    <button type="button" data-rspeak="${v.word.replace(/"/g, '')}" class="r-vocab-speak p-2 rounded-full bg-[#FAF4E4] text-[#B45A08] hover:bg-[#F4C055] hover:text-[#2B3318] transition shrink-0 mt-0.5" title="Nghe phát âm">
                      <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-volume-2"/></svg>
                    </button>
                    <div class="min-w-0">
                      <div class="font-extrabold text-sm text-[#2B3318]">${v.word}</div>
                      ${v.ipa ? `<div class="text-xs font-mono font-bold text-[#B45A08]">${v.ipa}</div>` : ''}
                      <div class="text-xs sm:text-[13px] text-ink-600 mt-0.5">${v.meaning}</div>
                    </div>
                  </div>
                </div>
              `).join("")}
            </div>
          ` : `
            ${passage.questions.map((q, idx) => {
              const prog = appState.readingProgress[q.id];
              const isAnswered = !!prog;
              const order = getReadingOptOrder(q);
              const dispCorrectIdx = order.indexOf(q.answer);
              const dispCorrectLetter = letters[dispCorrectIdx] || letters[q.answer];
              return `
                <article class="rounded-2xl border ${isAnswered ? (prog.correct ? 'border-[#3E8B70]/50 bg-[#F8FDFB]' : 'border-rose-300 bg-rose-50/20') : 'border-[#E9E1CE] bg-[#FFFDF9]'} p-4 sm:p-5 space-y-3.5">
                  <div class="flex items-center justify-between">
                    <span class="px-3 py-0.5 rounded-full bg-[#435622] text-[#FFFAF0] text-xs font-extrabold">Câu ${idx + 1}</span>
                    ${isAnswered ? `<button type="button" data-retry-rq="${q.id}" class="retry-rq-btn text-xs font-bold text-ink-500 hover:text-[#2B3318] underline">Làm lại</button>` : ''}
                  </div>
                  <p class="font-extrabold text-[#2B3318] text-[15px] leading-snug">${q.question}</p>
                  <div class="space-y-2">
                    ${order.map((origIdx, dispIdx) => {
                      const opt = q.options[origIdx];
                      let cls = "border-[#E5DEC9] bg-white hover:bg-[#FAF4E4] hover:border-[#D49424] text-[#2B3318]";
                      let bdg = "bg-[#FFFAF0] border-[#E5DEC9] text-ink-700";
                      if (isAnswered) {
                        if (origIdx === q.answer) { cls = "border-[#3E8B70] bg-[#ECF8F2] text-[#2B3318] font-bold"; bdg = "bg-[#3E8B70] border-[#3E8B70] text-white"; }
                        else if (origIdx === prog.selected && !prog.correct) { cls = "border-rose-400 bg-rose-50 text-rose-900 font-semibold"; bdg = "bg-rose-500 border-rose-500 text-white"; }
                        else { cls = "border-[#EFE8D6] bg-white/70 text-ink-500 opacity-85"; bdg = "bg-[#FFFAF0] border-[#EFE8D6] text-ink-400"; }
                      }
                      return `
                        <button type="button" data-rqid="${q.id}" data-opt="${origIdx}" ${isAnswered ? 'disabled' : ''}
                          class="rq-opt-btn min-h-[46px] w-full text-left p-3 rounded-xl border-2 transition flex items-start gap-2.5 ${cls} ${isAnswered ? 'cursor-default' : 'cursor-pointer'}">
                          <span class="w-7 h-7 rounded-full border-2 flex items-center justify-center text-xs font-extrabold shrink-0 ${bdg}">${letters[dispIdx]}</span>
                          <span class="text-xs sm:text-sm leading-snug pt-0.5">${opt}</span>
                        </button>
                      `;
                    }).join("")}
                  </div>

                  ${isAnswered ? `
                    <div class="rounded-xl border border-[#E5DEC9] overflow-hidden animate-fade-slide">
                      <div class="px-3.5 py-2.5 font-extrabold text-xs sm:text-sm flex items-center gap-2 ${prog.correct ? 'bg-[#ECF8F2] text-[#2E6E58]' : 'bg-rose-50 text-rose-700'}">
                        <svg class="w-4 h-4 shrink-0" aria-hidden="true"><use href="#i-${prog.correct ? 'check-circle-2' : 'x-circle'}"/></svg>
                        ${prog.correct ? `Chính xác! (${dispCorrectLetter})` : `Chưa chính xác — Đáp án đúng là ${dispCorrectLetter}`}
                      </div>
                      <div class="p-3.5 bg-white border-t border-[#EFE8D6] space-y-2 text-xs sm:text-sm">
                        <p class="text-ink-700 leading-relaxed"><strong class="text-[#2B3318]">Giải thích:</strong> ${q.explanation}</p>
                        <div class="p-2.5 rounded-xl bg-[#FAF4E4] text-[#2B3318] text-xs sm:text-[13px] leading-relaxed"><strong class="text-[#B45A08]">Dẫn chứng:</strong> ${escapeHtml(String(q.theory || "").replace(/^Dẫn chứng\s*:?\s*/i, ""))}</div>
                      </div>
                    </div>
                  ` : ''}
                </article>
              `;
            }).join("")}
          `}
        </div>
      </div>
    </div>
  `;

  document.getElementById("readSwitchToQuizBtn").addEventListener("click", () => appHooks.switchTab("quiz"));
  document.getElementById("readSwitchToWritingBtn").addEventListener("click", () => appHooks.switchTab("writing"));
  document.getElementById("readGoVirtualExamBtn").addEventListener("click", () => appHooks.switchTab("exam"));
  document.getElementById("toggleReadingGridBtn")?.addEventListener("click", () => {
    playKeyClick();
    uiState.readingSelectorOpen = !uiState.readingSelectorOpen;
    renderReading();
  });
  document.getElementById("readPrevPassageBtn")?.addEventListener("click", () => {
    if (pIdx > 0) { uiState.activePassageId = db.READING_PASSAGES[pIdx - 1].id; renderReading(); }
  });
  document.getElementById("readNextPassageBtn")?.addEventListener("click", () => {
    if (pIdx < db.READING_PASSAGES.length - 1) { uiState.activePassageId = db.READING_PASSAGES[pIdx + 1].id; renderReading(); }
  });
  el.querySelectorAll(".reading-tab-btn").forEach(btn => btn.addEventListener("click", () => {
    uiState.activePassageId = btn.dataset.pid;
    uiState.readingSelectorOpen = false;
    renderReading();
  }));
  document.getElementById("fontDownBtn").addEventListener("click", () => { uiState.readingFontScale = Math.max(0, uiState.readingFontScale - 1); renderReading(); });
  document.getElementById("fontUpBtn").addEventListener("click", () => { uiState.readingFontScale = Math.min(2, uiState.readingFontScale + 1); renderReading(); });
  document.getElementById("rTabQuestions")?.addEventListener("click", () => { uiState.readingHelperTab = "questions"; renderReading(); });
  document.getElementById("rTabSummary")?.addEventListener("click", () => { uiState.readingHelperTab = "summary"; renderReading(); });
  document.getElementById("rTabVocab")?.addEventListener("click", () => { uiState.readingHelperTab = "vocab"; renderReading(); });
  document.getElementById("resetReadingPassageBtn").addEventListener("click", () => {
    passage.questions.forEach(q => delete appState.readingProgress[q.id]);
    saveState();
    showToast("Đã làm mới các câu hỏi của bài đọc này.", "info");
    renderReading();
  });
  el.querySelectorAll(".rq-opt-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const rqid = btn.dataset.rqid;
      const opt = Number(btn.dataset.opt);
      const q = passage.questions.find(x => x.id === rqid);
      if (!q || appState.readingProgress[rqid]) return;
      const isRight = opt === q.answer;
      appState.readingProgress[rqid] = { selected: opt, correct: isRight, updatedAt: Date.now() };
      if (isRight) playCorrectSound(); else playWrongSound();
      touchStreak();
      saveState();
      renderReading();
    });
  });
  el.querySelectorAll(".retry-rq-btn").forEach(btn => btn.addEventListener("click", () => { delete appState.readingProgress[btn.dataset.retryRq]; saveState(); renderReading(); }));
  el.querySelectorAll(".r-vocab-speak").forEach(btn => btn.addEventListener("click", () => speakEnglish(btn.dataset.rspeak)));
}

