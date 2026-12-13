import { db } from "../core/data-loader.js";
import { appState, uiState, appHooks, touchStreak, saveState, saveStateDebounced } from "../core/store.js";
import { playKeyClick, playCorrectSound, playWrongSound, playStageCompleteSound, playFlipSound, speakEnglish } from "../core/audio.js";
import { escapeHtml, stripHtml, showToast } from "../core/dom.js";

// In-memory session state for interactive practice answers & embedded flashcards
const wbSession = {
  // spreadId -> { [exId]: { answer: number|string, correct: boolean } }
  answers: {},
  // spreadId -> { submitted: boolean, score: number, total: number, pct: number }
  miniTests: {},
  // spreadId -> { idx: number, flipped: boolean }
  fcCards: {},
  // last flip direction for animation ("next" | "prev" | "none")
  lastDir: "none",
  // personal note drawer open
  noteOpen: false
};

function ensureWorkbookProgress() {
  if (!appState.workbookProgress || typeof appState.workbookProgress !== "object") {
    appState.workbookProgress = { completedUnits: {}, spreadDone: {}, miniTestScores: {}, flip3d: true };
  }
  const wp = appState.workbookProgress;
  if (!wp.completedUnits) wp.completedUnits = {};
  if (!wp.spreadDone) wp.spreadDone = {};
  if (!wp.miniTestScores) wp.miniTestScores = {};
  if (wp.flip3d === undefined) wp.flip3d = true;
  return wp;
}

function getSpreadAnswerMap(spreadId) {
  if (!wbSession.answers[spreadId]) wbSession.answers[spreadId] = {};
  return wbSession.answers[spreadId];
}

function getSpreadFcState(spreadId) {
  if (!wbSession.fcCards[spreadId]) wbSession.fcCards[spreadId] = { idx: 0, flipped: false };
  return wbSession.fcCards[spreadId];
}

function normalizeFillAnswer(s) {
  return String(s || "")
    .trim()
    .toLowerCase()
    .replace(/[’`]/g, "'")
    .replace(/\s+/g, " ")
    .replace(/[.?!]+$/, "");
}

function formatRichInline(raw) {
  if (!raw) return "";
  return String(raw)
    .replace(/✓/g, '<span class="text-emerald-700 font-extrabold">✓</span>')
    .replace(/✗/g, '<span class="text-red-600 font-extrabold">✗</span>');
}

function isSpreadMastered(spread) {
  const wp = ensureWorkbookProgress();
  if (wp.spreadDone[spread.spreadId]) return true;
  const exs = spread.rightPage?.exercises || [];
  if (!exs.length) return false;
  if (spread.rightPage?.isMiniTest) {
    const mt = wbSession.miniTests[spread.spreadId];
    return !!(mt && mt.submitted && mt.pct >= (spread.rightPage.passScore || 80));
  }
  const ans = getSpreadAnswerMap(spread.spreadId);
  return exs.every(ex => ans[ex.id] && ans[ex.id].correct);
}

function renderLeftBlock(block) {
  if (!block || !block.type) return "";

  if (block.type === "comparison_table") {
    const headers = block.headers || [];
    const rows = block.rows || [];
    return `
      <div class="space-y-2">
        ${block.title ? `<div class="text-[11px] font-extrabold uppercase tracking-wider text-stone-500">${escapeHtml(block.title)}</div>` : ""}
        <div class="overflow-x-auto border-y border-stone-200">
          <table class="w-full text-left border-collapse text-[12.5px] sm:text-[13.5px] leading-relaxed">
            <thead>
              <tr class="border-b border-stone-200 bg-stone-100/75">
                ${headers.map((h, i) => `
                  <th class="py-2 px-2 sm:px-2.5 font-extrabold text-[10.5px] sm:text-[11.5px] uppercase tracking-wide break-words ${i === 0 ? "text-stone-600 w-[24%]" : i === 1 ? "text-honey-700" : "text-stone-800"}">${escapeHtml(h)}</th>
                `).join("")}
              </tr>
            </thead>
            <tbody class="divide-y divide-stone-200/80">
              ${rows.map(row => `
                <tr>
                  ${row.map((cell, ci) => `
                    <td class="py-2 sm:py-2.5 px-2 sm:px-2.5 align-top wb-prose break-words ${ci === 0 ? "font-bold text-stone-700 text-[11.5px] sm:text-xs bg-stone-50/60" : "text-stone-800"}">${formatRichInline(cell)}</td>
                  `).join("")}
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  if (block.type === "formula_list") {
    const items = block.items || [];
    return `
      <div class="space-y-2">
        ${block.title ? `<div class="text-[11px] font-extrabold uppercase tracking-wider text-stone-500">${escapeHtml(block.title)}</div>` : ""}
        <div class="divide-y divide-stone-200/80 border-y border-stone-200">
          ${items.map(it => `
            <div class="py-2.5 flex flex-col gap-1">
              <div class="flex flex-wrap items-baseline justify-between gap-2">
                <span class="text-xs font-extrabold text-amber-800 uppercase tracking-wide">${escapeHtml(it.label || "")}</span>
                ${it.note ? `<span class="text-xs text-stone-500">${escapeHtml(it.note)}</span>` : ""}
              </div>
              <div class="font-mono text-[13px] font-bold text-stone-900 bg-stone-100/80 border-l-[3px] border-amber-600 px-3 py-1.5 rounded-r-md overflow-x-auto">
                ${escapeHtml(it.formula || "")}
              </div>
            </div>
          `).join("")}
        </div>
      </div>
    `;
  }

  if (block.type === "bullet_rules") {
    const items = block.items || [];
    return `
      <div class="space-y-2">
        ${block.title ? `<div class="text-[11px] font-extrabold uppercase tracking-wider text-stone-500">${escapeHtml(block.title)}</div>` : ""}
        <ul class="space-y-2 text-[14.5px] leading-[1.65] text-stone-800 wb-prose">
          ${items.map(item => `
            <li class="flex items-start gap-2.5">
              <span class="w-1.5 h-1.5 rounded-full bg-amber-600 shrink-0 mt-2.5"></span>
              <span class="flex-1">${formatRichInline(item)}</span>
            </li>
          `).join("")}
        </ul>
      </div>
    `;
  }

  if (block.type === "callout_warning") {
    return `
      <div class="border-l-[3px] border-red-500 bg-red-50/55 pl-3.5 pr-3 py-2.5 rounded-r-lg space-y-1">
        <div class="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-red-700">
          <svg class="w-3.5 h-3.5 shrink-0" aria-hidden="true"><use href="#i-alert-triangle"/></svg>
          <span>${escapeHtml(block.title || "Bẫy thi & Ngoại lệ")}</span>
        </div>
        <div class="text-[13.5px] text-red-950/90 leading-relaxed wb-prose">${formatRichInline(block.content || "")}</div>
      </div>
    `;
  }

  if (block.type === "callout_tip") {
    return `
      <div class="border-l-[3px] border-amber-600 bg-amber-50/60 pl-3.5 pr-3 py-2.5 rounded-r-lg space-y-1">
        <div class="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-amber-800">
          <svg class="w-3.5 h-3.5 shrink-0" aria-hidden="true"><use href="#i-lightbulb"/></svg>
          <span>${escapeHtml(block.title || "Mẹo ghi nhớ")}</span>
        </div>
        <div class="text-[13.5px] text-stone-800 leading-relaxed wb-prose">${formatRichInline(block.content || "")}</div>
      </div>
    `;
  }

  if (block.type === "vocab_groups") {
    const groups = block.groups || [];
    return `
      <div class="space-y-3">
        ${block.title ? `<div class="text-[11px] font-extrabold uppercase tracking-wider text-stone-500">${escapeHtml(block.title)}</div>` : ""}
        ${groups.map(grp => `
          <div class="space-y-1">
            <div class="text-xs font-extrabold text-amber-800 border-b border-stone-200 pb-1">${escapeHtml(grp.label || "")}</div>
            <div class="divide-y divide-stone-200/70">
              ${(grp.items || []).map(it => `
                <div class="py-1.5 flex items-center justify-between gap-2 text-[13.5px]">
                  <div class="flex items-center gap-2 min-w-0">
                    <button type="button" data-wb-speak="${escapeHtml(it.en)}"
                      class="wb-speak-btn w-7 h-7 rounded-full bg-orange-100/90 hover:bg-orange-200 text-orange-700 inline-flex items-center justify-center shrink-0 transition"
                      title="Nghe phát âm ${escapeHtml(it.en)}">
                      <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-volume-2"/></svg>
                    </button>
                    <div class="min-w-0">
                      <span class="font-bold text-stone-900">${escapeHtml(it.en)}</span>
                      <span class="font-mono text-xs text-stone-500 ml-1.5">${escapeHtml(it.ipa || "")}</span>
                    </div>
                  </div>
                  <span class="text-xs font-medium text-stone-600 text-right shrink-0 max-w-[46%]">${escapeHtml(it.vi || "")}</span>
                </div>
              `).join("")}
            </div>
          </div>
        `).join("")}
      </div>
    `;
  }

  return "";
}

function renderLeftPageContent(unitObj, spread) {
  const lp = spread.leftPage || {};
  const leftPageNum = (spread.spreadIndex - 1) * 2 + 1;

  return `
    <div class="flex flex-col h-full">
      <!-- Fixed Running Header -->
      <div class="px-5 xl:px-7 pt-5 pb-3 border-b border-stone-200 flex items-center justify-between gap-2 shrink-0">
        <span class="text-[11px] font-extrabold uppercase tracking-widest text-amber-700">${escapeHtml(lp.kicker || `${unitObj.code} • LÝ THUYẾT`)}</span>
        <span class="text-[11px] font-semibold text-stone-400 truncate">${escapeHtml(unitObj.title)}</span>
      </div>

      <!-- Scrollable Paper Body -->
      <div class="flex-1 overflow-y-auto custom-scroll px-5 xl:px-7 py-5 space-y-5">
        <div class="space-y-2">
          <h2 class="wb-serif text-xl sm:text-[23px] font-bold text-stone-900 leading-snug tracking-tight">
            ${escapeHtml(lp.heading || spread.topic)}
          </h2>
          ${lp.intro ? `<p class="text-[15px] text-stone-600 leading-[1.65] wb-prose">${formatRichInline(lp.intro)}</p>` : ""}
        </div>

        <div class="space-y-5">
          ${(lp.blocks || []).map(renderLeftBlock).join("")}
        </div>
      </div>

      <!-- Fixed Running Footer (Clean wrap — never awkwardly cut mid-word with ellipsis) -->
      <div class="px-5 xl:px-7 py-2.5 border-t border-stone-200/80 flex items-start justify-between gap-3 text-[10.5px] leading-snug font-semibold text-stone-500 shrink-0">
        <span class="min-w-0 break-words">${escapeHtml((unitObj.sources || [`Connectivity 2 • ${unitObj.code}`]).join(" · "))}</span>
        <span class="font-mono text-stone-600 shrink-0 whitespace-nowrap">Trang ${leftPageNum}</span>
      </div>
    </div>
  `;
}

function renderEmbeddedFlashcards(spread) {
  const cards = spread.rightPage?.flashcards || [];
  if (!cards.length) return "";
  const st = getSpreadFcState(spread.spreadId);
  if (st.idx >= cards.length) st.idx = 0;
  const c = cards[st.idx];

  return `
    <div class="space-y-2.5 pb-4 border-b border-stone-200">
      <div class="flex items-center justify-between gap-2">
        <span class="text-[11px] font-extrabold uppercase tracking-wider text-stone-500">Lật thẻ nhanh (${st.idx + 1}/${cards.length})</span>
        <div class="flex items-center gap-1.5">
          <button type="button" data-wb-fc-nav="-1" data-spread="${spread.spreadId}" class="wb-fc-nav w-7 h-7 rounded-full border border-stone-300 hover:bg-stone-100 text-stone-700 font-bold text-xs inline-flex items-center justify-center">‹</button>
          <button type="button" data-wb-fc-nav="1" data-spread="${spread.spreadId}" class="wb-fc-nav w-7 h-7 rounded-full border border-stone-300 hover:bg-stone-100 text-stone-700 font-bold text-xs inline-flex items-center justify-center">›</button>
        </div>
      </div>

      <div id="wbMiniFcCard" data-spread="${spread.spreadId}" role="button" tabindex="0"
        class="cursor-pointer rounded-xl border border-stone-300/90 bg-white/95 hover:border-amber-400 px-5 py-4 transition shadow-xs space-y-2">
        <div class="flex items-start justify-between gap-2">
          <div>
            ${c.cat ? `<span class="text-[10px] font-extrabold uppercase tracking-wider text-amber-700">${escapeHtml(c.cat)}</span>` : ""}
            <div class="text-xl font-extrabold text-stone-900 leading-tight mt-0.5">${escapeHtml(c.en)}</div>
            <div class="font-mono text-xs text-stone-500 mt-0.5">${escapeHtml(c.ipa || "")}</div>
          </div>
          <button type="button" data-wb-speak="${escapeHtml(c.en)}"
            class="wb-speak-btn w-9 h-9 rounded-full bg-orange-100 hover:bg-orange-200 text-orange-700 inline-flex items-center justify-center shrink-0 transition"
            title="Nghe phát âm">
            <svg class="w-4 h-4" aria-hidden="true"><use href="#i-volume-2"/></svg>
          </button>
        </div>
        ${st.flipped ? `
          <div class="pt-2.5 border-t border-dashed border-stone-200 space-y-1 animate-fade-slide">
            <div class="text-sm font-bold text-emerald-700">${escapeHtml(c.vi)}</div>
            ${c.ex ? `<div class="text-xs text-stone-600 italic">"${escapeHtml(c.ex)}"</div>` : ""}
          </div>
        ` : `
          <div class="pt-2 text-xs font-semibold text-amber-700/90">Bấm vào thẻ để lật xem nghĩa &amp; câu ví dụ →</div>
        `}
      </div>
    </div>
  `;
}

function renderRightPageContent(unitObj, spread) {
  const rp = spread.rightPage || {};
  const rightPageNum = spread.spreadIndex * 2;
  const examples = rp.audioExamples || [];
  const exercises = rp.exercises || [];
  const isMiniTest = !!rp.isMiniTest;
  const passScore = rp.passScore || 80;
  const ansMap = getSpreadAnswerMap(spread.spreadId);
  const mtState = wbSession.miniTests[spread.spreadId] || null;
  const wp = ensureWorkbookProgress();
  const unitCompleted = !!wp.completedUnits[unitObj.unitId];
  const spreadMastered = isSpreadMastered(spread);
  const answeredCount = exercises.filter(ex => ansMap[ex.id] !== undefined).length;
  const correctCount = exercises.filter(ex => ansMap[ex.id]?.correct).length;

  return `
    <div class="flex flex-col h-full">
      <!-- Fixed Running Header -->
      <div class="px-5 xl:px-7 pt-5 pb-3 border-b border-stone-200 flex items-center justify-between gap-2 shrink-0">
        <span class="text-[11px] font-extrabold uppercase tracking-widest text-stone-500">
          ${escapeHtml(rp.kicker || (isMiniTest ? "KIỂM TRA CUỐI CHƯƠNG" : "VÍ DỤ & THỰC HÀNH NHANH"))}
        </span>
        <div class="flex items-center gap-2">
          ${spreadMastered && !isMiniTest ? `
            <span class="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-300 text-emerald-700 text-[11px] font-extrabold">
              Đã nắm vững ✓
            </span>
          ` : ""}
          ${answeredCount > 0 ? `
            <button type="button" data-wb-reset="${spread.spreadId}" class="wb-reset-ex text-[11px] font-bold text-stone-500 hover:text-amber-700 inline-flex items-center gap-1 transition">
              <svg class="w-3 h-3" aria-hidden="true"><use href="#i-rotate-ccw"/></svg> Làm lại bài tập
            </button>
          ` : ""}
        </div>
      </div>

      <!-- Scrollable Paper Body -->
      <div class="flex-1 overflow-y-auto custom-scroll px-5 xl:px-7 py-5 space-y-5">
        <!-- AUDIO EXAMPLES (Clean hairline-separated list, no nested boxes) -->
        ${examples.length ? `
          <section class="space-y-2 pb-4 border-b border-stone-200">
            <div class="text-[11px] font-extrabold uppercase tracking-wider text-amber-800">Ví dụ minh họa (bấm loa nghe giọng chuẩn)</div>
            <div class="divide-y divide-stone-200/75">
              ${examples.map(ex => {
                const plainEn = stripHtml(ex.en);
                return `
                  <div class="py-2.5 first:pt-1 last:pb-0 flex items-start gap-3">
                    <button type="button" data-wb-speak="${escapeHtml(plainEn)}"
                      class="wb-speak-btn w-8 h-8 rounded-full bg-orange-100 hover:bg-orange-200 text-orange-700 inline-flex items-center justify-center shrink-0 mt-0.5 transition"
                      title="Nghe câu ví dụ">
                      <svg class="w-4 h-4" aria-hidden="true"><use href="#i-volume-2"/></svg>
                    </button>
                    <div class="min-w-0 flex-1">
                      <div class="text-[15px] text-stone-900 leading-snug wb-prose">${ex.en}</div>
                      <div class="text-xs text-stone-500 mt-0.5 leading-relaxed">${escapeHtml(ex.vi || "")}${ex.note ? ` <span class="text-amber-700 font-semibold">• ${escapeHtml(ex.note)}</span>` : ""}</div>
                    </div>
                  </div>
                `;
              }).join("")}
            </div>
          </section>
        ` : ""}

        <!-- EMBEDDED QUICK-FLIP FLASHCARDS (Spread 4) -->
        ${renderEmbeddedFlashcards(spread)}

        <!-- MINI-TEST HEADER & COMPLETION STAMP (Spread 5) -->
        ${isMiniTest ? `
          <div class="flex items-start justify-between gap-3 pb-3 border-b border-stone-200">
            <div>
              <h3 class="wb-serif text-lg font-bold text-stone-900">Mini-Test cuối ${escapeHtml(unitObj.code)}</h3>
              <p class="text-xs text-stone-500 mt-0.5">${exercises.length} câu hỏi không gợi ý • Đạt từ <strong>${passScore}%</strong> để đóng dấu hoàn thành chương.</p>
            </div>
            ${unitCompleted ? `
              <div class="wb-stamp px-3 py-1.5 rounded-lg text-[11px] font-extrabold uppercase tracking-wider shrink-0 select-none">
                ĐÃ HOÀN THÀNH UNIT ✓
              </div>
            ` : ""}
          </div>
          ${mtState && mtState.submitted ? `
            <div class="p-3.5 rounded-xl border ${mtState.pct >= passScore ? "bg-emerald-50/80 border-emerald-300 text-emerald-900" : "bg-amber-50/80 border-amber-300 text-amber-900"} flex flex-wrap items-center justify-between gap-2">
              <div class="text-sm font-extrabold">
                Kết quả: ${mtState.score}/${mtState.total} câu đúng (${mtState.pct}%) — ${mtState.pct >= passScore ? "Xuất sắc! Đã đóng dấu hoàn thành chương." : `Cần đạt ≥ ${passScore}% để qua chương, hãy xem lời giải rồi làm lại nhé!`}
              </div>
              <button type="button" data-wb-reset="${spread.spreadId}" class="wb-reset-ex px-3 py-1 rounded-lg bg-white border border-stone-300 text-xs font-bold text-stone-700 hover:bg-stone-50">Làm lại Mini-Test</button>
            </div>
          ` : ""}
        ` : ""}

        <!-- MICRO-PRACTICE EXERCISES -->
        ${exercises.length ? `
          <section class="space-y-4">
            ${!isMiniTest ? `
              <div class="flex items-center justify-between gap-2">
                <span class="text-[11px] font-extrabold uppercase tracking-wider text-stone-500">Thực hành nhanh (${correctCount}/${exercises.length} đúng)</span>
              </div>
            ` : ""}

            <div class="divide-y divide-stone-200/85">
              ${exercises.map((ex, idx) => {
                const st = ansMap[ex.id] || null;
                const revealFeedback = isMiniTest ? !!(mtState && mtState.submitted) : !!st;
                const isFill = ex.type === "fill";
                return `
                  <div class="py-3.5 first:pt-0 last:pb-0 space-y-2.5" data-wb-ex="${ex.id}">
                    <div class="flex items-start gap-2">
                      <span class="text-xs font-extrabold text-amber-700 shrink-0 mt-0.5">${idx + 1}.</span>
                      <div class="flex-1 min-w-0 space-y-1.5">
                        ${ex.audioText ? `
                          <div class="flex items-center gap-2">
                            <button type="button" data-wb-speak="${escapeHtml(ex.audioText)}"
                              class="wb-speak-btn px-3 py-1 rounded-full bg-orange-100 hover:bg-orange-200 text-orange-800 text-xs font-bold inline-flex items-center gap-1.5 transition">
                              <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-volume-2"/></svg> Nghe câu hỏi
                            </button>
                          </div>
                        ` : ""}
                        <div class="text-[14.5px] font-semibold text-stone-900 leading-snug wb-prose">${formatRichInline(ex.question)}</div>
                      </div>
                    </div>

                    ${isFill ? `
                      <div class="pl-5 flex flex-wrap items-center gap-2">
                        <input type="text" data-wb-fill-input="${ex.id}" data-spread="${spread.spreadId}"
                          value="${escapeHtml(st?.rawInput || "")}"
                          ${revealFeedback && st?.correct ? "disabled" : ""}
                          placeholder="${ex.hint ? `Gợi ý: ${escapeHtml(ex.hint)}` : "Nhập đáp án rồi bấm Enter..."}"
                          class="wb-fill-input flex-1 min-w-[170px] px-3 py-1.5 rounded-lg bg-white border ${
                            revealFeedback
                              ? (st?.correct ? "border-emerald-400 bg-emerald-50/40 text-emerald-900" : "border-red-400 bg-red-50/40 text-red-900")
                              : "border-stone-300 focus:border-amber-600"
                          } text-sm font-semibold focus:outline-none" />
                        <button type="button" data-wb-fill-check="${ex.id}" data-spread="${spread.spreadId}"
                          class="wb-fill-check px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition">
                          Kiểm tra
                        </button>
                      </div>
                    ` : `
                      <div class="pl-5 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        ${(ex.options || []).map((opt, oi) => {
                          const letter = ["A", "B", "C", "D"][oi] || String(oi + 1);
                          const isSelected = st && st.answer === oi;
                          const isCorrectOpt = oi === ex.answer;
                          let cls = "bg-white hover:bg-amber-50/60 border-stone-200 hover:border-amber-400 text-stone-800";
                          if (revealFeedback) {
                            if (isCorrectOpt) cls = "bg-emerald-50 border-emerald-500 text-emerald-900 font-bold";
                            else if (isSelected && !isCorrectOpt) cls = "bg-red-50 border-red-400 text-red-900";
                            else cls = "bg-stone-50/60 border-stone-200 text-stone-400";
                          } else if (isSelected) {
                            cls = "bg-amber-50 border-amber-600 text-amber-950 font-bold ring-1 ring-amber-500/30";
                          }
                          return `
                            <button type="button" data-wb-opt="${oi}" data-wb-exid="${ex.id}" data-spread="${spread.spreadId}"
                              class="wb-mcq-btn text-left px-3 py-2 rounded-lg border text-[13.5px] transition flex items-start gap-2 ${cls}">
                              <span class="font-mono text-xs font-extrabold shrink-0 mt-0.5 ${revealFeedback && isCorrectOpt ? "text-emerald-700" : "text-stone-400"}">${letter}.</span>
                              <span class="leading-snug">${escapeHtml(opt)}</span>
                            </button>
                          `;
                        }).join("")}
                      </div>
                    `}

                    ${revealFeedback ? `
                      <div class="ml-5 text-xs leading-relaxed px-3 py-2 rounded-lg border-l-[3px] ${
                        st?.correct ? "border-emerald-500 bg-emerald-50/60 text-emerald-900" : "border-red-500 bg-red-50/60 text-red-900"
                      }">
                        <strong>${st?.correct ? "✓ Chính xác!" : isFill ? `✗ Chưa đúng — Đáp án: ${(ex.accepted || []).join(" / ")}` : "✗ Chưa đúng!"}</strong>
                        ${ex.explanation ? `<span class="ml-1">${escapeHtml(ex.explanation)}</span>` : ""}
                      </div>
                    ` : ""}
                  </div>
                `;
              }).join("")}
            </div>

            ${isMiniTest && !(mtState && mtState.submitted) ? `
              <div class="pt-2 flex items-center justify-between gap-3">
                <span class="text-xs font-semibold text-stone-500">Đã chọn ${answeredCount}/${exercises.length} câu</span>
                <button type="button" id="wbSubmitMiniTestBtn" data-spread="${spread.spreadId}"
                  class="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold transition shadow-xs">
                  Chấm điểm Mini-Test →
                </button>
              </div>
            ` : ""}
          </section>
        ` : ""}
      </div>

      <!-- Fixed Running Footer -->
      <div class="px-5 xl:px-7 py-2.5 border-t border-stone-200/80 flex items-center justify-between gap-3 text-[11px] font-semibold text-stone-500 shrink-0">
        <span class="min-w-0 break-words">${escapeHtml(spread.topic)}</span>
        <span class="font-mono text-stone-600 shrink-0 whitespace-nowrap">Trang ${rightPageNum}</span>
      </div>
    </div>
  `;
}

export function flipWorkbookPage(delta) {
  const units = db.WORKBOOK_UNITS || [];
  if (!units.length) return;
  const unitObj = units.find(u => u.unitId === uiState.activeTheoryUnit) || units[0];
  const spreads = unitObj.spreads || [];
  const isMobile = typeof window !== "undefined" && window.innerWidth < 1024;
  const mode = uiState.theoryViewMode || "book";
  if (mode !== "book") return;

  // On mobile single-page mode, flip left <-> right before advancing spread
  if (isMobile) {
    if (delta > 0 && uiState.theoryMobileSide === "left") {
      uiState.theoryMobileSide = "right";
      wbSession.lastDir = "next";
      playFlipSound();
      renderWorkbookView();
      return;
    }
    if (delta < 0 && uiState.theoryMobileSide === "right") {
      uiState.theoryMobileSide = "left";
      wbSession.lastDir = "prev";
      playFlipSound();
      renderWorkbookView();
      return;
    }
  }

  const curIdx = Math.max(0, Math.min(spreads.length - 1, uiState.theorySpreadIdx || 0));
  const nextIdx = curIdx + delta;
  if (nextIdx >= 0 && nextIdx < spreads.length) {
    uiState.theorySpreadIdx = nextIdx;
    uiState.theoryMobileSide = delta > 0 ? "left" : "right";
    wbSession.lastDir = delta > 0 ? "next" : "prev";
    playFlipSound();
    renderWorkbookView();
  } else if (delta > 0 && unitObj.unitId < units.length) {
    uiState.activeTheoryUnit = unitObj.unitId + 1;
    uiState.theorySpreadIdx = 0;
    uiState.theoryMobileSide = "left";
    wbSession.lastDir = "next";
    playFlipSound();
    renderWorkbookView();
  } else if (delta < 0 && unitObj.unitId > 1) {
    uiState.activeTheoryUnit = unitObj.unitId - 1;
    const prevUnit = units.find(u => u.unitId === uiState.activeTheoryUnit);
    uiState.theorySpreadIdx = Math.max(0, (prevUnit?.spreads?.length || 1) - 1);
    uiState.theoryMobileSide = "right";
    wbSession.lastDir = "prev";
    playFlipSound();
    renderWorkbookView();
  }
}

export function handleWorkbookEnter() {
  const active = document.activeElement;
  if (active && active.classList.contains("wb-fill-input")) {
    const exId = active.dataset.wbFillInput;
    const btn = document.querySelector(`.wb-fill-check[data-wb-fill-check="${exId}"]`);
    if (btn) { btn.click(); return true; }
  }
  const submitBtn = document.getElementById("wbSubmitMiniTestBtn");
  if (submitBtn) { submitBtn.click(); return true; }
  return false;
}

export function renderWorkbookView(cheatsheetHtmlBuilder = null) {
  const el = document.getElementById("view-theory");
  if (!el) return;

  const units = db.WORKBOOK_UNITS || [];
  if (!units.length) {
    el.innerHTML = `<div class="p-8 text-center text-stone-500 font-semibold">Đang tải giáo trình tương tác Connectivity 2...</div>`;
    return;
  }

  // Normalize legacy view modes ("unit", "guided") into "book"
  let mode = uiState.theoryViewMode || "book";
  if (mode !== "book" && mode !== "scroll" && mode !== "cheatsheet") {
    mode = "book";
    uiState.theoryViewMode = "book";
  }

  // Keep Workspace Breadcrumb & Olive Sidebar Sub-Menu 100% synced with active mode!
  appHooks.syncSidebarSubNav?.();

  const unitObj = units.find(u => u.unitId === uiState.activeTheoryUnit) || units[0];
  uiState.activeTheoryUnit = unitObj.unitId;
  const spreads = unitObj.spreads || [];
  const spreadIdx = Math.max(0, Math.min(spreads.length - 1, uiState.theorySpreadIdx || 0));
  uiState.theorySpreadIdx = spreadIdx;
  const spread = spreads[spreadIdx];
  const wp = ensureWorkbookProgress();
  const completedUnitCount = units.filter(u => !!wp.completedUnits[u.unitId]).length;

  const animCls = wbSession.lastDir === "none"
    ? ""
    : wp.flip3d
      ? (wbSession.lastDir === "next" ? "wb-anim-flip-next" : "wb-anim-flip-prev")
      : "wb-anim-slide";
  wbSession.lastDir = "none";

  const mobSide = uiState.theoryMobileSide || "left";
  const pageRangeText = `Trang ${spreadIdx * 2 + 1}–${spreadIdx * 2 + 2} / ${spreads.length * 2}`;
  const noteVal = (appState.theoryNotes && appState.theoryNotes[unitObj.unitId]) || "";

  el.innerHTML = `
    <div class="wb-desk -mx-3 sm:-mx-5 lg:-mx-7 px-3 sm:px-5 lg:px-7 py-3 sm:py-4 rounded-2xl space-y-3.5">
      <!-- TOP WORKBOOK TOOLBAR -->
      <div class="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2 no-print">
        <div class="flex flex-wrap items-center gap-2">
          <div class="inline-flex flex-wrap items-center p-1 rounded-xl bg-white border border-cream-border shadow-xs">
            <button type="button" data-wb-mode="book" class="wb-mode-btn min-h-[34px] px-3 py-1 rounded-lg text-xs font-extrabold transition ${
              mode === "book" ? "bg-honey-500 text-white shadow-xs" : "text-ink-600 hover:bg-cream-bg"
            }">Sách 2 trang</button>
            <button type="button" data-wb-mode="scroll" class="wb-mode-btn min-h-[34px] px-3 py-1 rounded-lg text-xs font-extrabold transition ${
              mode === "scroll" ? "bg-honey-500 text-white shadow-xs" : "text-ink-600 hover:bg-cream-bg"
            }">Đọc dọc</button>
            <button type="button" id="wbOpenMindMapBtn" class="min-h-[34px] px-3 py-1 rounded-lg text-xs font-extrabold text-ink-600 hover:bg-cream-bg transition">Sơ đồ tư duy</button>
            <button type="button" data-wb-mode="cheatsheet" class="wb-mode-btn min-h-[34px] px-3 py-1 rounded-lg text-xs font-extrabold transition ${
              mode === "cheatsheet" ? "bg-honey-500 text-white shadow-xs" : "text-ink-600 hover:bg-cream-bg"
            }">12 Bẫy thi</button>
          </div>

          ${mode === "book" ? `
            <button type="button" id="wbToggleFlip3dBtn"
              class="hidden lg:inline-flex min-h-[34px] px-3 py-1 rounded-xl bg-white hover:bg-cream-bg border border-cream-border text-xs font-bold text-ink-700 items-center gap-1.5 transition">
              <span class="w-2 h-2 rounded-full ${wp.flip3d ? "bg-honey-500" : "bg-stone-300"}"></span>
              <span>Lật 3D: ${wp.flip3d ? "Bật" : "Tắt"}</span>
            </button>
          ` : ""}
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <span class="px-3 py-1.5 rounded-xl bg-white border border-cream-border text-xs font-extrabold text-ink-700 tabular-nums">
            Đã xong <strong class="text-leaf-600">${completedUnitCount}/${units.length}</strong> Unit
          </span>
          <button type="button" id="wbToggleNoteBtn"
            class="min-h-[34px] px-3 py-1 rounded-xl bg-white hover:bg-honey-50 border border-cream-border text-xs font-bold text-ink-700 inline-flex items-center gap-1.5 transition">
            <svg class="w-3.5 h-3.5 text-honey-600" aria-hidden="true"><use href="#i-sticky-note"/></svg>
            <span>Ghi chú U${unitObj.unitId}${noteVal.trim() ? " •" : ""}</span>
          </button>
          <button type="button" data-go-quiz-unit="${unitObj.unitId}" class="wb-go-quiz min-h-[34px] px-3 py-1 rounded-xl bg-honey-50 hover:bg-honey-500 text-honey-700 hover:text-white border border-honey-200 text-xs font-extrabold transition">
            Làm Quiz U${unitObj.unitId} →
          </button>
        </div>
      </div>

      <!-- COMPACT PERSONAL TAKE-NOTE DRAWER (Per-Unit localStorage Persistence) -->
      ${wbSession.noteOpen ? `
        <div class="max-w-6xl mx-auto bg-[#FDFBF7] rounded-xl border border-amber-300 p-4 shadow-xs space-y-2 no-print animate-fade-slide">
          <div class="flex items-center justify-between">
            <span class="text-xs font-extrabold text-amber-800">Ghi chú cá nhân — ${escapeHtml(unitObj.code)}: ${escapeHtml(unitObj.title)}</span>
            <span class="text-[11px] font-semibold text-emerald-700">● Tự lưu cục bộ</span>
          </div>
          <textarea id="wbUnitNoteTextarea" rows="3" placeholder="Ghi lại công thức hay nhầm hoặc câu ví dụ của riêng bạn..."
            class="w-full rounded-lg bg-white border border-stone-200 focus:border-amber-500 focus:outline-none p-2.5 text-sm text-stone-800">${escapeHtml(noteVal)}</textarea>
        </div>
      ` : ""}

      <!-- MOBILE / TABLET UNIT PICKER STRIP (Desktop uses right-edge Book Index Tabs!) -->
      ${mode !== "cheatsheet" ? `
        <div class="lg:hidden max-w-6xl mx-auto flex items-center gap-1.5 overflow-x-auto custom-scroll pb-1 no-print">
          ${units.map(u => {
            const act = u.unitId === unitObj.unitId;
            const done = !!wp.completedUnits[u.unitId];
            return `
              <button type="button" data-wb-unit="${u.unitId}"
                class="wb-unit-tab shrink-0 min-h-[34px] px-3 py-1 rounded-lg text-xs font-extrabold border transition inline-flex items-center gap-1 ${
                  act ? "bg-honey-500 text-white border-honey-500" : "bg-white text-ink-700 border-cream-border"
                }">
                <span>U${u.unitId}</span>
                ${done ? `<span class="text-[10px]">✓</span>` : ""}
              </button>
            `;
          }).join("")}
        </div>
      ` : ""}

      ${mode === "cheatsheet" && cheatsheetHtmlBuilder ? `
        <div class="max-w-6xl mx-auto">${cheatsheetHtmlBuilder()}</div>
      ` : mode === "scroll" ? `
        <!-- VERTICAL SCROLL READING MODE (All 5 Spreads of Active Unit Stacked Cleanly) -->
        <div class="max-w-4xl mx-auto space-y-6">
          <div class="bg-[#FDFBF7] rounded-2xl border border-stone-200 p-5 sm:p-6 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div>
              <div class="text-xs font-extrabold uppercase tracking-widest text-amber-700">${escapeHtml(unitObj.code)} • CHẾ ĐỘ ĐỌC DỌC</div>
              <h1 class="wb-serif text-2xl font-bold text-stone-900 mt-0.5">${escapeHtml(unitObj.title)} — ${escapeHtml(unitObj.viTitle || "")}</h1>
            </div>
            <div class="flex flex-wrap gap-1.5">
              ${units.map(u => `
                <button type="button" data-wb-unit="${u.unitId}" class="wb-unit-tab px-2.5 py-1 rounded-lg text-xs font-bold border ${
                  u.unitId === unitObj.unitId ? "bg-honey-500 text-white border-honey-500" : "bg-white text-ink-600 border-cream-border"
                }">U${u.unitId}</button>
              `).join("")}
            </div>
          </div>

          ${spreads.map(sp => `
            <article class="bg-[#FDFBF7] rounded-2xl border border-stone-200 shadow-sm overflow-hidden">
              <div class="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-stone-200">
                <div class="min-w-0">${renderLeftPageContent(unitObj, sp)}</div>
                <div class="min-w-0">${renderRightPageContent(unitObj, sp)}</div>
              </div>
            </article>
          `).join("")}
        </div>
      ` : `
        <!-- INTERACTIVE 2-PAGE SPREAD BOOK (Desktop >= 1024px) + SINGLE-PAGE MODE (Mobile < 1024px) -->
        <div class="max-w-6xl mx-auto space-y-3">
          <!-- Mobile Single-Page Switcher (Trang Lý thuyết <-> Trang Thực hành) -->
          <div class="lg:hidden bg-white p-1 rounded-xl border border-cream-border flex items-center gap-1 shadow-xs no-print">
            <button type="button" data-wb-side="left" class="wb-mob-side-btn flex-1 min-h-[36px] py-1.5 px-3 rounded-lg text-xs font-extrabold transition ${
              mobSide === "left" ? "bg-honey-500 text-white shadow-xs" : "text-ink-600"
            }">Trang ${spreadIdx * 2 + 1}: Lý thuyết</button>
            <button type="button" data-wb-side="right" class="wb-mob-side-btn flex-1 min-h-[36px] py-1.5 px-3 rounded-lg text-xs font-extrabold transition ${
              mobSide === "right" ? "bg-honey-500 text-white shadow-xs" : "text-ink-600"
            }">Trang ${spreadIdx * 2 + 2}: Ví dụ &amp; Bài tập</button>
          </div>

          <!-- BOOK CONTAINER + RIGHT-EDGE PROTRUDING INDEX TABS (min-w-0 prevents 1280px overlap!) -->
          <div class="relative w-full min-w-0 flex items-stretch gap-0">
            <!-- Open Book Shell -->
            <div id="wbBookStage" class="wb-book-shell relative flex-1 min-w-0 rounded-2xl overflow-hidden lg:h-[calc(100vh-232px)] lg:min-h-[470px] lg:max-h-[630px] min-h-[480px]">
              <!-- Center Book Spine Shadow (Desktop 2-Page Spread) -->
              <div class="hidden lg:block wb-spine-shadow absolute inset-y-0 left-1/2 -translate-x-1/2 w-10 z-20"></div>

              <!-- 2-Page Grid -->
              <div class="grid grid-cols-1 lg:grid-cols-2 h-full min-w-0 ${animCls}">
                <!-- LEFT PAGE -->
                <div class="wb-page-left h-full min-w-0 overflow-hidden ${mobSide === "left" ? "block" : "hidden lg:block"} lg:border-r lg:border-stone-300/60">
                  ${renderLeftPageContent(unitObj, spread)}
                </div>
                <!-- RIGHT PAGE -->
                <div class="wb-page-right h-full min-w-0 overflow-hidden ${mobSide === "right" ? "block" : "hidden lg:block"}">
                  ${renderRightPageContent(unitObj, spread)}
                </div>
              </div>
            </div>

            <!-- PROTRUDING BOOK INDEX TABS (Unit 1..10 along Right Edge on Desktop — z-20 & flush outside shell) -->
            <div class="hidden lg:flex flex-col justify-center gap-1 py-4 pl-0.5 z-20 shrink-0 no-print" aria-label="Mục lục chương Unit 1–10">
              ${units.map(u => {
                const active = u.unitId === unitObj.unitId;
                const done = !!wp.completedUnits[u.unitId];
                return `
                  <button type="button" data-wb-unit="${u.unitId}"
                    title="${escapeHtml(u.code)}: ${escapeHtml(u.title)}${done ? " (Đã hoàn thành)" : ""}"
                    class="wb-unit-tab min-w-[44px] pl-2.5 pr-2.5 py-1.5 rounded-r-xl border text-[11px] font-extrabold transition-all flex items-center justify-center gap-1 whitespace-nowrap ${
                      active
                        ? "bg-honey-500 text-white border-honey-600 shadow-sm"
                        : done
                          ? "bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-stone-300"
                          : "bg-[#F7F3EA] hover:bg-white text-stone-700 border-stone-300"
                    }">
                    <span>U${u.unitId}</span>
                    ${done ? `<span class="w-1.5 h-1.5 rounded-full ${active ? "bg-white" : "bg-emerald-500"}"></span>` : ""}
                  </button>
                `;
              }).join("")}
            </div>
          </div>

          <!-- BOOK FOOTER NAVIGATION BAR -->
          <div class="bg-white/95 rounded-2xl border border-stone-200 px-3 sm:px-4 py-2.5 shadow-xs flex flex-wrap items-center justify-between gap-2 no-print">
            <button type="button" id="wbPrevPageBtn"
              ${unitObj.unitId === 1 && spreadIdx === 0 && mobSide === "left" ? "disabled" : ""}
              class="px-3.5 py-2 rounded-xl border border-stone-200 bg-stone-50 hover:bg-amber-50 hover:border-amber-300 disabled:opacity-35 text-xs font-extrabold text-stone-700 inline-flex items-center gap-1.5 transition">
              <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-chevron-left"/></svg>
              <span>Trang trước</span>
            </button>

            <div class="flex flex-col items-center gap-1.5">
              <div class="text-xs font-extrabold text-stone-800 text-center">
                <span>${pageRangeText}</span>
                <span class="text-stone-400 mx-1.5">•</span>
                <span class="text-amber-800">${escapeHtml(unitObj.code)}: ${escapeHtml(unitObj.title)}</span>
              </div>
              <!-- Pagination Dots for 5 Spreads -->
              <div class="flex items-center gap-2">
                ${spreads.map((sp, i) => {
                  const isCur = i === spreadIdx;
                  const mastered = isSpreadMastered(sp);
                  return `
                    <button type="button" data-wb-dot="${i}" title="Trang ${i * 2 + 1}–${i * 2 + 2}: ${escapeHtml(sp.topic)}"
                      class="wb-dot-btn h-2.5 rounded-full transition-all ${
                        isCur
                          ? "w-7 bg-honey-500"
                          : mastered
                            ? "w-2.5 bg-emerald-500 hover:bg-emerald-600"
                            : "w-2.5 bg-stone-300 hover:bg-honey-400"
                      }"></button>
                  `;
                }).join("")}
              </div>
            </div>

            <button type="button" id="wbNextPageBtn"
              ${unitObj.unitId === units.length && spreadIdx === spreads.length - 1 && mobSide === "right" ? "disabled" : ""}
              class="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-honey-500 hover:bg-honey-600 disabled:opacity-35 text-xs font-extrabold text-white inline-flex items-center gap-1.5 transition shadow-xs">
              <span>Trang sau</span>
              <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-chevron-right"/></svg>
            </button>
          </div>
        </div>
      `}
    </div>
  `;

  // Bind Mode Switchers
  el.querySelectorAll(".wb-mode-btn").forEach(btn => btn.addEventListener("click", () => {
    playKeyClick();
    uiState.theoryViewMode = btn.dataset.wbMode;
    renderWorkbookView(cheatsheetHtmlBuilder);
  }));
  document.getElementById("wbOpenMindMapBtn")?.addEventListener("click", () => {
    playKeyClick();
    appHooks.switchTab("mindmap");
  });

  document.getElementById("wbToggleFlip3dBtn")?.addEventListener("click", () => {
    const prog = ensureWorkbookProgress();
    prog.flip3d = !prog.flip3d;
    saveState();
    playKeyClick();
    renderWorkbookView(cheatsheetHtmlBuilder);
  });

  document.getElementById("wbToggleNoteBtn")?.addEventListener("click", () => {
    wbSession.noteOpen = !wbSession.noteOpen;
    playKeyClick();
    renderWorkbookView(cheatsheetHtmlBuilder);
  });

  document.getElementById("wbUnitNoteTextarea")?.addEventListener("input", e => {
    if (!appState.theoryNotes) appState.theoryNotes = {};
    appState.theoryNotes[unitObj.unitId] = e.target.value;
    saveStateDebounced(220);
  });

  el.querySelectorAll(".wb-go-quiz").forEach(btn => btn.addEventListener("click", () => {
    uiState.quizFilter = { unit: String(btn.dataset.goQuizUnit), type: "all", set: "all" };
    uiState.quizCurrentIdx = 0;
    uiState.quizListPage = 0;
    appHooks.switchTab("quiz");
  }));

  // Unit Index Tabs
  el.querySelectorAll(".wb-unit-tab").forEach(btn => btn.addEventListener("click", () => {
    const nextU = Number(btn.dataset.wbUnit);
    if (nextU !== uiState.activeTheoryUnit) {
      wbSession.lastDir = nextU > uiState.activeTheoryUnit ? "next" : "prev";
      uiState.activeTheoryUnit = nextU;
      uiState.theorySpreadIdx = 0;
      uiState.theoryMobileSide = "left";
      playFlipSound();
      renderWorkbookView(cheatsheetHtmlBuilder);
    }
  }));

  // Mobile Left/Right Page Switcher
  el.querySelectorAll(".wb-mob-side-btn").forEach(btn => btn.addEventListener("click", () => {
    const nextSide = btn.dataset.wbSide;
    if (nextSide !== uiState.theoryMobileSide) {
      wbSession.lastDir = nextSide === "right" ? "next" : "prev";
      uiState.theoryMobileSide = nextSide;
      playFlipSound();
      renderWorkbookView(cheatsheetHtmlBuilder);
    }
  }));

  // Pagination Dots & Prev/Next Arrows
  el.querySelectorAll(".wb-dot-btn").forEach(btn => btn.addEventListener("click", () => {
    const nextIdx = Number(btn.dataset.wbDot);
    if (nextIdx !== uiState.theorySpreadIdx) {
      wbSession.lastDir = nextIdx > uiState.theorySpreadIdx ? "next" : "prev";
      uiState.theorySpreadIdx = nextIdx;
      uiState.theoryMobileSide = "left";
      playFlipSound();
      renderWorkbookView(cheatsheetHtmlBuilder);
    }
  }));
  document.getElementById("wbPrevPageBtn")?.addEventListener("click", () => flipWorkbookPage(-1));
  document.getElementById("wbNextPageBtn")?.addEventListener("click", () => flipWorkbookPage(1));

  // Touch Swipe on Book Stage
  const stage = document.getElementById("wbBookStage");
  if (stage) {
    let touchStartX = 0;
    let touchStartY = 0;
    stage.addEventListener("touchstart", e => {
      if (e.touches.length === 1) {
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
      }
    }, { passive: true });
    stage.addEventListener("touchend", e => {
      if (!e.changedTouches.length) return;
      const dx = e.changedTouches[0].clientX - touchStartX;
      const dy = e.changedTouches[0].clientY - touchStartY;
      if (Math.abs(dx) > 54 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        flipWorkbookPage(dx < 0 ? 1 : -1);
      }
    }, { passive: true });
  }

  // Audio Speaker Buttons
  el.querySelectorAll(".wb-speak-btn").forEach(btn => btn.addEventListener("click", e => {
    e.stopPropagation();
    speakEnglish(btn.dataset.wbSpeak || "", appState.accent, 0.94);
  }));

  // Embedded Flashcard Flip & Nav (Spread 4)
  const miniCard = document.getElementById("wbMiniFcCard");
  if (miniCard) {
    const toggleCard = () => {
      const spId = miniCard.dataset.spread;
      const st = getSpreadFcState(spId);
      st.flipped = !st.flipped;
      playFlipSound();
      renderWorkbookView(cheatsheetHtmlBuilder);
    };
    miniCard.addEventListener("click", toggleCard);
    miniCard.addEventListener("keydown", e => {
      if (e.key === " " || e.key === "Enter") { e.preventDefault(); toggleCard(); }
    });
  }
  el.querySelectorAll(".wb-fc-nav").forEach(btn => btn.addEventListener("click", () => {
    const spId = btn.dataset.spread;
    const sp = spreads.find(s => s.spreadId === spId);
    const len = sp?.rightPage?.flashcards?.length || 1;
    const st = getSpreadFcState(spId);
    st.idx = (st.idx + Number(btn.dataset.wbFcNav) + len) % len;
    st.flipped = false;
    playFlipSound();
    renderWorkbookView(cheatsheetHtmlBuilder);
  }));

  // Helper: check if non-MiniTest spread just reached 100% mastery
  const checkSpreadCompletion = (spObj) => {
    if (!spObj || spObj.rightPage?.isMiniTest) return;
    const exs = spObj.rightPage?.exercises || [];
    const ans = getSpreadAnswerMap(spObj.spreadId);
    if (exs.length && exs.every(x => ans[x.id]?.correct)) {
      const prog = ensureWorkbookProgress();
      if (!prog.spreadDone[spObj.spreadId]) {
        prog.spreadDone[spObj.spreadId] = true;
        touchStreak();
        saveState();
        playStageCompleteSound();
      }
    }
  };

  // Interactive MCQ Buttons
  el.querySelectorAll(".wb-mcq-btn").forEach(btn => btn.addEventListener("click", () => {
    const spId = btn.dataset.spread;
    const exId = btn.dataset.wbExid;
    const optIdx = Number(btn.dataset.wbOpt);
    const spObj = spreads.find(s => s.spreadId === spId);
    const ex = spObj?.rightPage?.exercises?.find(x => x.id === exId);
    if (!ex) return;

    const isMini = !!spObj.rightPage?.isMiniTest;
    if (isMini && wbSession.miniTests[spId]?.submitted) return;

    const ans = getSpreadAnswerMap(spId);
    const correct = optIdx === ex.answer;
    ans[exId] = { answer: optIdx, correct };

    if (!isMini) {
      if (correct) playCorrectSound();
      else playWrongSound();
      checkSpreadCompletion(spObj);
    } else {
      playKeyClick();
    }
    renderWorkbookView(cheatsheetHtmlBuilder);
  }));

  // Interactive Fill-in-the-blank Check
  el.querySelectorAll(".wb-fill-check").forEach(btn => btn.addEventListener("click", () => {
    const spId = btn.dataset.spread;
    const exId = btn.dataset.wbFillCheck;
    const spObj = spreads.find(s => s.spreadId === spId);
    const ex = spObj?.rightPage?.exercises?.find(x => x.id === exId);
    const inp = el.querySelector(`.wb-fill-input[data-wb-fill-input="${exId}"]`);
    if (!ex || !inp) return;

    const raw = inp.value;
    if (!raw.trim()) {
      showToast("Hãy nhập đáp án trước khi kiểm tra!", "info");
      inp.focus();
      return;
    }
    const norm = normalizeFillAnswer(raw);
    const accepted = (ex.accepted || []).map(normalizeFillAnswer);
    const correct = accepted.includes(norm);
    const ans = getSpreadAnswerMap(spId);
    ans[exId] = { answer: norm, rawInput: raw, correct };
    if (correct) playCorrectSound();
    else playWrongSound();
    checkSpreadCompletion(spObj);
    renderWorkbookView(cheatsheetHtmlBuilder);
  }));

  el.querySelectorAll(".wb-fill-input").forEach(inp => inp.addEventListener("keydown", e => {
    if (e.key === "Enter") {
      e.preventDefault();
      const exId = inp.dataset.wbFillInput;
      el.querySelector(`.wb-fill-check[data-wb-fill-check="${exId}"]`)?.click();
    } else if (e.key.length === 1 || e.key === "Backspace" || e.key === " ") {
      playKeyClick(e.key);
    }
  }));

  // Submit Mini-Test (Spread 5)
  document.getElementById("wbSubmitMiniTestBtn")?.addEventListener("click", () => {
    const spId = document.getElementById("wbSubmitMiniTestBtn").dataset.spread;
    const spObj = spreads.find(s => s.spreadId === spId);
    if (!spObj) return;
    const exs = spObj.rightPage?.exercises || [];
    const ans = getSpreadAnswerMap(spId);
    const unanswered = exs.filter(x => ans[x.id] === undefined).length;
    if (unanswered > 0) {
      showToast(`Còn ${unanswered} câu chưa chọn đáp án — hãy chọn hết trước khi chấm điểm nhé!`, "info");
      return;
    }
    const score = exs.filter(x => ans[x.id]?.correct).length;
    const pct = Math.round((score / Math.max(1, exs.length)) * 100);
    const pass = spObj.rightPage?.passScore || 80;
    wbSession.miniTests[spId] = { submitted: true, score, total: exs.length, pct };

    const prog = ensureWorkbookProgress();
    prog.miniTestScores[unitObj.unitId] = Math.max(prog.miniTestScores[unitObj.unitId] || 0, pct);
    if (pct >= pass) {
      prog.completedUnits[unitObj.unitId] = true;
      prog.spreadDone[spId] = true;
      touchStreak();
      playStageCompleteSound();
      showToast(`Chúc mừng! Bạn đạt ${pct}% và đã đóng dấu hoàn thành ${unitObj.code}!`, "success");
    } else {
      playWrongSound();
      showToast(`Bạn đạt ${score}/${exs.length} (${pct}%). Hãy xem lời giải rồi làm lại để đạt ≥ ${pass}% nhé!`, "info");
    }
    saveState();
    renderWorkbookView(cheatsheetHtmlBuilder);
  });

  // Reset Practice Exercises
  el.querySelectorAll(".wb-reset-ex").forEach(btn => btn.addEventListener("click", () => {
    const spId = btn.dataset.wbReset;
    wbSession.answers[spId] = {};
    delete wbSession.miniTests[spId];
    playKeyClick();
    renderWorkbookView(cheatsheetHtmlBuilder);
  }));

  // Cheatsheet cram checkboxes & jump-unit buttons (when in cheatsheet mode)
  el.querySelectorAll(".cram-check").forEach(cb => cb.addEventListener("change", () => {
    if (!appState.cramChecks) appState.cramChecks = {};
    appState.cramChecks[cb.dataset.cram] = cb.checked;
    uiState.cramChecks[cb.dataset.cram] = cb.checked;
    saveState();
    renderWorkbookView(cheatsheetHtmlBuilder);
  }));
  el.querySelectorAll(".jump-unit-btn").forEach(btn => btn.addEventListener("click", () => {
    uiState.activeTheoryUnit = Number(btn.dataset.jumpUnit);
    uiState.theoryViewMode = "book";
    uiState.theorySpreadIdx = 0;
    renderWorkbookView(cheatsheetHtmlBuilder);
  }));
}
