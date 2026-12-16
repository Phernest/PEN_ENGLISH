// ============================================================================
// PEN_ENGLISH — Nyan Sketchpad (Interactive Vector Study Board)
// Supports both Full Studio tab (#view-sketchpad) & Quick Slide-over Drawer
// Auto-saves lightweight vector strokes + stickers per Unit in localStorage
// ============================================================================
import { appState, uiState, appHooks, saveStateDebounced, saveState } from "../core/store.js";
import { escapeHtml, showToast } from "../core/dom.js";
import { playKeyClick } from "../core/audio.js";
import { renderNyanSticker, renderSkillSticker, renderWashiTape } from "../core/nyan-art.js";

const BOARDS = [
  { id: "free", label: "Nháp tự do", short: "Tự do" },
  { id: "u1", label: "U1 · Friends", short: "U1" },
  { id: "u2", label: "U2 · Experiences", short: "U2" },
  { id: "u3", label: "U3 · Staying Well", short: "U3" },
  { id: "u4", label: "U4 · Hotels", short: "U4" },
  { id: "u5", label: "U5 · Looks", short: "U5" },
  { id: "u6", label: "U6 · Eating", short: "U6" },
  { id: "u7", label: "U7 · Driving", short: "U7" },
  { id: "u8", label: "U8 · Doing Right", short: "U8" },
  { id: "u9", label: "U9 · Arts", short: "U9" },
  { id: "u10", label: "U10 · Tech", short: "U10" }
];

const PEN_COLORS = [
  { hex: "#2B3318", name: "Mực Espresso" },
  { hex: "#435622", name: "Xanh Olive" },
  { hex: "#0F766E", name: "Xanh Ngọc (V-ing)" },
  { hex: "#C2592B", name: "Cam Đất (to-V)" },
  { hex: "#B91C1C", name: "Đỏ Bẫy Thi" },
  { hex: "#1D4ED8", name: "Xanh Bút Bi" }
];

const HIGHLIGHT_COLORS = [
  { hex: "#FDE047", name: "Vàng Bơ" },
  { hex: "#99F6E4", name: "Bạc Hà" },
  { hex: "#FECACA", name: "Hồng Đào" },
  { hex: "#DDD6FE", name: "Tím Oải Hương" }
];

const STICKERS = [
  { id: "cat_happy", label: "Mèo vui", glyph: "🐱" },
  { id: "star", label: "Trọng tâm", glyph: "★" },
  { id: "check", label: "Đúng", glyph: "✓" },
  { id: "trap", label: "Bẫy thi", glyph: "⚠" },
  { id: "arrow", label: "Suy ra", glyph: "→" },
  { id: "bulb", label: "Mẹo nhớ", glyph: "💡" }
];

const PAPERS = [
  { id: "dot", label: "Dot-grid" },
  { id: "lined", label: "Kẻ ngang" },
  { id: "plain", label: "Kem trơn" }
];

// Session-only redo stack per boardId
const redoStacks = {};

function ensureBoard(boardId) {
  if (!appState.sketchpads || typeof appState.sketchpads !== "object") {
    appState.sketchpads = {};
  }
  if (!appState.sketchpads[boardId]) {
    appState.sketchpads[boardId] = {
      paper: "dot",
      strokes: [],
      stickers: [],
      note: "",
      updatedAt: Date.now()
    };
  }
  const b = appState.sketchpads[boardId];
  if (!Array.isArray(b.strokes)) b.strokes = [];
  if (!Array.isArray(b.stickers)) b.stickers = [];
  if (!b.paper) b.paper = "dot";
  return b;
}

function getBoardCountSummary() {
  const pads = appState.sketchpads || {};
  return Object.values(pads).filter(b => b && ((b.strokes && b.strokes.length) || (b.stickers && b.stickers.length) || (b.note && b.note.trim()))).length;
}

function drawPaperBackground(ctx, w, h, paperType) {
  ctx.save();
  ctx.fillStyle = "#FFFDF7";
  ctx.fillRect(0, 0, w, h);

  if (paperType === "dot") {
    ctx.fillStyle = "rgba(168, 152, 120, 0.34)";
    const step = 20;
    for (let y = step; y < h; y += step) {
      for (let x = step; x < w; x += step) {
        ctx.beginPath();
        ctx.arc(x, y, 1.15, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (paperType === "lined") {
    ctx.strokeStyle = "rgba(196, 184, 158, 0.42)";
    ctx.lineWidth = 1;
    const step = 28;
    for (let y = step; y < h; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(w, y + 0.5);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(215, 132, 108, 0.32)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(42, 0);
    ctx.lineTo(42, h);
    ctx.stroke();
  }
  ctx.restore();
}

function drawStickerOnCanvas(ctx, st, w, h) {
  const x = st.x * w;
  const y = st.y * h;
  ctx.save();
  ctx.translate(x, y);

  if (st.kind === "cat_happy") {
    // Crisp cute Nyan stamp directly on canvas!
    ctx.fillStyle = "#FFF5E2";
    ctx.strokeStyle = "#E5C89B";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Sprout
    ctx.fillStyle = "#5D934A";
    ctx.beginPath();
    ctx.ellipse(-4.5, -13, 5, 2.5, -0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#82B967";
    ctx.beginPath();
    ctx.ellipse(4.5, -13, 5, 2.5, 0.45, 0, Math.PI * 2);
    ctx.fill();
    // Ears
    ctx.fillStyle = "#9EA1A6";
    ctx.strokeStyle = "#2B3318";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-12, -2); ctx.lineTo(-9, -11); ctx.lineTo(-3, -6); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(12, -2); ctx.lineTo(9, -11); ctx.lineTo(3, -6); ctx.closePath();
    ctx.fill(); ctx.stroke();
    // Head
    ctx.beginPath();
    ctx.ellipse(0, 4, 13, 10.5, 0, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    // Eyes & cheeks
    ctx.fillStyle = "#2B3318";
    ctx.beginPath(); ctx.arc(-4.5, 2.5, 1.6, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(4.5, 2.5, 1.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "rgba(242, 140, 40, 0.72)";
    ctx.beginPath(); ctx.ellipse(-8.2, 5.5, 2.4, 1.3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(8.2, 5.5, 2.4, 1.3, 0, 0, Math.PI * 2); ctx.fill();
    // Smile
    ctx.strokeStyle = "#2B3318";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-2.5, 5.5); ctx.quadraticCurveTo(-1.2, 7.3, 0, 5.5);
    ctx.quadraticCurveTo(1.2, 7.3, 2.5, 5.5);
    ctx.stroke();
  } else {
    const badges = {
      star: { bg: "#FEF3C7", border: "#F59E0B", fg: "#B45309", text: "★ CHÚ Ý" },
      check: { bg: "#DCFCE7", border: "#22C55E", fg: "#15803D", text: "✓ ĐÚNG" },
      trap: { bg: "#FFE4E6", border: "#F43F5E", fg: "#BE123C", text: "⚠ BẪY THI" },
      arrow: { bg: "#CCFBF1", border: "#14B8A6", fg: "#0F766E", text: "→ SUY RA" },
      bulb: { bg: "#FFF7ED", border: "#F28C28", fg: "#C2592B", text: "💡 MẸO" }
    };
    const b = badges[st.kind] || badges.star;
    ctx.font = '700 12px "Quicksand", "Be Vietnam Pro", sans-serif';
    const tw = ctx.measureText(b.text).width;
    const pw = tw + 20;
    const ph = 26;
    ctx.fillStyle = b.bg;
    ctx.strokeStyle = b.border;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(-pw / 2, -ph / 2, pw, ph, 13);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = b.fg;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(b.text, 0, 0.5);
  }
  ctx.restore();
}

function drawStrokeOnCanvas(ctx, s, w, h) {
  if (!s.pts || s.pts.length === 0) return;
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (s.tool === "eraser") {
    ctx.globalCompositeOperation = "destination-out";
    ctx.strokeStyle = "rgba(0,0,0,1)";
    ctx.lineWidth = (s.width || 16);
  } else if (s.tool === "highlighter") {
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 0.36;
    ctx.strokeStyle = s.color || "#FDE047";
    ctx.lineWidth = s.width || 18;
  } else {
    ctx.globalCompositeOperation = "source-over";
    ctx.strokeStyle = s.color || "#2B3318";
    ctx.lineWidth = s.width || 3;
  }

  const pts = s.pts;
  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0][0] * w, pts[0][1] * h, ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fillStyle = ctx.strokeStyle;
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(pts[0][0] * w, pts[0][1] * h);
    for (let i = 1; i < pts.length - 1; i++) {
      const xc = ((pts[i][0] + pts[i + 1][0]) / 2) * w;
      const yc = ((pts[i][1] + pts[i + 1][1]) / 2) * h;
      ctx.quadraticCurveTo(pts[i][0] * w, pts[i][1] * h, xc, yc);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last[0] * w, last[1] * h);
    ctx.stroke();
  }
  ctx.restore();
}

function renderBoardToCanvas(canvas, board) {
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  const cssW = Math.max(280, Math.round(rect.width));
  const cssH = Math.max(240, Math.round(rect.height));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
  }

  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);

  // Offscreen ink layer so eraser only erases ink and never eats paper dots/lines
  const inkLayer = document.createElement("canvas");
  inkLayer.width = canvas.width;
  inkLayer.height = canvas.height;
  const ictx = inkLayer.getContext("2d");
  ictx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // Draw highlighters first, then pens/erasers in chronological order
  for (const s of board.strokes) {
    drawStrokeOnCanvas(ictx, s, cssW, cssH);
  }

  drawPaperBackground(ctx, cssW, cssH, board.paper || "dot");
  ctx.drawImage(inkLayer, 0, 0, cssW, cssH);

  for (const st of board.stickers) {
    drawStickerOnCanvas(ctx, st, cssW, cssH);
  }
}

function exportBoardPng(boardId) {
  const board = ensureBoard(boardId);
  const w = 1400;
  const h = 920;
  const out = document.createElement("canvas");
  out.width = w;
  out.height = h;
  const ctx = out.getContext("2d");
  drawPaperBackground(ctx, w, h, board.paper || "dot");

  const ink = document.createElement("canvas");
  ink.width = w;
  ink.height = h;
  const ictx = ink.getContext("2d");
  for (const s of board.strokes) {
    const scaled = { ...s, width: (s.width || 3) * 1.4 };
    drawStrokeOnCanvas(ictx, scaled, w, h);
  }
  ctx.drawImage(ink, 0, 0);
  for (const st of board.stickers) {
    drawStickerOnCanvas(ctx, st, w, h);
  }

  // Subtle signature watermark at bottom right
  ctx.save();
  ctx.font = '700 15px "Patrick Hand", "Quicksand", sans-serif';
  ctx.fillStyle = "rgba(67, 86, 34, 0.55)";
  ctx.textAlign = "right";
  const bMeta = BOARDS.find(x => x.id === boardId);
  ctx.fillText(`PEN_ENGLISH · Bảng vẽ Nyan (${bMeta ? bMeta.label : boardId})`, w - 24, h - 18);
  ctx.restore();

  const a = document.createElement("a");
  a.href = out.toDataURL("image/png");
  a.download = `pen-english-sketch-${boardId}.png`;
  a.click();
  showToast("Đã tải ảnh bảng vẽ (.png) về máy!", "success");
}

function buildSketchpadUI(mode = "page") {
  const st = uiState.sketchpadState;
  const board = ensureBoard(st.boardId);
  const isDrawer = mode === "drawer";
  const boardMeta = BOARDS.find(b => b.id === st.boardId) || BOARDS[0];
  const strokeCount = board.strokes.length + board.stickers.length;
  const canRedo = (redoStacks[st.boardId] || []).length > 0;
  const activeColors = st.tool === "highlighter" ? HIGHLIGHT_COLORS : PEN_COLORS;
  const currentColor = st.tool === "highlighter" ? st.highlightColor : st.color;

  return `
    <div class="${isDrawer ? "flex flex-col h-full gap-3" : "space-y-3"}">
      ${!isDrawer ? `
        <div class="nyan-stationery-card nyan-desk-paper px-4 py-3.5 sm:px-5 sm:py-4">
          ${renderWashiTape("olive", "absolute -top-2 left-8 -rotate-2")}
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="flex items-center gap-3 min-w-0">
              ${renderSkillSticker("sketchpad", "w-10 h-10")}
              <div class="min-w-0">
                <div class="flex items-center gap-2 flex-wrap">
                  <h1 class="font-display text-lg sm:text-2xl font-extrabold text-[#2B3318] leading-tight">
                    Bảng vẽ <span class="nyan-hand-underline">Nyan Sketchpad</span>
                  </h1>
                  <span class="px-2 py-0.5 rounded-full bg-[#EEF6E6] border border-[#CBE0AE] text-[10.5px] font-extrabold text-[#435622]">${getBoardCountSummary()} trang đã lưu</span>
                </div>
                <p class="font-hand text-xs sm:text-sm text-[#656F64]">Vẽ nháp sơ đồ ngữ pháp & ghi chú — tự lưu offline theo từng Unit</p>
              </div>
            </div>
            <div class="flex items-center gap-2 shrink-0">
              ${renderNyanSticker("paint", "w-9 h-9 hidden sm:block")}
              <button type="button" data-sk-export class="nyan-olive-btn px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5">
                <svg class="w-4 h-4" aria-hidden="true"><use href="#i-download"/></svg>
                <span>Tải ảnh PNG</span>
              </button>
            </div>
          </div>
        </div>
      ` : ""}

      <!-- Board Selector Tabs (Wraps cleanly on Desktop so U1-U10 are 100% visible, scrollable on Mobile!) -->
      <div class="flex items-center gap-1.5 overflow-x-auto md:overflow-visible md:flex-wrap custom-scroll pb-1">
        ${BOARDS.map(b => {
          const pad = appState.sketchpads?.[b.id];
          const hasData = !!(pad && ((pad.strokes && pad.strokes.length) || (pad.stickers && pad.stickers.length)));
          const active = b.id === st.boardId;
          return `<button type="button" data-sk-board="${b.id}" class="shrink-0 px-2.5 py-1.5 rounded-xl text-xs font-extrabold border transition inline-flex items-center gap-1.5 ${
            active
              ? "bg-[#435622] text-[#FFFAF0] border-[#36471C] shadow-xs"
              : "bg-white text-[#424B42] border-[#E3DCC7] hover:border-[#F28C28] hover:bg-[#FFF9ED]"
          }">
            <span>${escapeHtml(isDrawer ? b.short : b.label)}</span>
            ${hasData ? `<span class="w-1.5 h-1.5 rounded-full ${active ? "bg-[#F4C055]" : "bg-[#5D934A]"}"></span>` : ""}
          </button>`;
        }).join("")}
      </div>

      <!-- Compact Tactile Stationery Toolbar -->
      <div class="bg-white rounded-2xl border border-[#E3DCC7] p-2.5 sm:p-3 flex flex-wrap items-center justify-between gap-2 shadow-xs">
        <!-- Tool Switcher -->
        <div class="flex items-center gap-1 bg-[#FAF6EC] p-1 rounded-xl border border-[#EAE2D2]">
          <button type="button" data-sk-tool="pen" title="Bút mực" class="px-2.5 py-1.5 rounded-lg text-xs font-extrabold inline-flex items-center gap-1.5 transition ${st.tool === "pen" ? "bg-[#2B3318] text-[#FFFAF0] shadow-xs" : "text-[#424B42] hover:bg-white"}">
            <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-pen-tool"/></svg>
            <span class="${isDrawer ? "hidden sm:inline" : ""}">Bút</span>
          </button>
          <button type="button" data-sk-tool="highlighter" title="Bút nhớ dòng" class="px-2.5 py-1.5 rounded-lg text-xs font-extrabold inline-flex items-center gap-1.5 transition ${st.tool === "highlighter" ? "bg-[#F4C055] text-[#2B3318] shadow-xs" : "text-[#424B42] hover:bg-white"}">
            <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-highlighter"/></svg>
            <span class="${isDrawer ? "hidden sm:inline" : ""}">Highlight</span>
          </button>
          <button type="button" data-sk-tool="eraser" title="Cục tẩy" class="px-2.5 py-1.5 rounded-lg text-xs font-extrabold inline-flex items-center gap-1.5 transition ${st.tool === "eraser" ? "bg-[#C2592B] text-white shadow-xs" : "text-[#424B42] hover:bg-white"}">
            <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-eraser"/></svg>
            <span class="${isDrawer ? "hidden sm:inline" : ""}">Tẩy</span>
          </button>
          <button type="button" data-sk-tool="sticker" title="Dán nhãn Mèo & ghi chú" class="px-2.5 py-1.5 rounded-lg text-xs font-extrabold inline-flex items-center gap-1.5 transition ${st.tool === "sticker" ? "bg-[#0F766E] text-white shadow-xs" : "text-[#424B42] hover:bg-white"}">
            <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-sticker"/></svg>
            <span class="${isDrawer ? "hidden sm:inline" : ""}">Sticker</span>
          </button>
        </div>

        <!-- Contextual Options: Ink Colors / Widths / Stickers -->
        <div class="flex items-center gap-2 flex-wrap">
          ${st.tool === "sticker" ? `
            <div class="flex items-center gap-1">
              ${STICKERS.map(sk => `
                <button type="button" data-sk-sticker="${sk.id}" title="${sk.label}" class="px-2 py-1 rounded-lg text-xs font-extrabold border transition ${
                  st.stickerKind === sk.id
                    ? "bg-[#EBF5F3] border-[#0F766E] text-[#0F766E]"
                    : "bg-[#FAF6EC] border-[#E3DCC7] text-[#424B42] hover:bg-white"
                }">${sk.glyph} <span class="hidden sm:inline">${sk.label}</span></button>
              `).join("")}
            </div>
          ` : st.tool !== "eraser" ? `
            <div class="flex items-center gap-1.5">
              ${activeColors.map(c => `
                <button type="button" data-sk-color="${c.hex}" title="${c.name}" aria-label="${c.name}" class="w-6 h-6 rounded-full border-2 transition ${
                  currentColor === c.hex ? "scale-110 border-[#2B3318] ring-2 ring-[#F4C055]" : "border-white shadow-xs hover:scale-105"
                }" style="background:${c.hex}"></button>
              `).join("")}
            </div>
            ${st.tool === "pen" ? `
              <div class="flex items-center gap-1 pl-1.5 border-l border-[#E3DCC7]">
                ${[2, 4, 7].map((w, idx) => `
                  <button type="button" data-sk-width="${w}" title="Nét ${["mảnh", "vừa", "đậm"][idx]}" class="w-7 h-7 rounded-lg inline-flex items-center justify-center border transition ${
                    st.width === w ? "bg-[#FFF3DC] border-[#F28C28]" : "bg-transparent border-transparent hover:bg-[#FAF6EC]"
                  }">
                    <span class="rounded-full bg-[#2B3318]" style="width:${w + 3}px;height:${w + 3}px"></span>
                  </button>
                `).join("")}
              </div>
            ` : ""}
          ` : `<span class="text-xs font-hand text-[#656F64] px-2">Chạm & kéo để tẩy nét mực (giữ nguyên kẻ giấy)</span>`}
        </div>

        <!-- Paper Style + Undo / Redo / Clear -->
        <div class="flex items-center gap-1.5">
          <div class="flex items-center gap-0.5 bg-[#FAF6EC] p-0.5 rounded-xl border border-[#EAE2D2]">
            ${PAPERS.map(p => `
              <button type="button" data-sk-paper="${p.id}" class="px-2 py-1 rounded-lg text-[11px] font-extrabold transition ${
                (board.paper || "dot") === p.id ? "bg-white text-[#2B3318] shadow-xs" : "text-[#656F64] hover:text-[#2B3318]"
              }">${p.label}</button>
            `).join("")}
          </div>
          <button type="button" data-sk-undo title="Hoàn tác (Undo)" ${strokeCount === 0 ? "disabled" : ""} class="w-8 h-8 rounded-xl border border-[#E3DCC7] bg-white hover:bg-[#FAF6EC] disabled:opacity-40 inline-flex items-center justify-center text-[#2B3318] transition">
            <svg class="w-4 h-4" aria-hidden="true"><use href="#i-undo-2"/></svg>
          </button>
          <button type="button" data-sk-redo title="Làm lại (Redo)" ${!canRedo ? "disabled" : ""} class="w-8 h-8 rounded-xl border border-[#E3DCC7] bg-white hover:bg-[#FAF6EC] disabled:opacity-40 inline-flex items-center justify-center text-[#2B3318] transition">
            <svg class="w-4 h-4" aria-hidden="true"><use href="#i-redo-2"/></svg>
          </button>
          <button type="button" data-sk-clear title="Xóa sạch trang này" ${strokeCount === 0 ? "disabled" : ""} class="w-8 h-8 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 disabled:opacity-40 inline-flex items-center justify-center text-rose-700 transition">
            <svg class="w-4 h-4" aria-hidden="true"><use href="#i-trash-2"/></svg>
          </button>
          ${isDrawer ? `
            <button type="button" data-sk-export title="Tải ảnh PNG" class="w-8 h-8 rounded-xl border border-[#E3DCC7] bg-white hover:bg-[#FFF5E6] inline-flex items-center justify-center text-[#435622] transition">
              <svg class="w-4 h-4" aria-hidden="true"><use href="#i-download"/></svg>
            </button>
          ` : ""}
        </div>
      </div>

      <!-- Canvas Stage -->
      <div class="nyan-sketch-stage ${isDrawer ? "flex-1 min-h-[320px]" : "h-[330px] sm:h-[460px] lg:h-[490px]"} bg-[#FFFDF7]">
        <canvas class="nyan-sketch-canvas ${st.tool === "eraser" ? "is-eraser" : st.tool === "sticker" ? "is-sticker" : ""}" data-sk-canvas aria-label="Bảng vẽ tay Nyan ${escapeHtml(boardMeta.label)}"></canvas>
        <div class="absolute bottom-2.5 left-3 pointer-events-none flex items-center gap-2">
          <span class="px-2.5 py-0.5 rounded-full bg-white/90 border border-[#E3DCC7] font-hand text-xs text-[#656F64]">
            ${escapeHtml(boardMeta.label)} · ${strokeCount > 0 ? `${strokeCount} nét đã tự lưu` : "Kéo chuột / chạm tay để vẽ nháp"}
          </span>
        </div>
      </div>

      <!-- Quick Handwritten Memo Strip -->
      <div class="flex items-center gap-2 bg-[#FFFDF7] rounded-2xl border border-[#E3DCC7] px-3 py-2">
        <span class="font-hand text-sm text-[#C2592B] shrink-0">Ghi chú nhanh:</span>
        <input type="text" data-sk-note value="${escapeHtml(board.note || "")}" placeholder="Vd: Remember + to-V (phải làm) vs V-ing (đã làm)..." class="flex-1 bg-transparent text-sm font-medium text-[#2B3318] placeholder:text-[#9AA396] focus:outline-none min-w-0" />
      </div>
    </div>
  `;
}

function attachSketchpadEvents(container, mode) {
  const st = uiState.sketchpadState;
  const board = ensureBoard(st.boardId);
  const canvas = container.querySelector("[data-sk-canvas]");
  const rerender = () => {
    if (mode === "drawer") renderSketchpadDrawerBody();
    else renderSketchpad();
  };

  if (canvas) {
    renderBoardToCanvas(canvas, board);

    let drawing = false;
    let currentStroke = null;

    const getNormPoint = (ev) => {
      const rect = canvas.getBoundingClientRect();
      const x = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
      const y = Math.max(0, Math.min(1, (ev.clientY - rect.top) / rect.height));
      return [Number(x.toFixed(4)), Number(y.toFixed(4))];
    };

    canvas.addEventListener("pointerdown", (ev) => {
      ev.preventDefault();
      canvas.setPointerCapture(ev.pointerId);
      const pt = getNormPoint(ev);

      if (st.tool === "sticker") {
        board.stickers.push({ kind: st.stickerKind || "cat_happy", x: pt[0], y: pt[1] });
        board.updatedAt = Date.now();
        redoStacks[st.boardId] = [];
        playKeyClick("a");
        renderBoardToCanvas(canvas, board);
        saveStateDebounced(220);
        rerender();
        return;
      }

      drawing = true;
      currentStroke = {
        tool: st.tool,
        color: st.tool === "highlighter" ? st.highlightColor : st.color,
        width: st.tool === "eraser" ? 20 : st.tool === "highlighter" ? 20 : st.width,
        pts: [pt]
      };
      board.strokes.push(currentStroke);
      redoStacks[st.boardId] = [];
      renderBoardToCanvas(canvas, board);
    });

    canvas.addEventListener("pointermove", (ev) => {
      if (!drawing || !currentStroke) return;
      ev.preventDefault();
      const pt = getNormPoint(ev);
      const last = currentStroke.pts[currentStroke.pts.length - 1];
      const dx = pt[0] - last[0];
      const dy = pt[1] - last[1];
      if (dx * dx + dy * dy < 0.000004) return; // thin out jittery micro-points
      currentStroke.pts.push(pt);
      renderBoardToCanvas(canvas, board);
    });

    const finishStroke = () => {
      if (!drawing) return;
      drawing = false;
      currentStroke = null;
      board.updatedAt = Date.now();
      saveStateDebounced(220);
      // Update counter pill without full DOM rebuild if possible
      const badge = container.querySelector(".nyan-sketch-stage span");
      if (badge) {
        const bMeta = BOARDS.find(b => b.id === st.boardId) || BOARDS[0];
        const total = board.strokes.length + board.stickers.length;
        badge.textContent = `${bMeta.label} · ${total} nét đã tự lưu`;
      }
      const undoBtn = container.querySelector("[data-sk-undo]");
      const clearBtn = container.querySelector("[data-sk-clear]");
      if (undoBtn) undoBtn.disabled = false;
      if (clearBtn) clearBtn.disabled = false;
    };

    canvas.addEventListener("pointerup", finishStroke);
    canvas.addEventListener("pointercancel", finishStroke);
  }

  container.querySelectorAll("[data-sk-board]").forEach(btn => {
    btn.addEventListener("click", () => {
      st.boardId = btn.dataset.skBoard;
      playKeyClick("a");
      rerender();
    });
  });

  container.querySelectorAll("[data-sk-tool]").forEach(btn => {
    btn.addEventListener("click", () => {
      st.tool = btn.dataset.skTool;
      playKeyClick("a");
      rerender();
    });
  });

  container.querySelectorAll("[data-sk-color]").forEach(btn => {
    btn.addEventListener("click", () => {
      if (st.tool === "highlighter") st.highlightColor = btn.dataset.skColor;
      else st.color = btn.dataset.skColor;
      playKeyClick("a");
      rerender();
    });
  });

  container.querySelectorAll("[data-sk-width]").forEach(btn => {
    btn.addEventListener("click", () => {
      st.width = Number(btn.dataset.skWidth) || 3;
      playKeyClick("a");
      rerender();
    });
  });

  container.querySelectorAll("[data-sk-sticker]").forEach(btn => {
    btn.addEventListener("click", () => {
      st.stickerKind = btn.dataset.skSticker;
      playKeyClick("a");
      rerender();
    });
  });

  container.querySelectorAll("[data-sk-paper]").forEach(btn => {
    btn.addEventListener("click", () => {
      board.paper = btn.dataset.skPaper;
      board.updatedAt = Date.now();
      playKeyClick("a");
      saveStateDebounced(180);
      rerender();
    });
  });

  container.querySelector("[data-sk-undo]")?.addEventListener("click", () => {
    if (!redoStacks[st.boardId]) redoStacks[st.boardId] = [];
    if (board.strokes.length > 0) {
      redoStacks[st.boardId].push({ type: "stroke", item: board.strokes.pop() });
    } else if (board.stickers.length > 0) {
      redoStacks[st.boardId].push({ type: "sticker", item: board.stickers.pop() });
    }
    board.updatedAt = Date.now();
    playKeyClick("a");
    saveStateDebounced(180);
    rerender();
  });

  container.querySelector("[data-sk-redo]")?.addEventListener("click", () => {
    const stack = redoStacks[st.boardId];
    if (!stack || stack.length === 0) return;
    const entry = stack.pop();
    if (entry.type === "stroke") board.strokes.push(entry.item);
    else if (entry.type === "sticker") board.stickers.push(entry.item);
    board.updatedAt = Date.now();
    playKeyClick("a");
    saveStateDebounced(180);
    rerender();
  });

  container.querySelector("[data-sk-clear]")?.addEventListener("click", () => {
    board.strokes = [];
    board.stickers = [];
    redoStacks[st.boardId] = [];
    board.updatedAt = Date.now();
    playKeyClick("a");
    saveState();
    showToast("Đã lau sạch bảng vẽ!", "info");
    rerender();
  });

  container.querySelectorAll("[data-sk-export]").forEach(btn => {
    btn.addEventListener("click", () => exportBoardPng(st.boardId));
  });

  container.querySelector("[data-sk-note]")?.addEventListener("input", (e) => {
    board.note = e.target.value;
    board.updatedAt = Date.now();
    saveStateDebounced(260);
  });
}

export function renderSketchpad() {
  const root = document.getElementById("view-sketchpad");
  if (!root) return;
  root.innerHTML = buildSketchpadUI("page");
  attachSketchpadEvents(root, "page");
}

function renderSketchpadDrawerBody() {
  const body = document.getElementById("sketchpadDrawerBody");
  if (!body) return;
  body.innerHTML = buildSketchpadUI("drawer");
  attachSketchpadEvents(body, "drawer");
}

export function openSketchpadDrawer(preferredBoardId) {
  // Never allow sketchpad overlay during a live timed exam!
  if (uiState.currentTab === "exam" && appState.activeExam?.status === "in_progress") return;
  if (preferredBoardId) {
    uiState.sketchpadState.boardId = preferredBoardId;
  } else if (uiState.currentTab === "theory" && uiState.activeTheoryUnit) {
    uiState.sketchpadState.boardId = `u${uiState.activeTheoryUnit}`;
  } else if (uiState.currentTab === "writing" && uiState.activeWritingUnit) {
    uiState.sketchpadState.boardId = `u${uiState.activeWritingUnit}`;
  }

  uiState.sketchpadState.drawerOpen = true;
  const drawer = document.getElementById("sketchpadDrawer");
  const backdrop = document.getElementById("sketchpadDrawerBackdrop");
  if (backdrop) backdrop.classList.remove("hidden");
  if (drawer) {
    drawer.classList.remove("translate-x-full", "invisible", "pointer-events-none");
  }
  renderSketchpadDrawerBody();
}

export function closeSketchpadDrawer() {
  uiState.sketchpadState.drawerOpen = false;
  const drawer = document.getElementById("sketchpadDrawer");
  const backdrop = document.getElementById("sketchpadDrawerBackdrop");
  if (backdrop) backdrop.classList.add("hidden");
  if (drawer) {
    drawer.classList.add("translate-x-full", "invisible", "pointer-events-none");
  }
  // If user is currently on the full Sketchpad tab, refresh it so drawer edits appear immediately
  if (uiState.currentTab === "sketchpad") {
    renderSketchpad();
  }
}

// Keep active canvas sharp on window resize
if (typeof window !== "undefined") {
  let _skResizeTimer = null;
  window.addEventListener("resize", () => {
    clearTimeout(_skResizeTimer);
    _skResizeTimer = setTimeout(() => {
      const st = uiState.sketchpadState;
      const board = ensureBoard(st.boardId);
      if (uiState.currentTab === "sketchpad") {
        const c = document.querySelector("#view-sketchpad [data-sk-canvas]");
        if (c) renderBoardToCanvas(c, board);
      }
      if (st.drawerOpen) {
        const c = document.querySelector("#sketchpadDrawerBody [data-sk-canvas]");
        if (c) renderBoardToCanvas(c, board);
      }
    }, 120);
  });
}
