import { ICON_SPRITE_HTML } from "./icon-sprite.js";

export function mountIconSprite() {
  if (document.getElementById("nyan-icon-sprite")) return;
  const wrap = document.createElement("div");
  wrap.innerHTML = ICON_SPRITE_HTML;
  const svg = wrap.firstElementChild;
  if (svg) document.body.insertBefore(svg, document.body.firstChild);
}

export function icon(name, cls = "w-4 h-4") {
  return `<svg class="${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
}

export function escapeHtml(str) {
  return String(str == null ? "" : str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function stripHtml(str) {
  return String(str == null ? "" : str).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

export function showToast(msg, type = "info") {
  const container = document.getElementById("toastContainer");
  if (!container) return;
  // Keep at most 1 active toast so notifications never stack or overlap on rapid actions
  while (container.children.length >= 1) {
    container.firstElementChild?.remove();
  }
  const el = document.createElement("div");
  const colors = type === "success" ? "bg-leaf-600 text-white" : type === "error" ? "bg-rose-600 text-white" : "bg-ink-900 text-white";
  el.className = `${colors} px-4 py-2.5 rounded-2xl shadow-nyan text-xs sm:text-sm font-bold flex items-center gap-2 pointer-events-none animate-fade-slide max-w-[min(340px,calc(100vw-2rem))]`;
  el.setAttribute("role", "status");
  el.textContent = msg;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transition = "opacity 0.25s";
    setTimeout(() => el.remove(), 250);
  }, 2400);
}

export function renderLoadingSkeleton(el, label = "Đang tải học liệu...") {
  if (!el) return;
  el.innerHTML = `
    <div class="paper-card p-10 text-center space-y-3 animate-fade-slide">
      <div class="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-honey-50 text-honey-600 border border-honey-100">
        ${icon("sparkles", "w-6 h-6")}
      </div>
      <div class="text-sm font-extrabold text-ink-700">${escapeHtml(label)}</div>
    </div>
  `;
}

// Shared pure formatting & sentence helpers (used across Dashboard, Theory, Flashcards, Exam)
export function formatCountdown(ms) {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  const m = String(Math.floor(sec / 60)).padStart(2, "0");
  const s = String(sec % 60).padStart(2, "0");
  return `${m}:${s}`;
}

export function getExamRemainingMs(exam) {
  if (!exam || exam.status !== "in_progress") return 0;
  return Math.max(0, exam.endsAt - Date.now());
}

export function formatElapsed(ms) {
  const sec = Math.max(1, Math.round(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}p ${String(s).padStart(2, "0")}s` : `${s}s`;
}

export function normalizeSentence(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[.,!?;:"()\-—]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function getAcceptedSentences(ex) {
  return String(ex || "").split("|").map(s => s.trim()).filter(Boolean);
}

export function highlightWordInSentence(sentence, targetWord) {
  const cleanS = getAcceptedSentences(sentence)[0] || "";
  const root = String(targetWord || "").split(" ")[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (!root || root.length < 3) return escapeHtml(cleanS);
  const fullEsc = String(targetWord || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(${fullEsc}|${root}[a-z]*)`, "i");
  return escapeHtml(cleanS).replace(re, `<span class="word-underline font-extrabold text-ink-900">$1</span>`);
}
