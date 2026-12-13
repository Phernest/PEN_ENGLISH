import { db } from "../core/data-loader.js";
import { appState, uiState, appHooks, touchStreak, saveState, saveStateDebounced } from "../core/store.js";
import { playKeyClick, playCorrectSound, playWrongSound, playStageCompleteSound, speakEnglish } from "../core/audio.js";
import { escapeHtml, stripHtml, showToast } from "../core/dom.js";
import { THEORY_STUDIO_META } from "../data/theory-studio-meta.js";

// ============================================================================
// SIMPLIFIED VERTICAL SPLIT-VIEW THEORY STUDIO (60% Deep Reading | 40% Sticky 3-Level Practice)
// - Zero fragmented modes (no 2-page flipbook, no separate 12 Traps, no MindMap/Path)
// - Single-row sticky header: Unit Dropdown (with % progress) + Prev/Next + Anchors + Notes
// - Left 60%: 1. Core Mindset | 2. 4-Form Formulas & Spelling | 3. Audio Examples (+ Hide/Show VI)
//             4. Embedded Unit Traps | 5. 1–2 Related Unit Links
// - Right 40% (Sticky): 3-Level Practice (4 Recognize MCQ + 4 Apply Fill + 3 Error Fix & Rewrite = 11 Qs)
//                       + Live progress bar + CTA "Làm Quiz U<N> (50 câu) →"
// ============================================================================

// Ephemeral per-session UI state (individual hidden-VI reveals + step-1 segment selections)
const studioSession = {
  revealedViIdx: {}, // `${unitId}_${exIdx}` -> true
  fixPickedSeg: {}   // `${fixId}` -> selected segment index
};

function ensureProgressStore() {
  if (!appState.workbookProgress || typeof appState.workbookProgress !== "object") {
    appState.workbookProgress = { completedUnits: {}, spreadDone: {}, miniTestScores: {}, theoryAnswers: {}, flip3d: true };
  }
  const wp = appState.workbookProgress;
  if (!wp.completedUnits) wp.completedUnits = {};
  if (!wp.theoryAnswers) wp.theoryAnswers = {};
  return wp;
}

function getUnitAnswers(unitId) {
  const wp = ensureProgressStore();
  if (!wp.theoryAnswers[unitId]) wp.theoryAnswers[unitId] = {};
  return wp.theoryAnswers[unitId];
}

function normalizeTyped(str) {
  return String(str || "")
    .trim()
    .toLowerCase()
    .replace(/[’`]/g, "'")
    .replace(/\s+/g, " ")
    .replace(/[.?!]+$/, "");
}

function formatRichInline(raw) {
  if (!raw) return "";
  return String(raw)
    .replace(/✓/g, '<span class="inline-flex items-center px-1.5 py-0 rounded bg-[#E3F5EB] text-[#1D6B42] font-extrabold text-[0.92em]">✓</span>')
    .replace(/✗/g, '<span class="inline-flex items-center px-1.5 py-0 rounded bg-[#FFE8EC] text-[#B91C3C] font-extrabold text-[0.92em]">✗</span>')
    .replace(/<code>(.*?)<\/code>/g, '<code class="theory-code">$1</code>');
}

function formatFormulaLine(line) {
  let esc = String(line || "").trim();
  const tokenRe = /\b(S \+|V-ing|to-V|V-bare|V2\/ed|V3\/ed|V1|have\/has|haven't\/hasn't|didn't|was\/were|won't|be going to|would rather|would like|used to|be\/get used to|in order not to|in order to|as\.\.\.as|as \.\.\. as|had better|be supposed to|ought to|NOT|NEVER|FOR|SINCE|WHEN|WHILE|ANY|SOME|IF|If|BE|Prep|Adj|Adv|Noun|N)\b/g;
  esc = esc
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/→/g, '<span class="text-[#C8670E] font-extrabold mx-1">→</span>')
    .replace(/≠/g, '<span class="text-rose-600 font-extrabold mx-1">≠</span>')
    .replace(tokenRe, '<span class="formula-tok">$1</span>');
  return esc;
}

/**
 * Assemble the 3-level practice bundle (4 Recognize MCQ + 4 Apply Fill + 3 Fix & Rewrite = 11 Qs)
 * for any Unit 1..10 deterministically from workbook.json + THEORY_STUDIO_META.
 */
function buildUnitPracticeBundle(wbUnit) {
  const spreads = wbUnit?.spreads || [];
  const mcqs = [];
  const fills = [];
  // Prefer spreads 1..3 (core grammar), then spread 5/4 if more needed
  const orderedSpreads = [
    ...spreads.filter(s => s.spreadIndex <= 3),
    ...spreads.filter(s => s.spreadIndex > 3)
  ];
  for (const sp of orderedSpreads) {
    for (const ex of (sp.rightPage?.exercises || [])) {
      if (ex.type === "fill" && fills.length < 4) {
        fills.push({ ...ex, ruleRef: sp.spreadIndex === 1 ? "#sec-mindset" : "#sec-formulas", ruleLabel: sp.spreadIndex === 1 ? "Tư duy gốc" : "Công thức" });
      } else if (ex.type !== "fill" && mcqs.length < 4) {
        mcqs.push({ ...ex, ruleRef: sp.spreadIndex === 1 ? "#sec-mindset" : sp.spreadIndex === 3 ? "#sec-traps" : "#sec-formulas", ruleLabel: sp.spreadIndex === 1 ? "Tư duy gốc" : sp.spreadIndex === 3 ? "Lỗi hay gặp" : "Công thức" });
      }
    }
  }
  const meta = THEORY_STUDIO_META[wbUnit.unitId] || {};
  const fixes = Array.isArray(meta.errorFixes) ? meta.errorFixes : [];
  return { recognize: mcqs, apply: fills, fix: fixes };
}

function getUnitPracticeStats(wbUnit) {
  const bundle = buildUnitPracticeBundle(wbUnit);
  const ans = getUnitAnswers(wbUnit.unitId);
  const recDone = bundle.recognize.filter(q => ans[q.id]?.correct).length;
  const appDone = bundle.apply.filter(q => ans[q.id]?.correct).length;
  const fixDone = bundle.fix.filter(q => ans[q.id]?.correct).length;
  const total = bundle.recognize.length + bundle.apply.length + bundle.fix.length;
  const done = recDone + appDone + fixDone;
  const pct = total ? Math.round((done / total) * 100) : 0;
  const wp = ensureProgressStore();
  const isCompleted = !!wp.completedUnits[wbUnit.unitId] || (total > 0 && pct >= 80);
  return { bundle, recDone, appDone, fixDone, done, total, pct, isCompleted };
}

function renderMindsetBlock(theoryUnit, wbUnit) {
  const cm = theoryUnit?.coreMindset;
  if (cm && Array.isArray(cm.rows) && cm.rows.length) {
    const cols = Array.isArray(cm.columns) && cm.columns.length === 3 ? cm.columns : ["Tiêu chí", "Nhóm A", "Nhóm B"];
    return `
      <section id="sec-mindset" class="scroll-mt-24 rounded-[24px] bg-white border border-[#E5DEC9] shadow-xs overflow-hidden">
        <div class="px-5 sm:px-6 py-4 bg-[#FAF4E4] border-b border-[#E7DAC0] space-y-1">
          <div class="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#B45A08]">
            <span>1. Tư duy gốc &amp; Bảng đối chiếu</span>
          </div>
          <h2 class="text-lg sm:text-xl font-black text-[#2B3318] leading-snug">${escapeHtml(cm.title)}</h2>
          ${cm.subtitle ? `<p class="text-xs sm:text-[13.5px] text-ink-600 leading-relaxed">${escapeHtml(cm.subtitle)}</p>` : ""}
        </div>

        <div class="p-5 sm:p-6 space-y-4">
          <div class="overflow-x-auto rounded-2xl border border-[#E5DEC9]">
            <table class="w-full text-left border-collapse text-[13px] sm:text-[14px]">
              <thead>
                <tr class="border-b border-[#E5DEC9]">
                  <th class="px-3.5 py-2.5 font-extrabold text-[11px] uppercase tracking-wider text-ink-600 bg-[#F7F1E2] w-[20%] min-w-[100px]">${escapeHtml(cols[0])}</th>
                  <th class="px-3.5 py-2.5 font-extrabold text-xs sm:text-[13px] text-[#2B663D] bg-[#EEF8F0] w-[40%]">${escapeHtml(cols[1])}</th>
                  <th class="px-3.5 py-2.5 font-extrabold text-xs sm:text-[13px] text-[#8F530B] bg-[#FEF4E1] w-[40%]">${escapeHtml(cols[2])}</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-[#EFE8D6]">
                ${cm.rows.map(r => `
                  <tr>
                    <td class="px-3.5 py-3 align-top font-extrabold text-[#2B3318] bg-[#FCF9F1]">${escapeHtml(r.label)}</td>
                    <td class="px-3.5 py-3 align-top text-ink-800 leading-relaxed bg-[#F8FCF8] wb-prose">${formatRichInline(r.left)}</td>
                    <td class="px-3.5 py-3 align-top text-ink-800 leading-relaxed bg-[#FFFDF6] wb-prose">${formatRichInline(r.right)}</td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>

          ${(cm.whyRule || cm.exceptions) ? `
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              ${cm.whyRule ? `
                <div class="rounded-2xl bg-[#F0F7FA] border border-[#CBE0E8] p-4 space-y-2">
                  <div class="text-xs font-extrabold text-[#1E5972]">? ${escapeHtml(cm.whyRule.title)}</div>
                  <ul class="space-y-1.5 text-[13px] text-ink-800 leading-relaxed wb-prose">
                    ${(cm.whyRule.points || []).map(pt => `<li class="flex items-start gap-2"><span class="w-1.5 h-1.5 rounded-full bg-[#2A7B9B] mt-2 shrink-0"></span><span>${formatRichInline(pt)}</span></li>`).join("")}
                  </ul>
                </div>
              ` : ""}
              ${cm.exceptions ? `
                <div class="rounded-2xl bg-[#FFF8E6] border border-[#EED597] p-4 space-y-1.5">
                  <div class="text-xs font-extrabold text-[#8A540E]">★ ${escapeHtml(cm.exceptions.title)}</div>
                  <p class="text-[13px] text-ink-800 leading-relaxed wb-prose">${formatRichInline(cm.exceptions.text)}</p>
                </div>
              ` : ""}
            </div>
          ` : ""}
        </div>
      </section>
    `;
  }

  // Fallback to Spread 1 intro if coreMindset unavailable
  const sp1 = wbUnit.spreads?.[0];
  return `
    <section id="sec-mindset" class="scroll-mt-24 rounded-[24px] bg-white border border-[#E5DEC9] p-5 sm:p-6 shadow-xs space-y-3">
      <div class="text-[11px] font-extrabold uppercase tracking-wider text-[#B45A08]">1. Tư duy gốc &amp; Bảng đối chiếu</div>
      <h2 class="text-xl font-black text-[#2B3318]">${escapeHtml(sp1?.leftPage?.heading || wbUnit.title)}</h2>
      <p class="text-sm text-ink-600 leading-relaxed wb-prose">${formatRichInline(sp1?.leftPage?.intro || "")}</p>
    </section>
  `;
}

function renderFormulasBlock(wbUnit, meta) {
  const forms = meta.forms || [];
  const kindStyle = {
    "+": { badge: "bg-[#3E8B70] text-white", card: "bg-[#F6FBF8] border-[#CBE5D8]" },
    "-": { badge: "bg-rose-500 text-white", card: "bg-[#FFF8F9] border-[#F6CED6]" },
    "?": { badge: "bg-[#3B6CB7] text-white", card: "bg-[#F5F9FF] border-[#CBE0F6]" },
    "⚡": { badge: "bg-[#E99A2E] text-[#2B3318]", card: "bg-[#FFFBF0] border-[#F0D9A3]" }
  };

  // Extract up to 1 extra comparison table from Spread 2 (e.g. ever/never/already/yet table in U2)
  const sp2Tables = (wbUnit.spreads?.[1]?.leftPage?.blocks || []).filter(b => b.type === "comparison_table").slice(0, 1);

  return `
    <section id="sec-formulas" class="scroll-mt-24 rounded-[24px] bg-white border border-[#E5DEC9] p-5 sm:p-6 shadow-xs space-y-5">
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFE8D6] pb-3">
        <div>
          <div class="text-[11px] font-extrabold uppercase tracking-wider text-[#435622]">2. Hệ thống công thức đầy đủ</div>
          <h2 class="text-lg sm:text-xl font-black text-[#2B3318] mt-0.5">Khẳng định · Phủ định · Nghi vấn · Dạng viết tắt</h2>
        </div>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        ${forms.map(f => {
          const st = kindStyle[f.kind] || kindStyle["⚡"];
          return `
            <div class="rounded-2xl border p-4 space-y-2.5 ${st.card}">
              <div class="flex items-center gap-2">
                <span class="w-6 h-6 rounded-lg ${st.badge} text-xs font-black inline-flex items-center justify-center shrink-0">${escapeHtml(f.kind)}</span>
                <span class="font-extrabold text-sm text-[#2B3318]">${escapeHtml(f.label)}</span>
              </div>
              <div class="text-[12.5px] sm:text-[13px] font-semibold bg-white border border-[#E5DEC9] text-[#2B3318] rounded-xl px-3 py-2 leading-relaxed overflow-x-auto">
                ${formatFormulaLine(f.formula)}
              </div>
              <div class="text-xs sm:text-[13px] text-ink-700 italic leading-relaxed pl-2.5 border-l-2 border-[#E99A2E]">
                ${formatRichInline(f.ex)}
              </div>
            </div>
          `;
        }).join("")}
      </div>

      ${meta.spellingBox ? `
        <div class="rounded-2xl bg-[#FCF9F1] border border-[#E5DEC9] p-4 sm:p-5 space-y-2.5">
          <div class="text-xs font-extrabold uppercase tracking-wider text-[#7B5A12] flex items-center gap-1.5">
            <svg class="w-4 h-4 text-[#C8881E]" aria-hidden="true"><use href="#i-spell-check"/></svg>
            <span>${escapeHtml(meta.spellingBox.title)}</span>
          </div>
          <ul class="space-y-2 text-[13.5px] text-ink-800 leading-relaxed wb-prose">
            ${meta.spellingBox.items.map(it => `
              <li class="flex items-start gap-2">
                <span class="w-1.5 h-1.5 rounded-full bg-[#C8881E] mt-2 shrink-0"></span>
                <span>${formatRichInline(it)}</span>
              </li>
            `).join("")}
          </ul>
        </div>
      ` : ""}

      ${sp2Tables.map(tb => `
        <div class="space-y-2">
          ${tb.title ? `<div class="text-xs font-extrabold uppercase tracking-wider text-ink-500">${escapeHtml(tb.title)}</div>` : ""}
          <div class="overflow-x-auto rounded-2xl border border-[#E5DEC9]">
            <table class="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr class="bg-[#F7F1E2] border-b border-[#E5DEC9]">
                  ${(tb.headers || []).map(h => `<th class="px-3.5 py-2.5 text-[11px] font-extrabold uppercase text-[#2B3318]">${escapeHtml(h)}</th>`).join("")}
                </tr>
              </thead>
              <tbody class="divide-y divide-[#EFE8D6]">
                ${(tb.rows || []).map(row => `
                  <tr class="bg-white">
                    ${row.map((cell, ci) => `<td class="px-3.5 py-2.5 align-top wb-prose ${ci === 0 ? "font-extrabold text-[#2B3318] bg-[#FCF9F1]" : "text-ink-800"}">${formatRichInline(cell)}</td>`).join("")}
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>
        </div>
      `).join("")}
    </section>
  `;
}

function renderExamplesBlock(wbUnit) {
  const allExamples = [];
  (wbUnit.spreads || []).slice(0, 3).forEach(sp => {
    (sp.rightPage?.audioExamples || []).forEach(ex => allExamples.push(ex));
  });
  const hideVi = !!uiState.theoryHideVi;

  return `
    <section id="sec-examples" class="scroll-mt-24 rounded-[24px] bg-white border border-[#E5DEC9] p-5 sm:p-6 shadow-xs space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFE8D6] pb-3">
        <div>
          <div class="text-[11px] font-extrabold uppercase tracking-wider text-[#B45A08]">3. Ví dụ ngữ cảnh + Audio</div>
          <h2 class="text-lg sm:text-xl font-black text-[#2B3318] mt-0.5">Nghe câu mẫu &amp; tự dịch kiểm tra hiểu bài</h2>
        </div>

        <!-- Hide/Show Vietnamese Toggle Switch -->
        <button id="thToggleViBtn" type="button" aria-pressed="${hideVi}"
          class="min-h-[34px] px-3.5 py-1.5 rounded-full border text-xs font-extrabold inline-flex items-center gap-2 transition ${
            hideVi
              ? "bg-[#435622] text-[#FFFAF0] border-[#435622] shadow-xs"
              : "bg-[#FAF4E4] hover:bg-[#F4E9CC] text-[#2B3318] border-[#E5DEC9]"
          }">
          <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-${hideVi ? "eye-off" : "eye"}"/></svg>
          <span>${hideVi ? "Đang ẩn nghĩa VI (Bấm để hiện)" : "Ẩn nghĩa tiếng Việt"}</span>
        </button>
      </div>

      <div class="divide-y divide-[#EFE8D6]">
        ${allExamples.map((ex, idx) => {
          const plainEn = stripHtml(ex.en);
          const peekKey = `${wbUnit.unitId}_${idx}`;
          const isRevealed = !hideVi || !!studioSession.revealedViIdx[peekKey];
          return `
            <div class="py-3 first:pt-0 last:pb-0 flex items-start gap-3">
              <button type="button" data-wb-speak="${escapeHtml(plainEn)}"
                class="wb-speak-btn w-9 h-9 rounded-full bg-[#FAF4E4] hover:bg-[#F4C055] text-[#B45A08] hover:text-[#2B3318] inline-flex items-center justify-center shrink-0 mt-0.5 transition"
                title="Nghe phát âm câu mẫu">
                <svg class="w-4 h-4" aria-hidden="true"><use href="#i-volume-2"/></svg>
              </button>
              <div class="min-w-0 flex-1 space-y-1">
                <div class="text-[15px] text-[#2B3318] font-medium leading-snug wb-prose">${ex.en}</div>
                ${isRevealed ? `
                  <div class="text-xs sm:text-[13px] text-ink-600 leading-relaxed">
                    ${escapeHtml(ex.vi || "")}
                    ${ex.note ? `<span class="text-[#B45A08] font-bold ml-1.5">• ${escapeHtml(ex.note)}</span>` : ""}
                  </div>
                ` : `
                  <button type="button" data-peek-vi="${peekKey}" class="th-peek-vi-btn inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-[#F5EFE0] hover:bg-[#ECE3CC] text-[11.5px] font-bold text-[#7B5A12] transition">
                    <svg class="w-3 h-3" aria-hidden="true"><use href="#i-eye"/></svg>
                    <span>Bấm để đối chiếu nghĩa tiếng Việt</span>
                  </button>
                `}
              </div>
            </div>
          `;
        }).join("")}
      </div>
    </section>
  `;
}

function renderTrapsAndRelatedBlock(wbUnit, theoryUnit, meta) {
  // Select the 2–3 sharpest traps for THIS specific Unit (embedded compact box — replaces standalone 12 Traps!)
  const traps = (theoryUnit?.traps || []).slice(0, 3);
  const related = meta.relatedUnits || [];

  return `
    <!-- BLOCK 4: EMBEDDED COMPACT "LỖI HAY SAI TRONG BÀI" -->
    <section id="sec-traps" class="scroll-mt-24 rounded-[24px] bg-[#FFF8F9] border border-[#F5C6D0] border-l-4 border-l-[#DC3553] p-5 sm:p-6 space-y-3.5">
      <div class="flex items-center gap-2.5">
        <span class="w-7 h-7 rounded-xl bg-[#DC3553] text-white inline-flex items-center justify-center shrink-0">
          <svg class="w-4 h-4" aria-hidden="true"><use href="#i-alert-triangle"/></svg>
        </span>
        <div>
          <div class="text-[11px] font-extrabold uppercase tracking-wider text-rose-700">4. Lỗi hay sai trong bài (${escapeHtml(wbUnit.code)})</div>
          <h2 class="text-base sm:text-lg font-black text-rose-950 leading-tight">Nhớ nhanh ${traps.length} bẫy mất điểm trực tiếp ở Unit ${wbUnit.unitId}</h2>
        </div>
      </div>

      <div class="space-y-2.5">
        ${traps.map((t, i) => `
          <div class="p-3.5 rounded-2xl bg-white border border-rose-200/80 text-[13.5px] sm:text-[14px] text-[#2B3318] leading-relaxed flex items-start gap-2.5 wb-prose">
            <span class="w-5 h-5 rounded-md bg-rose-100 text-rose-700 font-black text-[11px] inline-flex items-center justify-center shrink-0 mt-0.5">${i + 1}</span>
            <div class="min-w-0">${formatRichInline(t)}</div>
          </div>
        `).join("")}
      </div>
    </section>

    <!-- BLOCK 5: CHÂN BÀI HỌC — 1–2 RELATED UNIT CARDS (Replaces separate Mind Map / Knowledge Tree) -->
    ${related.length ? `
      <section id="sec-related" class="rounded-[24px] bg-[#FCF9F1] border border-[#E5DEC9] p-5 space-y-3">
        <div class="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#435622]">
          <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-link-2"/></svg>
          <span>Kiến thức liên quan trực tiếp</span>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          ${related.map(rel => `
            <button type="button" data-jump-related="${rel.unit}" class="th-related-btn text-left p-4 rounded-2xl bg-white hover:bg-[#FAF4E4] border border-[#E5DEC9] hover:border-[#D49424] transition space-y-1 group">
              <div class="flex items-center justify-between gap-2">
                <span class="px-2 py-0.5 rounded-md bg-[#435622] text-[#FFFAF0] text-[10.5px] font-extrabold">Unit ${rel.unit}</span>
                <span class="text-xs font-extrabold text-[#B45A08] group-hover:translate-x-0.5 transition">Xem bài →</span>
              </div>
              <div class="font-extrabold text-sm text-[#2B3318] pt-0.5">${escapeHtml(rel.title)}</div>
              <div class="text-xs text-ink-600 leading-relaxed">${escapeHtml(rel.reason)}</div>
            </button>
          `).join("")}
        </div>
      </section>
    ` : ""}
  `;
}

function renderPracticePanel(wbUnit, stats) {
  const { bundle, recDone, appDone, fixDone, done, total, pct } = stats;
  const pTab = ["recognize", "apply", "fix"].includes(uiState.theoryPracticeTab) ? uiState.theoryPracticeTab : "recognize";
  const ansMap = getUnitAnswers(wbUnit.unitId);

  let bodyHtml = "";
  if (pTab === "recognize") {
    bodyHtml = bundle.recognize.map((ex, idx) => {
      const st = ansMap[ex.id] || null;
      const revealed = !!st;
      return `
        <div class="py-4 first:pt-1 last:pb-1 space-y-2.5">
          <div class="flex items-start gap-2">
            <span class="px-2 py-0.5 rounded-md bg-[#FAF4E4] text-[#B45A08] text-[11px] font-black shrink-0 mt-0.5">${idx + 1}</span>
            <div class="text-[13.5px] font-bold text-[#2B3318] leading-snug wb-prose">${formatRichInline(ex.question)}</div>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pl-7">
            ${(ex.options || []).map((opt, oi) => {
              const letter = ["A", "B", "C", "D"][oi] || String(oi + 1);
              const isSel = st && st.answer === oi;
              const isCorr = oi === ex.answer;
              let cls = "bg-[#FFFDF9] hover:bg-[#FAF4E4] border-[#E5DEC9] hover:border-[#D49424] text-[#2B3318]";
              if (revealed) {
                if (isCorr) cls = "bg-[#ECF8F2] border-[#3E8B70] text-[#1D5B3B] font-extrabold";
                else if (isSel && !isCorr) cls = "bg-rose-50 border-rose-400 text-rose-900 font-bold";
                else cls = "bg-stone-50/70 border-stone-200 text-stone-400";
              }
              return `
                <button type="button" data-th-mcq="${ex.id}" data-opt="${oi}"
                  class="th-mcq-btn text-left px-3 py-2 rounded-xl border text-xs sm:text-[13px] transition flex items-start gap-2 ${cls}">
                  <span class="font-mono text-[11px] font-black shrink-0 mt-0.5">${letter}.</span>
                  <span class="leading-snug">${escapeHtml(opt)}</span>
                </button>
              `;
            }).join("")}
          </div>
          ${revealed ? `
            <div class="ml-7 px-3 py-2 rounded-xl border-l-[3px] text-xs leading-relaxed flex flex-wrap items-center justify-between gap-2 ${
              st.correct ? "border-[#3E8B70] bg-[#ECF8F2] text-[#1D5B3B]" : "border-rose-500 bg-rose-50 text-rose-900"
            }">
              <span><strong>${st.correct ? "✓ Chính xác!" : "✗ Chưa đúng!"}</strong> ${escapeHtml(ex.explanation || "")}</span>
              <a href="${ex.ruleRef || "#sec-formulas"}" class="th-anchor-link text-[11px] font-extrabold underline shrink-0">Xem ${escapeHtml(ex.ruleLabel || "quy tắc")} ↗</a>
            </div>
          ` : ""}
        </div>
      `;
    }).join("");
  } else if (pTab === "apply") {
    bodyHtml = bundle.apply.map((ex, idx) => {
      const st = ansMap[ex.id] || null;
      const revealed = !!st;
      return `
        <div class="py-4 first:pt-1 last:pb-1 space-y-2.5">
          <div class="flex items-start gap-2">
            <span class="px-2 py-0.5 rounded-md bg-[#E7F3E5] text-[#2E6E46] text-[11px] font-black shrink-0 mt-0.5">${idx + 1}</span>
            <div class="text-[13.5px] font-bold text-[#2B3318] leading-snug wb-prose">${formatRichInline(ex.question)}</div>
          </div>
          <div class="pl-7 flex items-center gap-2">
            <input type="text" data-th-fill-input="${ex.id}" value="${escapeHtml(st?.rawInput || "")}"
              placeholder="${ex.hint ? `Gợi ý: ${escapeHtml(ex.hint)}` : "Nhập dạng đúng rồi Enter..."}"
              class="th-fill-input flex-1 min-w-0 px-3 py-2 rounded-xl bg-white border text-xs sm:text-[13px] font-bold focus:outline-none ${
                revealed
                  ? (st.correct ? "border-[#3E8B70] bg-[#ECF8F2]/60 text-[#1D5B3B]" : "border-rose-400 bg-rose-50/60 text-rose-900")
                  : "border-[#DDD3BC] focus:border-[#D49424]"
              }" />
            <button type="button" data-th-fill-check="${ex.id}" class="th-fill-check nyan-amber-btn px-3.5 py-2 rounded-xl text-xs font-extrabold shrink-0">
              Kiểm tra
            </button>
          </div>
          ${revealed ? `
            <div class="ml-7 px-3 py-2 rounded-xl border-l-[3px] text-xs leading-relaxed space-y-1 ${
              st.correct ? "border-[#3E8B70] bg-[#ECF8F2] text-[#1D5B3B]" : "border-rose-500 bg-rose-50 text-rose-900"
            }">
              <div><strong>${st.correct ? "✓ Chính xác!" : `✗ Đáp án chuẩn: ${(ex.accepted || []).join(" / ")}`}</strong> ${escapeHtml(ex.explanation || "")}</div>
              <a href="${ex.ruleRef || "#sec-formulas"}" class="th-anchor-link inline-block text-[11px] font-extrabold underline">Đối chiếu ${escapeHtml(ex.ruleLabel || "công thức")} ↗</a>
            </div>
          ` : ""}
        </div>
      `;
    }).join("");
  } else {
    // Level 3: Sửa lỗi & Viết lại câu (2-Step Interactive: Click erroneous segment -> Type corrected fix)
    bodyHtml = bundle.fix.map((fx, idx) => {
      const st = ansMap[fx.id] || null;
      const pickedIdx = st?.pickedIdx !== undefined ? st.pickedIdx : studioSession.fixPickedSeg[fx.id];
      const foundError = pickedIdx === fx.errorIndex || !!st?.correct;
      const wrongPick = pickedIdx !== undefined && pickedIdx !== fx.errorIndex;

      return `
        <div class="py-4 first:pt-1 last:pb-1 space-y-2.5">
          <div class="flex items-start gap-2">
            <span class="px-2 py-0.5 rounded-md bg-rose-100 text-rose-700 text-[11px] font-black shrink-0 mt-0.5">${idx + 1}</span>
            <div class="text-xs font-bold text-ink-600 leading-snug">${escapeHtml(fx.prompt)}</div>
          </div>

          <!-- Step 1: Clickable Sentence Segments to Spot the Error -->
          <div class="pl-7 flex flex-wrap items-center gap-1.5 p-3 rounded-2xl bg-[#FCF9F1] border border-[#E5DEC9] leading-relaxed">
            ${fx.segments.map((seg, si) => {
              const isPicked = pickedIdx === si;
              const isErr = si === fx.errorIndex;
              let segCls = "bg-white hover:bg-[#FAF4E4] border-[#DDD3BC] text-[#2B3318]";
              if (foundError && isErr) {
                segCls = "bg-rose-100 border-rose-500 text-rose-900 line-through decoration-rose-600 decoration-2 font-extrabold";
              } else if (isPicked && !isErr) {
                segCls = "bg-amber-100 border-amber-500 text-amber-900";
              }
              return `
                <button type="button" data-fix-id="${fx.id}" data-seg-idx="${si}"
                  class="th-fix-seg-btn px-2.5 py-1 rounded-lg border text-xs sm:text-[13px] font-semibold transition ${segCls}">
                  ${escapeHtml(seg)}
                </button>
              `;
            }).join("")}
          </div>

          ${wrongPick ? `
            <div class="ml-7 text-[11.5px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-xl">
              Đoạn này đúng ngữ pháp rồi — hãy thử chọn đoạn khác trong câu nhé!
            </div>
          ` : ""}

          ${foundError ? `
            <div class="pl-7 space-y-2 animate-fade-slide">
              <div class="text-[11.5px] font-extrabold text-[#3E8B70]">
                ✓ Đã tìm ra chỗ sai ("${escapeHtml(fx.segments[fx.errorIndex])}") — gõ lại dạng đúng:
              </div>
              <div class="flex items-center gap-2">
                <input type="text" data-th-fix-input="${fx.id}" value="${escapeHtml(st?.rawInput || "")}"
                  placeholder="Gõ cụm đúng hoặc cả câu đúng..."
                  class="th-fix-input flex-1 min-w-0 px-3 py-2 rounded-xl bg-white border text-xs sm:text-[13px] font-bold focus:outline-none ${
                    st ? (st.correct ? "border-[#3E8B70] bg-[#ECF8F2]/60 text-[#1D5B3B]" : "border-rose-400 bg-rose-50/60 text-rose-900") : "border-[#DDD3BC] focus:border-[#D49424]"
                  }" />
                <button type="button" data-th-fix-check="${fx.id}" class="th-fix-check nyan-olive-btn px-3.5 py-2 rounded-xl text-xs font-extrabold shrink-0">
                  Sửa
                </button>
              </div>
            </div>
          ` : `
            <div class="pl-7 text-[11px] font-semibold text-ink-400">Bước 1: Bấm trực tiếp vào cụm từ bị sai trong câu trên.</div>
          `}

          ${st ? `
            <div class="ml-7 px-3 py-2.5 rounded-xl border-l-[3px] text-xs leading-relaxed space-y-1 ${
              st.correct ? "border-[#3E8B70] bg-[#ECF8F2] text-[#1D5B3B]" : "border-rose-500 bg-rose-50 text-rose-900"
            }">
              <div><strong>${st.correct ? "✓ Sửa chuẩn xác!" : `✗ Dạng đúng: "${escapeHtml(fx.displayFix)}"`}</strong></div>
              <div class="text-[#2B3318] font-semibold">Câu hoàn chỉnh: <em>${escapeHtml(fx.correctedFull)}</em></div>
              <div>${escapeHtml(fx.explanation)} <a href="${fx.ruleRef || "#sec-traps"}" class="th-anchor-link font-extrabold underline ml-1">Xem ${escapeHtml(fx.ruleLabel || "quy tắc")} ↗</a></div>
            </div>
          ` : ""}
        </div>
      `;
    }).join("");
  }

  return `
    <aside id="thPracticeAside" class="lg:col-span-5 lg:sticky lg:top-[74px] lg:max-h-[calc(100vh-144px)] rounded-[24px] bg-white border border-[#E5DEC9] shadow-nyan-sm overflow-hidden flex flex-col">
      <!-- Sticky Practice Panel Header + 3-Level Tabs -->
      <div class="px-4 pt-3.5 pb-2.5 bg-[#FFFDF8] border-b border-[#EFE8D6] space-y-2.5 shrink-0">
        <div class="flex items-center justify-between gap-2">
          <div>
            <div class="text-[10.5px] font-extrabold uppercase tracking-wider text-[#435622]">Thực hành song song • 3 cấp độ</div>
            <div class="text-sm font-black text-[#2B3318]">Luyện ngay ${escapeHtml(wbUnit.code)} (${done}/${total} câu)</div>
          </div>
          ${done > 0 ? `
            <button id="thResetPracticeBtn" type="button" class="text-[11px] font-bold text-ink-500 hover:text-rose-700 inline-flex items-center gap-1 transition">
              <svg class="w-3 h-3" aria-hidden="true"><use href="#i-rotate-ccw"/></svg> Làm lại
            </button>
          ` : ""}
        </div>

        <div class="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#F5EFE0] border border-[#E5DEC9]">
          <button type="button" data-ptab="recognize" class="th-ptab-btn py-1.5 px-1 rounded-lg text-[11px] font-extrabold transition text-center whitespace-nowrap ${
            pTab === "recognize" ? "bg-[#435622] text-[#FFFAF0] shadow-xs" : "text-[#2B3318] hover:bg-white/70"
          }">1. Nhận diện (${recDone}/${bundle.recognize.length})</button>
          <button type="button" data-ptab="apply" class="th-ptab-btn py-1.5 px-1 rounded-lg text-[11px] font-extrabold transition text-center whitespace-nowrap ${
            pTab === "apply" ? "bg-[#435622] text-[#FFFAF0] shadow-xs" : "text-[#2B3318] hover:bg-white/70"
          }">2. Vận dụng (${appDone}/${bundle.apply.length})</button>
          <button type="button" data-ptab="fix" class="th-ptab-btn py-1.5 px-1 rounded-lg text-[11px] font-extrabold transition text-center whitespace-nowrap ${
            pTab === "fix" ? "bg-[#435622] text-[#FFFAF0] shadow-xs" : "text-[#2B3318] hover:bg-white/70"
          }">3. Sửa lỗi (${fixDone}/${bundle.fix.length})</button>
        </div>
      </div>

      <!-- Scrollable Practice Questions Body -->
      <div class="px-4 sm:px-5 py-2.5 divide-y divide-[#EFE8D6] flex-1 min-h-0 overflow-y-auto custom-scroll">
        ${bodyHtml}
      </div>

      <!-- Sticky Footer: Live Completion Bar + Primary CTA to 50-Question Unit Quiz (100% visible at 800px!) -->
      <div class="px-4 sm:px-5 py-3 bg-[#FAF4E4] border-t border-[#E5DEC9] space-y-2 shrink-0">
        <div class="space-y-1">
          <div class="flex items-center justify-between text-xs font-extrabold">
            <span class="text-[#2B3318]">Hoàn thành ${done}/${total} câu</span>
            <span class="${pct >= 80 ? "text-[#3E8B70]" : "text-[#B45A08]"} tabular-nums">${pct}%${pct >= 80 ? " • Đạt ✓" : ""}</span>
          </div>
          <div class="h-2 rounded-full bg-white border border-[#E5DEC9] overflow-hidden">
            <div class="h-full ${pct >= 80 ? "bg-[#3E8B70]" : "bg-[#E99A2E]"} rounded-full transition-all duration-300" style="width:${pct}%"></div>
          </div>
        </div>

        <button id="thGoQuizCtaBtn" type="button" data-unit="${wbUnit.unitId}" class="nyan-olive-btn w-full py-2.5 px-4 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2">
          <span>Làm Quiz U${wbUnit.unitId} (50 câu) →</span>
        </button>
      </div>
    </aside>
  `;
}

// Legacy exports kept as no-ops so main.js keyboard shortcuts stay 100% safe
export function flipWorkbookPage() {}

export function handleWorkbookEnter() {
  const active = document.activeElement;
  if (active && active.classList.contains("th-fill-input")) {
    const qid = active.dataset.thFillInput;
    document.querySelector(`.th-fill-check[data-th-fill-check="${qid}"]`)?.click();
    return true;
  }
  if (active && active.classList.contains("th-fix-input")) {
    const fid = active.dataset.thFixInput;
    document.querySelector(`.th-fix-check[data-th-fix-check="${fid}"]`)?.click();
    return true;
  }
  return false;
}

export function renderWorkbookView() {
  const el = document.getElementById("view-theory");
  if (!el) return;

  const units = db.WORKBOOK_UNITS || [];
  if (!units.length) {
    el.innerHTML = `<div class="p-8 text-center text-stone-500 font-semibold">Đang tải giáo trình PEN301...</div>`;
    return;
  }

  const wbUnit = units.find(u => u.unitId === uiState.activeTheoryUnit) || units[0];
  uiState.activeTheoryUnit = wbUnit.unitId;
  const theoryUnit = (db.THEORY_UNITS || []).find(t => t.unit === wbUnit.unitId) || null;
  const meta = THEORY_STUDIO_META[wbUnit.unitId] || {};

  // Compute progress for all 10 Units (for Dropdown % & completed count)
  const allStats = units.map(u => ({ unit: u, stats: getUnitPracticeStats(u) }));
  const curStats = allStats.find(x => x.unit.unitId === wbUnit.unitId)?.stats || getUnitPracticeStats(wbUnit);
  const completedUnitCount = allStats.filter(x => x.stats.isCompleted).length;
  const noteVal = (appState.theoryNotes && appState.theoryNotes[wbUnit.unitId]) || "";

  // Update top Workspace breadcrumb dynamically
  appHooks.setBreadcrumb?.(`Lý thuyết. / Unit ${wbUnit.unitId}: ${wbUnit.title}`);

  el.innerHTML = `
    <div class="space-y-4">
      <!-- COMPACT SINGLE-ROW STICKY THEORY HEADER (Guaranteed 1 row on 1280px even for long Unit titles!) -->
      <div id="thHeaderBar" class="rounded-2xl bg-white border border-[#E5DEC9] px-3 py-2 shadow-xs flex flex-wrap lg:flex-nowrap items-center justify-between gap-2 no-print">
        <!-- Left: Unit Dropdown (absorbs 10-Unit progress!) + Prev/Next -->
        <div class="flex items-center gap-1.5 relative min-w-0">
          <div class="relative min-w-0" id="thUnitDropWrap">
            <button id="thUnitDropBtn" type="button" aria-expanded="${!!uiState.theoryUnitDropdownOpen}"
              class="min-h-[34px] px-2.5 py-1 rounded-xl bg-[#FAF4E4] hover:bg-[#F3E8CE] border border-[#E5D7B7] text-xs font-extrabold text-[#2B3318] inline-flex items-center gap-1.5 transition max-w-[210px] xl:max-w-[245px]">
              <span class="w-2 h-2 rounded-full shrink-0 ${curStats.isCompleted ? "bg-[#3E8B70]" : curStats.done > 0 ? "bg-[#E99A2E]" : "bg-[#C7BFA9]"}"></span>
              <span class="truncate">U${wbUnit.unitId}: ${escapeHtml(wbUnit.title)}</span>
              <span class="text-[#7B5A12] shrink-0">▾</span>
            </button>

            ${uiState.theoryUnitDropdownOpen ? `
              <div id="thUnitDropMenu" class="absolute left-0 top-10 w-[310px] sm:w-[340px] max-w-[calc(100vw-2rem)] bg-white rounded-2xl border border-[#DFD5BE] shadow-nyan p-2 z-40 max-h-[460px] overflow-y-auto custom-scroll animate-fade-slide space-y-0.5">
                <div class="px-2.5 py-1.5 text-[10.5px] font-extrabold uppercase tracking-wider text-ink-500 flex items-center justify-between">
                  <span>Chọn Unit (1–10)</span>
                  <span class="text-[#3E8B70]">${completedUnitCount}/10 hoàn thành</span>
                </div>
                ${allStats.map(({ unit: u, stats: st }) => {
                  const act = u.unitId === wbUnit.unitId;
                  return `
                    <button type="button" data-pick-unit="${u.unitId}"
                      class="th-pick-unit-btn w-full text-left px-2.5 py-1.5 rounded-xl flex items-center justify-between gap-2.5 transition ${
                        act ? "bg-[#435622] text-[#FFFAF0]" : "hover:bg-[#FAF4E4] text-[#2B3318]"
                      }">
                      <div class="flex items-center gap-2 min-w-0">
                        <span class="w-2.5 h-2.5 rounded-full shrink-0 ${
                          st.isCompleted ? "bg-[#4AC08B]" : st.done > 0 ? "bg-[#F4C055]" : act ? "bg-white/40" : "bg-[#D5CEBC]"
                        }"></span>
                        <div class="min-w-0">
                          <div class="text-xs font-extrabold truncate">U${u.unitId}: ${escapeHtml(u.title)}</div>
                          <div class="text-[10.5px] ${act ? "text-[#D7E3C1]" : "text-ink-500"} truncate">${escapeHtml(u.viTitle || "")}</div>
                        </div>
                      </div>
                      <span class="text-[11px] font-black tabular-nums shrink-0 ${
                        act ? "text-[#F4C055]" : st.isCompleted ? "text-[#3E8B70]" : "text-ink-500"
                      }">${st.pct}%</span>
                    </button>
                  `;
                }).join("")}
              </div>
            ` : ""}
          </div>

          <div class="inline-flex items-center gap-1 shrink-0">
            <button id="thPrevUnitBtn" type="button" ${wbUnit.unitId <= 1 ? "disabled" : ""} aria-label="Unit trước"
              class="min-h-[34px] px-2 py-1 rounded-xl bg-white hover:bg-[#FAF4E4] disabled:opacity-35 border border-[#E5DEC9] text-xs font-extrabold text-[#2B3318] transition" title="Unit trước">←</button>
            <button id="thNextUnitBtn" type="button" ${wbUnit.unitId >= units.length ? "disabled" : ""} aria-label="Unit sau"
              class="min-h-[34px] px-2 py-1 rounded-xl bg-white hover:bg-[#FAF4E4] disabled:opacity-35 border border-[#E5DEC9] text-xs font-extrabold text-[#2B3318] transition" title="Unit sau">→</button>
          </div>
        </div>

        <!-- Center: Anchor Jump Links -->
        <nav aria-label="Mục lục bài học" class="hidden xl:flex items-center gap-0.5 text-[11.5px] font-extrabold text-ink-600 shrink-0 whitespace-nowrap">
          <a href="#sec-mindset" class="th-anchor-link px-2 py-1 rounded-lg hover:bg-[#FAF4E4] hover:text-[#2B3318] transition">Tư duy gốc</a>
          <span class="text-[#DDD3BC]">·</span>
          <a href="#sec-formulas" class="th-anchor-link px-2 py-1 rounded-lg hover:bg-[#FAF4E4] hover:text-[#2B3318] transition">Công thức</a>
          <span class="text-[#DDD3BC]">·</span>
          <a href="#sec-examples" class="th-anchor-link px-2 py-1 rounded-lg hover:bg-[#FAF4E4] hover:text-[#2B3318] transition">Ví dụ</a>
          <span class="text-[#DDD3BC]">·</span>
          <a href="#sec-traps" class="th-anchor-link px-2 py-1 rounded-lg hover:bg-[#FAF4E4] hover:text-[#2B3318] transition">Lỗi hay gặp</a>
        </nav>

        <!-- Right: Unit Progress Pill + Slide-Out Take-Note Trigger -->
        <div class="flex items-center gap-1.5 shrink-0 whitespace-nowrap">
          <span class="px-2.5 py-1 rounded-xl bg-[#FCF9F1] border border-[#E5DEC9] text-[11.5px] font-extrabold text-[#2B3318] tabular-nums">
            Đã xong <strong class="text-[#3E8B70]">${completedUnitCount}/10</strong>
          </span>
          <button id="thToggleNoteBtn" type="button"
            class="min-h-[34px] px-2.5 py-1 rounded-xl border text-[11.5px] font-extrabold inline-flex items-center gap-1.5 transition ${
              uiState.theoryNoteDrawerOpen ? "bg-[#435622] text-[#FFFAF0] border-[#435622]" : "bg-white hover:bg-[#FAF4E4] text-[#2B3318] border-[#E5DEC9]"
            }">
            <svg class="w-3.5 h-3.5 ${uiState.theoryNoteDrawerOpen ? "text-[#F4C055]" : "text-[#C8881E]"}" aria-hidden="true"><use href="#i-sticky-note"/></svg>
            <span>Ghi chú U${wbUnit.unitId}${noteVal.trim() ? " •" : ""}</span>
          </button>
        </div>
      </div>

      <!-- COMPACT TAKE-NOTE DRAWER (Per-Unit localStorage Persistence) -->
      ${uiState.theoryNoteDrawerOpen ? `
        <div class="rounded-2xl bg-[#FFFDF7] border border-[#E6C883] p-4 shadow-xs space-y-2 animate-fade-slide no-print">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-extrabold text-[#7B5A12]">Ghi chú cá nhân — Unit ${wbUnit.unitId}: ${escapeHtml(wbUnit.title)}</span>
            <span class="text-[11px] font-bold text-[#3E8B70]">● Tự động lưu cục bộ</span>
          </div>
          <textarea id="thUnitNoteTextarea" rows="3" placeholder="Ghi nhanh công thức dễ quên hoặc câu ví dụ tự đặt cho Unit ${wbUnit.unitId}..."
            class="w-full rounded-xl bg-white border border-[#E5DEC9] focus:border-[#D49424] focus:outline-none p-3 text-sm text-[#2B3318]">${escapeHtml(noteVal)}</textarea>
        </div>
      ` : ""}

      <!-- 60/40 SPLIT-VIEW WORKSPACE (Left 60%: Deep Vertical Theory | Right 40% Sticky: 3-Level Practice) -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <!-- LEFT COLUMN (~60%): 5 COHESIVE VERTICAL STUDY BLOCKS -->
        <div class="lg:col-span-7 min-w-0 space-y-5">
          ${renderMindsetBlock(theoryUnit, wbUnit)}
          ${renderFormulasBlock(wbUnit, meta)}
          ${renderExamplesBlock(wbUnit)}
          ${renderTrapsAndRelatedBlock(wbUnit, theoryUnit, meta)}
        </div>

        <!-- RIGHT COLUMN (~40%, STICKY): 3-LEVEL PARALLEL PRACTICE STUDIO -->
        ${renderPracticePanel(wbUnit, curStats)}
      </div>
    </div>
  `;

  // Helper: save answer & check >= 80% unit mastery completion
  const saveAnswerAndCheck = (qid, rec) => {
    const ans = getUnitAnswers(wbUnit.unitId);
    ans[qid] = rec;
    const updatedStats = getUnitPracticeStats(wbUnit);
    const wp = ensureProgressStore();
    if (updatedStats.total > 0 && updatedStats.pct >= 80 && !wp.completedUnits[wbUnit.unitId]) {
      wp.completedUnits[wbUnit.unitId] = true;
      playStageCompleteSound();
      showToast(`Xuất sắc! Bạn đã hoàn thành lý thuyết & thực hành Unit ${wbUnit.unitId}!`, "success");
    }
    touchStreak();
    saveState();
  };

  // Bind Unit Dropdown & Prev/Next Navigation
  document.getElementById("thUnitDropBtn")?.addEventListener("click", ev => {
    ev.stopPropagation();
    playKeyClick();
    uiState.theoryUnitDropdownOpen = !uiState.theoryUnitDropdownOpen;
    renderWorkbookView();
  });
  el.querySelectorAll(".th-pick-unit-btn").forEach(btn => btn.addEventListener("click", () => {
    playKeyClick();
    uiState.activeTheoryUnit = Number(btn.dataset.pickUnit || 1);
    uiState.theoryUnitDropdownOpen = false;
    renderWorkbookView();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }));
  document.getElementById("thPrevUnitBtn")?.addEventListener("click", () => {
    if (wbUnit.unitId > 1) {
      playKeyClick();
      uiState.activeTheoryUnit = wbUnit.unitId - 1;
      uiState.theoryUnitDropdownOpen = false;
      renderWorkbookView();
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  });
  document.getElementById("thNextUnitBtn")?.addEventListener("click", () => {
    if (wbUnit.unitId < units.length) {
      playKeyClick();
      uiState.activeTheoryUnit = wbUnit.unitId + 1;
      uiState.theoryUnitDropdownOpen = false;
      renderWorkbookView();
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  });

  // Close dropdown on outside click
  if (uiState.theoryUnitDropdownOpen) {
    const closeDrop = (ev) => {
      const wrap = document.getElementById("thUnitDropWrap");
      if (wrap && !wrap.contains(ev.target)) {
        uiState.theoryUnitDropdownOpen = false;
        document.removeEventListener("click", closeDrop);
        renderWorkbookView();
      }
    };
    setTimeout(() => document.addEventListener("click", closeDrop), 0);
  }

  // Smooth Anchor Jump Links
  el.querySelectorAll(".th-anchor-link").forEach(link => link.addEventListener("click", ev => {
    const href = link.getAttribute("href");
    if (href && href.startsWith("#")) {
      ev.preventDefault();
      document.querySelector(href)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }));

  // Notes Drawer Toggle & Auto-Save
  document.getElementById("thToggleNoteBtn")?.addEventListener("click", () => {
    playKeyClick();
    uiState.theoryNoteDrawerOpen = !uiState.theoryNoteDrawerOpen;
    renderWorkbookView();
  });
  document.getElementById("thUnitNoteTextarea")?.addEventListener("input", e => {
    if (!appState.theoryNotes) appState.theoryNotes = {};
    appState.theoryNotes[wbUnit.unitId] = e.target.value;
    saveStateDebounced(220);
  });

  // Audio Examples Speaker & Hide/Show Vietnamese Toggle
  el.querySelectorAll(".wb-speak-btn").forEach(btn => btn.addEventListener("click", () => {
    speakEnglish(btn.dataset.wbSpeak || "", appState.accent, 0.94);
  }));
  document.getElementById("thToggleViBtn")?.addEventListener("click", () => {
    playKeyClick();
    uiState.theoryHideVi = !uiState.theoryHideVi;
    studioSession.revealedViIdx = {};
    renderWorkbookView();
  });
  el.querySelectorAll(".th-peek-vi-btn").forEach(btn => btn.addEventListener("click", () => {
    playKeyClick();
    studioSession.revealedViIdx[btn.dataset.peekVi] = true;
    renderWorkbookView();
  }));

  // Related Unit Links at Bottom of Left Column
  el.querySelectorAll(".th-related-btn").forEach(btn => btn.addEventListener("click", () => {
    playKeyClick();
    uiState.activeTheoryUnit = Number(btn.dataset.jumpRelated || 1);
    uiState.theoryUnitDropdownOpen = false;
    renderWorkbookView();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }));

  // Right Column: 3-Level Practice Tabs & Reset & Quiz CTA
  el.querySelectorAll(".th-ptab-btn").forEach(btn => btn.addEventListener("click", () => {
    playKeyClick();
    uiState.theoryPracticeTab = btn.dataset.ptab;
    renderWorkbookView();
  }));
  document.getElementById("thResetPracticeBtn")?.addEventListener("click", () => {
    playKeyClick();
    const wp = ensureProgressStore();
    wp.theoryAnswers[wbUnit.unitId] = {};
    delete wp.completedUnits[wbUnit.unitId];
    studioSession.fixPickedSeg = {};
    saveState();
    renderWorkbookView();
  });
  document.getElementById("thGoQuizCtaBtn")?.addEventListener("click", e => {
    const u = String(e.currentTarget.dataset.unit || wbUnit.unitId);
    uiState.quizFilter = { unit: u, type: "all", set: "all" };
    uiState.quizCurrentIdx = 0;
    uiState.quizListPage = 0;
    appHooks.switchTab("quiz");
  });

  // Level 1: Recognize MCQ Handlers
  el.querySelectorAll(".th-mcq-btn").forEach(btn => btn.addEventListener("click", () => {
    const qid = btn.dataset.thMcq;
    const oi = Number(btn.dataset.opt);
    const ex = curStats.bundle.recognize.find(q => q.id === qid);
    if (!ex) return;
    const correct = oi === ex.answer;
    if (correct) playCorrectSound(); else playWrongSound();
    saveAnswerAndCheck(qid, { answer: oi, correct });
    renderWorkbookView();
  }));

  // Level 2: Apply Fill-in-the-blank Handlers
  el.querySelectorAll(".th-fill-check").forEach(btn => btn.addEventListener("click", () => {
    const qid = btn.dataset.thFillCheck;
    const ex = curStats.bundle.apply.find(q => q.id === qid);
    const inp = el.querySelector(`.th-fill-input[data-th-fill-input="${qid}"]`);
    if (!ex || !inp) return;
    const raw = inp.value;
    if (!raw.trim()) {
      showToast("Hãy nhập đáp án trước khi kiểm tra!", "info");
      inp.focus();
      return;
    }
    const norm = normalizeTyped(raw);
    const accepted = (ex.accepted || []).map(normalizeTyped);
    const correct = accepted.includes(norm);
    if (correct) playCorrectSound(); else playWrongSound();
    saveAnswerAndCheck(qid, { rawInput: raw, correct });
    renderWorkbookView();
  }));
  el.querySelectorAll(".th-fill-input").forEach(inp => inp.addEventListener("keydown", e => {
    if (e.key === "Enter") {
      e.preventDefault();
      el.querySelector(`.th-fill-check[data-th-fill-check="${inp.dataset.thFillInput}"]`)?.click();
    } else if (e.key.length === 1 || e.key === "Backspace" || e.key === " ") {
      playKeyClick(e.key);
    }
  }));

  // Level 3: Error Identification (Step 1) + Rewrite Correction (Step 2)
  el.querySelectorAll(".th-fix-seg-btn").forEach(btn => btn.addEventListener("click", () => {
    const fid = btn.dataset.fixId;
    const si = Number(btn.dataset.segIdx);
    const fx = curStats.bundle.fix.find(x => x.id === fid);
    if (!fx) return;
    studioSession.fixPickedSeg[fid] = si;
    if (si === fx.errorIndex) playCorrectSound(); else playWrongSound();
    renderWorkbookView();
    if (si === fx.errorIndex) {
      el.querySelector(`.th-fix-input[data-th-fix-input="${fid}"]`)?.focus();
    }
  }));
  el.querySelectorAll(".th-fix-check").forEach(btn => btn.addEventListener("click", () => {
    const fid = btn.dataset.thFixCheck;
    const fx = curStats.bundle.fix.find(x => x.id === fid);
    const inp = el.querySelector(`.th-fix-input[data-th-fix-input="${fid}"]`);
    if (!fx || !inp) return;
    const raw = inp.value;
    if (!raw.trim()) {
      showToast("Hãy gõ lại từ/câu đã sửa lỗi!", "info");
      inp.focus();
      return;
    }
    const norm = normalizeTyped(raw);
    const accepted = (fx.acceptedFixes || []).map(normalizeTyped);
    const correct = accepted.includes(norm);
    if (correct) playCorrectSound(); else playWrongSound();
    saveAnswerAndCheck(fid, { pickedIdx: fx.errorIndex, rawInput: raw, correct });
    renderWorkbookView();
  }));
  el.querySelectorAll(".th-fix-input").forEach(inp => inp.addEventListener("keydown", e => {
    if (e.key === "Enter") {
      e.preventDefault();
      el.querySelector(`.th-fix-check[data-th-fix-check="${inp.dataset.thFixInput}"]`)?.click();
    } else if (e.key.length === 1 || e.key === "Backspace" || e.key === " ") {
      playKeyClick(e.key);
    }
  }));
}
