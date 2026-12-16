import { db } from "../core/data-loader.js";
import { appState, uiState, appHooks, touchStreak, saveState, saveStateDebounced } from "../core/store.js";
import { playKeyClick, playCorrectSound, playWrongSound, playStageCompleteSound, speakEnglish } from "../core/audio.js";
import { escapeHtml, stripHtml, showToast } from "../core/dom.js";
import { THEORY_STUDIO_META } from "../data/theory-studio-meta.js";
import { renderSkillSticker } from "../core/nyan-art.js";

// ============================================================================
// DUAL-TRACK THEORY WORKSPACE (58% 4-Tab Learning | 42% Sticky 3-Level Practice)
// + 1-SCREEN BENTO GRID CHEATSHEET DRAWER (Unit 1–10)
// - Semantic Dual-Track Colors:
//   Track A (Teal #0F766E / #F0FDFA / #CCFBF1) vs. Track B (Terracotta #C2592B / #FFF7ED / #FFEDD5)
//   Exceptions (Amber #B45309 / #FFFBEB / #FDE68A) | Traps (Coral #BE123C / #FFF1F2 / #FECDD3)
// - Left 58%: 4 Independent Tabs (1. Bản chất | 2. Công thức | 3. Ví dụ | 4. Bẫy đề thi)
// - Slide-over Bento Cheatsheet Drawer (4 blocks: Mindset, Formulas, Contrast, Top Traps)
// - Right 42% (Sticky): 3-Level Practice + Cross-Tab Rule Jump + Tiered Progress + Quiz CTA
// ============================================================================

const studioSession = {
  revealedViIdx: {}, // `${unitId}_${exIdx}` -> true (click/tap toggle when Active Recall blur is on)
  fixPickedSeg: {},  // `${fixId}` -> selected segment index
  cheatsheetEscBound: false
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

function formatRichInline(raw, track = "neutral") {
  if (!raw) return "";
  const defaultCodeCls = track === "a" ? "dt-code-a" : track === "b" ? "dt-code-b" : track === "slate" ? "dt-code-neutral" : "notion-inline-code";
  return String(raw)
    .replace(/✓/g, '<span class="text-[#047857] font-extrabold">✓</span>')
    .replace(/✗/g, '<span class="text-[#BE123C] font-extrabold">✗</span>')
    .replace(/→/g, '<span class="text-[#C2592B] font-bold mx-0.5">→</span>')
    .replace(/<strong>\s*★\s*([^<]+)<\/strong>/g, '<strong class="notion-exc-mark"><span class="text-[#B45309] mr-0.5">★</span>$1</strong>')
    .replace(/<code>\s*★\s*([^<]+)<\/code>/g, '<code class="notion-exc-mark font-mono text-[0.86em]"><span class="text-[#B45309] mr-0.5">★</span>$1</code>')
    .replace(/★/g, '<span class="text-[#B45309] font-bold">★</span>')
    .replace(/<code>(.*?)<\/code>/g, (_, inner) => {
      const plain = String(inner || "").trim();
      let cls = defaultCodeCls;
      if (track === "neutral") {
        if (/^V-ing$/i.test(plain)) cls = "dt-code-a";
        else if (/^to-V$/i.test(plain)) cls = "dt-code-b";
      }
      return `<code class="${cls}">${inner}</code>`;
    });
}

function detectFormulaPartTrack(part, fallbackTrack = "a") {
  const s = String(part || "");
  const hasVing = /\bV-ing\b/i.test(s);
  const hasToV = /\bto-V\b/i.test(s);
  if (hasVing && !hasToV) return "a";
  if (hasToV && !hasVing) return "b";
  return fallbackTrack;
}

/**
 * Deduplicate inline exception notes inside comparison table cells when a dedicated
 * Exception Warning Card is rendered directly below the table.
 */
function cleanDeduplicatedCell(raw, hasExceptionCard) {
  let s = String(raw || "");
  if (hasExceptionCard) {
    s = s.replace(/\s*<strong>\s*⚠[\s\S]*$/i, "").trim();
    s = s.replace(/\.\s*$/, "");
  }
  return s;
}

function formatFormulaTrackLine(line, track = "a") {
  const symCls = track === "a" ? "dt-sym-a" : track === "b" ? "dt-sym-b" : "notion-sym";
  let esc = String(line || "").trim();
  const tokenRe = /(?<![A-Za-z0-9_])(V-ing|to-V|V-bare|V2\/ed|V3\/ed|V1|Have\/Has|have\/has|haven't\/hasn't|Do\/Does\/Did|didn't|was\/were|won't|be going to|would rather|would like|used to|be\/get used to|in order not to|in order to|as\.\.\.as|as \.\.\. as|had better|be supposed to|ought to|NOT|NEVER|FOR|SINCE|WHEN|WHILE|ANY|SOME|IF|If|BE|Prep|Adj|Adv|Noun|N)(?![A-Za-z0-9_])/g;
  esc = esc
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/✓/g, '<span class="text-[#047857] font-extrabold">✓</span>')
    .replace(/✗/g, '<span class="text-[#BE123C] font-extrabold">✗</span>')
    .replace(/→/g, `<span class="${symCls} mx-0.5">→</span>`)
    .replace(/≠/g, '<span class="text-[#BE123C] font-bold mx-1">≠</span>')
    .replace(/(?<![A-Za-z0-9_])S\s*\+/g, `<span class="${symCls}">S +</span>`)
    .replace(tokenRe, `<span class="${symCls}">$1</span>`);
  return esc;
}

/**
 * Determine whether a highlighted <u>...</u> phrase in an example belongs to Track B (Terracotta)
 * or Track A (Teal) for instant visual color-coding.
 */
function styleExampleEnglish(enHtml, note = "", unitId = 1) {
  const lowerNote = String(note || "").toLowerCase();
  return String(enHtml || "").replace(/<u>(.*?)<\/u>/g, (_, inner) => {
    const plain = stripHtml(inner).trim().toLowerCase();
    let isTrackB = false;
    if (unitId === 1) {
      isTrackB = /^(not |never )?to\s+/.test(plain) || (lowerNote.includes("to-v") && !lowerNote.includes("v-ing") && !plain.endsWith("ing"));
    } else if (unitId === 2) {
      isTrackB = /\b(have|has|haven't|hasn't|'ve|'s)\b/.test(plain) || lowerNote.includes("present perfect") || lowerNote.includes("hoàn thành");
    } else if (unitId === 3) {
      isTrackB = /\b(since|would like|'d like)\b/.test(plain) || lowerNote.includes("since") || lowerNote.includes("would like");
    } else if (unitId === 4) {
      isTrackB = /\b(going to|if|won't)\b/.test(plain) || lowerNote.includes("going to") || lowerNote.includes("conditional");
    } else if (unitId === 6) {
      isTrackB = /\b(am|is|are|was|were|get|got|getting)\s+used to\b/.test(plain) || lowerNote.includes("be/get used");
    } else if (unitId === 9) {
      isTrackB = /\b(is|are|was|were|been|be)\s+\w+(ed|en|t)\b/.test(plain) || lowerNote.includes("bị động") || lowerNote.includes("passive");
    } else {
      isTrackB = /^(not |never )?to\s+/.test(plain) || lowerNote.includes("phủ định") || lowerNote.includes("vs.");
    }
    return `<span class="${isTrackB ? "dt-hl-b" : "dt-hl-a"}">${inner}</span>`;
  });
}

function classifyExample(ex, unitId) {
  const note = String(ex.note || "").toLowerCase();
  if (/ngoại lệ|exception|bẫy|cấm/.test(note)) return { key: "exception", label: "Ngoại lệ" };
  if (/phủ định|not\s*\+|never\s*\+|didn't|haven't|won't/.test(note)) return { key: "negative", label: "Phủ định" };
  if (/vs\.|đổi nghĩa|phân biệt|khác/.test(note)) return { key: "contrast", label: unitId === 1 ? "Đổi nghĩa" : "Đối lập" };
  if (/parallel|song song|writing|conjunction|tổ chức/.test(note)) return { key: "parallel", label: unitId === 1 ? "Song song" : "Viết câu" };
  return { key: "core", label: "Cốt lõi" };
}

function getExampleNoteChipClass(note = "", unitId = 1) {
  const n = String(note || "").toLowerCase();
  if (/ngoại lệ|exception|bẫy/.test(n)) return "bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]";
  if (unitId === 1) {
    if (n.includes("v-ing") && !n.includes("to-v")) return "bg-[#F0FDFA] border-[#CCFBF1] text-[#0F766E]";
    if (n.includes("to-v") && !n.includes("v-ing")) return "bg-[#FFF7ED] border-[#FFEDD5] text-[#C2592B]";
  }
  return "bg-white border-[#E7E5E4] text-[#57534E]";
}

/**
 * Parse a trap string into structured Title + Prose + distinct Do (✓) / Don't (✗) rows when present.
 */
function parseTrapCard(rawTrap, idx) {
  const text = String(rawTrap || "").trim();
  const colonIdx = text.indexOf(":");
  const parenIdx = text.indexOf("(");
  let heading = "";
  let body = text;

  if (colonIdx > 4 && colonIdx < 68 && (parenIdx === -1 || colonIdx < parenIdx)) {
    heading = text.slice(0, colonIdx).trim();
    body = text.slice(colonIdx + 1).trim();
  } else if (parenIdx > 8 && parenIdx < 80) {
    heading = text.slice(0, parenIdx).trim();
    body = text.slice(parenIdx).trim();
  } else {
    heading = text.length > 64 ? `${text.slice(0, 62).trim()}…` : text;
    body = text.length > 64 ? text : "";
  }

  // Capitalize first letter of prose body cleanly
  if (body && /^[a-zà-ỹ]/.test(body)) {
    body = body.charAt(0).toUpperCase() + body.slice(1);
  }

  // Extract structured (✓ ... | ✗ ...) block if present for crisp 2-row Do / Don't display
  let doText = "";
  let dontText = "";
  let leadBody = body;
  const pairMatch = body.match(/\(([^()]*✓[^()]*\|[^()]*✗[^()]*)\)\.?$/);
  if (pairMatch) {
    leadBody = body.slice(0, pairMatch.index).trim().replace(/[.:;]+$/, "");
    const segs = pairMatch[1].split("|").map(s => s.trim());
    const doSeg = segs.find(s => s.includes("✓"));
    const dontSeg = segs.find(s => s.includes("✗"));
    if (doSeg) doText = doSeg.replace(/^✓\s*/, "").trim();
    if (dontSeg) dontText = dontSeg.replace(/^✗\s*/, "").trim();
  }

  const formattedLead = leadBody
    ? formatRichInline(leadBody, "neutral").replace(
        /(<span class="text-\[#BE123C\] font-extrabold">✗<\/span>\s*)([^|•)<]+)/g,
        '$1<span class="line-through decoration-[#BE123C]/70 text-[#9F1239]">$2</span>'
      )
    : "";

  return { heading, formattedLead, doText, dontText };
}

function buildUnitPracticeBundle(wbUnit) {
  const spreads = wbUnit?.spreads || [];
  const mcqs = [];
  const fills = [];
  const orderedSpreads = [
    ...spreads.filter(s => s.spreadIndex <= 3),
    ...spreads.filter(s => s.spreadIndex > 3)
  ];
  for (const sp of orderedSpreads) {
    for (const ex of (sp.rightPage?.exercises || [])) {
      const qLower = `${ex.question || ""} ${ex.explanation || ""}`.toLowerCase();
      const isExc = /suggest|avoid|consider|postpone|risk|anticipate|mind|ngoại lệ/.test(qLower);
      if (ex.type === "fill" && fills.length < 4) {
        fills.push({
          ...ex,
          ruleTab: isExc ? "mindset" : sp.spreadIndex === 1 ? "mindset" : "formulas",
          ruleTarget: isExc ? "#sec-exceptions" : sp.spreadIndex === 1 ? "#sec-mindset" : "#sec-formulas",
          ruleLabel: isExc ? "quy tắc Ngoại lệ" : sp.spreadIndex === 1 ? "Bản chất" : "Công thức"
        });
      } else if (ex.type !== "fill" && mcqs.length < 4) {
        mcqs.push({
          ...ex,
          ruleTab: isExc ? "mindset" : sp.spreadIndex === 1 ? "mindset" : sp.spreadIndex === 3 ? "traps" : "formulas",
          ruleTarget: isExc ? "#sec-exceptions" : sp.spreadIndex === 1 ? "#sec-mindset" : sp.spreadIndex === 3 ? "#sec-traps" : "#sec-formulas",
          ruleLabel: isExc ? "quy tắc Ngoại lệ" : sp.spreadIndex === 1 ? "Bản chất" : sp.spreadIndex === 3 ? "Bẫy đề thi" : "Công thức"
        });
      }
    }
  }
  const meta = THEORY_STUDIO_META[wbUnit.unitId] || {};
  const fixes = (Array.isArray(meta.errorFixes) ? meta.errorFixes : []).map(fx => {
    const ref = fx.ruleRef || "#sec-traps";
    const ruleTab = ref === "#sec-mindset" ? "mindset" : ref === "#sec-formulas" ? "formulas" : "traps";
    return { ...fx, ruleTab, ruleTarget: ref };
  });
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

// ============================================================================
// TAB 1: BẢN CHẤT & BẢNG ĐỐI CHIẾU 2 LUỒNG (ZERO DUPLICATION)
// ============================================================================
function renderTabMindset(theoryUnit, wbUnit) {
  const cm = theoryUnit?.coreMindset;
  if (!cm || !Array.isArray(cm.rows) || !cm.rows.length) {
    const sp1 = wbUnit.spreads?.[0];
    return `
      <section id="sec-mindset" class="space-y-4 animate-fade-slide">
        <div>
          <div class="text-[11px] font-bold uppercase tracking-widest text-[#787774]">Tab 1 · Bản chất &amp; Tư duy gốc</div>
          <h2 class="text-[20px] sm:text-[22px] font-black text-[#1C1917] tracking-tight mt-0.5">${escapeHtml(sp1?.leftPage?.heading || wbUnit.title)}</h2>
        </div>
        <blockquote class="notion-quote text-[14px] text-[#333333] leading-relaxed">${formatRichInline(sp1?.leftPage?.intro || "")}</blockquote>
      </section>
    `;
  }

  const cols = Array.isArray(cm.columns) && cm.columns.length === 3 ? cm.columns : ["Tiêu chí", "Luồng A", "Luồng B"];
  const hasExc = !!cm.exceptions;

  return `
    <section id="sec-mindset" class="space-y-4">
      <div class="space-y-1">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span class="text-[11px] font-bold uppercase tracking-widest text-[#787774]">Tab 1 · Bản chất &amp; Bảng đối chiếu</span>
          <div class="inline-flex items-center gap-1.5 text-[11px] font-bold">
            <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#F0FDFA] text-[#0F766E] border border-[#CCFBF1]">
              <span class="w-1.5 h-1.5 rounded-full bg-[#0F766E]"></span>${escapeHtml(cols[1])}
            </span>
            <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FFF7ED] text-[#C2592B] border border-[#FFEDD5]">
              <span class="w-1.5 h-1.5 rounded-full bg-[#C2592B]"></span>${escapeHtml(cols[2])}
            </span>
          </div>
        </div>
        <h2 class="text-[20px] sm:text-[22px] font-black text-[#1C1917] tracking-tight leading-snug">${escapeHtml(cm.title)}</h2>
      </div>

      <!-- 1. Compact Why-Rule Logic Flow -->
      ${cm.whyRule ? `
        <div class="rounded-xl bg-[#FAF8F5] border border-[#E7E5E4] border-l-[3px] border-l-[#0F766E] px-4 py-3 space-y-1.5">
          <div class="text-[13px] font-extrabold text-[#1C1917]">${escapeHtml(cm.whyRule.title)}</div>
          <ul class="space-y-1 text-[13px] text-[#333333] leading-relaxed">
            ${(cm.whyRule.points || []).map(pt => `
              <li class="flex items-start gap-2">
                <span class="text-[#0F766E] font-bold shrink-0">→</span>
                <span>${formatRichInline(pt, wbUnit.unitId === 1 ? "a" : "neutral")}</span>
              </li>
            `).join("")}
          </ul>
        </div>
      ` : ""}

      <!-- 2. Dual-Track Semantic Comparison Table (Deduplicated!) -->
      <div class="overflow-x-auto">
        <table class="dt-table">
          <thead>
            <tr>
              <th class="dt-th-neutral w-[20%] min-w-[96px]">${escapeHtml(cols[0])}</th>
              <th class="dt-th-a w-[40%]">
                <span class="inline-flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-[#0F766E] shrink-0"></span>${escapeHtml(cols[1])}</span>
              </th>
              <th class="dt-th-b w-[40%]">
                <span class="inline-flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-[#C2592B] shrink-0"></span>${escapeHtml(cols[2])}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            ${cm.rows.map(r => `
              <tr>
                <td class="font-bold text-[#1C1917] bg-[#FAF8F5]">${escapeHtml(r.label)}</td>
                <td class="dt-col-a bg-[#F0FDFA]/30 text-[#1C1917] leading-relaxed">${formatRichInline(cleanDeduplicatedCell(r.left, hasExc), "a")}</td>
                <td class="dt-col-b bg-[#FFF7ED]/30 text-[#1C1917] leading-relaxed">${formatRichInline(cleanDeduplicatedCell(r.right, hasExc), "b")}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>

      <!-- 3. Single Unified Exception Warning Card (Amber) -->
      ${cm.exceptions ? `
        <div id="sec-exceptions" class="rounded-xl bg-[#FFFBEB] border border-[#FDE68A] px-4 py-3.5 flex items-start gap-3 transition">
          <span class="text-[17px] leading-none shrink-0 mt-0.5 select-none" aria-hidden="true">💡</span>
          <div class="min-w-0 space-y-1">
            <div class="text-[13px] font-extrabold text-[#B45309]">${formatRichInline(cm.exceptions.title)}</div>
            <p class="text-[13px] text-[#333333] leading-relaxed">${formatRichInline(cm.exceptions.text)}</p>
          </div>
        </div>
      ` : ""}
    </section>
  `;
}

// ============================================================================
// TAB 2: MA TRẬN CÔNG THỨC 2×2 + QUY TẮC NHANH + BẢNG ĐỐI CHIẾU MỞ RỘNG
// ============================================================================
function renderTabFormulas(wbUnit, meta) {
  const forms = meta.forms || [];
  const kindMeta = {
    "+": { badge: "bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]", label: "Khẳng định" },
    "-": { badge: "bg-[#FFF1F2] text-[#BE123C] border-[#FECDD3]", label: "Phủ định" },
    "?": { badge: "bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]", label: "Nghi vấn" },
    "⚡": { badge: "bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]", label: "Quy tắc & Viết tắt" }
  };

  const sp2Tables = (wbUnit.spreads?.[1]?.leftPage?.blocks || []).filter(b => b.type === "comparison_table").slice(0, 1);
  const spellingItems = meta.spellingBox?.items || [];

  return `
    <section id="sec-formulas" class="space-y-5">
      <div class="space-y-0.5">
        <div class="text-[11px] font-bold uppercase tracking-widest text-[#787774]">Tab 2 · Ma trận công thức &amp; Quy tắc nhanh</div>
        <h2 class="text-[20px] sm:text-[22px] font-black text-[#1C1917] tracking-tight">Lưới công thức 2×2 phân luồng màu</h2>
      </div>

      <!-- 1. 2x2 Formula Matrix Grid (Content-aware Dual-Track Teal vs Terracotta!) -->
      <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
        ${forms.map(f => {
          const km = kindMeta[f.kind] || kindMeta["⚡"];
          const parts = String(f.formula || "").split(/\s+\|\s+/).map(s => s.trim()).filter(Boolean);
          return `
            <div class="rounded-xl bg-[#FAF8F5] border border-[#E7E5E4] p-3.5 flex flex-col justify-between gap-2.5">
              <div class="space-y-2">
                <div class="flex items-center gap-2">
                  <span class="w-5 h-5 rounded-md border ${km.badge} font-mono text-[11px] font-black inline-flex items-center justify-center shrink-0">${escapeHtml(f.kind)}</span>
                  <span class="text-[11px] font-extrabold uppercase tracking-wider text-[#57534E]">${escapeHtml(f.label)}</span>
                </div>
                <div class="space-y-1.5 font-mono text-[12.5px] leading-snug text-[#1C1917]">
                  ${parts.map((part, pi) => {
                    const tr = detectFormulaPartTrack(part, pi === 0 ? "a" : "b");
                    const isA = tr === "a";
                    return `
                      <div class="flex items-start gap-2 rounded-lg px-2.5 py-1.5 border ${
                        isA ? "bg-[#F0FDFA]/85 border-[#CCFBF1]" : "bg-[#FFF7ED]/85 border-[#FFEDD5]"
                      }">
                        <span class="w-2 h-2 rounded-full ${isA ? "bg-[#0F766E]" : "bg-[#C2592B]"} shrink-0 mt-1.5" aria-hidden="true"></span>
                        <span class="min-w-0 break-words font-semibold">${formatFormulaTrackLine(part, tr)}</span>
                      </div>
                    `;
                  }).join("")}
                </div>
              </div>
              <div class="text-[12.5px] italic text-[#57534E] leading-relaxed pt-1 border-t border-[#E7E5E4]/80">
                ${formatRichInline(f.ex, "slate")}
              </div>
            </div>
          `;
        }).join("")}
      </div>

      <!-- 2. Compact Horizontal Spelling / Quick Rules Cards (Neutral Slate Pills) -->
      ${spellingItems.length ? `
        <div class="space-y-2">
          <div class="text-[11.5px] font-extrabold uppercase tracking-wider text-[#787774]">${escapeHtml(meta.spellingBox.title)}</div>
          <div class="grid grid-cols-1 ${spellingItems.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2"} gap-2.5">
            ${spellingItems.map(it => `
              <div class="rounded-xl bg-[#FAF8F5] border border-[#E7E5E4] px-3 py-2.5 text-[12.5px] text-[#333333] leading-relaxed">
                ${formatRichInline(it, "slate")}
              </div>
            `).join("")}
          </div>
        </div>
      ` : ""}

      <!-- 3. Key Contrast Table (e.g., 4 Verbs Changing Meaning in Unit 1) -->
      ${sp2Tables.map(tb => {
        const headers = tb.headers || [];
        const isDual3Col = headers.length === 3;
        return `
          <div class="space-y-2">
            <div class="text-[11.5px] font-extrabold uppercase tracking-wider text-[#787774]">${escapeHtml(tb.title || "Bảng đối chiếu mở rộng")}</div>
            <div class="overflow-x-auto">
              <table class="dt-table">
                <thead>
                  <tr>
                    ${headers.map((h, hi) => `
                      <th class="${isDual3Col ? (hi === 0 ? "dt-th-neutral w-[20%]" : hi === 1 ? "dt-th-a w-[40%]" : "dt-th-b w-[40%]") : "dt-th-neutral"}">${escapeHtml(h)}</th>
                    `).join("")}
                  </tr>
                </thead>
                <tbody>
                  ${(tb.rows || []).map(row => `
                    <tr>
                      ${row.map((cell, ci) => {
                        if (ci === 0) return `<td class="font-bold text-[#1C1917] bg-[#FAF8F5]">${formatRichInline(cell)}</td>`;
                        if (isDual3Col && ci === 1) return `<td class="dt-col-a bg-[#F0FDFA]/25 text-[#1C1917] leading-relaxed">${formatRichInline(cell, "a")}</td>`;
                        if (isDual3Col && ci === 2) return `<td class="dt-col-b bg-[#FFF7ED]/25 text-[#1C1917] leading-relaxed">${formatRichInline(cell, "b")}</td>`;
                        return `<td class="text-[#333333] leading-relaxed">${formatRichInline(cell)}</td>`;
                      }).join("")}
                    </tr>
                  `).join("")}
                </tbody>
              </table>
            </div>
          </div>
        `;
      }).join("")}
    </section>
  `;
}

// ============================================================================
// TAB 3: PHÒNG LUYỆN VÍ DỤ TƯƠNG TÁC (FILTER CHIPS + ACTIVE RECALL BLUR)
// ============================================================================
function renderTabExamples(wbUnit) {
  const rawExamples = [];
  (wbUnit.spreads || []).slice(0, 3).forEach(sp => {
    (sp.rightPage?.audioExamples || []).forEach(ex => rawExamples.push(ex));
  });

  const enriched = rawExamples.map((ex, idx) => {
    const cat = classifyExample(ex, wbUnit.unitId);
    return { ...ex, idx, catKey: cat.key, catLabel: cat.label };
  });

  // Build available filter chips dynamically (max 5 clean chips -> single row on desktop!)
  const catOrder = ["core", "exception", "negative", "contrast", "parallel"];
  const chipCounts = {};
  const chipLabels = {};
  enriched.forEach(item => {
    chipCounts[item.catKey] = (chipCounts[item.catKey] || 0) + 1;
    chipLabels[item.catKey] = item.catLabel;
  });
  const activeFilter = uiState.theoryExampleFilter || "all";
  const validFilter = activeFilter === "all" || chipCounts[activeFilter] ? activeFilter : "all";
  const visible = validFilter === "all" ? enriched : enriched.filter(x => x.catKey === validFilter);
  const hideVi = !!uiState.theoryHideVi;

  return `
    <section id="sec-examples" class="space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-2.5">
        <div class="space-y-0.5">
          <div class="text-[11px] font-bold uppercase tracking-widest text-[#787774]">Tab 3 · Phòng luyện ví dụ tương tác</div>
          <h2 class="text-[20px] sm:text-[22px] font-black text-[#1C1917] tracking-tight">Nghe phát âm &amp; Active Recall</h2>
        </div>

        <button id="thToggleViBtn" type="button" aria-pressed="${hideVi}"
          class="min-h-[34px] px-3 py-1 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 border transition ${
            hideVi
              ? "bg-[#1C1917] text-white border-[#1C1917]"
              : "bg-[#FAF8F5] hover:bg-[#F1EDE4] text-[#1C1917] border-[#E7E5E4]"
          }">
          <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-${hideVi ? "eye-off" : "eye"}"/></svg>
          <span>${hideVi ? "Đang che nghĩa (Di chuột/Chạm)" : "Che nghĩa tiếng Việt"}</span>
        </button>
      </div>

      <!-- Filter Chips (Compact single row on desktop) -->
      <div class="flex flex-wrap items-center gap-1.5">
        <button type="button" data-ex-filter="all"
          class="th-ex-filter-btn px-2.5 py-1 rounded-full text-[11px] font-bold border transition whitespace-nowrap ${
            validFilter === "all"
              ? "bg-[#1C1917] text-white border-[#1C1917]"
              : "bg-[#FAF8F5] hover:bg-[#F0ECE4] text-[#57534E] border-[#E7E5E4]"
          }">Tất cả (${enriched.length})</button>
        ${catOrder.filter(k => chipCounts[k]).map(k => `
          <button type="button" data-ex-filter="${k}"
            class="th-ex-filter-btn px-2.5 py-1 rounded-full text-[11px] font-bold border transition whitespace-nowrap ${
              validFilter === k
                ? "bg-[#0F766E] text-white border-[#0F766E]"
                : "bg-[#FAF8F5] hover:bg-[#F0ECE4] text-[#57534E] border-[#E7E5E4]"
            }">${escapeHtml(chipLabels[k])} (${chipCounts[k]})</button>
        `).join("")}
      </div>

      <!-- Dual-Track Example Cards with Semantic Note Chips & Blur-on-Recall -->
      <div class="space-y-2.5">
        ${visible.map(ex => {
          const plainEn = stripHtml(ex.en);
          const peekKey = `${wbUnit.unitId}_${ex.idx}`;
          const isRevealed = !!studioSession.revealedViIdx[peekKey];
          const noteChipCls = getExampleNoteChipClass(ex.note, wbUnit.unitId);
          return `
            <div data-ex-card="${peekKey}" class="dt-ex-card ${isRevealed ? "is-revealed" : ""} rounded-xl bg-[#FAF8F5]/80 hover:bg-[#FAF8F5] border border-[#E7E5E4] px-3.5 py-3 flex items-start gap-3 transition ${hideVi ? "cursor-pointer" : ""}">
              <button type="button" data-wb-speak="${escapeHtml(plainEn)}"
                class="wb-speak-btn w-8 h-8 rounded-lg bg-white hover:bg-[#F0FDFA] border border-[#E7E5E4] text-[#0F766E] inline-flex items-center justify-center shrink-0 mt-0.5 transition"
                title="Nghe phát âm câu mẫu">
                <svg class="w-4 h-4" aria-hidden="true"><use href="#i-volume-2"/></svg>
              </button>
              <div class="min-w-0 flex-1 space-y-1.5">
                <div class="text-[14.5px] text-[#1C1917] font-medium leading-relaxed">
                  ${styleExampleEnglish(ex.en, ex.note, wbUnit.unitId)}
                </div>
                <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px]">
                  <span class="text-[#57534E] ${hideVi ? "dt-vi-blur" : ""}">${escapeHtml(ex.vi || "")}</span>
                  ${ex.note ? `<span class="px-2 py-0.5 rounded-md border ${noteChipCls} text-[11px] font-bold">${escapeHtml(ex.note)}</span>` : ""}
                </div>
              </div>
            </div>
          `;
        }).join("")}
      </div>
    </section>
  `;
}

// ============================================================================
// TAB 4: RADAR BẪY ĐỀ THI (THẺ ĐÚNG ✓ / SAI ✗) + LIÊN THÔNG BÀI HỌC
// ============================================================================
function renderTabTraps(wbUnit, theoryUnit, meta) {
  const traps = (theoryUnit?.traps || []).slice(0, 3);
  const related = meta.relatedUnits || [];

  return `
    <section id="sec-traps" class="space-y-5">
      <div class="space-y-0.5">
        <div class="text-[11px] font-bold uppercase tracking-widest text-[#BE123C]">Tab 4 · Radar bẫy đề thi (${escapeHtml(wbUnit.code)})</div>
        <h2 class="text-[20px] sm:text-[22px] font-black text-[#1C1917] tracking-tight">${traps.length} bẫy mất điểm trực tiếp cần tránh</h2>
      </div>

      <!-- 3 Structured Do/Don't Contrast Trap Cards -->
      <div class="space-y-3">
        ${traps.map((t, i) => {
          const parsed = parseTrapCard(t, i);
          return `
            <div class="dt-trap-card rounded-xl bg-white border border-[#FECDD3] overflow-hidden">
              <div class="px-3.5 py-2 bg-[#FFF1F2] border-b border-[#FECDD3] flex items-center gap-2">
                <span class="px-2 py-0.5 rounded-md bg-[#BE123C] text-white font-mono text-[10.5px] font-black shrink-0">BẪY ${i + 1}</span>
                <span class="text-[13px] font-extrabold text-[#9F1239] truncate">${escapeHtml(parsed.heading)}</span>
              </div>
              <div class="px-4 py-3 space-y-2 text-[13.5px] text-[#1C1917] leading-relaxed">
                ${parsed.formattedLead ? `<div>${parsed.formattedLead}</div>` : ""}
                ${(parsed.doText || parsed.dontText) ? `
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5">
                    ${parsed.doText ? `
                      <div class="rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] px-3 py-2 text-[12.5px] text-[#065F46] flex items-start gap-2">
                        <span class="font-extrabold shrink-0">✓ Đúng:</span>
                        <span class="font-semibold">${formatRichInline(parsed.doText, "a")}</span>
                      </div>
                    ` : ""}
                    ${parsed.dontText ? `
                      <div class="rounded-lg bg-[#FFF1F2] border border-[#FECDD3] px-3 py-2 text-[12.5px] text-[#9F1239] flex items-start gap-2">
                        <span class="font-extrabold shrink-0">✗ Sai:</span>
                        <span class="line-through decoration-[#BE123C]/70">${formatRichInline(parsed.dontText, "slate")}</span>
                      </div>
                    ` : ""}
                  </div>
                ` : ""}
              </div>
            </div>
          `;
        }).join("")}
      </div>

      <!-- Footer Related Unit Cards -->
      ${related.length ? `
        <div class="space-y-2.5 pt-2 border-t border-[#E7E5E4]">
          <div class="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-[#787774]">
            <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-link-2"/></svg>
            <span>Liên thông bài học liên quan</span>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            ${related.map(rel => `
              <button type="button" data-jump-related="${rel.unit}" class="th-related-btn text-left px-4 py-3 rounded-xl bg-[#FAF8F5] hover:bg-[#F3EFE6] border border-[#E7E5E4] transition space-y-1 group">
                <div class="flex items-center justify-between gap-2">
                  <span class="text-[11px] font-extrabold uppercase tracking-wider text-[#0F766E]">UNIT ${rel.unit} →</span>
                  <span class="text-[11px] font-bold text-[#C2592B] group-hover:translate-x-0.5 transition">Mở bài</span>
                </div>
                <div class="font-extrabold text-[13.5px] text-[#1C1917]">${escapeHtml(rel.title)}</div>
                <div class="text-[12px] text-[#787774] leading-relaxed">${escapeHtml(rel.reason)}</div>
              </button>
            `).join("")}
          </div>
        </div>
      ` : ""}
    </section>
  `;
}

// ============================================================================
// 1-SCREEN BENTO GRID CHEATSHEET DRAWER (4 BLOCKS — WORKS FOR UNIT 1–10)
// ============================================================================
function renderBentoCheatsheetDrawer(wbUnit, theoryUnit, meta) {
  if (!uiState.theoryCheatsheetOpen) return "";

  const cm = theoryUnit?.coreMindset;
  const cols = cm && Array.isArray(cm.columns) && cm.columns.length === 3 ? cm.columns : ["Tiêu chí", "Luồng A", "Luồng B"];
  const mindsetRows = (cm?.rows || []).slice(0, 2);
  const forms = meta.forms || [];
  const spellingItems = (meta.spellingBox?.items || []).slice(0, 3);
  const sp2Table = (wbUnit.spreads?.[1]?.leftPage?.blocks || []).find(b => b.type === "comparison_table") || null;
  const traps = (theoryUnit?.traps || []).slice(0, 3);

  return `
    <div id="thCheatsheetOverlay" class="fixed inset-0 z-[90] bg-[#1C1917]/60 backdrop-blur-[2px] flex items-center justify-center p-2.5 sm:p-4 no-print" role="dialog" aria-modal="true" aria-label="Cheatsheet 1 trang ${escapeHtml(wbUnit.code)}">
      <div id="thCheatsheetCard" class="w-full max-w-[1060px] max-h-[94vh] bg-[#FAF8F5] border border-[#E7E5E4] rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        <!-- Drawer Top Bar (Mobile-safe stacked kicker so title NEVER truncates to "U..") -->
        <div class="px-3.5 sm:px-5 py-2.5 bg-white border-b border-[#E7E5E4] flex items-center justify-between gap-3 shrink-0">
          <div class="min-w-0 flex-1">
            <div class="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-[#C2592B]">
              <span>⚡ CHEATSHEET 1 TRANG</span>
            </div>
            <h3 class="text-sm sm:text-base font-black text-[#1C1917] truncate">Unit ${wbUnit.unitId}: ${escapeHtml(wbUnit.title)}</h3>
          </div>
          <button id="thCloseCheatsheetBtn" type="button" aria-label="Đóng Cheatsheet"
            class="min-h-[34px] px-2.5 sm:px-3 py-1 rounded-xl bg-[#FAF8F5] hover:bg-[#EFEAE0] border border-[#E7E5E4] text-xs font-extrabold text-[#1C1917] inline-flex items-center gap-1 shrink-0 transition">
            <span class="hidden sm:inline">Đóng (Esc)</span>
            <span class="sm:hidden">Đóng</span>
            <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-x"/></svg>
          </button>
        </div>

        <!-- 4-Block Bento Grid Body (Compact so all 4 blocks stay visible in 1 desktop screen!) -->
        <div class="p-3 sm:p-4 overflow-y-auto custom-scroll space-y-2.5">
          <!-- BLOCK 1 (FULL WIDTH): TƯ DUY 3 GIÂY -->
          <div class="dt-bento-card !p-3 space-y-2">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="text-[10.5px] font-black uppercase tracking-wider text-[#787774]">01 · Tư duy 3 giây (Trục cốt lõi)</span>
              <div class="inline-flex items-center gap-1.5 text-[11px] font-extrabold">
                <span class="px-2 py-0.5 rounded-md bg-[#F0FDFA] text-[#0F766E] border border-[#CCFBF1]">${escapeHtml(cols[1])}</span>
                <span class="text-[#787774]">vs.</span>
                <span class="px-2 py-0.5 rounded-md bg-[#FFF7ED] text-[#C2592B] border border-[#FFEDD5]">${escapeHtml(cols[2])}</span>
              </div>
            </div>
            ${mindsetRows.length ? `
              <div class="overflow-x-auto">
                <table class="dt-table dt-bento-table min-w-[440px]">
                  <thead>
                    <tr>
                      <th class="dt-th-neutral w-[18%]">${escapeHtml(cols[0])}</th>
                      <th class="dt-th-a w-[41%]">${escapeHtml(cols[1])}</th>
                      <th class="dt-th-b w-[41%]">${escapeHtml(cols[2])}</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${mindsetRows.map(r => `
                      <tr>
                        <td class="font-bold text-[#1C1917] bg-[#FAF8F5]">${escapeHtml(r.label)}</td>
                        <td class="dt-col-a bg-[#F0FDFA]/25">${formatRichInline(cleanDeduplicatedCell(r.left, true), "a")}</td>
                        <td class="dt-col-b bg-[#FFF7ED]/25">${formatRichInline(cleanDeduplicatedCell(r.right, true), "b")}</td>
                      </tr>
                    `).join("")}
                  </tbody>
                </table>
              </div>
            ` : `<p class="text-[12.5px] text-[#333333]">${escapeHtml(theoryUnit?.subtitle || wbUnit.title)}</p>`}
          </div>

          <!-- BLOCK 2 (LEFT 50%) & BLOCK 3 (RIGHT 50%) -->
          <div class="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
            <!-- BLOCK 2: CÔNG THỨC & QUY TẮC NHANH (DUAL-TRACK COLORED) -->
            <div class="dt-bento-card !p-3 space-y-2">
              <div class="text-[10.5px] font-black uppercase tracking-wider text-[#787774]">02 · Công thức &amp; Quy tắc nhanh</div>
              <div class="space-y-1.5">
                ${forms.map(f => {
                  const parts = String(f.formula || "").split(/\s+\|\s+/).map(s => s.trim()).filter(Boolean);
                  return `
                    <div class="rounded-lg bg-[#FAF8F5] border border-[#E7E5E4] px-2.5 py-1.5 space-y-0.5">
                      <div class="text-[10px] font-extrabold uppercase tracking-wide text-[#787774]">${escapeHtml(f.kind)} ${escapeHtml(f.label)}</div>
                      <div class="font-mono text-[11.5px] text-[#1C1917] font-semibold break-words leading-snug">
                        ${parts.map((p, pi) => {
                          const tr = detectFormulaPartTrack(p, pi === 0 ? "a" : "b");
                          return formatFormulaTrackLine(p, tr);
                        }).join('<span class="text-[#C6BEB0] mx-1.5">|</span>')}
                      </div>
                    </div>
                  `;
                }).join("")}
              </div>
              ${spellingItems.length ? `
                <div class="pt-1.5 border-t border-[#E7E5E4] space-y-1 text-[11.5px] text-[#333333]">
                  ${spellingItems.slice(0, 2).map(it => `<div class="leading-snug">• ${formatRichInline(it, "slate")}</div>`).join("")}
                </div>
              ` : ""}
            </div>

            <!-- BLOCK 3: BẢNG ĐỐI CHIẾU TRỌNG TÂM -->
            <div class="dt-bento-card !p-3 space-y-2 flex flex-col">
              <div class="text-[10.5px] font-black uppercase tracking-wider text-[#787774]">03 · ${escapeHtml(sp2Table?.title || "Điểm phân biệt trọng tâm")}</div>
              ${sp2Table ? `
                <div class="overflow-x-auto flex-1">
                  <table class="dt-table dt-bento-table min-w-[360px]">
                    <thead>
                      <tr>
                        ${(sp2Table.headers || []).map((h, hi) => `
                          <th class="${(sp2Table.headers || []).length === 3 ? (hi === 0 ? "dt-th-neutral" : hi === 1 ? "dt-th-a" : "dt-th-b") : "dt-th-neutral"}">${escapeHtml(h)}</th>
                        `).join("")}
                      </tr>
                    </thead>
                    <tbody>
                      ${(sp2Table.rows || []).map(row => `
                        <tr>
                          ${row.map((cell, ci) => `
                            <td class="${ci === 0 ? "font-bold text-[#1C1917] bg-[#FAF8F5]" : (sp2Table.headers || []).length === 3 && ci === 1 ? "dt-col-a bg-[#F0FDFA]/20" : (sp2Table.headers || []).length === 3 && ci === 2 ? "dt-col-b bg-[#FFF7ED]/20" : ""}">${formatRichInline(cell, ci === 1 ? "a" : ci === 2 ? "b" : "slate")}</td>
                          `).join("")}
                        </tr>
                      `).join("")}
                    </tbody>
                  </table>
                </div>
              ` : `<p class="text-xs text-[#787774]">Xem chi tiết tại Tab Công thức &amp; Ví dụ.</p>`}
            </div>
          </div>

          <!-- BLOCK 4 (FULL WIDTH - ROSE/AMBER ALERT): TOP NGOẠI LỆ & 3 BẪY MẤT ĐIỂM -->
          <div class="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-3 space-y-2">
            <div class="text-[11px] font-black uppercase tracking-wider text-[#B91C1C]">04 · Top ngoại lệ &amp; ${traps.length} bẫy mất điểm hay thi nhất</div>
            ${cm?.exceptions ? `
              <div class="rounded-lg bg-[#FFFBEB] border border-[#FDE68A] px-2.5 py-1.5 text-[12px] text-[#333333] leading-snug">
                <strong class="text-[#B45309]">💡 Ngoại lệ:</strong> ${formatRichInline(cm.exceptions.text)}
              </div>
            ` : ""}
            <ol class="space-y-1 text-[12px] text-[#1C1917] leading-snug">
              ${traps.map((t, i) => `
                <li class="flex items-start gap-2">
                  <span class="font-mono font-black text-[#B91C1C] shrink-0">${i + 1}.</span>
                  <span>${formatRichInline(t, "neutral")}</span>
                </li>
              `).join("")}
            </ol>
          </div>
        </div>
      </div>
    </div>
  `;
}

// ============================================================================
// RIGHT COLUMN (42%, STICKY): 3-LEVEL PARALLEL PRACTICE + CROSS-TAB RULE JUMP
// ============================================================================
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
        <div class="py-3.5 first:pt-1 last:pb-1 space-y-2.5">
          <div class="flex items-start gap-2">
            <span class="px-2 py-0.5 rounded-md bg-[#F0FDFA] border border-[#CCFBF1] text-[#0F766E] text-[11px] font-black shrink-0 mt-0.5">${idx + 1}</span>
            <div class="text-[13.5px] font-bold text-[#1C1917] leading-snug wb-prose">${formatRichInline(ex.question)}</div>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pl-7">
            ${(ex.options || []).map((opt, oi) => {
              const letter = ["A", "B", "C", "D"][oi] || String(oi + 1);
              const isSel = st && st.answer === oi;
              const isCorr = oi === ex.answer;
              let cls = "bg-[#FAF8F5] hover:bg-[#FFF7ED] border-[#E7E5E4] hover:border-[#C2592B] text-[#1C1917]";
              if (revealed) {
                if (isCorr) cls = "bg-[#ECFDF5] border-[#059669] text-[#047857] font-extrabold";
                else if (isSel && !isCorr) cls = "bg-[#FFF1F2] border-[#BE123C] text-[#9F1239] font-bold";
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
              st.correct ? "border-[#059669] bg-[#ECFDF5] text-[#065F46]" : "border-[#BE123C] bg-[#FFF1F2] text-[#9F1239]"
            }">
              <span><strong>${st.correct ? "✓ Chính xác!" : "✗ Chưa đúng!"}</strong> ${escapeHtml(ex.explanation || "")}</span>
              <button type="button" data-jump-tab="${ex.ruleTab || "mindset"}" data-jump-target="${ex.ruleTarget || "#sec-mindset"}"
                class="th-rule-jump-btn text-[11px] font-extrabold underline text-[#C2592B] hover:text-[#9A3412] shrink-0">
                Xem lại ${escapeHtml(ex.ruleLabel || "quy tắc")} ↗
              </button>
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
        <div class="py-3.5 first:pt-1 last:pb-1 space-y-2.5">
          <div class="flex items-start gap-2">
            <span class="px-2 py-0.5 rounded-md bg-[#FFFBEB] border border-[#FDE68A] text-[#B45309] text-[11px] font-black shrink-0 mt-0.5">${idx + 1}</span>
            <div class="text-[13.5px] font-bold text-[#1C1917] leading-snug wb-prose">${formatRichInline(ex.question)}</div>
          </div>
          <div class="pl-7 flex items-center gap-2">
            <input type="text" data-th-fill-input="${ex.id}" value="${escapeHtml(st?.rawInput || "")}"
              placeholder="${ex.hint ? `Gợi ý: ${escapeHtml(ex.hint)}` : "Nhập dạng đúng rồi Enter..."}"
              class="th-fill-input flex-1 min-w-0 px-3 py-2 rounded-xl bg-white border text-xs sm:text-[13px] font-bold focus:outline-none ${
                revealed
                  ? (st.correct ? "border-[#059669] bg-[#ECFDF5]/60 text-[#065F46]" : "border-[#BE123C] bg-[#FFF1F2]/60 text-[#9F1239]")
                  : "border-[#D6D3D1] focus:border-[#0F766E]"
              }" />
            <button type="button" data-th-fill-check="${ex.id}" class="th-fill-check nyan-amber-btn px-3.5 py-2 rounded-xl text-xs font-extrabold shrink-0">
              Kiểm tra
            </button>
          </div>
          ${revealed ? `
            <div class="ml-7 px-3 py-2 rounded-xl border-l-[3px] text-xs leading-relaxed space-y-1 ${
              st.correct ? "border-[#059669] bg-[#ECFDF5] text-[#065F46]" : "border-[#BE123C] bg-[#FFF1F2] text-[#9F1239]"
            }">
              <div><strong>${st.correct ? "✓ Chính xác!" : `✗ Đáp án chuẩn: ${(ex.accepted || []).join(" / ")}`}</strong> ${escapeHtml(ex.explanation || "")}</div>
              <button type="button" data-jump-tab="${ex.ruleTab || "formulas"}" data-jump-target="${ex.ruleTarget || "#sec-formulas"}"
                class="th-rule-jump-btn inline-block text-[11px] font-extrabold underline text-[#C2592B] hover:text-[#9A3412]">
                Xem lại ${escapeHtml(ex.ruleLabel || "công thức")} ↗
              </button>
            </div>
          ` : ""}
        </div>
      `;
    }).join("");
  } else {
    bodyHtml = bundle.fix.map((fx, idx) => {
      const st = ansMap[fx.id] || null;
      const pickedIdx = st?.pickedIdx !== undefined ? st.pickedIdx : studioSession.fixPickedSeg[fx.id];
      const foundError = pickedIdx === fx.errorIndex || !!st?.correct;
      const wrongPick = pickedIdx !== undefined && pickedIdx !== fx.errorIndex;

      return `
        <div class="py-3.5 first:pt-1 last:pb-1 space-y-2.5">
          <div class="flex items-start gap-2">
            <span class="px-2 py-0.5 rounded-md bg-[#FFF1F2] border border-[#FECDD3] text-[#BE123C] text-[11px] font-black shrink-0 mt-0.5">${idx + 1}</span>
            <div class="text-xs font-bold text-[#57534E] leading-snug">${escapeHtml(fx.prompt)}</div>
          </div>

          <div class="pl-7 flex flex-wrap items-center gap-1.5 p-2.5 rounded-xl bg-[#FAF8F5] border border-[#E7E5E4] leading-relaxed">
            ${fx.segments.map((seg, si) => {
              const isPicked = pickedIdx === si;
              const isErr = si === fx.errorIndex;
              let segCls = "bg-white hover:bg-[#FFF7ED] border-[#E7E5E4] text-[#1C1917]";
              if (foundError && isErr) {
                segCls = "bg-[#FFF1F2] border-[#BE123C] text-[#9F1239] line-through decoration-[#BE123C] decoration-2 font-extrabold";
              } else if (isPicked && !isErr) {
                segCls = "bg-[#FFFBEB] border-[#F59E0B] text-[#92400E]";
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
            <div class="ml-7 text-[11.5px] font-bold text-[#B45309] bg-[#FFFBEB] border border-[#FDE68A] px-3 py-1.5 rounded-xl">
              Đoạn này đúng ngữ pháp rồi — hãy thử chọn đoạn khác trong câu nhé!
            </div>
          ` : ""}

          ${foundError ? `
            <div class="pl-7 space-y-2 animate-fade-slide">
              <div class="text-[11.5px] font-extrabold text-[#0F766E]">
                ✓ Đã tìm ra chỗ sai ("${escapeHtml(fx.segments[fx.errorIndex])}") — gõ lại dạng đúng:
              </div>
              <div class="flex items-center gap-2">
                <input type="text" data-th-fix-input="${fx.id}" value="${escapeHtml(st?.rawInput || "")}"
                  placeholder="Gõ cụm đúng hoặc cả câu đúng..."
                  class="th-fix-input flex-1 min-w-0 px-3 py-2 rounded-xl bg-white border text-xs sm:text-[13px] font-bold focus:outline-none ${
                    st ? (st.correct ? "border-[#059669] bg-[#ECFDF5]/60 text-[#065F46]" : "border-[#BE123C] bg-[#FFF1F2]/60 text-[#9F1239]") : "border-[#D6D3D1] focus:border-[#0F766E]"
                  }" />
                <button type="button" data-th-fix-check="${fx.id}" class="th-fix-check nyan-olive-btn px-3.5 py-2 rounded-xl text-xs font-extrabold shrink-0">
                  Sửa
                </button>
              </div>
            </div>
          ` : `
            <div class="pl-7 text-[11px] font-semibold text-[#787774]">Bước 1: Bấm trực tiếp vào cụm từ bị sai trong câu trên.</div>
          `}

          ${st ? `
            <div class="ml-7 px-3 py-2.5 rounded-xl border-l-[3px] text-xs leading-relaxed space-y-1 ${
              st.correct ? "border-[#059669] bg-[#ECFDF5] text-[#065F46]" : "border-[#BE123C] bg-[#FFF1F2] text-[#9F1239]"
            }">
              <div><strong>${st.correct ? "✓ Sửa chuẩn xác!" : `✗ Dạng đúng: "${escapeHtml(fx.displayFix)}"`}</strong></div>
              <div class="text-[#1C1917] font-semibold">Câu hoàn chỉnh: <em>${escapeHtml(fx.correctedFull)}</em></div>
              <div>
                ${escapeHtml(fx.explanation)}
                <button type="button" data-jump-tab="${fx.ruleTab || "traps"}" data-jump-target="${fx.ruleTarget || "#sec-traps"}"
                  class="th-rule-jump-btn font-extrabold underline text-[#C2592B] ml-1">
                  Xem lại ${escapeHtml(fx.ruleLabel || "bẫy đề thi")} ↗
                </button>
              </div>
            </div>
          ` : ""}
        </div>
      `;
    }).join("");
  }

  const recPct = bundle.recognize.length ? Math.round((recDone / bundle.recognize.length) * 100) : 0;
  const appPct = bundle.apply.length ? Math.round((appDone / bundle.apply.length) * 100) : 0;
  const fixPct = bundle.fix.length ? Math.round((fixDone / bundle.fix.length) * 100) : 0;

  return `
    <aside id="thPracticeAside" class="lg:col-span-5 lg:sticky lg:top-[74px] lg:max-h-[calc(100vh-144px)] rounded-[20px] bg-white border border-[#E7E5E4] shadow-nyan-sm overflow-hidden flex flex-col">
      <!-- Practice Header + 3-Level Tabs -->
      <div class="px-4 pt-3.5 pb-2.5 bg-[#FAF8F5] border-b border-[#E7E5E4] space-y-2.5 shrink-0">
        <div class="flex items-center justify-between gap-2">
          <div>
            <div class="text-[10.5px] font-extrabold uppercase tracking-wider text-[#0F766E]">Thực hành song song • 3 cấp độ</div>
            <div class="text-sm font-black text-[#1C1917]">Luyện ngay ${escapeHtml(wbUnit.code)} (${done}/${total} câu)</div>
          </div>
          ${done > 0 ? `
            <button id="thResetPracticeBtn" type="button" class="text-[11px] font-bold text-[#787774] hover:text-[#BE123C] inline-flex items-center gap-1 transition">
              <svg class="w-3 h-3" aria-hidden="true"><use href="#i-rotate-ccw"/></svg> Làm lại
            </button>
          ` : ""}
        </div>

        <div class="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#F0ECE4] border border-[#E7E5E4]">
          <button type="button" data-ptab="recognize" class="th-ptab-btn py-1.5 px-1 rounded-lg text-[11px] font-extrabold transition text-center whitespace-nowrap ${
            pTab === "recognize" ? "bg-[#0F766E] text-white shadow-xs" : "text-[#1C1917] hover:bg-white/80"
          }">1. Nhận diện (${recDone}/${bundle.recognize.length})</button>
          <button type="button" data-ptab="apply" class="th-ptab-btn py-1.5 px-1 rounded-lg text-[11px] font-extrabold transition text-center whitespace-nowrap ${
            pTab === "apply" ? "bg-[#0F766E] text-white shadow-xs" : "text-[#1C1917] hover:bg-white/80"
          }">2. Vận dụng (${appDone}/${bundle.apply.length})</button>
          <button type="button" data-ptab="fix" class="th-ptab-btn py-1.5 px-1 rounded-lg text-[11px] font-extrabold transition text-center whitespace-nowrap ${
            pTab === "fix" ? "bg-[#0F766E] text-white shadow-xs" : "text-[#1C1917] hover:bg-white/80"
          }">3. Sửa lỗi (${fixDone}/${bundle.fix.length})</button>
        </div>
      </div>

      <!-- Scrollable Practice Questions Body -->
      <div class="px-4 sm:px-5 py-2 divide-y divide-[#EFECE6] flex-1 min-h-0 overflow-y-auto custom-scroll">
        ${bodyHtml}
      </div>

      <!-- Sticky Footer: Tiered 3-Level Progress + Primary Quiz CTA -->
      <div class="px-4 sm:px-5 py-3 bg-[#FAF8F5] border-t border-[#E7E5E4] space-y-2.5 shrink-0">
        <div class="space-y-1.5">
          <div class="flex items-center justify-between text-[11.5px] font-extrabold">
            <span class="text-[#1C1917]">Tiến độ phân tầng (${done}/${total})</span>
            <span class="${pct >= 80 ? "text-[#0F766E]" : "text-[#C2592B]"} tabular-nums">${pct}%${pct >= 80 ? " • Đạt ✓" : ""}</span>
          </div>
          <div class="grid grid-cols-3 gap-1.5">
            <div class="space-y-0.5">
              <div class="h-1.5 rounded-full bg-[#E7E5E4] overflow-hidden">
                <div class="h-full bg-[#0F766E] rounded-full transition-all duration-300" style="width:${recPct}%"></div>
              </div>
              <div class="text-[10px] font-bold text-[#787774] flex justify-between"><span>Nhận diện</span><span class="tabular-nums">${recDone}/${bundle.recognize.length}</span></div>
            </div>
            <div class="space-y-0.5">
              <div class="h-1.5 rounded-full bg-[#E7E5E4] overflow-hidden">
                <div class="h-full bg-[#D97706] rounded-full transition-all duration-300" style="width:${appPct}%"></div>
              </div>
              <div class="text-[10px] font-bold text-[#787774] flex justify-between"><span>Vận dụng</span><span class="tabular-nums">${appDone}/${bundle.apply.length}</span></div>
            </div>
            <div class="space-y-0.5">
              <div class="h-1.5 rounded-full bg-[#E7E5E4] overflow-hidden">
                <div class="h-full bg-[#C2592B] rounded-full transition-all duration-300" style="width:${fixPct}%"></div>
              </div>
              <div class="text-[10px] font-bold text-[#787774] flex justify-between"><span>Sửa lỗi</span><span class="tabular-nums">${fixDone}/${bundle.fix.length}</span></div>
            </div>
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

  const leftTab = ["mindset", "formulas", "examples", "traps"].includes(uiState.theoryLeftTab)
    ? uiState.theoryLeftTab
    : "mindset";
  uiState.theoryLeftTab = leftTab;

  const allStats = units.map(u => ({ unit: u, stats: getUnitPracticeStats(u) }));
  const curStats = allStats.find(x => x.unit.unitId === wbUnit.unitId)?.stats || getUnitPracticeStats(wbUnit);
  const completedUnitCount = allStats.filter(x => x.stats.isCompleted).length;
  const noteVal = (appState.theoryNotes && appState.theoryNotes[wbUnit.unitId]) || "";

  appHooks.setBreadcrumb?.(`Lý thuyết. / Unit ${wbUnit.unitId}: ${wbUnit.title}`);

  let leftContentHtml = "";
  if (leftTab === "mindset") leftContentHtml = renderTabMindset(theoryUnit, wbUnit);
  else if (leftTab === "formulas") leftContentHtml = renderTabFormulas(wbUnit, meta);
  else if (leftTab === "examples") leftContentHtml = renderTabExamples(wbUnit);
  else leftContentHtml = renderTabTraps(wbUnit, theoryUnit, meta);

  const leftTabsMeta = [
    { key: "mindset", label: "1. Bản chất" },
    { key: "formulas", label: "2. Công thức" },
    { key: "examples", label: "3. Ví dụ" },
    { key: "traps", label: "4. Bẫy đề thi" }
  ];

  el.innerHTML = `
    <div class="space-y-4">
      <!-- COMPACT SINGLE-ROW WORKSPACE HEADER -->
      <div id="thHeaderBar" class="rounded-2xl bg-white border border-[#E7E5E4] px-3 py-2 shadow-xs flex flex-wrap lg:flex-nowrap items-center justify-between gap-2 no-print">
        <!-- Left: Prev/Next + Unit Dropdown -->
        <div class="flex items-center gap-1.5 relative min-w-0">
          <div class="inline-flex items-center gap-1 shrink-0">
            <button id="thPrevUnitBtn" type="button" ${wbUnit.unitId <= 1 ? "disabled" : ""} aria-label="Unit trước"
              class="min-h-[34px] px-2 py-1 rounded-xl bg-[#FAF8F5] hover:bg-[#EFEAE0] disabled:opacity-35 border border-[#E7E5E4] text-xs font-extrabold text-[#1C1917] transition" title="Unit trước">←</button>
            <button id="thNextUnitBtn" type="button" ${wbUnit.unitId >= units.length ? "disabled" : ""} aria-label="Unit sau"
              class="min-h-[34px] px-2 py-1 rounded-xl bg-[#FAF8F5] hover:bg-[#EFEAE0] disabled:opacity-35 border border-[#E7E5E4] text-xs font-extrabold text-[#1C1917] transition" title="Unit sau">→</button>
          </div>

          <div class="relative min-w-0" id="thUnitDropWrap">
            <button id="thUnitDropBtn" type="button" aria-expanded="${!!uiState.theoryUnitDropdownOpen}"
              class="min-h-[34px] px-2.5 py-1 rounded-xl bg-[#FAF8F5] hover:bg-[#F1EDE4] border border-[#E7E5E4] text-xs font-extrabold text-[#1C1917] inline-flex items-center gap-1.5 transition max-w-[230px] sm:max-w-[300px]">
              <span class="w-2 h-2 rounded-full shrink-0 ${curStats.isCompleted ? "bg-[#0F766E]" : curStats.done > 0 ? "bg-[#D97706]" : "bg-[#C7C2BA]"}"></span>
              <span class="truncate">U${wbUnit.unitId}: ${escapeHtml(wbUnit.title)}</span>
              <span class="text-[#787774] shrink-0">▾</span>
            </button>

            ${uiState.theoryUnitDropdownOpen ? `
              <div id="thUnitDropMenu" class="absolute left-0 top-10 w-[310px] sm:w-[340px] max-w-[calc(100vw-2rem)] bg-white rounded-2xl border border-[#E7E5E4] shadow-nyan p-2 z-40 max-h-[460px] overflow-y-auto custom-scroll animate-fade-slide space-y-0.5">
                <div class="px-2.5 py-1.5 text-[10.5px] font-extrabold uppercase tracking-wider text-[#787774] flex items-center justify-between">
                  <span>Chọn Unit (1–10)</span>
                  <span class="text-[#0F766E]">${completedUnitCount}/10 hoàn thành</span>
                </div>
                ${allStats.map(({ unit: u, stats: st }) => {
                  const act = u.unitId === wbUnit.unitId;
                  return `
                    <button type="button" data-pick-unit="${u.unitId}"
                      class="th-pick-unit-btn w-full text-left px-2.5 py-1.5 rounded-xl flex items-center justify-between gap-2.5 transition ${
                        act ? "bg-[#0F766E] text-white" : "hover:bg-[#FAF8F5] text-[#1C1917]"
                      }">
                      <div class="flex items-center gap-2 min-w-0">
                        <span class="w-2.5 h-2.5 rounded-full shrink-0 ${
                          st.isCompleted ? "bg-[#34D399]" : st.done > 0 ? "bg-[#FBBF24]" : act ? "bg-white/40" : "bg-[#D6D3D1]"
                        }"></span>
                        <div class="min-w-0">
                          <div class="text-xs font-extrabold truncate">U${u.unitId}: ${escapeHtml(u.title)}</div>
                          <div class="text-[10.5px] ${act ? "text-[#CCFBF1]" : "text-[#787774]"} truncate">${escapeHtml(u.viTitle || "")}</div>
                        </div>
                      </div>
                      <span class="text-[11px] font-black tabular-nums shrink-0 ${
                        act ? "text-[#FEF08A]" : st.isCompleted ? "text-[#0F766E]" : "text-[#787774]"
                      }">${st.pct}%</span>
                    </button>
                  `;
                }).join("")}
              </div>
            ` : ""}
          </div>
        </div>

        <!-- Right: Bento Cheatsheet Trigger + Sketch Unit + Progress Pill + Take-Note Drawer -->
        <div class="flex items-center gap-1.5 shrink-0 whitespace-nowrap">
          <button id="thOpenCheatsheetBtn" type="button"
            class="min-h-[34px] px-3 py-1 rounded-xl bg-[#FFF7ED] hover:bg-[#FFEDD5] border border-[#FDBA74] text-[#C2592B] text-[11.5px] font-black inline-flex items-center gap-1 transition">
            <span>⚡ Cheatsheet</span>
          </button>

          <button id="thOpenSketchUnitBtn" type="button" title="Vẽ sơ đồ nháp cho Unit ${wbUnit.unitId}"
            class="min-h-[34px] px-2.5 py-1 rounded-xl bg-[#F2F7E9] hover:bg-[#E4F0D2] border border-[#CBE0AE] text-[#435622] text-[11.5px] font-extrabold inline-flex items-center gap-1 transition">
            <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-paintbrush"/></svg>
            <span class="hidden md:inline">Vẽ U${wbUnit.unitId}</span>
          </button>

          <span class="hidden sm:inline-flex px-2.5 py-1 rounded-xl bg-[#FAF8F5] border border-[#E7E5E4] text-[11.5px] font-extrabold text-[#1C1917] tabular-nums">
            Tiến độ: <strong class="text-[#0F766E] ml-1">${curStats.done}/${curStats.total}</strong>
          </span>

          <button id="thToggleNoteBtn" type="button"
            class="min-h-[34px] px-2.5 py-1 rounded-xl border text-[11.5px] font-extrabold inline-flex items-center gap-1.5 transition ${
              uiState.theoryNoteDrawerOpen ? "bg-[#1C1917] text-white border-[#1C1917]" : "bg-white hover:bg-[#FAF8F5] text-[#1C1917] border-[#E7E5E4]"
            }">
            <svg class="w-3.5 h-3.5 ${uiState.theoryNoteDrawerOpen ? "text-[#FDE68A]" : "text-[#C2592B]"}" aria-hidden="true"><use href="#i-sticky-note"/></svg>
            <span>Ghi chú U${wbUnit.unitId}${noteVal.trim() ? " •" : ""}</span>
          </button>
        </div>
      </div>

      <!-- COMPACT TAKE-NOTE DRAWER (Per-Unit localStorage Persistence) -->
      ${uiState.theoryNoteDrawerOpen ? `
        <div class="rounded-2xl bg-[#FFFDF7] border border-[#FDE68A] p-4 shadow-xs space-y-2 animate-fade-slide no-print">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-extrabold text-[#B45309]">Ghi chú cá nhân — Unit ${wbUnit.unitId}: ${escapeHtml(wbUnit.title)}</span>
            <span class="text-[11px] font-bold text-[#0F766E]">● Tự động lưu cục bộ</span>
          </div>
          <textarea id="thUnitNoteTextarea" rows="3" placeholder="Ghi nhanh công thức dễ quên hoặc câu ví dụ tự đặt cho Unit ${wbUnit.unitId}..."
            class="w-full rounded-xl bg-white border border-[#E7E5E4] focus:border-[#0F766E] focus:outline-none p-3 text-sm text-[#1C1917]">${escapeHtml(noteVal)}</textarea>
        </div>
      ` : ""}

      <!-- 58/42 DUAL-TRACK SPLIT WORKSPACE -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <!-- LEFT COLUMN (58% / 7 cols): 4 INDEPENDENT LEARNING TABS -->
        <article class="lg:col-span-7 min-w-0 dt-workspace-sheet overflow-hidden">
          <!-- 4-Tab Learning Navigation Strip -->
          <div role="tablist" aria-label="4 phần lý thuyết" class="px-3 sm:px-4 pt-3 pb-2.5 bg-[#FAF8F5] border-b border-[#E7E5E4] grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            ${leftTabsMeta.map(t => {
              const active = leftTab === t.key;
              return `
                <button type="button" role="tab" aria-selected="${active}" data-ltab="${t.key}"
                  class="th-ltab-btn px-2.5 py-2 rounded-xl text-[12px] font-extrabold transition text-center whitespace-nowrap border ${
                    active
                      ? (t.key === "traps"
                          ? "bg-[#BE123C] text-white border-[#BE123C] shadow-xs"
                          : "bg-[#1C1917] text-white border-[#1C1917] shadow-xs")
                      : "bg-white hover:bg-[#F5F2EB] text-[#57534E] hover:text-[#1C1917] border-[#E7E5E4]"
                  }">${t.label}</button>
              `;
            }).join("")}
          </div>

          <!-- Active Tab Content (Fits cleanly without long vertical scrolling!) -->
          <div class="p-5 sm:p-6">
            ${leftContentHtml}
          </div>
        </article>

        <!-- RIGHT COLUMN (42% / 5 cols, STICKY): 3-LEVEL PARALLEL PRACTICE -->
        ${renderPracticePanel(wbUnit, curStats)}
      </div>
    </div>

    <!-- SLIDE-OVER 1-SCREEN BENTO CHEATSHEET DRAWER -->
    ${renderBentoCheatsheetDrawer(wbUnit, theoryUnit, meta)}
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

  // Unit Dropdown & Prev/Next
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
    uiState.theoryExampleFilter = "all";
    renderWorkbookView();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }));
  document.getElementById("thPrevUnitBtn")?.addEventListener("click", () => {
    if (wbUnit.unitId > 1) {
      playKeyClick();
      uiState.activeTheoryUnit = wbUnit.unitId - 1;
      uiState.theoryUnitDropdownOpen = false;
      uiState.theoryExampleFilter = "all";
      renderWorkbookView();
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  });
  document.getElementById("thNextUnitBtn")?.addEventListener("click", () => {
    if (wbUnit.unitId < units.length) {
      playKeyClick();
      uiState.activeTheoryUnit = wbUnit.unitId + 1;
      uiState.theoryUnitDropdownOpen = false;
      uiState.theoryExampleFilter = "all";
      renderWorkbookView();
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  });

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

  // Left 4-Tab Switcher
  el.querySelectorAll(".th-ltab-btn").forEach(btn => btn.addEventListener("click", () => {
    playKeyClick();
    uiState.theoryLeftTab = btn.dataset.ltab || "mindset";
    renderWorkbookView();
  }));

  // Cheatsheet Bento Drawer Open / Close + Escape key
  document.getElementById("thOpenCheatsheetBtn")?.addEventListener("click", () => {
    playKeyClick();
    uiState.theoryCheatsheetOpen = true;
    renderWorkbookView();
  });
  document.getElementById("thCloseCheatsheetBtn")?.addEventListener("click", () => {
    playKeyClick();
    uiState.theoryCheatsheetOpen = false;
    renderWorkbookView();
  });
  document.getElementById("thCheatsheetOverlay")?.addEventListener("click", ev => {
    if (ev.target && ev.target.id === "thCheatsheetOverlay") {
      uiState.theoryCheatsheetOpen = false;
      renderWorkbookView();
    }
  });
  if (!studioSession.cheatsheetEscBound) {
    studioSession.cheatsheetEscBound = true;
    document.addEventListener("keydown", ev => {
      if (ev.key === "Escape" && uiState.theoryCheatsheetOpen) {
        uiState.theoryCheatsheetOpen = false;
        renderWorkbookView();
      }
    });
  }

  // Notes Drawer Toggle & Auto-Save + Unit Sketchpad Quick Trigger
  document.getElementById("thOpenSketchUnitBtn")?.addEventListener("click", () => {
    playKeyClick();
    appHooks.openSketchpadDrawer?.(`u${wbUnit.unitId}`);
  });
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

  // Tab 3: Example Filter Chips, Speaker & Active Recall Blur Toggle/Tap
  el.querySelectorAll(".th-ex-filter-btn").forEach(btn => btn.addEventListener("click", () => {
    playKeyClick();
    uiState.theoryExampleFilter = btn.dataset.exFilter || "all";
    renderWorkbookView();
  }));
  el.querySelectorAll(".wb-speak-btn").forEach(btn => btn.addEventListener("click", ev => {
    ev.stopPropagation();
    speakEnglish(btn.dataset.wbSpeak || "", appState.accent, 0.94);
  }));
  document.getElementById("thToggleViBtn")?.addEventListener("click", () => {
    playKeyClick();
    uiState.theoryHideVi = !uiState.theoryHideVi;
    studioSession.revealedViIdx = {};
    renderWorkbookView();
  });
  if (uiState.theoryHideVi) {
    el.querySelectorAll(".dt-ex-card").forEach(card => card.addEventListener("click", () => {
      const k = card.dataset.exCard;
      if (!k) return;
      studioSession.revealedViIdx[k] = !studioSession.revealedViIdx[k];
      card.classList.toggle("is-revealed", !!studioSession.revealedViIdx[k]);
    }));
  }

  // Tab 4: Related Unit Links
  el.querySelectorAll(".th-related-btn").forEach(btn => btn.addEventListener("click", () => {
    playKeyClick();
    uiState.activeTheoryUnit = Number(btn.dataset.jumpRelated || 1);
    uiState.theoryLeftTab = "mindset";
    uiState.theoryExampleFilter = "all";
    uiState.theoryUnitDropdownOpen = false;
    renderWorkbookView();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }));

  // Right Column: Cross-Tab Rule Jump ("Xem lại quy tắc ↗")
  el.querySelectorAll(".th-rule-jump-btn").forEach(btn => btn.addEventListener("click", () => {
    playKeyClick();
    const targetTab = btn.dataset.jumpTab || "mindset";
    const targetSel = btn.dataset.jumpTarget || "";
    uiState.theoryLeftTab = targetTab;
    renderWorkbookView();
    requestAnimationFrame(() => {
      const targetEl = targetSel ? document.querySelector(targetSel) : null;
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: "smooth", block: "center" });
        targetEl.classList.remove("dt-focus-pulse");
        void targetEl.offsetWidth;
        targetEl.classList.add("dt-focus-pulse");
      }
    });
  }));

  // Right Column: 3-Level Practice Tabs, Reset & Quiz CTA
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
