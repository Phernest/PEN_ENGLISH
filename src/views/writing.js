import { db, DATASET_META } from "../core/data-loader.js";
import { appState, uiState, appHooks, getTodayStr, getAllVocabCards, touchStreak, saveState, saveStateDebounced } from "../core/store.js";
import { playKeyClick, playCorrectSound, speakEnglish } from "../core/audio.js";
import { escapeHtml, showToast } from "../core/dom.js";
import { renderSkillSticker } from "../core/nyan-art.js";

let pendingExportPromptKey = null;

function countWordsInText(str) {
  const clean = String(str || "").trim();
  if (!clean) return 0;
  return clean.split(/\s+/).filter(Boolean).length;
}

function getTargetWordGoal(targetWordsStr) {
  const m = String(targetWordsStr || "").match(/(\d{2,3})/);
  return m ? Number(m[1]) : 150;
}

function getWordProgressVisual(wordCount, target = 150) {
  const pct = Math.min(100, Math.round((wordCount / Math.max(1, target)) * 100));
  if (wordCount > 180) {
    return {
      pct: 100,
      barCls: "bg-amber-500",
      textCls: "text-amber-700",
      statusText: "Hơi dài (>180 từ)"
    };
  }
  if (wordCount >= 135) {
    return {
      pct,
      barCls: "bg-emerald-500",
      textCls: "text-emerald-700",
      statusText: wordCount <= 165 ? "Đạt chuẩn" : "Tốt"
    };
  }
  return {
    pct,
    barCls: "bg-honey-500",
    textCls: wordCount > 0 ? "text-honey-700" : "text-ink-500",
    statusText: wordCount < 120 ? "Đang viết" : "Sắp đạt chuẩn"
  };
}

function getWritingDraft(topicId) {
  if (!appState.writingDrafts) appState.writingDrafts = {};
  return appState.writingDrafts[topicId] || { text: "", checkedBullets: {}, rubric: {}, updatedAt: null };
}

function saveWritingDraft(topicId, patch, debounced = false) {
  if (!appState.writingDrafts) appState.writingDrafts = {};
  const prev = getWritingDraft(topicId);
  appState.writingDrafts[topicId] = { ...prev, ...patch, updatedAt: Date.now() };
  touchStreak();
  if (debounced) saveStateDebounced(180); else saveState();
}

function getStudentProfile() {
  if (!appState.studentProfile) {
    appState.studentProfile = { fullName: "", classCode: "", dateStr: getTodayStr() };
  }
  return appState.studentProfile;
}

function extractInsertableGrammar(raw) {
  const s = String(raw || "").trim();
  // Prefer an English example inside parentheses or after colon if present, else clean prefix
  const colonIdx = s.indexOf(":");
  if (colonIdx !== -1 && colonIdx < 36) {
    const after = s.slice(colonIdx + 1).trim();
    const quoted = after.match(/["“]([^"”]+)["”]/);
    if (quoted) return quoted[1].trim();
    const firstPart = after.split(/[|/•—–]/)[0].replace(/\([^)]*\)/g, "").trim();
    if (/^[A-Za-z]/.test(firstPart) && firstPart.length >= 4 && firstPart.length <= 72) {
      return firstPart;
    }
  }
  const clean = s.split(/[|/•—–]/)[0].replace(/\([^)]*\)/g, "").trim();
  return clean || s;
}

const KNOWN_CONNECTORS = [
  "first of all", "first", "second", "third", "next", "then", "after that", "finally",
  "in addition", "moreover", "furthermore", "also", "besides",
  "for example", "for instance", "such as",
  "however", "on the one hand", "on the other hand", "in contrast", "although", "even though", "whereas",
  "therefore", "as a result", "because", "since",
  "at first", "meanwhile", "suddenly", "in the end", "looking back",
  "in conclusion", "in summary", "to sum up", "overall", "in short"
];

function analyzeWritingText(text, coach) {
  const raw = String(text || "").trim();
  const wordCount = countWordsInText(raw);
  const paragraphs = raw ? raw.split(/\n\s*\n/).filter(Boolean) : [];
  const rawSentences = raw
    ? raw.replace(/\n+/g, " ").split(/(?<=[.!?])\s+/).map(s => s.trim()).filter(Boolean)
    : [];

  const warnings = [];

  // 1. Comma splice with conjunctive adverbs
  const spliceRe = /,\s*(however|therefore|moreover|furthermore|in addition|as a result|otherwise|meanwhile|consequently)\s*,/gi;
  let m;
  while ((m = spliceRe.exec(raw)) !== null) {
    warnings.push({
      kind: "Comma Splice",
      severity: "rose",
      msg: `Phát hiện ", ${m[1]}," — không nối 2 câu bằng dấu phẩy trước "${m[1]}". Hãy tách thành ". ${m[1][0].toUpperCase() + m[1].slice(1)}," hoặc "; ${m[1]},".`
    });
  }

  // 2. Potential Run-on & Sentence Fragment
  rawSentences.forEach((s, idx) => {
    const wc = countWordsInText(s);
    if (wc >= 35) {
      warnings.push({
        kind: "Nguy cơ Run-on",
        severity: "amber",
        msg: `Câu #${idx + 1} khá dài (${wc} từ): "${s.slice(0, 56)}..." — kiểm tra xem có ghép 2 mệnh đề độc lập thiếu dấu chấm (.) hoặc từ nối (, and / , but / , so) không.`
      });
    }
    if (/^(because|since|although|even though|unless)\b/i.test(s) && !s.includes(",")) {
      warnings.push({
        kind: "Sentence Fragment",
        severity: "rose",
        msg: `Câu #${idx + 1} mở đầu bằng "${s.split(/\s+/)[0]}" nhưng thiếu dấu phẩy (,) ngăn mệnh đề chính: "${s.slice(0, 56)}..." — kiểm tra lỗi câu cụt!`
      });
    }
    // Simple comma splice heuristic: ", I / he / she / they / we / it + verb" without coordinator
    const csMatch = s.match(/,\s+(I|he|she|we|they|it)\s+(am|is|are|was|were|have|has|had|went|did|do|does|will|would|can|could|like|love|enjoy|think|feel|prefer|want)\b/);
    if (csMatch && !/^(because|since|although|even though|if|unless|when|while|after|before)\b/i.test(s)) {
      warnings.push({
        kind: "Nguy cơ Comma Splice",
        severity: "rose",
        msg: `Câu #${idx + 1} có dấu phẩy trước "${csMatch[1]} ${csMatch[2]}" — nếu cả 2 vế đều là mệnh đề độc lập, hãy tách bằng dấu chấm (.) hoặc thêm ", and / , but / , so".`
      });
    }
  });

  // 3. Detect connectors used
  const lower = raw.toLowerCase();
  const usedConnectors = KNOWN_CONNECTORS.filter(c => {
    const esc = c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`\\b${esc}\\b`, "i").test(lower);
  });

  // 4. Detect target vocab used
  const topicVocab = coach?.vocab || [];
  const usedVocab = topicVocab.filter(v => {
    const base = v.en.split("/")[0].replace(/\+.*$/, "").replace(/\(.*?\)/g, "").trim().toLowerCase();
    if (!base || base.length < 3) return false;
    const stem = base.split(/\s+/)[0];
    return lower.includes(base) || (stem.length >= 5 && lower.includes(stem));
  });

  return {
    wordCount,
    paraCount: paragraphs.length,
    sentCount: rawSentences.length,
    warnings: warnings.slice(0, 6),
    usedConnectors,
    usedVocab
  };
}

function insertTextAtCursor(textarea, snippet) {
  if (!textarea || !snippet) return;
  // On mobile, if user clicks an insert chip in the Reference pane, switch smoothly to editor so they see it inserted
  if (window.innerWidth < 1024 && uiState.writingMobilePane === "ref") {
    uiState.writingMobilePane = "write";
    const refPane = document.getElementById("wrRefColumn");
    const writePane = document.getElementById("wrSheetColumn");
    if (refPane && writePane) {
      refPane.classList.add("hidden", "lg:flex");
      writePane.classList.remove("hidden");
    }
    document.querySelectorAll(".wr-mob-pane-btn").forEach(b => {
      const act = b.dataset.pane === "write";
      b.className = `wr-mob-pane-btn flex-1 min-h-[36px] py-1.5 px-3 rounded-lg text-xs font-extrabold transition ${
        act ? "bg-honey-500 text-white shadow-xs" : "text-ink-600 hover:bg-cream-bg"
      }`;
    });
  }
  const start = textarea.selectionStart ?? textarea.value.length;
  const end = textarea.selectionEnd ?? textarea.value.length;
  const before = textarea.value.slice(0, start);
  const after = textarea.value.slice(end);
  const needsLeadingSpace = before.length > 0 && !/[\s\n(]$/.test(before) && !snippet.startsWith(",");
  const needsTrailingSpace = after.length === 0 || !/^[\s.,!?;:)]/.test(after);
  const insert = (needsLeadingSpace ? " " : "") + snippet + (needsTrailingSpace ? " " : "");
  textarea.value = before + insert + after;
  const newPos = before.length + insert.length;
  textarea.focus();
  textarea.setSelectionRange(newPos, newPos);
  textarea.dispatchEvent(new Event("input", { bubbles: true }));
  playKeyClick(" ");
}

function renderCoachPanelBody(tab, unitObj, topic, coach, draft, analysis, unitVocab) {
  const sup = db.WRITING_SUPPORT_BY_UNIT[unitObj.unit] || db.WRITING_SUPPORT_BY_UNIT[1];

  if (tab === "blueprint") {
    const unitGuide = db.WRITING_MASTER_GUIDE?.units?.[unitObj.unit] || null;
    const outlineSteps = Array.isArray(coach?.outline) && coach.outline.length
      ? coach.outline
      : ["Topic Sentence: Nêu rõ chủ đề & ý kiểm soát.", "Supporting Sentences: Trả lời đủ các ý gợi ý kèm ví dụ cụ thể.", "Concluding Sentence: Tóm gọn lại ý chính bằng từ ngữ khác."];
    const bullets = Array.isArray(topic.bullets) ? topic.bullets : [];
    const totalChecklist = Math.max(outlineSteps.length, bullets.length);
    const mergedItems = Array.from({ length: totalChecklist }, (_, idx) => ({
      idx,
      stepTitle: outlineSteps[idx] || `Ý bổ trợ ${idx + 1}`,
      bulletPrompt: bullets[idx] || ""
    }));
    const doneCount = mergedItems.filter(it => !!(draft.checkedBullets && draft.checkedBullets[it.idx])).length;

    return `
      <div class="space-y-4">
        <!-- TIER 1: Topic Prompt + Compact Primary Tense Callout -->
        <section class="rounded-xl bg-white border border-cream-border p-4 space-y-3 shadow-xs">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="px-2.5 py-0.5 rounded-full bg-honey-50 text-honey-700 border border-honey-200 text-[11px] font-extrabold">
              Đề ${topic.num} • ${escapeHtml(coach?.genre || topic.paragraphs)}
            </span>
            <span class="px-2.5 py-0.5 rounded-full bg-gray-100 text-gray-700 text-[11px] font-bold">
              ${escapeHtml(topic.targetWords)}
            </span>
          </div>
          <h3 class="text-[15px] font-extrabold text-gray-900 leading-snug">${escapeHtml(topic.title)}</h3>
          <p class="text-[13px] text-gray-600 leading-relaxed">${escapeHtml(topic.prompt)}</p>

          ${coach ? `
            <!-- Compact Primary Tense Callout (replaces bulky yellow card) -->
            <div class="rounded-xl bg-honey-50/55 border border-honey-100 px-3 py-2.5 space-y-1.5">
              <div class="flex items-start justify-between gap-2">
                <div class="flex items-start gap-2 min-w-0">
                  <svg class="w-4 h-4 text-honey-600 shrink-0 mt-0.5" aria-hidden="true"><use href="#i-clock"/></svg>
                  <div class="text-xs leading-snug text-gray-800">
                    <span class="font-bold text-honey-700">Thì chính:</span>
                    <span class="font-semibold text-gray-900">${escapeHtml(coach.primaryTense)}</span>
                  </div>
                </div>
                <button type="button" id="wrToggleTenseHelpBtn"
                  title="Xem giải thích ngắn vì sao dùng thì này"
                  aria-expanded="${!!uiState.writingTenseHelpOpen}"
                  class="w-5 h-5 rounded-full bg-white hover:bg-honey-100 border border-honey-200 text-honey-700 text-[11px] font-extrabold inline-flex items-center justify-center shrink-0 transition">?</button>
              </div>
              ${uiState.writingTenseHelpOpen && coach.tenseReason ? `
                <p class="text-xs text-gray-600 leading-relaxed pl-6 pt-1 border-t border-honey-100/80">${escapeHtml(coach.tenseReason)}</p>
              ` : ""}
            </div>
          ` : ""}
        </section>

        <!-- TIER 2: Merged 3-Part Outline + Interactive Checklist (Open by Default) -->
        <section class="rounded-xl bg-white border border-cream-border p-4 space-y-3 shadow-xs">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-gray-800">
              <svg class="w-4 h-4 text-honey-600" aria-hidden="true"><use href="#i-list-checks"/></svg>
              <span>Dàn ý 3 phần &amp; Checklist ý</span>
            </div>
            <span id="wrChecklistProgressBadge" class="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${
              doneCount === mergedItems.length ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-honey-50 text-honey-700 border border-honey-100"
            }">
              Đã xong ${doneCount}/${mergedItems.length} ý
            </span>
          </div>

          <div class="divide-y divide-gray-100">
            ${mergedItems.map(it => {
              const chk = !!(draft.checkedBullets && draft.checkedBullets[it.idx]);
              return `
                <label class="flex items-start gap-2.5 py-2.5 first:pt-1 last:pb-0 cursor-pointer group">
                  <input type="checkbox" data-wbullet="${it.idx}" ${chk ? "checked" : ""}
                    class="wr-bullet-cb mt-0.5 w-4 h-4 rounded border-gray-300 accent-honey-500 shrink-0 cursor-pointer" />
                  <div class="min-w-0 flex-1 space-y-0.5 transition ${chk ? "opacity-60" : ""}">
                    <div class="text-[13px] font-bold leading-snug ${chk ? "line-through text-gray-500" : "text-gray-900 group-hover:text-honey-700"}">
                      ${it.idx + 1}. ${escapeHtml(it.stepTitle)}
                    </div>
                    ${it.bulletPrompt ? `
                      <div class="text-xs leading-relaxed ${chk ? "line-through text-gray-400" : "text-gray-600"}">
                        • ${escapeHtml(it.bulletPrompt)}
                      </div>
                    ` : ""}
                  </div>
                </label>
              `;
            }).join("")}
          </div>
        </section>

        <!-- TIER 3: Accordions (Clickable Grammar Structures + Collapsed Unit Focus) -->
        ${coach && Array.isArray(coach.grammarStructures) && coach.grammarStructures.length ? `
          <section class="rounded-xl bg-white border border-cream-border overflow-hidden shadow-xs">
            <button type="button" id="wrAccGrammarBtn" aria-expanded="${!!uiState.writingAccGrammarOpen}"
              class="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-gray-50/80 transition">
              <span class="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-gray-800">
                <svg class="w-4 h-4 text-honey-600" aria-hidden="true"><use href="#i-sparkles"/></svg>
                <span>Cấu trúc ngữ pháp nên dùng (${coach.grammarStructures.length})</span>
              </span>
              <svg class="w-4 h-4 text-gray-400 transition-transform ${uiState.writingAccGrammarOpen ? "rotate-180" : ""}" aria-hidden="true"><use href="#i-chevron-down"/></svg>
            </button>
            ${uiState.writingAccGrammarOpen ? `
              <div class="px-4 pb-3.5 pt-1 border-t border-gray-100 space-y-2">
                <p class="text-[11px] text-gray-500">Bấm vào bất kỳ cấu trúc nào để chèn trực tiếp vào vị trí con trỏ bên khung viết.</p>
                <div class="flex flex-wrap gap-1.5">
                  ${coach.grammarStructures.map(g => {
                    const snippet = extractInsertableGrammar(g);
                    return `
                      <button type="button" data-insert-text="${escapeHtml(snippet)}"
                        title="Click để chèn vào bài: ${escapeHtml(snippet)}"
                        class="wr-insert-chip text-left px-3 py-1.5 rounded-lg bg-gray-50 hover:bg-honey-50 border border-cream-border hover:border-honey-300 text-xs font-medium text-gray-800 hover:text-honey-700 transition leading-snug">
                        <span class="text-honey-500 font-extrabold mr-1">+</span>${escapeHtml(g)}
                      </button>
                    `;
                  }).join("")}
                </div>
              </div>
            ` : ""}
          </section>
        ` : ""}

        ${unitGuide ? `
          <section class="rounded-xl bg-white border border-cream-border overflow-hidden shadow-xs">
            <button type="button" id="wrAccFocusBtn" aria-expanded="${!!uiState.writingAccFocusOpen}"
              class="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-gray-50/80 transition">
              <span class="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-gray-800">
                <svg class="w-4 h-4 text-gray-500" aria-hidden="true"><use href="#i-book-marked"/></svg>
                <span>Trọng tâm viết &amp; Từ nối (Unit ${unitObj.unit})</span>
              </span>
              <svg class="w-4 h-4 text-gray-400 transition-transform ${uiState.writingAccFocusOpen ? "rotate-180" : ""}" aria-hidden="true"><use href="#i-chevron-down"/></svg>
            </button>
            ${uiState.writingAccFocusOpen ? `
              <div class="px-4 pb-3.5 pt-2 border-t border-gray-100 space-y-2 text-xs text-gray-700 leading-relaxed">
                <p><strong class="text-gray-900">Cách viết:</strong> ${escapeHtml(unitGuide.howToWrite)}</p>
                <p><strong class="text-gray-900">Trọng tâm &amp; Từ nối:</strong> ${escapeHtml(unitGuide.focusAndConnectors)}</p>
                <p><strong class="text-gray-900">Nhóm từ vựng sách:</strong> ${escapeHtml(unitGuide.vocabGroups)}</p>
              </div>
            ` : ""}
          </section>
        ` : ""}

        <!-- Fixed Bottom Semantic Warning Card: Key Writing Trap -->
        <div class="p-3.5 rounded-xl bg-red-50/70 border border-red-200 text-xs text-red-900 leading-relaxed flex items-start gap-2.5">
          <svg class="w-4 h-4 text-red-500 shrink-0 mt-0.5" aria-hidden="true"><use href="#i-alert-triangle"/></svg>
          <div><strong class="font-extrabold text-red-700">Bẫy viết cần tránh:</strong> ${escapeHtml(coach?.trap || unitObj.handbookTip)}</div>
        </div>
      </div>
    `;
  }

  if (tab === "connectors") {
    const rec = coach?.connectors || { opening: ["First,"], body: ["Second,", "In addition,", "However,"], closing: ["In conclusion,"] };
    return `
      <div class="space-y-4">
        <div class="p-4 rounded-xl bg-white border border-cream-border space-y-3 shadow-xs">
          <div class="text-xs font-extrabold uppercase tracking-wider text-honey-700">Từ nối hợp nhất cho đề này (bấm để chèn)</div>
          <p class="text-xs text-gray-600 leading-relaxed">${escapeHtml(coach?.connectorTip || "Kết hợp từ nối thứ tự (First, Second, Finally) và bổ sung (In addition, Moreover) kèm dấu phẩy.")}</p>
          <div class="space-y-2">
            ${[
              ["Mở thân bài", rec.opening],
              ["Phát triển ý", rec.body],
              ["Kết đoạn", rec.closing]
            ].map(([lbl, arr]) => `
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="text-[11px] font-bold text-gray-500 w-24 shrink-0">${lbl}:</span>
                ${(arr || []).map(c => `
                  <button type="button" data-insert-text="${escapeHtml(c)}" class="wr-insert-chip px-2.5 py-1 rounded-lg bg-honey-50/70 hover:bg-honey-100 border border-honey-200 text-xs font-bold text-honey-700 transition">+ ${escapeHtml(c)}</button>
                `).join("")}
              </div>
            `).join("")}
          </div>
        </div>

        <div class="space-y-2.5">
          ${(db.WRITING_CONNECTOR_BANK || []).map(grp => `
            <div class="p-3.5 rounded-xl bg-white border border-cream-border space-y-2">
              <div class="flex flex-wrap items-center justify-between gap-1.5">
                <span class="text-xs font-extrabold text-gray-900">${escapeHtml(grp.label)}</span>
                <span class="px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 text-[10px] font-bold">${escapeHtml(grp.badge)}</span>
              </div>
              <div class="text-[11px] text-gray-500"><strong>Hợp chủ đề:</strong> ${escapeHtml(grp.bestFor)}</div>
              <div class="divide-y divide-gray-100 pt-1">
                ${grp.items.map(it => {
                  const used = analysis.usedConnectors.includes(it.text.replace(/[.,]/g, "").trim().toLowerCase());
                  return `
                    <div class="flex items-start justify-between gap-2 py-2 first:pt-1 last:pb-0">
                      <div class="min-w-0">
                        <div class="flex flex-wrap items-center gap-1.5">
                          <span class="font-bold text-xs text-gray-900">${escapeHtml(it.text)}</span>
                          <span class="text-[11px] font-medium text-gray-600">${escapeHtml(it.vi)}</span>
                          ${used ? `<span class="px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">✓ Đã dùng</span>` : ""}
                        </div>
                        <div class="text-[11px] text-gray-500 mt-0.5">${escapeHtml(it.note)}</div>
                      </div>
                      <button type="button" data-insert-text="${escapeHtml(it.text)}" class="wr-insert-chip px-2.5 py-1 rounded-lg bg-gray-50 hover:bg-honey-50 border border-cream-border hover:border-honey-300 text-[11px] font-bold text-honey-700 shrink-0">+ Chèn</button>
                    </div>
                  `;
                }).join("")}
              </div>
            </div>
          `).join("")}
        </div>
      </div>
    `;
  }

  if (tab === "vocab") {
    const topicVocab = coach?.vocab || [];
    const usedSet = new Set(analysis.usedVocab.map(v => v.en));
    return `
      <div class="space-y-4">
        <div class="p-4 rounded-xl bg-white border border-cream-border space-y-2.5 shadow-xs">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-extrabold uppercase tracking-wider text-gray-800">Từ vựng đắt giá cho đề này</span>
            <span class="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-extrabold text-emerald-700">Đã dùng ${usedSet.size}/${topicVocab.length}</span>
          </div>
          <p class="text-xs text-gray-500">Bấm <strong>+ Chèn</strong> để chèn đúng tại vị trí con trỏ, hoặc bấm loa để nghe phát âm.</p>
          <div class="divide-y divide-gray-100">
            ${topicVocab.map(v => {
              const cleanInsert = v.en.split("/")[0].replace(/\+.*$/, "").replace(/\(.*?\)/g, "").trim();
              const isUsed = usedSet.has(v.en);
              return `
                <div class="flex items-center justify-between gap-2 py-2.5 first:pt-1 last:pb-0">
                  <div class="min-w-0">
                    <div class="flex flex-wrap items-center gap-1.5">
                      <span class="font-bold text-[13px] text-gray-900">${escapeHtml(v.en)}</span>
                      ${isUsed ? `<span class="px-1.5 py-0.5 rounded-full bg-emerald-500 text-white text-[10px] font-bold">✓ Đã dùng</span>` : ""}
                    </div>
                    <div class="text-xs text-gray-500">${escapeHtml(v.vi)}</div>
                  </div>
                  <div class="flex items-center gap-1 shrink-0">
                    <button type="button" data-wspeak="${escapeHtml(cleanInsert)}" class="wr-vocab-speak p-1.5 rounded-lg bg-gray-50 hover:bg-honey-50 border border-cream-border text-gray-600 hover:text-honey-600" title="Nghe phát âm"><svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-volume-2"/></svg></button>
                    <button type="button" data-insert-text="${escapeHtml(cleanInsert)}" class="wr-insert-chip px-2.5 py-1 rounded-lg bg-gray-50 hover:bg-honey-50 border border-cream-border hover:border-honey-300 text-[11px] font-bold text-honey-700">+ Chèn</button>
                  </div>
                </div>
              `;
            }).join("")}
          </div>
        </div>

        <div class="p-4 rounded-xl bg-white border border-cream-border space-y-2.5 shadow-xs">
          <div class="text-[11px] font-extrabold uppercase tracking-wider text-gray-500">Kho từ Unit ${unitObj.unit} mở rộng (bấm để chèn)</div>
          <div class="flex flex-wrap gap-1.5">
            ${unitVocab.map(v => `
              <button type="button" data-insert-text="${escapeHtml(v.en)}" class="wr-insert-chip px-2.5 py-1 rounded-lg bg-gray-50 hover:bg-honey-50 border border-cream-border hover:border-honey-300 text-xs font-semibold text-gray-800 hover:text-honey-700 transition" title="${escapeHtml(v.vi)} (${escapeHtml(v.ipa)})">${escapeHtml(v.en)}${v.pos ? ` <span class="text-[10.5px] font-bold text-honey-700">(${escapeHtml(v.pos)})</span>` : ""}</button>
            `).join("")}
          </div>
        </div>
      </div>
    `;
  }

  if (tab === "clinic") {
    return `
      <div class="space-y-4">
        <div class="p-4 rounded-xl border ${analysis.warnings.length ? "bg-red-50/70 border-red-200" : "bg-emerald-50/60 border-emerald-200"} space-y-2.5">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-extrabold uppercase tracking-wider ${analysis.warnings.length ? "text-red-700" : "text-emerald-700"} flex items-center gap-1.5">
              <svg class="w-4 h-4" aria-hidden="true"><use href="#i-${analysis.warnings.length ? "alert-triangle" : "check-circle-2"}"/></svg>
              Kết quả quét lỗi câu (${analysis.warnings.length})
            </span>
            <span class="text-[11px] font-bold text-gray-600">${analysis.usedConnectors.length} từ nối đã dùng</span>
          </div>
          ${analysis.wordCount === 0 ? `
            <p class="text-xs text-gray-600 leading-relaxed">Hãy gõ bài viết bên khung phải rồi bấm <strong>Quét lỗi Run-on</strong> — hệ thống tự kiểm tra lỗi <strong>Run-on, Comma Splice (, however,)</strong> và <strong>Sentence Fragment (Because...)</strong>.</p>
          ` : analysis.warnings.length === 0 ? `
            <p class="text-xs font-bold text-emerald-700 leading-relaxed">✓ Không phát hiện lỗi Comma Splice, Run-on quá dài hay câu cụt Because/Since! Hãy kiểm tra thêm chia thì và chính tả trước khi lưu.</p>
          ` : `
            <div class="space-y-2">
              ${analysis.warnings.map(w => `
                <div class="p-2.5 rounded-lg bg-white border ${w.severity === "rose" ? "border-red-200 text-red-900" : "border-amber-200 text-amber-900"} text-xs leading-relaxed">
                  <strong class="uppercase text-[10px] px-1.5 py-0.5 rounded ${w.severity === "rose" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-800"} mr-1">${escapeHtml(w.kind)}</strong>
                  ${escapeHtml(w.msg)}
                </div>
              `).join("")}
            </div>
          `}
        </div>

        <div class="space-y-2.5">
          ${(db.WRITING_ERROR_CLINIC || []).map(item => `
            <div class="p-3.5 rounded-xl bg-white border border-cream-border space-y-2">
              <div class="text-xs font-extrabold text-gray-900">${escapeHtml(item.title)}</div>
              <p class="text-xs text-gray-600 leading-relaxed">${escapeHtml(item.rule)}</p>
              <div class="p-2 rounded-lg bg-red-50/70 border border-red-200 text-xs text-red-800 font-semibold">✗ Sai: ${escapeHtml(item.wrong)}</div>
              <div class="space-y-1">
                ${item.fixes.map(fx => `<div class="p-2 rounded-lg bg-emerald-50/70 border border-emerald-200 text-xs text-emerald-800 font-semibold">✓ ${escapeHtml(fx)}</div>`).join("")}
              </div>
            </div>
          `).join("")}
        </div>
      </div>
    `;
  }

  // tab === "rubric"
  const bulletsDone = topic.bullets.filter((_, bi) => draft.checkedBullets && draft.checkedBullets[bi]).length;
  const lenOk = analysis.wordCount >= 135 && analysis.wordCount <= 180;
  const connOk = analysis.usedConnectors.length >= 2;
  const rb = draft.rubric || {};
  const rubricItems = [
    { id: "r_bullets", label: `Trả lời đủ 3 ý đề bài (${bulletsDone}/${topic.bullets.length} ý đã tick)`, auto: bulletsDone === topic.bullets.length },
    { id: "r_len", label: `Đúng độ dài mục tiêu (${analysis.wordCount} từ — chuẩn 135–165 từ)`, auto: lenOk },
    { id: "r_conn", label: `Có dùng từ nối mạch lạc (đã dùng ${analysis.usedConnectors.length} từ nối)`, auto: connOk },
    { id: "r_tense", label: `Dùng đúng thì chủ đạo (${coach?.primaryTense?.split("+")[0]?.trim() || "nhất quán thì"})`, manual: true },
    { id: "r_err", label: "Đã soát sạch lỗi Run-on, Comma Splice, Fragment & chính tả", manual: true }
  ];

  return `
    <div class="space-y-4">
      <div class="p-4 rounded-xl bg-white border border-cream-border space-y-2.5 shadow-xs">
        <div class="text-xs font-extrabold uppercase tracking-wider text-gray-800 flex items-center gap-1.5">
          <svg class="w-4 h-4 text-emerald-600" aria-hidden="true"><use href="#i-clipboard-check"/></svg> Rubric Tự Chấm PEN301 (5 tiêu chí)
        </div>
        <div class="space-y-2">
          ${rubricItems.map(it => {
            const checked = it.manual ? !!rb[it.id] : !!it.auto;
            return `
              <label class="flex items-start gap-2.5 text-xs ${it.manual ? "cursor-pointer" : ""}">
                <input type="checkbox" ${it.manual ? `data-wrubric="${it.id}"` : "disabled"} ${checked ? "checked" : ""} class="wr-rubric-cb mt-0.5 w-4 h-4 accent-emerald-600 shrink-0" />
                <span class="${checked ? "text-emerald-700 font-bold" : "text-gray-600 font-medium"} leading-snug">${escapeHtml(it.label)}</span>
              </label>
            `;
          }).join("")}
        </div>
      </div>

      <div class="p-4 rounded-xl bg-white border border-cream-border space-y-2 shadow-xs">
        <div class="text-xs font-extrabold uppercase tracking-wider text-gray-800">Cụm câu ăn điểm (Useful Phrases — Unit ${unitObj.unit})</div>
        <ul class="divide-y divide-gray-100">
          ${(sup.phrases || []).map(ph => `
            <li class="flex items-start justify-between gap-2 py-2 first:pt-1 last:pb-0 text-xs text-gray-800">
              <span class="font-medium leading-snug">${escapeHtml(ph)}</span>
              <button type="button" data-insert-text="${escapeHtml(ph.replace(/\.\.\./g, ""))}" class="wr-insert-chip text-[11px] font-bold text-honey-600 hover:text-honey-800 shrink-0">+ Chèn</button>
            </li>
          `).join("")}
        </ul>
      </div>

      ${(() => {
        const modelTitle = coach?.modelTitle || sup.modelTitle;
        const modelText = coach?.modelText || sup.modelText;
        const modelHighlights = Array.isArray(coach?.modelHighlights) ? coach.modelHighlights : [];
        return `
      <div class="p-4 rounded-xl bg-white border border-cream-border space-y-2.5 shadow-xs">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="text-xs font-extrabold text-gray-900">${escapeHtml(modelTitle)}</div>
          <div class="flex items-center gap-1.5">
            <button type="button" id="wrSpeakModelBtn" class="px-2.5 py-1 rounded-lg bg-gray-50 hover:bg-honey-50 border border-cream-border text-[11px] font-bold text-honey-700 inline-flex items-center gap-1">
              <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-volume-2"/></svg> Nghe mẫu
            </button>
            <button type="button" id="wrToggleModelBtn" class="px-2.5 py-1 rounded-lg bg-honey-500 hover:bg-honey-600 text-white text-[11px] font-bold">
              ${uiState.writingShowModel ? "Ẩn mẫu" : "Hiện mẫu"}
            </button>
          </div>
        </div>
        ${uiState.writingShowModel ? `
          <p class="text-[13px] text-gray-800 leading-relaxed whitespace-pre-line bg-[#FAF8F5] p-3.5 rounded-lg border border-cream-border">${escapeHtml(modelText)}</p>
          ${modelHighlights.length ? `
            <div class="p-3 rounded-lg bg-[#F0FDFA] border border-[#CCFBF1] space-y-1.5">
              <div class="text-[11px] font-extrabold uppercase tracking-wider text-[#0F766E]">Điểm ăn điểm theo tiêu chí chấm bài</div>
              <ul class="space-y-1 text-[12px] text-gray-800 leading-relaxed">
                ${modelHighlights.map(hl => `<li class="flex items-start gap-1.5"><span class="text-[#0F766E] font-bold shrink-0">✓</span><span>${escapeHtml(hl)}</span></li>`).join("")}
              </ul>
            </div>
          ` : ""}
        ` : `<p class="text-xs text-gray-500">Hãy tự viết ít nhất 100 từ trước khi mở bài mẫu để luyện phản xạ thi thật tốt nhất.</p>`}
      </div>
        `;
      })()}
    </div>
  `;
}

export function renderWriting() {
  const el = document.getElementById("view-writing");
  if (!el) return;

  const unitObj = db.WRITING_UNITS.find(u => u.unit === uiState.activeWritingUnit) || db.WRITING_UNITS[0];
  let topic = unitObj.topics.find(t => t.id === uiState.activeWritingTopicId);
  if (!topic) {
    topic = unitObj.topics[0];
    uiState.activeWritingTopicId = topic.id;
  }

  const coach = (db.WRITING_TOPIC_COACH || {})[topic.id] || null;
  const draft = getWritingDraft(topic.id);
  const profile = getStudentProfile();
  const analysis = analyzeWritingText(draft.text, coach);
  const targetGoal = getTargetWordGoal(topic.targetWords);
  const prog = getWordProgressVisual(analysis.wordCount, targetGoal);
  const totalDraftsSaved = Object.values(appState.writingDrafts || {}).filter(d => countWordsInText(d.text) >= 20).length;
  const unitVocab = (typeof getAllVocabCards === "function" ? getAllVocabCards() : db.VOCAB_CARDS).filter(v => v.unit === unitObj.unit).slice(0, 18);
  const coachTab = uiState.writingCoachTab || "blueprint";
  const mobilePane = uiState.writingMobilePane || "write";

  const coachTabs = [
    { id: "blueprint", label: "Dàn ý & Thì" },
    { id: "connectors", label: "Từ nối" },
    { id: "vocab", label: "Từ vựng" },
    { id: "clinic", label: analysis.warnings.length ? `Run-on (${analysis.warnings.length})` : "Run-on" },
    { id: "rubric", label: "Rubric & Mẫu" }
  ];
  const masterGuide = db.WRITING_MASTER_GUIDE || null;

  const allTopicsFlat = db.WRITING_UNITS.flatMap(u => u.topics.map(t => ({ unit: u.unit, id: t.id })));
  const featuredTopics = db.WRITING_UNITS.flatMap(u =>
    u.topics.filter(t => t.featured).map(t => ({
      unit: u.unit,
      id: t.id,
      label: t.shortHotLabel || `U${u.unit} · ${t.title}`
    }))
  );
  const flatTopicIdx = Math.max(0, allTopicsFlat.findIndex(x => x.id === topic.id));

  // Quick-insert bar connectors (deduplicated, single-row horizontal scroll)
  const quickConnectors = Array.from(new Set([
    "First,",
    "First of all,",
    "In addition,",
    "Also,",
    "For example,",
    ...(coach?.connectors?.body || []).slice(0, 2),
    "In conclusion,"
  ]));

  const hasProfileFilled = Boolean((profile.fullName || "").trim() || (profile.classCode || "").trim());
  const profileSummary = [profile.fullName, profile.classCode].map(s => String(s || "").trim()).filter(Boolean).join(" • ");

  el.innerHTML = `
    <div class="space-y-3">
      <!-- Unified 3-Skill Practice Switcher Bar -->
      <div class="flex flex-wrap items-center justify-between gap-2 no-print">
        <div class="flex items-center gap-2.5">
          ${renderSkillSticker("writing", "w-10 h-10 hidden sm:block")}
          <div class="inline-flex items-center p-1 rounded-2xl bg-white border border-cream-border shadow-xs">
            <button type="button" id="wrSwitchToQuizBtn" class="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold text-ink-600 hover:bg-cream-bg hover:text-ink-900 transition inline-flex items-center gap-1.5">
              <svg class="w-3.5 h-3.5 text-honey-600" aria-hidden="true"><use href="#i-check-square"/></svg> Trắc nghiệm (${DATASET_META.quizCount})
            </button>
            <button type="button" id="wrSwitchToReadingBtn" class="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold text-ink-600 hover:bg-cream-bg hover:text-ink-900 transition inline-flex items-center gap-1.5">
              <svg class="w-3.5 h-3.5 text-leaf-600" aria-hidden="true"><use href="#i-book-open-text"/></svg> Đọc hiểu (${DATASET_META.readingCount})
            </button>
            <button type="button" class="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-extrabold bg-[#435622] text-[#FFFAF0] shadow-xs inline-flex items-center gap-1.5">
              <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-pen-tool"/></svg> Luyện Viết (${allTopicsFlat.length})
            </button>
          </div>
        </div>
        <button type="button" id="wrGoVirtualExamBtn" class="hidden sm:inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-full bg-white hover:bg-honey-50 border border-cream-border text-ink-800 text-xs font-extrabold transition">
          <svg class="w-3.5 h-3.5 text-honey-600" aria-hidden="true"><use href="#i-timer"/></svg> Thi thử 25p →
        </button>
      </div>
      <!-- COMPACT TOP CONTROL BAR (Topic Selector + Unit Drawer + Master Guide Toggle) -->
      <div class="bg-white rounded-2xl border border-cream-border px-3 py-2.5 shadow-xs space-y-2.5 no-print">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-1.5 min-w-0 flex-1">
            <button id="wrPrevTopicBtn" type="button" aria-label="Đề viết trước" ${flatTopicIdx <= 0 ? "disabled" : ""}
              class="h-9 w-9 rounded-xl bg-cream-bg hover:bg-honey-50 disabled:opacity-35 border border-cream-border text-ink-800 font-extrabold inline-flex items-center justify-center shrink-0 transition">‹</button>
            <button id="toggleWritingSelectorBtn" type="button" aria-expanded="${!!uiState.writingSelectorOpen}"
              class="h-9 flex-1 min-w-0 overflow-hidden text-left px-2.5 sm:px-3 rounded-xl bg-honey-50/75 hover:bg-honey-50 border border-honey-200 transition flex items-center justify-between gap-2">
              <div class="min-w-0 flex-1 flex items-center gap-2 overflow-hidden">
                <span class="px-2 py-0.5 rounded-md bg-honey-500 text-white text-[11px] font-extrabold shrink-0 whitespace-nowrap">U${unitObj.unit}.${topic.num}</span>
                <span class="font-extrabold text-xs sm:text-[13px] text-ink-900 truncate flex-1">${escapeHtml(topic.title)}</span>
              </div>
              <span class="text-xs font-bold text-honey-700 shrink-0 whitespace-nowrap">${uiState.writingSelectorOpen ? "Đóng ▴" : `<span class="hidden sm:inline">Đổi đề (${allTopicsFlat.length}) </span>▾`}</span>
            </button>
            <button id="wrNextTopicBtn" type="button" aria-label="Đề viết sau" ${flatTopicIdx >= allTopicsFlat.length - 1 ? "disabled" : ""}
              class="h-9 w-9 rounded-xl bg-cream-bg hover:bg-honey-50 disabled:opacity-35 border border-cream-border text-ink-800 font-extrabold inline-flex items-center justify-center shrink-0 transition">›</button>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <span class="px-2.5 py-1 rounded-lg bg-cream-bg border border-cream-border text-xs font-bold text-ink-600 tabular-nums">
              Đã luyện: <strong class="text-leaf-600">${totalDraftsSaved}/${allTopicsFlat.length}</strong>
            </span>
            ${masterGuide ? `
              <button id="wrToggleMasterGuideBtn" type="button" class="h-9 px-3 rounded-xl border text-xs font-bold transition inline-flex items-center gap-1.5 ${
                uiState.writingShowMasterGuide ? "bg-honey-500 text-white border-honey-500" : "bg-white hover:bg-honey-50 text-honey-700 border-cream-border"
              }">
                <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-book-open"/></svg>
                <span class="hidden sm:inline">${uiState.writingShowMasterGuide ? "Ẩn Cẩm nang" : "Cẩm nang 10 Unit"}</span>
              </button>
            ` : ""}
          </div>
        </div>

        ${featuredTopics.length ? `
          <div id="wrHotTopicsStrip" class="flex flex-wrap items-center gap-1.5 pt-2 border-t border-cream-border/70">
            <span class="text-[11px] font-extrabold text-[#B45309] uppercase tracking-wider inline-flex items-center gap-1 shrink-0 mr-0.5">🔥 Trọng tâm thi:</span>
            ${featuredTopics.map(ft => {
              const isAct = ft.id === topic.id;
              return `
                <button type="button" data-hot-unit="${ft.unit}" data-hot-topic="${ft.id}"
                  class="wr-hot-topic-btn px-2.5 py-1 rounded-full text-[11px] font-extrabold border transition whitespace-nowrap ${
                    isAct
                      ? "bg-[#C2592B] text-white border-[#C2592B] shadow-xs"
                      : "bg-[#FFF7ED] hover:bg-[#FFEDD5] text-[#9A3412] border-[#FED7AA]"
                  }">${escapeHtml(ft.label)}</button>
              `;
            }).join("")}
          </div>
        ` : ""}

        ${masterGuide && uiState.writingShowMasterGuide ? `
          <div id="wrMasterGuidePanel" class="p-4 rounded-xl bg-[#FAF8F5] border border-cream-border space-y-3">
            <div class="flex items-center justify-between gap-2 border-b border-cream-border pb-2.5">
              <div>
                <div class="text-xs font-extrabold uppercase tracking-wider text-honey-700">${escapeHtml(masterGuide.frameworkTitle)}</div>
                <div class="text-xs text-gray-600 mt-0.5">Bấm trực tiếp vào Signal word để chèn vào vị trí con trỏ trong khung viết.</div>
              </div>
              <button id="wrCloseMasterGuideBtn" type="button" class="px-3 py-1 rounded-lg bg-white border border-cream-border text-xs font-bold text-gray-700 hover:bg-gray-50">Đóng</button>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              ${(masterGuide.signalWords || []).map(sg => `
                <div class="p-2.5 rounded-lg bg-white border border-cream-border space-y-1.5">
                  <div class="text-[11px] font-bold text-gray-700">${escapeHtml(sg.group)}</div>
                  <div class="flex flex-wrap gap-1">
                    ${sg.words.map(w => `<button type="button" data-insert-text="${escapeHtml(w)}" class="wr-insert-chip px-2 py-0.5 rounded bg-honey-50 hover:bg-honey-100 border border-honey-200 text-[11px] font-bold text-honey-700">+ ${escapeHtml(w)}</button>`).join("")}
                  </div>
                </div>
              `).join("")}
            </div>
          </div>
        ` : ""}

        ${uiState.writingSelectorOpen ? `
          <div id="wrSelectorDrawer" class="space-y-2.5 pt-2 border-t border-cream-border">
            <div class="flex flex-wrap gap-1.5">
              ${db.WRITING_UNITS.map(u => {
                const active = u.unit === unitObj.unit;
                const uDone = u.topics.filter(t => countWordsInText(getWritingDraft(t.id).text) >= 20).length;
                return `
                  <button type="button" data-wunit="${u.unit}" class="wr-unit-btn px-2.5 py-1.5 rounded-lg text-xs font-bold border transition flex items-center gap-1 ${
                    active ? "bg-honey-500 text-white border-honey-500" : "bg-gray-50 text-gray-700 border-cream-border hover:bg-honey-50"
                  }">
                    <span>Unit ${u.unit}</span>
                    ${uDone > 0 ? `<span class="text-[10px] px-1 rounded ${active ? "bg-white/25 text-white" : "bg-emerald-100 text-emerald-700"}">${uDone}/${u.topics.length}</span>` : ""}
                  </button>
                `;
              }).join("")}
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 pt-2 border-t border-gray-100">
              ${unitObj.topics.map(t => {
                const active = t.id === topic.id;
                const wc = countWordsInText(getWritingDraft(t.id).text);
                return `
                  <button type="button" data-wtopic="${t.id}" class="wr-topic-btn text-left p-2.5 rounded-xl border transition flex items-center justify-between gap-2 ${
                    active ? "bg-honey-50 border-honey-400 text-honey-900 font-extrabold" : "bg-white border-cream-border hover:bg-gray-50 text-gray-700 font-semibold"
                  }">
                    <div class="min-w-0">
                      <div class="text-xs leading-snug line-clamp-2">${t.featured ? `<span class="text-[#C2592B] font-black">★ </span>` : ""}${t.num}. ${escapeHtml(t.title)}</div>
                      <div class="text-[10px] text-gray-400 mt-0.5">${escapeHtml(t.targetWords)}${t.featured ? " · Trọng tâm thi" : ""}</div>
                    </div>
                    ${wc > 0 ? `<span class="px-1.5 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${wc >= 135 ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-800"}">${wc}w</span>` : ""}
                  </button>
                `;
              }).join("")}
            </div>
          </div>
        ` : ""}
      </div>

      <!-- MOBILE / TABLET (<1024px) FAST PANE SWITCHER -->
      <div class="lg:hidden bg-white p-1 rounded-xl border border-cream-border flex items-center gap-1 shadow-xs no-print">
        <button type="button" data-pane="ref" class="wr-mob-pane-btn flex-1 min-h-[36px] py-1.5 px-3 rounded-lg text-xs font-extrabold transition ${
          mobilePane === "ref" ? "bg-honey-500 text-white shadow-xs" : "text-ink-600 hover:bg-cream-bg"
        }">Tài liệu &amp; Dàn ý</button>
        <button type="button" data-pane="write" class="wr-mob-pane-btn flex-1 min-h-[36px] py-1.5 px-3 rounded-lg text-xs font-extrabold transition ${
          mobilePane === "write" ? "bg-honey-500 text-white shadow-xs" : "text-ink-600 hover:bg-cream-bg"
        }">Viết bài (${analysis.wordCount}/${targetGoal})</button>
      </div>

      <!-- LOCKED-VIEWPORT 2-COLUMN WORKSPACE (Desktop >= 1024px: 41.6% Left Reference | 58.3% Right Sticky Sheet) -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:h-[calc(100vh-218px)] lg:min-h-[480px] lg:max-h-[680px] lg:overflow-hidden">
        <!-- LEFT COLUMN: REFERENCE PANEL (Independent Scroll + Sticky Tab Bar) -->
        <aside id="wrRefColumn" class="lg:col-span-5 ${mobilePane === "ref" ? "flex" : "hidden lg:flex"} flex-col lg:h-full bg-white rounded-2xl border border-cream-border shadow-xs overflow-hidden no-print">
          <!-- Sticky 5-Tab Bar -->
          <div class="sticky top-0 z-10 bg-white border-b border-cream-border px-2 pt-2 flex items-center gap-1 overflow-x-auto custom-scroll shrink-0">
            ${coachTabs.map(ct => {
              const active = coachTab === ct.id;
              const alertDot = ct.id === "clinic" && analysis.warnings.length > 0 && !active;
              return `
                <button type="button" data-wctab="${ct.id}" class="wr-coach-tab flex-1 min-w-fit px-2.5 py-2 text-[12px] font-bold border-b-2 transition whitespace-nowrap ${
                  active
                    ? "border-honey-500 text-honey-700 bg-honey-50/40 rounded-t-lg"
                    : alertDot
                      ? "border-transparent text-red-600 hover:bg-red-50/60 rounded-t-lg"
                      : "border-transparent text-gray-500 hover:text-gray-900 hover:bg-gray-50 rounded-t-lg"
                }">${escapeHtml(ct.label)}</button>
              `;
            }).join("")}
          </div>
          <!-- Independently Scrollable Reference Body -->
          <div id="wrCoachPanelBody" class="flex-1 lg:overflow-y-auto custom-scroll p-4 bg-[#FAF8F5]/45">
            ${renderCoachPanelBody(coachTab, unitObj, topic, coach, draft, analysis, unitVocab)}
          </div>
        </aside>

        <!-- RIGHT COLUMN: FIXED PEN301 WRITING SHEET (Never Scrolls Off-Screen; Only Textarea Scrolls) -->
        <section id="wrSheetColumn" class="lg:col-span-7 ${mobilePane === "write" ? "flex" : "hidden lg:flex"} flex-col lg:h-full bg-white rounded-2xl border border-cream-border shadow-sm overflow-hidden exam-paper-sheet">
          <!-- Sheet Header -->
          <div class="px-4 sm:px-5 pt-3.5 pb-3 bg-white border-b border-cream-border space-y-2.5 shrink-0">
            <!-- Row 1: Badge + Collapsible Student Info Toggle + Save Status -->
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <span class="px-2.5 py-0.5 rounded-md bg-gray-900 text-white text-[11px] font-extrabold uppercase tracking-wider">PEN301 WRITING SHEET</span>
                <span class="px-2 py-0.5 rounded-md bg-honey-50 text-honey-700 text-[11px] font-extrabold">Unit ${unitObj.unit}</span>
              </div>
              <div class="flex items-center gap-2.5 text-xs no-print">
                <button type="button" id="wrToggleStudentBtn" aria-expanded="${!!uiState.writingStudentOpen}"
                  class="px-2.5 py-1 rounded-lg bg-gray-50 hover:bg-honey-50 border border-cream-border text-xs font-bold text-gray-700 hover:text-honey-700 transition inline-flex items-center gap-1.5 max-w-[230px]">
                  <svg class="w-3.5 h-3.5 text-gray-500 shrink-0" aria-hidden="true"><use href="#i-user"/></svg>
                  <span class="truncate">${hasProfileFilled && !uiState.writingStudentOpen ? escapeHtml(profileSummary) : "Thông tin SV"}</span>
                  <span class="text-[10px] shrink-0">${uiState.writingStudentOpen ? "▴" : "▾"}</span>
                </button>
                <span id="wrHeaderSaveStatus" class="hidden sm:inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600">
                  <span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span> Đã lưu cục bộ
                </span>
              </div>
            </div>

            <!-- Collapsible Student Info Drawer (Hidden by Default; Always Visible in Print) -->
            <div id="wrStudentInfoDrawer" class="${uiState.writingStudentOpen ? "grid" : "hidden print:grid"} grid-cols-1 sm:grid-cols-12 gap-x-3 gap-y-2 pt-2 border-t border-dashed border-cream-border text-xs">
              <label class="sm:col-span-5 flex items-center gap-1.5">
                <span class="font-bold text-gray-600 shrink-0">Họ tên:</span>
                <input id="wrNameInput" type="text" value="${escapeHtml(profile.fullName || "")}" placeholder="Nguyễn Văn A..."
                  class="flex-1 min-w-0 bg-gray-50 border border-cream-border focus:bg-white focus:border-honey-500 focus:outline-none rounded-lg px-2.5 py-1.5 font-semibold text-gray-900" />
              </label>
              <label class="sm:col-span-3 flex items-center gap-1.5">
                <span class="font-bold text-gray-600 shrink-0">MSSV:</span>
                <input id="wrClassInput" type="text" value="${escapeHtml(profile.classCode || "")}" placeholder="SE18..."
                  class="flex-1 min-w-0 bg-gray-50 border border-cream-border focus:bg-white focus:border-honey-500 focus:outline-none rounded-lg px-2.5 py-1.5 font-semibold text-gray-900" />
              </label>
              <label class="sm:col-span-4 flex items-center gap-1.5">
                <span class="font-bold text-gray-600 shrink-0">Ngày:</span>
                <input id="wrDateInput" type="text" value="${escapeHtml(profile.dateStr || getTodayStr())}"
                  class="flex-1 min-w-[108px] bg-gray-50 border border-cream-border focus:bg-white focus:border-honey-500 focus:outline-none rounded-lg px-2.5 py-1.5 font-mono font-semibold text-gray-900" />
              </label>
            </div>

            <!-- Row 2: Topic Title + Live Word Count Progress Bar -->
            <div class="space-y-1.5">
              <div class="flex items-baseline justify-between gap-3">
                <h2 class="text-sm sm:text-[15px] font-extrabold text-gray-900 truncate">
                  <span class="text-honey-600 uppercase">TOPIC ${topic.num}:</span> ${escapeHtml(topic.title)}
                </h2>
                <div class="flex items-center gap-2 shrink-0 tabular-nums">
                  <span id="wrWordStatusTag" class="text-[11px] font-bold ${prog.textCls}">${prog.statusText}</span>
                  <span id="wrWordCountLabel" class="text-xs font-extrabold ${prog.textCls}">${analysis.wordCount} / ${targetGoal} từ</span>
                </div>
              </div>
              <div class="h-1.5 w-full rounded-full bg-gray-100 overflow-hidden no-print">
                <div id="wrWordProgressBar" class="h-full rounded-full transition-all duration-200 ${prog.barCls}" style="width: ${prog.pct}%"></div>
              </div>
            </div>
          </div>

          <!-- 2-Row Wrapped Quick-Insert Connector Bar (1-tap access, zero horizontal scrolling) -->
          <div class="px-4 py-2 bg-[#FAF8F5] border-b border-cream-border flex flex-wrap items-center gap-1.5 shrink-0 no-print">
            <span class="text-[11px] font-bold text-ink-500 shrink-0 mr-0.5">Chèn nhanh:</span>
            ${quickConnectors.map(c => `
              <button type="button" data-insert-text="${escapeHtml(c)}"
                class="wr-insert-chip min-h-[30px] px-2.5 py-1 rounded-lg bg-white hover:bg-honey-50 border border-cream-border hover:border-honey-300 text-xs font-bold text-ink-700 hover:text-honey-700 transition whitespace-nowrap">+ ${escapeHtml(c)}</button>
            `).join("")}
          </div>

          <!-- Editor Area (Takes Remaining Vertical Space, Scrolls Internally) -->
          <div class="flex-1 min-h-[340px] lg:min-h-0 flex flex-col bg-white overflow-hidden">
            <textarea id="wrNotebookTextarea" spellcheck="true"
              placeholder="Bắt đầu viết đoạn văn tiếng Anh tại đây (nhấp từ nối ở thanh trên hoặc cấu trúc ở mục Tài liệu & Dàn ý để chèn đúng tại con trỏ)..."
              class="notebook-grid-textarea flex-1 w-full h-full block focus:outline-none text-ink-900 resize-none overflow-y-auto custom-scroll">${escapeHtml(draft.text)}</textarea>
          </div>

          <!-- Sticky Footer Action Bar -->
          <div class="px-4 sm:px-5 py-2.5 bg-white border-t border-cream-border flex flex-wrap items-center justify-between gap-2.5 text-xs shrink-0 no-print">
            <div id="wrLiveMetrics" class="flex items-center gap-2.5 font-semibold text-gray-500 tabular-nums">
              <span>Từ: <strong class="text-gray-900">${analysis.wordCount}</strong></span>
              <span class="text-gray-300">|</span>
              <span>Câu: <strong class="text-gray-900">${analysis.sentCount}</strong></span>
              <span class="text-gray-300">|</span>
              <span>Đoạn: <strong class="text-gray-900">${analysis.paraCount}</strong></span>
              <span class="hidden sm:inline-flex items-center gap-1 text-emerald-600 font-bold ml-1">
                <span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span> Tự lưu
              </span>
            </div>

            <div class="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <button id="wrScanRunOnBtn" type="button"
                class="min-h-[36px] px-3 py-1.5 rounded-lg bg-honey-500 hover:bg-honey-600 text-white font-bold inline-flex items-center gap-1.5 transition shadow-xs">
                <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-shield-alert"/></svg>
                <span>Quét lỗi Run-on</span>
                <span id="wrScanBadge" class="${analysis.warnings.length ? "inline-flex" : "hidden"} px-1.5 py-0.2 rounded-full bg-red-500 text-white text-[10px] font-extrabold">${analysis.warnings.length}</span>
              </button>
              <button id="wrSaveBtn" type="button"
                class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1.5 transition">
                <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-save"/></svg> Lưu bài
              </button>
              <button id="wrDownloadTxtBtn" type="button"
                class="px-2.5 py-1.5 rounded-lg bg-white hover:bg-gray-50 border border-cream-border text-gray-700 font-bold inline-flex items-center gap-1 transition">
                <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-download"/></svg> .txt
              </button>
              <button id="wrPrintSheetBtn" type="button"
                class="px-2.5 py-1.5 rounded-lg bg-white hover:bg-gray-50 border border-cream-border text-gray-700 font-bold inline-flex items-center gap-1 transition">
                <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-printer"/></svg> In bài
              </button>
              <button id="wrClearDraftBtn" type="button"
                class="px-2.5 py-1.5 rounded-lg text-red-600 hover:bg-red-50 font-bold transition">
                Xóa nháp
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>

    <!-- Confirm Clear Draft Dialog -->
    <div id="wrClearConfirmModal" class="fixed inset-0 z-50 bg-gray-900/45 backdrop-blur-[1px] hidden items-center justify-center p-4 no-print">
      <div class="bg-white rounded-2xl border border-cream-border shadow-xl max-w-sm w-full p-5 space-y-4">
        <div class="flex items-start gap-3">
          <div class="w-9 h-9 rounded-xl bg-red-50 border border-red-200 text-red-600 flex items-center justify-center shrink-0">
            <svg class="w-5 h-5" aria-hidden="true"><use href="#i-trash-2"/></svg>
          </div>
          <div>
            <h3 class="text-sm font-extrabold text-gray-900">Xóa bản nháp đề này?</h3>
            <p class="text-xs text-gray-600 mt-1 leading-relaxed">Nội dung bài viết và checklist đã tick cho <strong>Topic ${topic.num}: ${escapeHtml(topic.title)}</strong> sẽ bị xóa khỏi máy.</p>
          </div>
        </div>
        <div class="flex items-center justify-end gap-2">
          <button type="button" id="wrCancelClearBtn" class="px-3.5 py-1.5 rounded-lg border border-cream-border text-xs font-bold text-gray-700 hover:bg-gray-50">Hủy</button>
          <button type="button" id="wrConfirmClearBtn" class="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold">Xóa nháp</button>
        </div>
      </div>
    </div>
  `;

  // Bindings
  const ta = document.getElementById("wrNotebookTextarea");

  document.getElementById("wrToggleMasterGuideBtn")?.addEventListener("click", () => {
    playKeyClick();
    uiState.writingShowMasterGuide = !uiState.writingShowMasterGuide;
    renderWriting();
  });
  document.getElementById("wrCloseMasterGuideBtn")?.addEventListener("click", () => {
    playKeyClick();
    uiState.writingShowMasterGuide = false;
    renderWriting();
  });

  document.getElementById("toggleWritingSelectorBtn")?.addEventListener("click", () => {
    playKeyClick();
    uiState.writingSelectorOpen = !uiState.writingSelectorOpen;
    renderWriting();
  });
  document.getElementById("wrPrevTopicBtn")?.addEventListener("click", () => {
    if (flatTopicIdx > 0) {
      const prev = allTopicsFlat[flatTopicIdx - 1];
      uiState.activeWritingUnit = prev.unit;
      uiState.activeWritingTopicId = prev.id;
      pendingExportPromptKey = null;
      renderWriting();
    }
  });
  document.getElementById("wrNextTopicBtn")?.addEventListener("click", () => {
    if (flatTopicIdx < allTopicsFlat.length - 1) {
      const next = allTopicsFlat[flatTopicIdx + 1];
      uiState.activeWritingUnit = next.unit;
      uiState.activeWritingTopicId = next.id;
      pendingExportPromptKey = null;
      renderWriting();
    }
  });

  el.querySelectorAll(".wr-unit-btn").forEach(btn => btn.addEventListener("click", () => {
    playKeyClick();
    uiState.activeWritingUnit = Number(btn.dataset.wunit);
    const nextU = db.WRITING_UNITS.find(x => x.unit === uiState.activeWritingUnit);
    uiState.activeWritingTopicId = nextU ? nextU.topics[0].id : "w1_1";
    renderWriting();
  }));

  el.querySelectorAll(".wr-topic-btn").forEach(btn => btn.addEventListener("click", () => {
    playKeyClick();
    uiState.activeWritingTopicId = btn.dataset.wtopic;
    uiState.writingSelectorOpen = false;
    renderWriting();
  }));

  el.querySelectorAll(".wr-hot-topic-btn").forEach(btn => btn.addEventListener("click", () => {
    playKeyClick();
    uiState.activeWritingUnit = Number(btn.dataset.hotUnit || 1);
    uiState.activeWritingTopicId = btn.dataset.hotTopic;
    uiState.writingSelectorOpen = false;
    pendingExportPromptKey = null;
    renderWriting();
  }));

  // Mobile pane toggle
  el.querySelectorAll(".wr-mob-pane-btn").forEach(btn => btn.addEventListener("click", () => {
    playKeyClick();
    uiState.writingMobilePane = btn.dataset.pane;
    renderWriting();
  }));

  // Coach tabs
  el.querySelectorAll(".wr-coach-tab").forEach(btn => btn.addEventListener("click", () => {
    playKeyClick();
    uiState.writingCoachTab = btn.dataset.wctab;
    renderWriting();
  }));

  // Left-panel Tier 1 tense (?) toggle & Tier 3 accordions
  document.getElementById("wrToggleTenseHelpBtn")?.addEventListener("click", () => {
    playKeyClick();
    uiState.writingTenseHelpOpen = !uiState.writingTenseHelpOpen;
    renderWriting();
  });
  document.getElementById("wrAccGrammarBtn")?.addEventListener("click", () => {
    playKeyClick();
    uiState.writingAccGrammarOpen = !uiState.writingAccGrammarOpen;
    renderWriting();
  });
  document.getElementById("wrAccFocusBtn")?.addEventListener("click", () => {
    playKeyClick();
    uiState.writingAccFocusOpen = !uiState.writingAccFocusOpen;
    renderWriting();
  });

  // Student info drawer toggle
  document.getElementById("wrToggleStudentBtn")?.addEventListener("click", () => {
    playKeyClick();
    uiState.writingStudentOpen = !uiState.writingStudentOpen;
    renderWriting();
  });

  // Quick-insert chips (connectors, grammar structures, vocab, useful phrases)
  el.querySelectorAll(".wr-insert-chip").forEach(btn => btn.addEventListener("click", () => {
    insertTextAtCursor(ta, btn.dataset.insertText || "");
  }));
  el.querySelectorAll(".wr-vocab-speak").forEach(btn => btn.addEventListener("click", () => {
    speakEnglish(btn.dataset.wspeak || "");
  }));

  document.getElementById("wrToggleModelBtn")?.addEventListener("click", () => {
    uiState.writingShowModel = !uiState.writingShowModel;
    renderWriting();
  });
  document.getElementById("wrSpeakModelBtn")?.addEventListener("click", () => {
    const sup = db.WRITING_SUPPORT_BY_UNIT[unitObj.unit] || db.WRITING_SUPPORT_BY_UNIT[1];
    const spokenText = coach?.modelText || sup?.modelText;
    if (spokenText) speakEnglish(spokenText, appState.accent, 0.92);
  });

  el.querySelectorAll(".wr-rubric-cb[data-wrubric]").forEach(cb => cb.addEventListener("change", () => {
    const cur = getWritingDraft(topic.id);
    const nextR = { ...(cur.rubric || {}), [cb.dataset.wrubric]: cb.checked };
    saveWritingDraft(topic.id, { rubric: nextR });
    renderWriting();
  }));

  el.querySelectorAll(".wr-bullet-cb").forEach(cb => cb.addEventListener("change", () => {
    const idx = cb.dataset.wbullet;
    const cur = getWritingDraft(topic.id);
    const nextBullets = { ...(cur.checkedBullets || {}), [idx]: cb.checked };
    saveWritingDraft(topic.id, { checkedBullets: nextBullets });
    playKeyClick();
    renderWriting();
  }));

  const bindProfileField = (id, key) => {
    const inp = document.getElementById(id);
    if (!inp) return;
    inp.addEventListener("keydown", e => { if (e.key.length === 1 || e.key === "Backspace" || e.key === " ") playKeyClick(e.key); });
    inp.addEventListener("input", e => {
      getStudentProfile()[key] = e.target.value;
      saveStateDebounced(180);
    });
  };
  bindProfileField("wrNameInput", "fullName");
  bindProfileField("wrClassInput", "classCode");
  bindProfileField("wrDateInput", "dateStr");

  // Live typing updates (word count bar, 3-threshold color, metrics, Run-on badge) WITHOUT re-rendering textarea
  if (ta) {
    ta.addEventListener("keydown", e => {
      if (e.key.length === 1 || e.key === "Backspace" || e.key === "Enter" || e.key === " ") {
        playKeyClick(e.key);
      }
    });
    ta.addEventListener("input", e => {
      const val = e.target.value;
      saveWritingDraft(topic.id, { text: val }, true);
      const live = analyzeWritingText(val, coach);
      const vp = getWordProgressVisual(live.wordCount, targetGoal);

      const bar = document.getElementById("wrWordProgressBar");
      if (bar) {
        bar.style.width = `${vp.pct}%`;
        bar.className = `h-full rounded-full transition-all duration-200 ${vp.barCls}`;
      }
      const lbl = document.getElementById("wrWordCountLabel");
      if (lbl) {
        lbl.textContent = `${live.wordCount} / ${targetGoal} từ`;
        lbl.className = `text-xs font-extrabold ${vp.textCls}`;
      }
      const tag = document.getElementById("wrWordStatusTag");
      if (tag) {
        tag.textContent = vp.statusText;
        tag.className = `text-[11px] font-bold ${vp.textCls}`;
      }
      const met = document.getElementById("wrLiveMetrics");
      if (met) {
        met.innerHTML = `<span>Từ: <strong class="text-gray-900">${live.wordCount}</strong></span><span class="text-gray-300">|</span><span>Câu: <strong class="text-gray-900">${live.sentCount}</strong></span><span class="text-gray-300">|</span><span>Đoạn: <strong class="text-gray-900">${live.paraCount}</strong></span><span class="hidden sm:inline-flex items-center gap-1 text-emerald-600 font-bold ml-1"><span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span> Tự lưu</span>`;
      }
      const scanBadge = document.getElementById("wrScanBadge");
      if (scanBadge) {
        scanBadge.textContent = String(live.warnings.length);
        scanBadge.className = `${live.warnings.length ? "inline-flex" : "hidden"} px-1.5 py-0.2 rounded-full bg-red-500 text-white text-[10px] font-extrabold`;
      }
    });
  }

  // Prominent Footer Button: Quét lỗi Run-on
  document.getElementById("wrScanRunOnBtn")?.addEventListener("click", () => {
    const currentText = ta ? ta.value : draft.text;
    saveWritingDraft(topic.id, { text: currentText }, false);
    const live = analyzeWritingText(currentText, coach);
    uiState.writingCoachTab = "clinic";
    if (window.innerWidth < 1024) uiState.writingMobilePane = "ref";
    playKeyClick();
    renderWriting();
    const panel = document.getElementById("wrCoachPanelBody");
    if (panel) panel.scrollTop = 0;
    if (live.wordCount === 0) {
      showToast("Hãy viết ít nhất 1 câu trước khi quét lỗi Run-on.", "info");
    } else if (live.warnings.length > 0) {
      showToast(`Phát hiện ${live.warnings.length} cảnh báo Run-on / Comma Splice / Fragment ở cột trái.`, "info");
    } else {
      playCorrectSound();
      showToast("Tuyệt vời! Chưa phát hiện lỗi Run-on, Comma Splice hay Fragment.", "success");
    }
  });

  document.getElementById("wrSaveBtn")?.addEventListener("click", () => {
    touchStreak();
    saveWritingDraft(topic.id, { text: ta ? ta.value : draft.text }, false);
    playCorrectSound();
    showToast(`Đã lưu bài Writing "${topic.title}" vào máy!`, "success");
    renderWriting();
  });

  const requireProfileOrProceed = (actionKey) => {
    const p = getStudentProfile();
    const missing = !(p.fullName || "").trim() && !(p.classCode || "").trim();
    if (missing && pendingExportPromptKey !== actionKey) {
      pendingExportPromptKey = actionKey;
      uiState.writingStudentOpen = true;
      renderWriting();
      setTimeout(() => document.getElementById("wrNameInput")?.focus(), 40);
      showToast("Hãy điền Họ tên / MSSV (hoặc bấm lại nút để xuất ngay không cần điền).", "info");
      return false;
    }
    pendingExportPromptKey = null;
    return true;
  };

  document.getElementById("wrDownloadTxtBtn")?.addEventListener("click", () => {
    if (!requireProfileOrProceed("txt")) return;
    const p = getStudentProfile();
    const body = [
      `PEN301 WRITING PRACTICE — ${unitObj.title}`,
      `Ho ten: ${p.fullName || "(Chua nhap)"} | Lop/MSSV: ${p.classCode || "(Chua nhap)"} | Ngay: ${p.dateStr || getTodayStr()}`,
      `Topic ${topic.num}: ${topic.title} (${topic.targetWords})`,
      "=".repeat(60),
      "",
      ta ? ta.value : draft.text
    ].join("\n");
    const blob = new Blob([body], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `PEN301_${topic.id}_${getTodayStr()}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast("Đã tải bài viết (.txt)!", "success");
  });

  document.getElementById("wrPrintSheetBtn")?.addEventListener("click", () => {
    if (!requireProfileOrProceed("print")) return;
    window.print();
  });

  // Unified 3-Skill Practice Switcher buttons
  document.getElementById("wrSwitchToQuizBtn")?.addEventListener("click", () => appHooks.switchTab("quiz"));
  document.getElementById("wrSwitchToReadingBtn")?.addEventListener("click", () => appHooks.switchTab("reading"));
  document.getElementById("wrGoVirtualExamBtn")?.addEventListener("click", () => appHooks.switchTab("exam"));

  // Clear Draft with Confirmation Modal
  const clearModal = document.getElementById("wrClearConfirmModal");
  document.getElementById("wrClearDraftBtn")?.addEventListener("click", () => {
    if (clearModal) { clearModal.classList.remove("hidden"); clearModal.classList.add("flex"); }
  });
  document.getElementById("wrCancelClearBtn")?.addEventListener("click", () => {
    if (clearModal) { clearModal.classList.add("hidden"); clearModal.classList.remove("flex"); }
  });
  document.getElementById("wrConfirmClearBtn")?.addEventListener("click", () => {
    saveWritingDraft(topic.id, { text: "", checkedBullets: {}, rubric: {} }, false);
    if (clearModal) { clearModal.classList.add("hidden"); clearModal.classList.remove("flex"); }
    showToast("Đã xóa bản nháp của đề này.", "info");
    renderWriting();
  });
}
