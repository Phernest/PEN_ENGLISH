import { db } from "../core/data-loader.js";
import { appState, appHooks } from "../core/store.js";
import { playKeyClick, playCorrectSound, speakEnglish } from "../core/audio.js";
import { escapeHtml, formatCountdown, showToast } from "../core/dom.js";

// ============================================================================
// PEN_ENGLISH — PHÒNG SPEAKING (Role-Play Cards + Speech-Bubble Dialogues +
// Part 2 A-R-E Discussion + Wh-Question & Wh-Answer Theory Reference)
// ============================================================================

const spkState = {
  setId: "set_u1",
  mainTab: "roleplay", // "roleplay" | "discussion" | "wh_guide"
  scenarioIdx: 0,      // 0 or 1
  dialogueMode: "blank", // "blank" (điền thông tin từ thẻ) | "model" (hội thoại mẫu hoàn chỉnh)
  roleFocus: "both",   // "both" | "hideA" | "hideB"
  showVi: true,
  revealedBlanks: {},  // `${scId}_${turnIdx}_${blankIdx}` -> true
  revealedAre: {},     // `${setId}_${qIdx}` -> true
  playingAll: false,
  playingTurnIdx: -1,
  playToken: 0,
  timerEndsAt: null,
  timerLabel: "",
  timerInterval: null
};

function stopAutoPlay() {
  spkState.playToken++;
  spkState.playingAll = false;
  spkState.playingTurnIdx = -1;
  try { window.speechSynthesis?.cancel(); } catch (e) {}
}

function stopPrepTimer() {
  if (spkState.timerInterval) {
    clearInterval(spkState.timerInterval);
    spkState.timerInterval = null;
  }
  spkState.timerEndsAt = null;
  spkState.timerLabel = "";
}

function startPrepTimer(seconds, label) {
  stopPrepTimer();
  spkState.timerEndsAt = Date.now() + seconds * 1000;
  spkState.timerLabel = label;
  const tick = () => {
    const remEl = document.getElementById("spkTimerDisplay");
    if (!spkState.timerEndsAt) { stopPrepTimer(); return; }
    const rem = Math.max(0, spkState.timerEndsAt - Date.now());
    if (remEl) remEl.textContent = formatCountdown(rem);
    if (rem <= 0) {
      stopPrepTimer();
      playCorrectSound();
      showToast(`Hết giờ ${label}! Bắt đầu nói thật tự tin nhé.`, "info");
      renderSpeaking();
    }
  };
  spkState.timerInterval = setInterval(tick, 300);
  renderSpeaking();
}

function renderAvatarSvg(speaker) {
  if (speaker === "A") {
    return `
      <div class="flex flex-col items-center gap-1 shrink-0 w-16 sm:w-[70px]">
        <div class="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-[#DCECFB] border-2 border-[#8FBCE8] flex items-center justify-center shadow-xs overflow-hidden">
          <svg viewBox="0 0 44 44" class="w-9 h-9" aria-hidden="true">
            <circle cx="22" cy="17" r="8" fill="#F4C7A1"/>
            <path d="M14 16 C14 9, 30 9, 30 16 C28 12, 16 12, 14 16 Z" fill="#5A3E2B"/>
            <circle cx="19" cy="17" r="1.2" fill="#2B3318"/>
            <circle cx="25" cy="17" r="1.2" fill="#2B3318"/>
            <path d="M19.5 20.5 Q22 22.5 24.5 20.5" fill="none" stroke="#8C4A32" stroke-width="1.3" stroke-linecap="round"/>
            <path d="M9 40 C9 30, 35 30, 35 40 Z" fill="#2F6DA8"/>
            <path d="M18 31 L22 36 L26 31" fill="#FFFFFF"/>
          </svg>
        </div>
        <span class="text-[10px] font-black tracking-wide text-[#1E568E] uppercase whitespace-nowrap text-center">Student A</span>
      </div>
    `;
  }
  return `
    <div class="flex flex-col items-center gap-1 shrink-0 w-16 sm:w-[70px]">
      <div class="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-[#FBE5E8] border-2 border-[#E79BA6] flex items-center justify-center shadow-xs overflow-hidden">
        <svg viewBox="0 0 44 44" class="w-9 h-9" aria-hidden="true">
          <path d="M12 18 C11 8, 33 8, 32 18 L34 26 L10 26 Z" fill="#6E3B2B"/>
          <circle cx="22" cy="17" r="7.5" fill="#F7CEAB"/>
          <circle cx="19.2" cy="17" r="1.2" fill="#2B3318"/>
          <circle cx="24.8" cy="17" r="1.2" fill="#2B3318"/>
          <path d="M19.5 20.5 Q22 22.3 24.5 20.5" fill="none" stroke="#A64452" stroke-width="1.3" stroke-linecap="round"/>
          <path d="M9 40 C10 30, 34 30, 35 40 Z" fill="#C4455E"/>
          <path d="M18 31 L22 35.5 L26 31" fill="#FFFAF0"/>
        </svg>
      </div>
      <span class="text-[10px] font-black tracking-wide text-[#B42341] uppercase whitespace-nowrap text-center">Student B</span>
    </div>
  `;
}

function renderModelSentence(en, highlight, speaker) {
  const safeEn = escapeHtml(en || "");
  if (!highlight) return safeEn;
  const parts = String(highlight).split("...").map(s => s.trim()).filter(Boolean);
  let out = safeEn;
  const cls = speaker === "A" ? "font-extrabold text-[#19538F]" : "font-extrabold text-[#B42341]";
  parts.forEach(p => {
    const safeP = escapeHtml(p);
    const re = new RegExp(safeP.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    out = out.replace(re, m => `<span class="${cls}">${m}</span>`);
  });
  return out;
}

function renderBlankSentence(scId, turnIdx, turn) {
  const tpl = escapeHtml(turn.blankEn || turn.en || "");
  const blanks = Array.isArray(turn.blanks) ? turn.blanks : [];
  if (!blanks.length) return renderModelSentence(turn.en, turn.highlight, turn.speaker);

  return tpl.replace(/\{\{(\d+)\}\}/g, (_, idxStr) => {
    const bi = Number(idxStr);
    const val = blanks[bi] || "...";
    const key = `${scId}_${turnIdx}_${bi}`;
    const open = !!spkState.revealedBlanks[key];
    if (open) {
      return `<button type="button" data-spk-blank="${key}" class="spk-blank-btn inline-flex items-center px-2 py-0.5 mx-0.5 rounded-md bg-[#E3F5EB] text-[#1D6B42] font-extrabold border border-[#9CD5B5] text-[13.5px] transition" title="Bấm để ẩn lại">${escapeHtml(val)}</button>`;
    }
    const widthHint = Math.min(20, Math.max(7, Math.ceil(val.length * 0.72)));
    const dots = "_".repeat(Math.min(10, Math.max(5, Math.floor(widthHint * 0.6))));
    return `<button type="button" data-spk-blank="${key}" class="spk-blank-btn inline-flex items-center justify-center px-2.5 py-0.5 mx-0.5 rounded-md bg-white/95 hover:bg-[#FEF0C7] text-[#B45A08] font-mono font-bold border border-dashed border-[#D98E2B] text-[13px] transition" title="Bấm để mở đáp án từ thẻ thông tin">[ ${dots} ]</button>`;
  });
}

function renderRoleCards(sc) {
  const aIsAnswerer = sc.answerer === "A";
  const hideA = spkState.roleFocus === "hideA";
  const hideB = spkState.roleFocus === "hideB";

  const infoCardHtml = (roleLabel, accentBg, accentText, borderCls, hidden) => `
    <div class="rounded-2xl bg-white border ${borderCls} overflow-hidden shadow-xs flex flex-col">
      <div class="px-4 py-2.5 ${accentBg} flex items-center justify-between gap-2">
        <div class="flex items-center gap-2 min-w-0">
          <span class="px-2 py-0.5 rounded-md bg-white/90 ${accentText} text-[10.5px] font-black uppercase shrink-0">${roleLabel}</span>
          <span class="text-xs font-extrabold ${accentText} truncate">Thẻ Thông Tin (Người trả lời)</span>
        </div>
        <span class="hidden sm:inline text-[10.5px] font-bold ${accentText} opacity-80 shrink-0">Trả lời đủ câu</span>
      </div>
      ${hidden ? `
        <div class="p-6 text-center space-y-2 my-auto">
          <div class="text-xs font-bold text-ink-500">Đang che thẻ này để bạn tập đặt câu hỏi mà không nhìn trước đáp án!</div>
          <button type="button" data-spk-focus="both" class="spk-focus-btn px-3 py-1.5 rounded-lg bg-[#F3EFE6] hover:bg-[#EAE2D0] text-xs font-extrabold text-[#2B3318]">Hiện lại cả 2 thẻ</button>
        </div>
      ` : `
        <div class="p-4 space-y-2.5">
          <div class="font-black text-sm text-[#2B3318] tracking-tight">${escapeHtml(sc.infoCard.title)}</div>
          <dl class="divide-y divide-[#EFE8D6] text-[13px]">
            ${sc.infoCard.fields.map(f => `
              <div class="py-1.5 first:pt-0 last:pb-0 flex items-baseline justify-between gap-3">
                <dt class="font-extrabold text-[#555F53] shrink-0">${escapeHtml(f.label)}:</dt>
                <dd class="font-semibold text-[#2B3318] text-right">${escapeHtml(f.value)}</dd>
              </div>
            `).join("")}
          </dl>
        </div>
      `}
    </div>
  `;

  const cueCardHtml = (roleLabel, accentBg, accentText, borderCls, hidden) => `
    <div class="rounded-2xl bg-white border ${borderCls} overflow-hidden shadow-xs flex flex-col">
      <div class="px-4 py-2.5 ${accentBg} flex items-center justify-between gap-2">
        <div class="flex items-center gap-2 min-w-0">
          <span class="px-2 py-0.5 rounded-md bg-white/90 ${accentText} text-[10.5px] font-black uppercase shrink-0">${roleLabel}</span>
          <span class="text-xs font-extrabold ${accentText} truncate">Thẻ Từ Gợi Ý (Người đặt câu hỏi)</span>
        </div>
        <span class="hidden sm:inline text-[10.5px] font-bold ${accentText} opacity-80 shrink-0">5 câu Wh / Yes-No</span>
      </div>
      ${hidden ? `
        <div class="p-6 text-center space-y-2 my-auto">
          <div class="text-xs font-bold text-ink-500">Đang che thẻ gợi ý để bạn tập đóng vai người trả lời tự nhiên!</div>
          <button type="button" data-spk-focus="both" class="spk-focus-btn px-3 py-1.5 rounded-lg bg-[#F3EFE6] hover:bg-[#EAE2D0] text-xs font-extrabold text-[#2B3318]">Hiện lại cả 2 thẻ</button>
        </div>
      ` : `
        <div class="p-4 space-y-2.5">
          <div class="font-black text-sm text-[#2B3318] tracking-tight">${escapeHtml(sc.cueCard.title)}</div>
          <ol class="space-y-1.5 text-[13px]">
            ${sc.cueCard.cues.map((cue, idx) => {
              const parts = cue.split("(");
              const mainCue = parts[0].trim();
              const hint = parts[1] ? `(${parts[1]}` : "";
              return `
                <li class="flex items-start gap-2">
                  <span class="w-5 h-5 rounded-md bg-[#FAF4E4] text-[#B45A08] font-mono text-[11px] font-black inline-flex items-center justify-center shrink-0 mt-0.5">${idx + 1}</span>
                  <div class="min-w-0 leading-snug">
                    <span class="font-extrabold text-[#2B3318]">${escapeHtml(mainCue)}</span>
                    ${hint ? `<span class="text-ink-500 font-medium ml-1">${escapeHtml(hint)}</span>` : ""}
                  </div>
                </li>
              `;
            }).join("")}
          </ol>
        </div>
      `}
    </div>
  `;

  return `
    <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
      ${aIsAnswerer
        ? infoCardHtml("Student A", "bg-[#E6F1FC]", "text-[#19538F]", "border-[#C5DDF4]", hideA)
        : cueCardHtml("Student A", "bg-[#E6F1FC]", "text-[#19538F]", "border-[#C5DDF4]", hideA)}
      ${aIsAnswerer
        ? cueCardHtml("Student B", "bg-[#FCE8EB]", "text-[#B42341]", "border-[#F3C8CF]", hideB)
        : infoCardHtml("Student B", "bg-[#FCE8EB]", "text-[#B42341]", "border-[#F3C8CF]", hideB)}
    </div>
  `;
}

function renderRolePlayTab(activeSet) {
  const scenarios = activeSet.scenarios || [];
  const sc = scenarios[spkState.scenarioIdx] || scenarios[0];
  if (!sc) return "";
  const isBlankMode = spkState.dialogueMode === "blank";
  const timerRem = spkState.timerEndsAt ? Math.max(0, spkState.timerEndsAt - Date.now()) : 0;

  return `
    <div class="space-y-4">
      <!-- Scenario Switcher + Role Focus + 2-Minute Prep Timer -->
      <div class="rounded-2xl bg-white border border-[#E5DEC9] px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-xs">
        <div class="inline-flex flex-wrap gap-1.5">
          ${scenarios.map((s, idx) => `
            <button type="button" data-spk-sc="${idx}" class="spk-sc-btn px-3.5 py-1.5 rounded-xl text-xs font-extrabold transition ${
              idx === spkState.scenarioIdx
                ? "bg-[#435622] text-[#FFFAF0] shadow-xs"
                : "bg-[#FAF4E4] hover:bg-[#F1E6CC] text-[#2B3318]"
            }">
              ${escapeHtml(s.title)}
            </button>
          `).join("")}
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <!-- Role Hide Toggle for Pair/Solo Practice -->
          <div class="inline-flex rounded-xl bg-[#F5EFE0] p-0.5 border border-[#E5DEC9] text-[11px] font-extrabold">
            ${[
              ["both", "Cả 2 thẻ"],
              ["hideA", "Che thẻ A"],
              ["hideB", "Che thẻ B"]
            ].map(([val, lbl]) => `
              <button type="button" data-spk-focus="${val}" class="spk-focus-btn px-2.5 py-1 rounded-lg transition ${
                spkState.roleFocus === val ? "bg-white text-[#2B3318] shadow-xs" : "text-ink-500 hover:text-ink-900"
              }">${lbl}</button>
            `).join("")}
          </div>

          <!-- 2-min Prep Timer -->
          ${spkState.timerEndsAt ? `
            <button id="spkStopTimerBtn" type="button" class="px-3 py-1.5 rounded-xl bg-ink-900 text-[#F4C055] font-mono text-xs font-extrabold inline-flex items-center gap-1.5">
              <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-timer"/></svg>
              <span id="spkTimerDisplay">${formatCountdown(timerRem)}</span>
              <span class="text-[10px] text-white/70 ml-0.5">✕</span>
            </button>
          ` : `
            <button id="spkStartPrepBtn" type="button" class="px-3 py-1.5 rounded-xl bg-[#FAF4E4] hover:bg-[#F4C055] text-[#2B3318] border border-[#E5DEC9] text-xs font-extrabold inline-flex items-center gap-1.5 transition">
              <svg class="w-3.5 h-3.5 text-[#B45A08]" aria-hidden="true"><use href="#i-timer"/></svg>
              <span>Bấm giờ 2p chuẩn bị</span>
            </button>
          `}
        </div>
      </div>

      <!-- SIDE-BY-SIDE ROLE CARDS (Student A & Student B) -->
      ${renderRoleCards(sc)}

      <!-- SPEECH-BUBBLE CONVERSATION BOARD (Blank-Info Practice OR Complete Model Dialogue) -->
      <section class="rounded-[24px] bg-[#FFFEFB] border border-[#E5DEC9] shadow-xs overflow-hidden">
        <!-- Conversation Header & Mode Switcher -->
        <div class="px-4 sm:px-6 py-3.5 bg-[#FAF4E4]/70 border-b border-[#E7DEC9] flex flex-wrap items-center justify-between gap-3">
          <div class="inline-flex rounded-xl bg-white p-1 border border-[#E5DEC9] shadow-xs">
            <button type="button" data-spk-dmode="blank" class="spk-dmode-btn px-3.5 py-1.5 rounded-lg text-xs font-extrabold transition ${
              isBlankMode ? "bg-[#435622] text-[#FFFAF0]" : "text-ink-600 hover:text-ink-900"
            }">Hội thoại điền khuyết (Luyện tập)</button>
            <button type="button" data-spk-dmode="model" class="spk-dmode-btn px-3.5 py-1.5 rounded-lg text-xs font-extrabold transition ${
              !isBlankMode ? "bg-[#435622] text-[#FFFAF0]" : "text-ink-600 hover:text-ink-900"
            }">Hội thoại mẫu hoàn chỉnh</button>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            ${isBlankMode ? `
              <button id="spkRevealAllBlanksBtn" type="button" class="px-3 py-1.5 rounded-xl bg-white hover:bg-[#ECF8F2] border border-[#E5DEC9] text-xs font-extrabold text-[#266039] transition">
                Hiện hết chỗ trống
              </button>
              <button id="spkResetBlanksBtn" type="button" class="px-3 py-1.5 rounded-xl bg-white hover:bg-rose-50 border border-[#E5DEC9] text-xs font-bold text-ink-600 transition">
                Ẩn lại
              </button>
            ` : ""}
            <button id="spkToggleViBtn" type="button" class="px-3 py-1.5 rounded-xl border text-xs font-extrabold inline-flex items-center gap-1.5 transition ${
              spkState.showVi ? "bg-white text-[#2B3318] border-[#E5DEC9]" : "bg-[#2B3318] text-[#FFFAF0] border-[#2B3318]"
            }">
              <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-${spkState.showVi ? "eye" : "eye-off"}"/></svg>
              <span>${spkState.showVi ? "Ẩn dịch VI" : "Hiện dịch VI"}</span>
            </button>
            <button id="spkPlayAllBtn" type="button" class="${spkState.playingAll ? "bg-rose-600 text-white" : "nyan-amber-btn"} px-3.5 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5">
              <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-${spkState.playingAll ? "x" : "volume-2"}"/></svg>
              <span>${spkState.playingAll ? "Dừng đọc" : "Nghe cả hội thoại"}</span>
            </button>
          </div>
        </div>

        <!-- Tip Banner for Blank Mode -->
        ${isBlankMode ? `
          <div class="px-5 py-2.5 bg-[#FEF9E7] border-b border-[#EFE2B8] text-xs font-semibold text-[#6E4D12] flex flex-wrap items-center justify-between gap-2">
            <span>Nhìn <strong>Thẻ Thông Tin</strong> &amp; <strong>Thẻ Gợi Ý</strong> phía trên, tự nói câu hoàn chỉnh rồi bấm vào ô <code class="notion-inline-code">[ _____ ]</code> để kiểm tra đáp án!</span>
            <button type="button" data-spk-mtab="wh_guide" class="spk-mtab-btn text-[#C25E28] font-extrabold underline shrink-0">Quên công thức hỏi Wh-Q? Xem nhanh →</button>
          </div>
        ` : ""}

        <!-- Speech-Bubble Conversation Canvas (Left Student A Blue / Right Student B Rose) -->
        <div class="p-4 sm:p-6 space-y-3.5 bg-[#FFFCF5]">
          ${sc.dialogue.map((turn, idx) => {
            const isA = turn.speaker === "A";
            const isPlaying = spkState.playingAll && spkState.playingTurnIdx === idx;
            const prevPhase = idx > 0 ? sc.dialogue[idx - 1].phase : null;
            const showPhaseDivider = turn.phase !== prevPhase;
            const phaseLabels = { open: "Mở đầu (Open)", qa: "Hỏi & Đáp 5 thông tin (Ask & Answer)", close: "Kết thúc (Close)" };
            const bodyHtml = isBlankMode
              ? renderBlankSentence(sc.id, idx, turn)
              : renderModelSentence(turn.en, turn.highlight, turn.speaker);

            return `
              ${showPhaseDivider ? `
                <div class="flex items-center gap-3 pt-1">
                  <span class="h-px flex-1 bg-[#E7DEC9]"></span>
                  <span class="text-[10.5px] font-extrabold uppercase tracking-wider text-ink-500 px-2.5 py-0.5 rounded-full bg-[#F5EFE0]">${phaseLabels[turn.phase] || ""}</span>
                  <span class="h-px flex-1 bg-[#E7DEC9]"></span>
                </div>
              ` : ""}

              <div class="flex items-start gap-2.5 sm:gap-3 ${isA ? "justify-start" : "justify-end"}">
                ${isA ? renderAvatarSvg("A") : ""}

                <div class="max-w-[82%] sm:max-w-[74%] ${isA ? "spk-bubble-a" : "spk-bubble-b"} px-4 py-3 shadow-xs transition ${
                  isPlaying ? "ring-2 ring-[#F28C28] shadow-md" : ""
                }">
                  <div class="flex items-start justify-between gap-2.5">
                    <div class="text-[14.5px] sm:text-[15px] leading-relaxed font-medium">${bodyHtml}</div>
                    <button type="button" data-spk-say="${escapeHtml(turn.en)}"
                      class="spk-say-btn w-7 h-7 rounded-full bg-white/85 hover:bg-white text-[#C25E28] inline-flex items-center justify-center shrink-0 mt-0.5 shadow-xs transition"
                      title="Nghe phát âm câu này">
                      <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-volume-2"/></svg>
                    </button>
                  </div>
                  ${spkState.showVi && turn.vi ? `
                    <div class="mt-1.5 pt-1.5 border-t ${isA ? "border-[#CBE0F5]/70 text-[#49627B]" : "border-[#F5CDD2]/70 text-[#7A4B53]"} text-xs leading-snug">
                      ${escapeHtml(turn.vi)}
                    </div>
                  ` : ""}
                </div>

                ${!isA ? renderAvatarSvg("B") : ""}
              </div>
            `;
          }).join("")}
        </div>
      </section>
    </div>
  `;
}

function renderDiscussionTab(activeSet, whGuide) {
  const qs = activeSet.discussion || [];
  const timerRem = spkState.timerEndsAt ? Math.max(0, spkState.timerEndsAt - Date.now()) : 0;

  return `
    <div class="space-y-5">
      <!-- A-R-E Strategy Banner + 2-Min Speaking Timer -->
      <div class="notion-sheet p-5 sm:p-6 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div class="text-[11px] font-extrabold uppercase tracking-widest text-[#656F64]">Part 2 · Discussion (2 phút / sinh viên)</div>
            <h2 class="text-lg sm:text-xl font-black text-[#2B3318] mt-0.5">${escapeHtml(whGuide.areStrategy.title)}</h2>
          </div>
          ${spkState.timerEndsAt ? `
            <button id="spkStopTimerBtn" type="button" class="px-3.5 py-2 rounded-xl bg-ink-900 text-[#F4C055] font-mono text-xs font-extrabold inline-flex items-center gap-1.5">
              <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-timer"/></svg>
              <span id="spkTimerDisplay">${formatCountdown(timerRem)}</span>
              <span class="text-[10px] text-white/70 ml-1">Dừng</span>
            </button>
          ` : `
            <button id="spkStartSpeakTimerBtn" type="button" class="nyan-amber-btn px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5">
              <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-timer"/></svg>
              <span>Bấm giờ nói 2 phút</span>
            </button>
          `}
        </div>

        <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
          ${whGuide.areStrategy.steps.map(st => `
            <div class="notion-quote space-y-1">
              <div class="flex items-center gap-2">
                <span class="w-6 h-6 rounded-md bg-[#2F3E28] text-[#F4C055] font-mono text-xs font-black inline-flex items-center justify-center">${escapeHtml(st.code)}</span>
                <span class="text-xs font-extrabold text-[#2B3318]">${escapeHtml(st.name)}</span>
              </div>
              <p class="text-xs text-[#4C5548] leading-relaxed">${escapeHtml(st.tip)}</p>
            </div>
          `).join("")}
        </div>
      </div>

      <!-- Discussion Question Cards -->
      <div class="space-y-3.5">
        ${qs.map((item, idx) => {
          const key = `${activeSet.id}_${idx}`;
          const open = !!spkState.revealedAre[key];
          const fullModel = `${item.are.a} ${item.are.r} ${item.are.e}`;
          return `
            <article class="notion-sheet p-5 space-y-3">
              <div class="flex flex-wrap items-start justify-between gap-3">
                <div class="space-y-1.5 min-w-0 flex-1">
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="px-2.5 py-0.5 rounded-md bg-[#435622] text-[#FFFAF0] text-[11px] font-extrabold">Câu ${idx + 1}</span>
                    <span class="px-2.5 py-0.5 rounded-md bg-[#F3EFE6] text-[#555F53] text-[11px] font-bold">${escapeHtml(item.type)}</span>
                  </div>
                  <h3 class="text-base sm:text-lg font-extrabold text-[#2B3318] leading-snug">${escapeHtml(item.q)}</h3>
                </div>
                <button type="button" data-spk-say="${escapeHtml(item.q)}" class="spk-say-btn w-9 h-9 rounded-xl bg-[#F3EFE6] hover:bg-[#EAE1CE] text-[#C25E28] inline-flex items-center justify-center shrink-0 transition" title="Nghe giám khảo đọc câu hỏi">
                  <svg class="w-4 h-4" aria-hidden="true"><use href="#i-volume-2"/></svg>
                </button>
              </div>

              <div class="text-xs sm:text-[13px] text-[#555F53] bg-[#F7F4EC] rounded-lg px-3.5 py-2">
                <strong class="text-[#2F3E28]">Gợi ý mở câu:</strong> <span class="italic">${escapeHtml(item.starter)}</span>
              </div>

              <div class="flex flex-wrap items-center gap-2">
                <button type="button" data-spk-are="${key}" class="spk-are-btn px-3.5 py-1.5 rounded-xl text-xs font-extrabold transition ${
                  open ? "bg-[#2F3E28] text-[#FFFAF0]" : "bg-[#FAF4E4] hover:bg-[#F4C055] text-[#2B3318] border border-[#E5DEC9]"
                }">
                  ${open ? "Ẩn bài mẫu A–R–E" : "Xem bài mẫu chuẩn A–R–E ▾"}
                </button>
                ${open ? `
                  <button type="button" data-spk-say="${escapeHtml(fullModel)}" class="spk-say-btn px-3 py-1.5 rounded-xl bg-[#F3EFE6] hover:bg-[#EAE1CE] text-[#C25E28] text-xs font-extrabold inline-flex items-center gap-1.5 transition">
                    <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-volume-2"/></svg>
                    <span>Nghe cả câu trả lời mẫu</span>
                  </button>
                ` : ""}
              </div>

              ${open ? `
                <div class="pt-2 space-y-2 border-t border-[#2F3E28]/10 text-[13.5px] leading-relaxed animate-fade-slide">
                  <div class="flex items-start gap-2.5">
                    <span class="px-2 py-0.5 rounded bg-[#E3F2E7] text-[#266039] font-mono text-[11px] font-black shrink-0 mt-0.5">A</span>
                    <p class="text-[#2B3318]"><strong>Answer:</strong> ${escapeHtml(item.are.a)}</p>
                  </div>
                  <div class="flex items-start gap-2.5">
                    <span class="px-2 py-0.5 rounded bg-[#E3EFFA] text-[#1E4E79] font-mono text-[11px] font-black shrink-0 mt-0.5">R</span>
                    <p class="text-[#2B3318]"><strong>Reason:</strong> ${escapeHtml(item.are.r)}</p>
                  </div>
                  <div class="flex items-start gap-2.5">
                    <span class="px-2 py-0.5 rounded bg-[#FEF0C7] text-[#8A500B] font-mono text-[11px] font-black shrink-0 mt-0.5">E</span>
                    <p class="text-[#2B3318]"><strong>Example:</strong> ${escapeHtml(item.are.e)}</p>
                  </div>
                </div>
              ` : ""}
            </article>
          `;
        }).join("")}
      </div>
    </div>
  `;
}

function renderWhGuideTab(whGuide) {
  return `
    <article class="notion-sheet px-5 sm:px-8 py-6 sm:py-7 space-y-0">
      <!-- 01. Core Wh-Question & Yes/No Formulas -->
      <section class="notion-section space-y-4">
        <div class="space-y-1">
          <div class="text-[11px] font-extrabold uppercase tracking-widest text-[#656F64]">01 · Công thức khung cốt lõi</div>
          <h2 class="text-[21px] sm:text-[23px] font-black text-[#2B3318] tracking-tight">${escapeHtml(whGuide.title)}</h2>
          <p class="text-[14px] text-[#555F53] leading-relaxed">${escapeHtml(whGuide.subtitle)}</p>
        </div>

        <div class="notion-code-block divide-y divide-[#2F3E28]/10">
          ${whGuide.coreFormulas.map(f => `
            <div class="py-3 first:pt-0.5 last:pb-0.5 space-y-1.5">
              <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span class="notion-inline-code shrink-0">${escapeHtml(f.kind)}</span>
                <span class="text-[12px] font-bold text-[#555F53]">${escapeHtml(f.label)}</span>
              </div>
              <div class="notion-code-formula">
                <span class="text-[#19538F]">Hỏi:</span> ${escapeHtml(f.formula)}<br/>
                <span class="text-[#266039]">Đáp:</span> ${escapeHtml(f.answer)}
              </div>
              <div class="text-[13px] text-[#4C5548] italic flex flex-wrap items-center gap-x-4 gap-y-1">
                <span>Q: ${escapeHtml(f.exQ)}</span>
                <span>→ A: ${escapeHtml(f.exA)}</span>
              </div>
            </div>
          `).join("")}
        </div>
      </section>

      <!-- 02. 12-Row Wh-Question & Wh-Answer Matrix -->
      <section class="notion-section space-y-4">
        <div class="space-y-1">
          <div class="text-[11px] font-extrabold uppercase tracking-widest text-[#656F64]">02 · Bảng tra nhanh 12 dạng Wh-Question &amp; Wh-Answer</div>
          <h2 class="text-[20px] font-black text-[#2B3318] tracking-tight">Nhìn từ gợi ý trên thẻ → Đọc ngay câu hỏi &amp; câu trả lời chuẩn</h2>
        </div>

        <div class="overflow-x-auto">
          <table class="notion-table">
            <thead>
              <tr>
                <th class="w-[14%]">Từ để hỏi</th>
                <th class="w-[18%]">Từ gợi ý trên thẻ</th>
                <th class="w-[24%]">Công thức Câu hỏi</th>
                <th class="w-[22%]">Công thức Trả lời</th>
                <th class="w-[22%]">Ví dụ thực chiến</th>
              </tr>
            </thead>
            <tbody>
              ${whGuide.matrix.map(row => `
                <tr>
                  <td class="bg-[#FAF8F2]/70">
                    <div class="font-mono font-extrabold text-[#C25E28] text-[13px]">${escapeHtml(row.wh)}</div>
                    <div class="text-[11.5px] text-[#5C665A] mt-0.5">${escapeHtml(row.vi)}</div>
                  </td>
                  <td><span class="text-[12px] font-bold text-[#2F3E28]">${escapeHtml(row.cue)}</span></td>
                  <td class="font-mono text-[12px] text-[#19538F] font-semibold">${escapeHtml(row.qFormula)}</td>
                  <td class="font-mono text-[12px] text-[#266039] font-semibold">${escapeHtml(row.aFormula)}</td>
                  <td class="text-[12.5px] leading-snug space-y-1">
                    <div class="flex items-start justify-between gap-1.5">
                      <span><strong class="text-[#19538F]">Q:</strong> ${escapeHtml(row.exQ)}</span>
                      <button type="button" data-spk-say="${escapeHtml(row.exQ + " " + row.exA)}" class="spk-say-btn w-6 h-6 rounded bg-[#F3EFE6] hover:bg-[#E7DEC9] text-[#C25E28] inline-flex items-center justify-center shrink-0" title="Nghe ví dụ">
                        <svg class="w-3 h-3" aria-hidden="true"><use href="#i-volume-2"/></svg>
                      </button>
                    </div>
                    <div class="text-[#4C5548]"><strong class="text-[#266039]">A:</strong> ${escapeHtml(row.exA)}</div>
                  </td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      </section>

      <!-- 03. Useful Conversation Expressions + Numbers / Prices / Times -->
      <section class="notion-section space-y-4">
        <div class="space-y-1">
          <div class="text-[11px] font-extrabold uppercase tracking-widest text-[#656F64]">03 · Mẫu câu giao tiếp tự nhiên &amp; Cách đọc Số / Giờ / Giá tiền</div>
          <h2 class="text-[20px] font-black text-[#2B3318] tracking-tight">Bí quyết ăn trọn điểm Interactive Communication</h2>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          ${whGuide.expressions.map(grp => `
            <blockquote class="notion-quote space-y-1.5">
              <div class="text-xs font-extrabold text-[#2F3E28]">${escapeHtml(grp.stage)}</div>
              <ul class="space-y-1 text-[13px] text-[#353D33]">
                ${grp.items.map(line => `<li>– ${escapeHtml(line)}</li>`).join("")}
              </ul>
            </blockquote>
          `).join("")}
        </div>

        <details class="notion-toggle" open>
          <summary>
            <span class="notion-chev" aria-hidden="true">▸</span>
            <span>Cách đọc chuẩn Giá tiền ($ / VND), Phần trăm &amp; Giờ giấc khi thi Speaking</span>
          </summary>
          <div class="pb-3 pt-2 overflow-x-auto">
            <table class="notion-table">
              <thead>
                <tr>
                  <th class="w-[30%]">Viết trên thẻ</th>
                  <th class="w-[55%]">Cách đọc tiếng Anh chuẩn</th>
                  <th class="w-[15%]">Nghe</th>
                </tr>
              </thead>
              <tbody>
                ${whGuide.numbersGuide.map(n => `
                  <tr>
                    <td class="font-mono font-bold text-[#C25E28]">${escapeHtml(n.written)}</td>
                    <td class="text-[#2B3318] font-medium">${escapeHtml(n.spoken)}</td>
                    <td>
                      <button type="button" data-spk-say="${escapeHtml(n.spoken)}" class="spk-say-btn px-2.5 py-1 rounded-lg bg-[#F3EFE6] hover:bg-[#EAE1CE] text-[#C25E28] text-xs font-bold inline-flex items-center gap-1">
                        <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-volume-2"/></svg> Nghe
                      </button>
                    </td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>
        </details>
      </section>
    </article>
  `;
}

export function renderSpeaking() {
  const el = document.getElementById("view-speaking");
  if (!el) return;

  const data = db.SPEAKING_DATA;
  if (!data || !Array.isArray(data.sets) || !data.sets.length) {
    el.innerHTML = `<div class="paper-card p-8 text-center text-ink-500 font-bold">Đang tải dữ liệu Phòng Speaking...</div>`;
    return;
  }

  const activeSet = data.sets.find(s => s.id === spkState.setId) || data.sets[0];
  spkState.setId = activeSet.id;
  if (spkState.scenarioIdx >= (activeSet.scenarios || []).length) spkState.scenarioIdx = 0;

  appHooks.setBreadcrumb?.(`Phòng Speaking. / ${activeSet.unitLabel}`);

  el.innerHTML = `
    <div class="space-y-4">
      <!-- TOP COMPACT CONTROL BAR: 3 Mode Tabs + Unit/Set Selector -->
      <div class="rounded-2xl bg-white border border-[#E5DEC9] p-3.5 sm:p-4 shadow-xs space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div class="text-[11px] font-extrabold uppercase tracking-wider text-[#6D3EC4]">Phòng Luyện Speaking PEN301 · Unit 1–8 &amp; Guidelines</div>
            <h1 class="text-lg sm:text-xl font-black text-[#2B3318] tracking-tight">${escapeHtml(activeSet.unitLabel)} — ${escapeHtml(activeSet.topic)}</h1>
          </div>

          <div class="inline-flex flex-wrap rounded-xl bg-[#F5EFE0] p-1 border border-[#E5DEC9] gap-1">
            ${[
              ["roleplay", "1. Role-Play (Hội thoại)"],
              ["discussion", "2. Part 2 (A–R–E)"],
              ["wh_guide", "3. Công thức Wh-Q / Wh-A"]
            ].map(([val, lbl]) => `
              <button type="button" data-spk-mtab="${val}" class="spk-mtab-btn px-3 py-1.5 rounded-lg text-xs font-extrabold transition whitespace-nowrap ${
                spkState.mainTab === val ? "bg-[#435622] text-[#FFFAF0] shadow-xs" : "text-[#2B3318] hover:bg-white/75"
              }">${lbl}</button>
            `).join("")}
          </div>
        </div>

        <!-- Set Selector Strip (Wraps cleanly on Desktop so zero right-edge clipping!) -->
        <div class="flex items-center gap-1.5 overflow-x-auto md:overflow-visible md:flex-wrap custom-scroll pb-0.5">
          ${data.sets.map(s => {
            const act = s.id === activeSet.id;
            return `
              <button type="button" data-spk-set="${s.id}" class="spk-set-btn shrink-0 px-3 py-1.5 rounded-full text-xs font-extrabold border transition ${
                act
                  ? "bg-[#F4C055] text-[#2B3318] border-[#DFA834] shadow-xs"
                  : "bg-[#FFFDF9] hover:bg-[#FAF4E4] text-ink-700 border-[#E5DEC9]"
              }">
                ${escapeHtml(s.unitLabel)}
              </button>
            `;
          }).join("")}
        </div>
      </div>

      <!-- ACTIVE TAB CONTENT -->
      ${spkState.mainTab === "roleplay"
        ? renderRolePlayTab(activeSet)
        : spkState.mainTab === "discussion"
          ? renderDiscussionTab(activeSet, data.whGuide)
          : renderWhGuideTab(data.whGuide)}
    </div>
  `;

  // Bind Set Selector & Main Tabs
  el.querySelectorAll(".spk-set-btn").forEach(btn => btn.addEventListener("click", () => {
    stopAutoPlay();
    playKeyClick();
    spkState.setId = btn.dataset.spkSet;
    spkState.scenarioIdx = 0;
    if (spkState.mainTab === "wh_guide") spkState.mainTab = "roleplay";
    renderSpeaking();
  }));
  el.querySelectorAll(".spk-mtab-btn").forEach(btn => btn.addEventListener("click", () => {
    stopAutoPlay();
    playKeyClick();
    spkState.mainTab = btn.dataset.spkMtab;
    renderSpeaking();
  }));

  // Scenario Switcher, Role Focus & Dialogue Mode
  el.querySelectorAll(".spk-sc-btn").forEach(btn => btn.addEventListener("click", () => {
    stopAutoPlay();
    playKeyClick();
    spkState.scenarioIdx = Number(btn.dataset.spkSc || 0);
    renderSpeaking();
  }));
  el.querySelectorAll(".spk-focus-btn").forEach(btn => btn.addEventListener("click", () => {
    playKeyClick();
    spkState.roleFocus = btn.dataset.spkFocus;
    renderSpeaking();
  }));
  el.querySelectorAll(".spk-dmode-btn").forEach(btn => btn.addEventListener("click", () => {
    stopAutoPlay();
    playKeyClick();
    spkState.dialogueMode = btn.dataset.spkDmode;
    renderSpeaking();
  }));

  // Interactive Blank Reveal & Reset
  el.querySelectorAll(".spk-blank-btn").forEach(btn => btn.addEventListener("click", () => {
    const k = btn.dataset.spkBlank;
    spkState.revealedBlanks[k] = !spkState.revealedBlanks[k];
    if (spkState.revealedBlanks[k]) playCorrectSound();
    else playKeyClick();
    renderSpeaking();
  }));
  document.getElementById("spkRevealAllBlanksBtn")?.addEventListener("click", () => {
    const sc = activeSet.scenarios[spkState.scenarioIdx];
    if (!sc) return;
    sc.dialogue.forEach((t, ti) => {
      (t.blanks || []).forEach((_, bi) => { spkState.revealedBlanks[`${sc.id}_${ti}_${bi}`] = true; });
    });
    playCorrectSound();
    renderSpeaking();
  });
  document.getElementById("spkResetBlanksBtn")?.addEventListener("click", () => {
    const sc = activeSet.scenarios[spkState.scenarioIdx];
    if (!sc) return;
    sc.dialogue.forEach((t, ti) => {
      (t.blanks || []).forEach((_, bi) => { delete spkState.revealedBlanks[`${sc.id}_${ti}_${bi}`]; });
    });
    playKeyClick();
    renderSpeaking();
  });

  // Vietnamese Translation Toggle
  document.getElementById("spkToggleViBtn")?.addEventListener("click", () => {
    playKeyClick();
    spkState.showVi = !spkState.showVi;
    renderSpeaking();
  });

  // Per-line Audio Buttons
  el.querySelectorAll(".spk-say-btn").forEach(btn => btn.addEventListener("click", () => {
    stopAutoPlay();
    speakEnglish(btn.dataset.spkSay || "", appState.accent, 0.92);
  }));

  // Auto-play Full Conversation Sequentially
  document.getElementById("spkPlayAllBtn")?.addEventListener("click", () => {
    if (spkState.playingAll) {
      stopAutoPlay();
      renderSpeaking();
      return;
    }
    const sc = activeSet.scenarios[spkState.scenarioIdx];
    if (!sc || !sc.dialogue?.length) return;
    const myToken = ++spkState.playToken;
    spkState.playingAll = true;
    const playTurn = (idx) => {
      if (myToken !== spkState.playToken) return;
      if (idx >= sc.dialogue.length) {
        spkState.playingAll = false;
        spkState.playingTurnIdx = -1;
        renderSpeaking();
        return;
      }
      spkState.playingTurnIdx = idx;
      renderSpeaking();
      const line = sc.dialogue[idx].en;
      speakEnglish(line, appState.accent, 0.92);
      // Estimate playback duration cleanly (~75ms per char + 950ms natural pause)
      const waitMs = Math.max(1900, Math.min(6200, line.length * 72 + 950));
      setTimeout(() => playTurn(idx + 1), waitMs);
    };
    playTurn(0);
  });

  // Timers
  document.getElementById("spkStartPrepBtn")?.addEventListener("click", () => {
    playKeyClick();
    startPrepTimer(120, "2 phút chuẩn bị Role-Play");
  });
  document.getElementById("spkStartSpeakTimerBtn")?.addEventListener("click", () => {
    playKeyClick();
    startPrepTimer(120, "2 phút trả lời Part 2");
  });
  document.getElementById("spkStopTimerBtn")?.addEventListener("click", () => {
    playKeyClick();
    stopPrepTimer();
    renderSpeaking();
  });

  // Part 2 A-R-E Reveal
  el.querySelectorAll(".spk-are-btn").forEach(btn => btn.addEventListener("click", () => {
    const k = btn.dataset.spkAre;
    spkState.revealedAre[k] = !spkState.revealedAre[k];
    playKeyClick();
    renderSpeaking();
  }));
}
