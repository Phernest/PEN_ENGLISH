import { db } from "../core/data-loader.js";
import { appState, appHooks } from "../core/store.js";
import { playKeyClick, playCorrectSound, speakEnglish } from "../core/audio.js";
import { escapeHtml, formatCountdown, showToast } from "../core/dom.js";

// ============================================================================
// PEN_ENGLISH — PHÒNG SPEAKING (Chuẩn 100% file PDF speaking_test Unit 1–8)
// 1. Thẻ Role-Play chuẩn bảng 2×2 PDF (màu thẻ thật + cue words nguyên bản)
// 2. Hội thoại theo Khung mẫu PDF đơn giản dễ nhớ + Luyện điền khuyết + Hội thoại mẫu
// 3. Part 2 Discussion chuẩn bố cục PDF (Danh sách/Bảng + Khung How to answer + Model Q1)
// 4. Bảng công thức Wh-Question / Wh-Answer & Cách đọc số/giờ/giá
// ============================================================================

const spkState = {
  setId: "set_u1",
  mainTab: "roleplay", // "roleplay" | "discussion" | "wh_guide"
  scenarioIdx: 0,      // 0 (Scenario 1) | 1 (Scenario 2)
  dialogueMode: "frame", // "frame" (Khung mẫu PDF) | "blank" (Luyện điền khuyết) | "model" (Hội thoại mẫu)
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

// ============================================================================
// PART 1A: OFFICIAL PDF 2×2 ROLE-PLAY EXAM SHEET (Exact match to speaking_test PDFs)
// ============================================================================
function renderOfficialPdfCardTable(activeSet) {
  const scenarios = activeSet.scenarios || [];
  const hideA = spkState.roleFocus === "hideA";
  const hideB = spkState.roleFocus === "hideB";
  const timerRem = spkState.timerEndsAt ? Math.max(0, spkState.timerEndsAt - Date.now()) : 0;

  return `
    <section class="spk-pdf-sheet p-4 sm:p-6 space-y-4">
      <!-- Official PDF Sheet Title + Compact Practice Controls -->
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 class="spk-pdf-card-title text-lg sm:text-[21px] font-black text-[#1A1F16] leading-tight">
            ${escapeHtml(activeSet.title || `${activeSet.unitLabel}: ${activeSet.topic}`)}
          </h2>
          <p class="text-[13px] sm:text-[14px] font-bold text-[#2B3318] mt-0.5">
            Part 1. Role play. (2 mins. to prepare; 3–4 mins. to speak)
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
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

      <!-- Authentic 2-Row × 2-Column PDF Role-Play Card Table -->
      <div class="spk-pdf-table">
        ${scenarios.map((sc, idx) => {
          const leftRole = sc.answerer === "A" ? "Student A" : "Student B";
          const rightRole = sc.asker === "B" ? "Student B" : "Student A";
          const leftHidden = (sc.answerer === "A" && hideA) || (sc.answerer === "B" && hideB);
          const rightHidden = (sc.asker === "A" && hideA) || (sc.asker === "B" && hideB);
          const isDark = sc.cardText === "#FFFFFF";
          const isSelected = idx === spkState.scenarioIdx;

          return `
            <div class="${idx > 0 ? "border-t-[1.5px] border-[#262C22]" : ""}">
              <!-- Row Header: Student A | Student B (then Student B | Student A in Row 2) -->
              <div class="grid grid-cols-1 md:grid-cols-2 border-b-[1.5px] border-[#262C22] bg-white">
                <button type="button" data-spk-sc="${idx}"
                  class="spk-sc-btn px-4 py-2 text-center font-bold text-[14px] text-[#1A1F16] md:border-r-[1.5px] border-[#262C22] flex items-center justify-center gap-2 hover:bg-[#FAF6EA] transition">
                  <span>${leftRole}</span>
                  ${isSelected ? `<span class="px-2 py-0.5 rounded-full bg-[#435622] text-[#FFFAF0] text-[10px] font-extrabold">Scenario ${idx + 1}</span>` : `<span class="px-2 py-0.5 rounded-full bg-[#F3EFE6] text-ink-500 text-[10px] font-bold">Scenario ${idx + 1}</span>`}
                </button>
                <div class="hidden md:flex px-4 py-2 text-center font-bold text-[14px] text-[#1A1F16] items-center justify-center">
                  ${rightRole}
                </div>
              </div>

              <!-- Row Body: Colored Info Card (Left) + Crisp White Cue Card (Right) -->
              <div class="grid grid-cols-1 md:grid-cols-2">
                <!-- Left Cell: Authentic Colored Information Card -->
                <div class="p-5 sm:p-6 md:border-r-[1.5px] border-[#262C22] flex flex-col justify-center min-h-[235px]"
                  style="background-color: ${escapeHtml(sc.cardBg || "#184030")}; color: ${escapeHtml(sc.cardText || "#FFFFFF")};">
                  ${leftHidden ? `
                    <div class="text-center py-6 space-y-2.5">
                      <div class="text-xs font-bold opacity-90">Đang che thẻ thông tin của ${leftRole} để tập hỏi!</div>
                      <button type="button" data-spk-focus="both" class="spk-focus-btn px-3 py-1.5 rounded-lg bg-white/90 text-[#1A1F16] text-xs font-extrabold">Hiện lại cả 2 thẻ</button>
                    </div>
                  ` : `
                    <div>
                      <div class="text-[11px] sm:text-[11.5px] font-bold uppercase tracking-[0.07em] ${isDark ? "opacity-85" : "opacity-75"} mb-1.5">
                        ${escapeHtml(sc.infoCard.kicker || "")}
                      </div>
                      <h3 class="spk-pdf-card-title text-[22px] sm:text-[26px] font-bold uppercase leading-[1.15] mb-4">
                        ${escapeHtml(sc.infoCard.title)}
                      </h3>
                      <div class="space-y-1.5 text-[13.5px] sm:text-[14.5px] leading-snug">
                        ${(sc.infoCard.fields || []).map(f => `
                          <div>
                            <span class="font-extrabold uppercase tracking-[0.01em]">${escapeHtml(f.label)}:</span>
                            <span class="${isDark ? "text-white/95" : "text-[#1A1F16]"}"> ${escapeHtml(f.value)}</span>
                          </div>
                        `).join("")}
                      </div>
                    </div>
                  `}
                </div>

                <!-- Right Cell: Clean White Cue Words Card -->
                <div class="p-5 sm:p-6 bg-white text-[#1A1F16] flex flex-col justify-start">
                  <div class="md:hidden text-xs font-black uppercase tracking-wider text-ink-500 pb-2 mb-2.5 border-b border-[#E5DEC9]">
                    ${rightRole} (Đặt 5 câu hỏi)
                  </div>
                  ${rightHidden ? `
                    <div class="text-center py-8 space-y-2.5 my-auto">
                      <div class="text-xs font-bold text-ink-500">Đang che thẻ gợi ý của ${rightRole} để tập trả lời tự nhiên!</div>
                      <button type="button" data-spk-focus="both" class="spk-focus-btn px-3 py-1.5 rounded-lg bg-[#F3EFE6] hover:bg-[#E7DEC9] text-[#1A1F16] text-xs font-extrabold">Hiện lại cả 2 thẻ</button>
                    </div>
                  ` : `
                    <ul class="list-disc pl-6 space-y-2.5 text-[15px] sm:text-[16px] font-normal text-[#1A1F16] leading-snug">
                      ${(sc.cueCard.cues || []).map(cue => `
                        <li>${escapeHtml(cue)}</li>
                      `).join("")}
                    </ul>
                  `}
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
// PART 1B: SIMPLE MEMORABLE CONVERSATION BOARD (PDF Frame / Blank / Full Model)
// ============================================================================
function renderPdfFrameView(activeSet, sc) {
  const frame = sc.frame || {};
  const qaPairs = [];
  const qaTurns = (sc.dialogue || []).filter(d => d.phase === "qa");
  for (let i = 0; i < qaTurns.length; i += 2) {
    qaPairs.push({ q: qaTurns[i], a: qaTurns[i + 1] });
  }

  return `
    <div class="p-5 sm:p-6 bg-white space-y-4">
      <div class="space-y-1">
        <p class="text-[13.5px] text-[#2B3318]">
          <strong>Conversation frame</strong> – open, ask and answer using your card, then close the conversation. Switch roles after Scenario 1.
        </p>
        ${frame.usefulReactions ? `
          <div class="text-[12.5px] text-[#4C5548] bg-[#FAF7EE] border border-[#EAE2CC] rounded-lg px-3 py-1.5">
            <strong class="text-[#2B3318]">Useful reactions:</strong> ${escapeHtml(frame.usefulReactions)}
          </div>
        ` : ""}
      </div>

      <!-- Authentic PDF Scenario Frame Block -->
      <div class="space-y-3.5 border-t border-[#EAE2CC] pt-4">
        <h3 class="spk-pdf-card-title text-[16px] sm:text-[17px] font-bold text-[#1D4E7A]">
          ${escapeHtml(sc.title)} (${escapeHtml(sc.roleSummary)})
        </h3>

        <!-- Open -->
        <div class="space-y-1">
          <div class="text-[13.5px] font-bold text-[#B3392A]">Open</div>
          <div class="space-y-1 text-[14.5px] leading-relaxed text-[#1A1F16]">
            ${(frame.open || []).map((line, i) => {
              const spokenLine = (sc.dialogue || []).filter(d => d.phase === "open")[i]?.en || line.text;
              return `
                <div class="flex items-start justify-between gap-2">
                  <div><strong class="inline-block w-6">${escapeHtml(line.speaker)}:</strong> ${escapeHtml(line.text)}</div>
                  <button type="button" data-spk-say="${escapeHtml(spokenLine)}" class="spk-say-btn w-6 h-6 rounded-full bg-[#FAF4E4] hover:bg-[#F4C055]/60 text-[#C25E28] inline-flex items-center justify-center shrink-0 mt-0.5" title="Nghe câu mẫu">
                    <svg class="w-3 h-3" aria-hidden="true"><use href="#i-volume-2"/></svg>
                  </button>
                </div>
              `;
            }).join("")}
          </div>
        </div>

        <!-- Ask and answer -->
        <div class="space-y-1.5">
          <div class="text-[13.5px] font-bold text-[#B3392A]">Ask and answer</div>
          ${Array.isArray(frame.askLines) && frame.askLines.length ? `
            <div class="space-y-1 text-[14.5px] leading-relaxed text-[#1A1F16]">
              ${frame.askLines.map((line, idx) => {
                const spokenLine = qaTurns[idx]?.en || line.text;
                return `
                  <div class="flex items-start justify-between gap-2 ${idx % 2 === 1 ? "pb-1" : ""}">
                    <div><strong class="inline-block w-6">${escapeHtml(line.speaker)}:</strong> ${escapeHtml(line.text)}</div>
                    <button type="button" data-spk-say="${escapeHtml(spokenLine)}" class="spk-say-btn w-6 h-6 rounded-full bg-[#FAF4E4] hover:bg-[#F4C055]/60 text-[#C25E28] inline-flex items-center justify-center shrink-0 mt-0.5" title="Nghe câu đầy đủ">
                      <svg class="w-3 h-3" aria-hidden="true"><use href="#i-volume-2"/></svg>
                    </button>
                  </div>
                `;
              }).join("")}
            </div>
          ` : `
            <p class="text-[14px] italic text-[#353D33]">
              ${escapeHtml(frame.askNote || `Student ${sc.asker} asks 5 questions using the cue words. Student ${sc.answerer} answers with information from the card.`)}
            </p>
            <div class="mt-2 rounded-xl bg-[#FAF8F2] border border-[#EAE2CC] p-3.5 space-y-2">
              <div class="text-[11px] font-extrabold uppercase tracking-wider text-[#656F64]">Mẫu 5 cặp Hỏi – Đáp ngắn gọn, dễ nhớ theo đúng 5 cue words:</div>
              ${qaPairs.map((pair, idx) => `
                <div class="flex items-start justify-between gap-2 text-[13.5px] sm:text-[14px] ${idx > 0 ? "pt-2 border-t border-[#EAE2CC]/70" : ""}">
                  <div class="space-y-0.5">
                    <div>
                      <span class="inline-block px-1.5 py-0.2 rounded bg-[#F1E8D2] text-[#7A4A0B] font-mono text-[11px] font-bold mr-1.5">${escapeHtml(sc.cueCard.cues[idx] || `#${idx + 1}`)}</span>
                      <strong>${escapeHtml(pair.q?.speaker || sc.asker)}:</strong> ${escapeHtml(pair.q?.en || "")}
                    </div>
                    <div class="pl-0.5 text-[#266039]">
                      <strong>${escapeHtml(pair.a?.speaker || sc.answerer)}:</strong> ${escapeHtml(pair.a?.en || "")}
                    </div>
                  </div>
                  <button type="button" data-spk-say="${escapeHtml(`${pair.q?.en || ""} ${pair.a?.en || ""}`)}" class="spk-say-btn w-7 h-7 rounded-full bg-white hover:bg-[#F4C055]/50 border border-[#E5DEC9] text-[#C25E28] inline-flex items-center justify-center shrink-0" title="Nghe cặp hỏi đáp">
                    <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-volume-2"/></svg>
                  </button>
                </div>
              `).join("")}
            </div>
          `}
        </div>

        <!-- Close -->
        <div class="space-y-1">
          <div class="text-[13.5px] font-bold text-[#B3392A]">Close</div>
          <div class="space-y-1 text-[14.5px] leading-relaxed text-[#1A1F16]">
            ${(frame.close || []).map((line, i) => {
              const spokenLine = (sc.dialogue || []).filter(d => d.phase === "close")[i]?.en || line.text;
              return `
                <div class="flex items-start justify-between gap-2">
                  <div><strong class="inline-block w-6">${escapeHtml(line.speaker)}:</strong> ${escapeHtml(line.text)}</div>
                  <button type="button" data-spk-say="${escapeHtml(spokenLine)}" class="spk-say-btn w-6 h-6 rounded-full bg-[#FAF4E4] hover:bg-[#F4C055]/60 text-[#C25E28] inline-flex items-center justify-center shrink-0 mt-0.5" title="Nghe câu mẫu">
                    <svg class="w-3 h-3" aria-hidden="true"><use href="#i-volume-2"/></svg>
                  </button>
                </div>
              `;
            }).join("")}
          </div>
        </div>
      </div>

      <!-- Quick jump CTA to interactive speech-bubble practice -->
      <div class="pt-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 border-t border-[#EAE2CC]">
        <span class="text-xs text-ink-500">Mẹo: Học thuộc 2 câu <strong>Open</strong> + 2 câu <strong>Close</strong> trước, rồi tập điền thông tin thẻ!</span>
        <div class="flex flex-wrap gap-2 w-full sm:w-auto">
          <button type="button" data-spk-dmode="blank" class="spk-dmode-btn flex-1 sm:flex-none justify-center whitespace-nowrap px-3 py-1.5 rounded-xl bg-[#FAF4E4] hover:bg-[#F4C055] text-[#2B3318] border border-[#E5DEC9] text-xs font-extrabold inline-flex items-center transition">
            Tập điền khuyết →
          </button>
          <button type="button" data-spk-dmode="model" class="spk-dmode-btn flex-1 sm:flex-none justify-center whitespace-nowrap px-3 py-1.5 rounded-xl bg-[#435622] hover:bg-[#36471B] text-[#FFFAF0] text-xs font-extrabold inline-flex items-center transition">
            Xem hội thoại mẫu →
          </button>
        </div>
      </div>
    </div>
  `;
}

function renderRolePlayTab(activeSet) {
  const scenarios = activeSet.scenarios || [];
  const sc = scenarios[spkState.scenarioIdx] || scenarios[0];
  if (!sc) return "";
  const isFrameMode = spkState.dialogueMode === "frame";
  const isBlankMode = spkState.dialogueMode === "blank";

  return `
    <div class="space-y-4">
      <!-- 1. OFFICIAL PDF 2×2 ROLE-PLAY CARD SHEET (BOTH SCENARIOS, AUTHENTIC COLORS) -->
      ${renderOfficialPdfCardTable(activeSet)}

      <!-- 2. CONVERSATION BOARD (PDF Frame / Blank-Fill Practice / Simple Model Bubbles) -->
      <section class="rounded-[20px] bg-[#FFFEFB] border border-[#DCD4BF] shadow-xs overflow-hidden">
        <!-- Scenario Switcher + 3 Mode Switcher + Audio Controls -->
        <div class="px-4 sm:px-6 py-3.5 bg-[#FAF4E4]/75 border-b border-[#E7DEC9] space-y-2.5">
          <div class="flex flex-wrap items-center justify-between gap-2.5">
            <div class="inline-flex flex-wrap gap-1.5">
              ${scenarios.map((s, idx) => `
                <button type="button" data-spk-sc="${idx}" class="spk-sc-btn px-3 py-1.5 rounded-xl text-xs font-extrabold transition ${
                  idx === spkState.scenarioIdx
                    ? "bg-[#435622] text-[#FFFAF0] shadow-xs"
                    : "bg-white hover:bg-[#F1E6CC] text-[#2B3318] border border-[#E5DEC9]"
                }">
                  ${escapeHtml(s.title)}
                </button>
              `).join("")}
            </div>

            <button id="spkPlayAllBtn" type="button" class="${spkState.playingAll ? "bg-rose-600 text-white" : "nyan-amber-btn"} px-3.5 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5">
              <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-${spkState.playingAll ? "x" : "volume-2"}"/></svg>
              <span>${spkState.playingAll ? "Dừng đọc" : "Nghe cả hội thoại"}</span>
            </button>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="inline-flex flex-wrap rounded-xl bg-white p-1 border border-[#E5DEC9] shadow-xs gap-0.5">
              <button type="button" data-spk-dmode="frame" class="spk-dmode-btn px-3 py-1.5 rounded-lg text-xs font-extrabold transition ${
                isFrameMode ? "bg-[#2B3318] text-[#FFFAF0]" : "text-ink-600 hover:text-ink-900"
              }">Khung mẫu PDF</button>
              <button type="button" data-spk-dmode="blank" class="spk-dmode-btn px-3 py-1.5 rounded-lg text-xs font-extrabold transition ${
                isBlankMode ? "bg-[#2B3318] text-[#FFFAF0]" : "text-ink-600 hover:text-ink-900"
              }">Luyện điền khuyết</button>
              <button type="button" data-spk-dmode="model" class="spk-dmode-btn px-3 py-1.5 rounded-lg text-xs font-extrabold transition ${
                !isFrameMode && !isBlankMode ? "bg-[#2B3318] text-[#FFFAF0]" : "text-ink-600 hover:text-ink-900"
              }">Hội thoại mẫu (Dễ nhớ)</button>
            </div>

            ${!isFrameMode ? `
              <div class="flex flex-wrap items-center gap-1.5">
                ${isBlankMode ? `
                  <button id="spkRevealAllBlanksBtn" type="button" class="px-2.5 py-1.5 rounded-xl bg-white hover:bg-[#ECF8F2] border border-[#E5DEC9] text-xs font-extrabold text-[#266039] transition">
                    Hiện hết
                  </button>
                  <button id="spkResetBlanksBtn" type="button" class="px-2.5 py-1.5 rounded-xl bg-white hover:bg-rose-50 border border-[#E5DEC9] text-xs font-bold text-ink-600 transition">
                    Ẩn lại
                  </button>
                ` : ""}
                <button id="spkToggleViBtn" type="button" class="px-2.5 py-1.5 rounded-xl border text-xs font-extrabold inline-flex items-center gap-1.5 transition ${
                  spkState.showVi ? "bg-white text-[#2B3318] border-[#E5DEC9]" : "bg-[#2B3318] text-[#FFFAF0] border-[#2B3318]"
                }">
                  <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-${spkState.showVi ? "eye" : "eye-off"}"/></svg>
                  <span>${spkState.showVi ? "Ẩn dịch VI" : "Hiện dịch VI"}</span>
                </button>
              </div>
            ` : ""}
          </div>
        </div>

        ${isFrameMode ? renderPdfFrameView(activeSet, sc) : `
          ${isBlankMode ? `
            <div class="px-5 py-2.5 bg-[#FEF9E7] border-b border-[#EFE2B8] text-xs font-semibold text-[#6E4D12] flex flex-wrap items-center justify-between gap-2">
              <span>Nhìn bảng thẻ phía trên, tự nói câu hoàn chỉnh rồi bấm ô <code class="notion-inline-code">[ _____ ]</code> để kiểm tra!</span>
              <button type="button" data-spk-mtab="wh_guide" class="spk-mtab-btn text-[#C25E28] font-extrabold underline shrink-0">Xem công thức Wh-Q →</button>
            </div>
          ` : ""}

          <!-- Speech-Bubble Conversation Canvas (Short, simple, easy-to-memorize) -->
          <div class="p-4 sm:p-6 space-y-3 bg-[#FFFCF5]">
            ${sc.dialogue.map((turn, idx) => {
              const isA = turn.speaker === "A";
              const isPlaying = spkState.playingAll && spkState.playingTurnIdx === idx;
              const prevPhase = idx > 0 ? sc.dialogue[idx - 1].phase : null;
              const showPhaseDivider = turn.phase !== prevPhase;
              const phaseLabels = { open: "Open (Mở đầu)", qa: "Ask and answer (5 câu hỏi theo thẻ)", close: "Close (Kết thúc)" };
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

                  <div class="max-w-[82%] sm:max-w-[74%] ${isA ? "spk-bubble-a" : "spk-bubble-b"} px-4 py-2.5 shadow-xs transition ${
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
                      <div class="mt-1 pt-1 border-t ${isA ? "border-[#CBE0F5]/70 text-[#49627B]" : "border-[#F5CDD2]/70 text-[#7A4B53]"} text-xs leading-snug">
                        ${escapeHtml(turn.vi)}
                      </div>
                    ` : ""}
                  </div>

                  ${!isA ? renderAvatarSvg("B") : ""}
                </div>
              `;
            }).join("")}
          </div>
        `}
      </section>
    </div>
  `;
}

// ============================================================================
// PART 2: AUTHENTIC PDF DISCUSSION SHEET (Matches Screenshot 3 & Units 1–8 PDFs)
// ============================================================================
function renderDiscussionTab(activeSet, whGuide) {
  const qs = activeSet.discussion || [];
  const modelQ = qs.find(q => q.isPdfModel) || qs[0];
  const timerRem = spkState.timerEndsAt ? Math.max(0, spkState.timerEndsAt - Date.now()) : 0;
  const isTableLayout = activeSet.part2Format === "table";

  const howToAnswerBoxHtml = modelQ ? `
    <div class="space-y-2.5 pt-2">
      <h3 class="spk-pdf-card-title text-[16px] sm:text-[17px] font-bold text-[#1A1F16]">
        ${isTableLayout ? "How to answer Part 2 – A – R – E strategy" : "How to answer Part 2"}
      </h3>
      <div class="spk-pdf-box p-4 sm:p-5 space-y-3 text-[14px] sm:text-[14.5px] leading-relaxed text-[#1A1F16]">
        <p>
          <strong>${isTableLayout ? "A – R – E strategy: " : ""}Answer → Reason → Explain/Example.</strong>
          Answer the question directly, give a reason, then explain more or give an example from your own life or from Vietnam.
        </p>
        <p class="italic text-[#353D33]">
          ${escapeHtml(whGuide.areStrategy.starters)}
        </p>

        <div class="pt-1 space-y-2.5">
          <div class="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
            <div class="min-w-0 flex-1">
              <strong>Model – Question 1:</strong> ${escapeHtml(modelQ.q)}
            </div>
            <button type="button" data-spk-say="${escapeHtml(`${modelQ.are.a} ${modelQ.are.r} ${modelQ.are.e}`)}"
              class="spk-say-btn self-start px-2.5 py-1 rounded-lg bg-[#FAF4E4] hover:bg-[#F4C055]/60 border border-[#E5DEC9] text-[#C25E28] text-xs font-extrabold inline-flex items-center gap-1 shrink-0 whitespace-nowrap transition">
              <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-volume-2"/></svg>
              <span>Nghe Model Q1</span>
            </button>
          </div>

          <dl class="space-y-2 text-[14px] sm:text-[14.5px]">
            <div class="grid grid-cols-1 sm:grid-cols-[96px_1fr] gap-0.5 sm:gap-3">
              <dt class="font-bold text-[#1A1F16]">Answer:</dt>
              <dd class="text-[#1A1F16]">${escapeHtml(modelQ.are.a)}</dd>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-[96px_1fr] gap-0.5 sm:gap-3">
              <dt class="font-bold text-[#1A1F16]">Reason:</dt>
              <dd class="text-[#1A1F16]">${escapeHtml(modelQ.are.r)}</dd>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-[96px_1fr] gap-0.5 sm:gap-3">
              <dt class="font-bold text-[#1A1F16]">Example:</dt>
              <dd class="text-[#1A1F16]">${escapeHtml(modelQ.are.e)}</dd>
            </div>
          </dl>
        </div>

        <p class="italic text-[#353D33] pt-1">Now try questions 2–${qs.length} in the same way.</p>
      </div>
    </div>
  ` : "";

  const questionsListHtml = isTableLayout ? `
    <div class="space-y-2.5 pt-2">
      <h3 class="spk-pdf-card-title text-[16px] sm:text-[17px] font-bold text-[#1A1F16]">Questions</h3>
      <div class="overflow-x-auto border border-[#969E92] rounded">
        <table class="w-full text-left border-collapse text-[13.5px] sm:text-[14px]">
          <thead>
            <tr class="bg-[#F5F2E8] border-b border-[#969E92] text-[#1A1F16]">
              <th class="px-3.5 py-2.5 font-bold w-[46%] border-r border-[#D8D1BE]">Question</th>
              <th class="px-3 py-2.5 font-bold w-[18%] border-r border-[#D8D1BE]">Type</th>
              <th class="px-3.5 py-2.5 font-bold w-[36%]">How to start your answer</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-[#D8D1BE] bg-white">
            ${qs.map((item, idx) => {
              const key = `${activeSet.id}_${idx}`;
              const open = !!spkState.revealedAre[key];
              const fullModel = `${item.are.a} ${item.are.r} ${item.are.e}`;
              return `
                <tr class="align-top">
                  <td class="px-3.5 py-3 border-r border-[#D8D1BE] space-y-2">
                    <div class="flex items-start justify-between gap-2">
                      <span class="text-[#1A1F16] leading-snug"><strong>${idx + 1}.</strong> ${escapeHtml(item.q)}</span>
                      <button type="button" data-spk-say="${escapeHtml(item.q)}" class="spk-say-btn w-6 h-6 rounded-full bg-[#FAF4E4] hover:bg-[#F4C055]/60 text-[#C25E28] inline-flex items-center justify-center shrink-0" title="Nghe câu hỏi">
                        <svg class="w-3 h-3" aria-hidden="true"><use href="#i-volume-2"/></svg>
                      </button>
                    </div>
                    ${idx > 0 ? `
                      <div>
                        <button type="button" data-spk-are="${key}" class="spk-are-btn text-[11.5px] font-extrabold text-[#435622] hover:text-[#C25E28] underline">
                          ${open ? "Ẩn bài mẫu A–R–E ▴" : "Xem gợi ý A–R–E ▾"}
                        </button>
                        ${open ? `
                          <div class="mt-2 p-2.5 rounded-lg bg-[#FAF8F2] border border-[#E5DEC9] space-y-1 text-[12.5px] leading-relaxed">
                            <div><strong class="text-[#266039]">Answer:</strong> ${escapeHtml(item.are.a)}</div>
                            <div><strong class="text-[#19538F]">Reason:</strong> ${escapeHtml(item.are.r)}</div>
                            <div><strong class="text-[#9A5B0A]">Example:</strong> ${escapeHtml(item.are.e)}</div>
                            <button type="button" data-spk-say="${escapeHtml(fullModel)}" class="spk-say-btn mt-1 px-2 py-0.5 rounded bg-white border border-[#E5DEC9] text-[#C25E28] text-[11px] font-bold inline-flex items-center gap-1">
                              <svg class="w-3 h-3" aria-hidden="true"><use href="#i-volume-2"/></svg> Nghe bài mẫu
                            </button>
                          </div>
                        ` : ""}
                      </div>
                    ` : ""}
                  </td>
                  <td class="px-3 py-3 border-r border-[#D8D1BE] text-[#353D33] font-medium">${escapeHtml(item.type)}</td>
                  <td class="px-3.5 py-3 text-[#2B3318] italic">${escapeHtml(item.starter)}</td>
                </tr>
              `;
            }).join("")}
          </tbody>
        </table>
      </div>
      ${activeSet.usefulKeywords ? `
        <p class="text-[13px] text-[#2B3318] bg-[#FAF7EE] border border-[#EAE2CC] rounded-lg px-3.5 py-2">
          <strong>Useful key words:</strong> ${escapeHtml(activeSet.usefulKeywords)}
        </p>
      ` : ""}
    </div>
  ` : `
    <!-- Clean Numbered PDF Discussion List (Exact match to Units 1, 2, 3, 6 PDF!) -->
    <ol class="space-y-3 pl-1 text-[15px] sm:text-[15.5px] leading-relaxed text-[#1A1F16]">
      ${qs.map((item, idx) => {
        const key = `${activeSet.id}_${idx}`;
        const open = !!spkState.revealedAre[key];
        const fullModel = `${item.are.a} ${item.are.r} ${item.are.e}`;
        return `
          <li class="space-y-1.5">
            <div class="flex items-start justify-between gap-2.5">
              <div class="flex items-start gap-2.5 min-w-0 flex-1">
                <span class="font-semibold text-[#1A1F16] shrink-0 w-5">${idx + 1}.</span>
                <div class="min-w-0 flex-1 space-y-1">
                  <span class="text-[#1A1F16]">${escapeHtml(item.q)}</span>
                  ${idx > 0 ? `
                    <div class="sm:hidden pt-0.5">
                      <button type="button" data-spk-are="${key}" class="spk-are-btn px-2 py-0.5 rounded-md bg-[#FAF4E4] hover:bg-[#F4C055]/70 text-[#435622] text-[11px] font-extrabold transition">
                        ${open ? "Ẩn mẫu A–R–E" : "Gợi ý A–R–E"}
                      </button>
                    </div>
                  ` : ""}
                </div>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                ${idx > 0 ? `
                  <button type="button" data-spk-are="${key}" class="spk-are-btn hidden sm:inline-flex px-2 py-0.5 rounded-md bg-[#FAF4E4] hover:bg-[#F4C055]/70 text-[#435622] text-[11px] font-extrabold whitespace-nowrap transition">
                    ${open ? "Ẩn mẫu" : "Gợi ý A–R–E"}
                  </button>
                ` : ""}
                <button type="button" data-spk-say="${escapeHtml(item.q)}" class="spk-say-btn w-7 h-7 rounded-full bg-[#FAF4E4] hover:bg-[#F4C055]/60 text-[#C25E28] inline-flex items-center justify-center transition" title="Nghe giám khảo đọc câu hỏi">
                  <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-volume-2"/></svg>
                </button>
              </div>
            </div>
            ${idx > 0 && open ? `
              <div class="ml-7 p-3 rounded-lg bg-[#FAF8F2] border border-[#E5DEC9] space-y-1 text-[13.5px] leading-relaxed animate-fade-slide">
                <div><strong class="text-[#266039]">Answer:</strong> ${escapeHtml(item.are.a)}</div>
                <div><strong class="text-[#19538F]">Reason:</strong> ${escapeHtml(item.are.r)}</div>
                <div><strong class="text-[#9A5B0A]">Example:</strong> ${escapeHtml(item.are.e)}</div>
                <button type="button" data-spk-say="${escapeHtml(fullModel)}" class="spk-say-btn mt-1 px-2.5 py-1 rounded-md bg-white border border-[#E5DEC9] text-[#C25E28] text-[11.5px] font-bold inline-flex items-center gap-1">
                  <svg class="w-3 h-3" aria-hidden="true"><use href="#i-volume-2"/></svg> Nghe cả câu trả lời
                </button>
              </div>
            ` : ""}
          </li>
        `;
      }).join("")}
    </ol>
  `;

  return `
    <article class="spk-pdf-sheet p-5 sm:p-7 space-y-5">
      <!-- Official PDF Part 2 Header -->
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 class="spk-pdf-card-title text-lg sm:text-[21px] font-black text-[#1A1F16] leading-tight">
            ${escapeHtml(activeSet.title || `${activeSet.unitLabel}: ${activeSet.topic}`)}
          </h2>
          <p class="text-[13.5px] sm:text-[14.5px] font-bold text-[#1A1F16] mt-0.5">
            Part 2. Discussion Questions (2 mins for each student to speak)
          </p>
          <p class="text-[13.5px] italic text-[#353D33] mt-0.5">
            Choose 1–2 questions to ask each student.
          </p>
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

      <!-- Exact PDF order: Units 1,2,3,6 have Questions FIRST then How-to-Answer Box;
           Units 4,5,7,8 have How-to-Answer Box FIRST then Questions Table! -->
      ${isTableLayout ? `${howToAnswerBoxHtml}${questionsListHtml}` : `${questionsListHtml}${howToAnswerBoxHtml}`}
    </article>
  `;
}

// ============================================================================
// PART 3: WH-QUESTION & WH-ANSWER FORMULA REFERENCE
// ============================================================================
function renderWhGuideTab(whGuide) {
  return `
    <article class="notion-sheet px-5 sm:px-8 py-6 sm:py-7 space-y-0">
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

      <section class="notion-section space-y-4">
        <div class="space-y-1">
          <div class="text-[11px] font-extrabold uppercase tracking-widest text-[#656F64]">02 · Bảng tra nhanh 12 dạng Wh-Question &amp; Wh-Answer</div>
          <h2 class="text-[20px] font-black text-[#2B3318] tracking-tight">Nhìn cue word trên thẻ → Đọc ngay câu hỏi &amp; câu trả lời chuẩn</h2>
        </div>

        <div class="overflow-x-auto">
          <table class="notion-table">
            <thead>
              <tr>
                <th class="w-[14%]">Từ gợi ý</th>
                <th class="w-[18%]">Trên thẻ thông tin</th>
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

      <section class="notion-section space-y-4">
        <div class="space-y-1">
          <div class="text-[11px] font-extrabold uppercase tracking-widest text-[#656F64]">03 · Mẫu câu giao tiếp &amp; Cách đọc Số / Giờ / Giá tiền</div>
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
            <span>Cách đọc chuẩn Giá tiền ($ / VND), Phần trăm &amp; Giờ giấc (Guidelines)</span>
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

// ============================================================================
// MAIN RENDERER & EVENT BINDING
// ============================================================================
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
      <!-- TOP COMPACT CONTROL BAR: 3 Mode Tabs + Unit 1–8 Set Selector -->
      <div class="rounded-2xl bg-white border border-[#E5DEC9] p-3.5 sm:p-4 shadow-xs space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div class="text-[11px] font-extrabold uppercase tracking-wider text-[#6D3EC4]">Phòng Luyện Speaking PEN301 · Chuẩn PDF Unit 1–8</div>
            <h1 class="text-lg sm:text-xl font-black text-[#2B3318] tracking-tight">${escapeHtml(activeSet.unitLabel)} — ${escapeHtml(activeSet.topic)}</h1>
          </div>

          <div class="inline-flex flex-wrap rounded-xl bg-[#F5EFE0] p-1 border border-[#E5DEC9] gap-1">
            ${[
              ["roleplay", "1. Part 1: Role-Play"],
              ["discussion", "2. Part 2: Discussion"],
              ["wh_guide", "3. Công thức Wh-Q / Wh-A"]
            ].map(([val, lbl]) => `
              <button type="button" data-spk-mtab="${val}" class="spk-mtab-btn px-3 py-1.5 rounded-lg text-xs font-extrabold transition whitespace-nowrap ${
                spkState.mainTab === val ? "bg-[#435622] text-[#FFFAF0] shadow-xs" : "text-[#2B3318] hover:bg-white/75"
              }">${lbl}</button>
            `).join("")}
          </div>
        </div>

        <!-- Set Selector Strip (Unit 1 → Unit 8 first, then Đề mẫu Guidelines) -->
        <div class="flex items-center gap-1.5 overflow-x-auto md:overflow-visible md:flex-wrap custom-scroll pb-0.5">
          ${data.sets.map(s => {
            const act = s.id === activeSet.id;
            const isGuide = s.unit === 0;
            return `
              <button type="button" data-spk-set="${s.id}" class="spk-set-btn shrink-0 px-3 py-1.5 rounded-full text-xs font-extrabold border transition ${
                act
                  ? "bg-[#F4C055] text-[#2B3318] border-[#DFA834] shadow-xs"
                  : isGuide
                    ? "bg-[#F7F4EC] hover:bg-[#EFE8D6] text-[#555F53] border-[#DFD8C2]"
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
    sc.dialogue.forEach((turn, ti) => {
      (turn.blanks || []).forEach((_, bi) => { spkState.revealedBlanks[`${sc.id}_${ti}_${bi}`] = true; });
    });
    playCorrectSound();
    renderSpeaking();
  });
  document.getElementById("spkResetBlanksBtn")?.addEventListener("click", () => {
    const sc = activeSet.scenarios[spkState.scenarioIdx];
    if (!sc) return;
    sc.dialogue.forEach((turn, ti) => {
      (turn.blanks || []).forEach((_, bi) => { delete spkState.revealedBlanks[`${sc.id}_${ti}_${bi}`]; });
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
    if (spkState.dialogueMode === "frame") spkState.dialogueMode = "model";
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
