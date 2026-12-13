import { db, DATASET_META } from "../core/data-loader.js";
import { appState, uiState, appHooks, touchStreak, saveState } from "../core/store.js";
import { playCorrectSound, playWrongSound, playKeyClick, speakEnglish } from "../core/audio.js";
import { escapeHtml, showToast } from "../core/dom.js";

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

  el.innerHTML = `
    <div class="space-y-3">
      <!-- Unified 3-Skill Practice Switcher Bar -->
      <div class="flex flex-wrap items-center justify-between gap-2.5">
        <div class="inline-flex items-center p-1 rounded-2xl bg-white border border-cream-border shadow-xs">
          <button type="button" id="readSwitchToQuizBtn" class="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold text-ink-600 hover:bg-cream-bg hover:text-ink-900 transition inline-flex items-center gap-1.5">
            <svg class="w-3.5 h-3.5 text-honey-600" aria-hidden="true"><use href="#i-check-square"/></svg> Trắc nghiệm (${db.QUIZ_QUESTIONS.length || DATASET_META.quizCount})
          </button>
          <button type="button" class="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-extrabold bg-honey-500 text-white shadow-xs inline-flex items-center gap-1.5">
            <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-book-open-text"/></svg> Đọc hiểu (${db.READING_PASSAGES.length || DATASET_META.readingCount})
          </button>
          <button type="button" id="readSwitchToWritingBtn" class="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold text-ink-600 hover:bg-cream-bg hover:text-ink-900 transition inline-flex items-center gap-1.5">
            <svg class="w-3.5 h-3.5 text-lavender-600" aria-hidden="true"><use href="#i-pen-tool"/></svg> Luyện Viết (${DATASET_META.writingCount})
          </button>
        </div>
        <button type="button" id="readGoVirtualExamBtn" class="hidden sm:inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-full bg-white hover:bg-honey-50 border border-cream-border text-ink-800 text-xs font-extrabold transition">
          <svg class="w-3.5 h-3.5 text-honey-600" aria-hidden="true"><use href="#i-timer"/></svg> Thi thử 45p →
        </button>
      </div>

      <!-- Compact Single-Row Active Passage Bar (Reading Mint Skill Identity) -->
      <div class="bg-white rounded-[26px] border border-cream-border p-3 sm:p-3.5 shadow-nyan-sm space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-1.5 min-w-0 flex-1">
            <button id="readPrevPassageBtn" type="button" aria-label="Bài đọc trước" ${pIdx <= 0 ? "disabled" : ""}
              class="min-h-[40px] w-9 rounded-full bg-cream-bg hover:bg-leaf-50 disabled:opacity-35 border border-cream-border text-ink-800 font-extrabold inline-flex items-center justify-center shrink-0 transition">‹</button>
            <button id="toggleReadingGridBtn" type="button" aria-expanded="${!!uiState.readingSelectorOpen}"
              class="min-h-[40px] flex-1 min-w-0 overflow-hidden text-left px-3 sm:px-4 py-2 rounded-2xl bg-honey-50/70 hover:bg-honey-50 border border-honey-200/80 transition flex items-center justify-between gap-2">
              <div class="min-w-0 flex items-center gap-2 overflow-hidden">
                <span class="px-2 py-0.5 rounded-full bg-honey-500 text-white text-[11px] font-extrabold shrink-0">U${passage.unit}</span>
                <span class="font-extrabold text-xs sm:text-sm text-ink-900 truncate">${escapeHtml(passage.title)}</span>
                <span class="hidden sm:inline text-[11px] font-bold text-honey-700 shrink-0 tabular-nums">(${activeDone}/${passage.questions.length} câu)</span>
              </div>
              <span class="text-xs font-extrabold text-honey-700 shrink-0 whitespace-nowrap">${uiState.readingSelectorOpen ? "Đóng ▴" : `<span class="hidden sm:inline">Chọn bài (10) </span>▾`}</span>
            </button>
            <button id="readNextPassageBtn" type="button" aria-label="Bài đọc sau" ${pIdx >= db.READING_PASSAGES.length - 1 ? "disabled" : ""}
              class="min-h-[40px] w-9 rounded-full bg-cream-bg hover:bg-leaf-50 disabled:opacity-35 border border-cream-border text-ink-800 font-extrabold inline-flex items-center justify-center shrink-0 transition">›</button>
          </div>
          <button id="resetReadingPassageBtn" type="button" class="min-h-[40px] px-3.5 py-2 rounded-full bg-white hover:bg-rose-50 border border-cream-border text-rose-700 text-xs font-bold flex items-center gap-1.5 shrink-0 transition">
            <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-rotate-ccw"/></svg> Làm lại bài này
          </button>
        </div>

        ${uiState.readingSelectorOpen ? `
          <div id="readingSelectorGrid" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 pt-2 border-t border-dashed border-cream-border animate-fade-slide">
            ${db.READING_PASSAGES.map(p => {
              const done = p.questions.filter(q => appState.readingProgress[q.id]).length;
              const active = p.id === passage.id;
              return `
                <button type="button" data-pid="${p.id}"
                  class="reading-tab-btn min-h-[56px] text-left p-3 rounded-2xl border transition flex flex-col justify-between gap-1 ${
                    active ? 'bg-honey-500 text-white border-honey-500 shadow-nyan-sm' : 'bg-cream-bg/60 text-ink-900 border-cream-border hover:bg-honey-50'
                  }">
                  <div class="flex items-center justify-between text-[11px] font-extrabold uppercase ${active ? 'text-honey-100' : 'text-honey-600'}">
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

    <div class="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      <!-- Left: Warm Editorial Reading Card (Basecamp Crisp Floating Sheet) -->
      <div class="xl:col-span-6 bg-white rounded-[28px] border border-cream-border p-6 sm:p-8 shadow-nyan space-y-5 xl:sticky xl:top-24">
        <div class="flex flex-wrap items-start justify-between gap-3 border-b border-cream-border pb-4">
          <div class="space-y-1">
            <span class="text-xs font-extrabold text-honey-600 uppercase tracking-wider">${passage.source}</span>
            <h2 class="text-xl sm:text-2xl font-extrabold text-ink-900 leading-snug">${passage.title}</h2>
          </div>
          <div class="flex items-center gap-1 bg-cream-sand p-1 rounded-full shrink-0">
            <button id="fontDownBtn" type="button" class="px-3 py-1 rounded-full hover:bg-white text-xs font-extrabold text-ink-900">A-</button>
            <button id="fontUpBtn" type="button" class="px-3 py-1 rounded-full hover:bg-white text-sm font-extrabold text-ink-900">A+</button>
          </div>
        </div>

        <div class="space-y-4 text-ink-700 ${fontClasses[uiState.readingFontScale]}">
          ${passage.paragraphs.map((para, i) => `
            <p><span class="inline-flex items-center justify-center px-2.5 py-0.5 mr-2 rounded-full bg-cream-sand text-ink-900 text-xs font-extrabold align-middle">Đoạn ${i + 1}</span>${para}</p>
          `).join("")}
        </div>

        <div class="pt-4 border-t border-cream-border">
          <div class="flex items-end gap-1.5 pl-3">
            <button type="button" id="rTabSummary" class="nyan-folder-tab px-4 py-2 text-xs sm:text-sm font-extrabold ${uiState.readingHelperTab === 'summary' ? 'bg-cream-bg text-honey-600 border-t border-x border-cream-border' : 'bg-cream-sand text-ink-500'}">Tóm tắt tiếng Việt</button>
            <button type="button" id="rTabVocab" class="nyan-folder-tab px-4 py-2 text-xs sm:text-sm font-extrabold ${uiState.readingHelperTab === 'vocab' ? 'bg-cream-bg text-leaf-600 border-t border-x border-cream-border' : 'bg-cream-sand text-ink-500'}">Từ vựng bài đọc (${passage.vocabNotes.length})</button>
          </div>
          <div class="p-4 sm:p-5 rounded-2xl rounded-tl-none bg-cream-bg border border-cream-border text-sm sm:text-base text-ink-700 leading-relaxed">
            ${uiState.readingHelperTab === 'summary' ? passage.summaryVi : `
              <ul class="space-y-2.5">
                ${passage.vocabNotes.map(v => `
                  <li class="flex flex-wrap items-center gap-2">
                    <button type="button" data-rspeak="${v.word.replace(/"/g, '')}" class="r-vocab-speak p-1.5 rounded-full bg-honey-50 text-honey-600 hover:bg-honey-100 transition shrink-0" title="Nghe phát âm">
                      <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-volume-2"/></svg>
                    </button>
                    <strong class="text-ink-900">${v.word}</strong>
                    ${v.ipa ? `<span class="text-xs font-mono font-bold text-honey-600 bg-honey-50 px-2 py-0.5 rounded-full border border-honey-100">${v.ipa}</span>` : ''}
                    <span class="text-ink-700">— ${v.meaning}</span>
                  </li>
                `).join("")}
              </ul>
            `}
          </div>
        </div>
      </div>

      <!-- Right: Questions -->
      <div class="xl:col-span-6 space-y-5">
        ${passage.questions.map((q, idx) => {
          const prog = appState.readingProgress[q.id];
          const isAnswered = !!prog;
          const order = getReadingOptOrder(q);
          const dispCorrectIdx = order.indexOf(q.answer);
          const dispCorrectLetter = letters[dispCorrectIdx] || letters[q.answer];
          return `
            <article class="bg-white rounded-3xl border ${isAnswered ? (prog.correct ? 'border-leaf-500/50' : 'border-rose-300') : 'border-cream-border'} p-6 shadow-nyan space-y-4">
              <div class="flex items-center justify-between">
                <span class="px-3.5 py-1 rounded-full bg-leaf-500 text-white text-xs sm:text-sm font-extrabold">Câu hỏi ${idx + 1}</span>
                ${isAnswered ? `<button type="button" data-retry-rq="${q.id}" class="retry-rq-btn text-xs sm:text-sm font-bold text-ink-500 hover:text-ink-900 underline">Làm lại</button>` : ''}
              </div>
              <p class="font-extrabold text-ink-900 text-base sm:text-lg leading-relaxed">${q.question}</p>
              <div class="space-y-2.5">
                ${order.map((origIdx, dispIdx) => {
                  const opt = q.options[origIdx];
                  let cls = "border-cream-border bg-cream-bg/60 hover:bg-honey-50 hover:border-honey-400 text-ink-900";
                  let bdg = "bg-white border-cream-border text-ink-700";
                  if (isAnswered) {
                    if (origIdx === q.answer) { cls = "border-leaf-500 bg-leaf-50 text-ink-900 font-bold"; bdg = "bg-leaf-500 border-leaf-500 text-white"; }
                    else if (origIdx === prog.selected && !prog.correct) { cls = "border-rose-400 bg-rose-50 text-rose-900 font-semibold"; bdg = "bg-rose-500 border-rose-500 text-white"; }
                    else { cls = "border-cream-border bg-white text-ink-600 opacity-85"; bdg = "bg-cream-bg border-cream-border text-ink-500"; }
                  }
                  return `
                    <button type="button" data-rqid="${q.id}" data-opt="${origIdx}" ${isAnswered ? 'disabled' : ''}
                      class="rq-opt-btn min-h-[52px] w-full text-left p-4 rounded-2xl border-2 transition flex items-start gap-3 ${cls} ${isAnswered ? 'cursor-default' : 'cursor-pointer'}">
                      <span class="w-8 h-8 rounded-full border-2 flex items-center justify-center text-xs sm:text-sm font-extrabold shrink-0 ${bdg}">${letters[dispIdx]}</span>
                      <span class="text-sm sm:text-base leading-snug pt-0.5">${opt}</span>
                    </button>
                  `;
                }).join("")}
              </div>

              ${isAnswered ? `
                <div class="rounded-2xl border border-cream-border overflow-hidden animate-fade-slide">
                  <div class="px-4 py-3 font-extrabold text-sm sm:text-base flex items-center gap-2 ${prog.correct ? 'bg-leaf-50 text-leaf-600' : 'bg-rose-50 text-rose-700'}">
                    <svg class="w-5 h-5" aria-hidden="true"><use href="#i-${prog.correct ? 'check-circle-2' : 'x-circle'}"/></svg>
                    ${prog.correct ? `Chính xác! (${dispCorrectLetter})` : `Chưa chính xác — Đáp án đúng là ${dispCorrectLetter}`}
                  </div>
                  <div class="p-4 bg-white border-t border-cream-border space-y-2.5 text-sm sm:text-base">
                    <p class="text-ink-700 leading-relaxed"><strong class="text-ink-900">Giải thích:</strong> ${q.explanation}</p>
                    <div class="p-3 rounded-xl bg-honey-50 text-ink-900 text-sm"><strong class="text-honey-600">Dẫn chứng:</strong> ${escapeHtml(String(q.theory || "").replace(/^Dẫn chứng\s*:?\s*/i, ""))}</div>
                  </div>
                </div>
              ` : ''}
            </article>
          `;
        }).join("")}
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
  document.getElementById("rTabSummary").addEventListener("click", () => { uiState.readingHelperTab = "summary"; renderReading(); });
  document.getElementById("rTabVocab").addEventListener("click", () => { uiState.readingHelperTab = "vocab"; renderReading(); });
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

