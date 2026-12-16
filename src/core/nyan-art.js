// ============================================================================
// PEN_ENGLISH — Nyan Study Desk Illustration, Sticker & Stationery Art Library
// 100% Offline: Local watercolor WebP illustrations + lightweight inline SVG stickers
// ============================================================================

export const NYAN_ILLUS = {
  deskHero: {
    src: "./illustrations/nyan-desk-hero.webp",
    alt: "Mèo Nyan ngồi học bên bàn gỗ ấm áp, đèn vàng và tách trà matcha",
    width: 720,
    height: 540
  },
  vocabCards: {
    src: "./illustrations/nyan-vocab-cards.webp",
    alt: "Mèo Nyan cầm sổ thẻ từ vựng Nhật Bản và băng dính washi",
    width: 520,
    height: 520
  },
  examFocus: {
    src: "./illustrations/nyan-exam-focus.webp",
    alt: "Mèo Nyan đeo kính tập trung làm bài thi bên đồng hồ bàn",
    width: 520,
    height: 520
  },
  celebrate: {
    src: "./illustrations/nyan-celebrate.webp",
    alt: "Mèo Nyan đội vương miện giấy ăn mừng hoàn thành mục tiêu",
    width: 520,
    height: 520
  },
  teaRest: {
    src: "./illustrations/nyan-tea-rest.webp",
    alt: "Mèo Nyan thư giãn ôm tách trà matcha nóng bên sổ tay",
    width: 520,
    height: 520
  }
};

/**
 * Render a watercolor/gouache Nyan illustration seamlessly blended into warm paper.
 */
export function renderNyanIllustration(key, opts = {}) {
  const item = NYAN_ILLUS[key] || NYAN_ILLUS.deskHero;
  const cls = opts.className || "w-44 h-44 object-contain";
  const loading = opts.eager ? "eager" : "lazy";
  const frameCls = opts.framed
    ? "nyan-illus-frame inline-flex items-center justify-center rounded-3xl bg-[#FDF9EE] overflow-hidden"
    : "inline-flex items-center justify-center";
  return `<span class="${frameCls}">
    <img src="${item.src}" alt="${item.alt}" width="${item.width}" height="${item.height}" loading="${loading}" decoding="async" class="nyan-illus-blend block mx-auto select-none pointer-events-none ${cls}" />
  </span>`;
}

/**
 * Render an expressive, ultra-lightweight Nyan cat SVG sticker (0 network cost).
 * Moods: "happy" | "study" | "cheer" | "think" | "tea" | "exam" | "mic" | "paint" | "studentA" | "studentB"
 */
export function renderNyanSticker(mood = "happy", sizeClass = "w-10 h-10") {
  // Base head + iconic green sprout shared across Nyan stickers
  const sprout = `
    <path d="M23 13 C19 6, 14 7, 13 11 C17 12, 20 13, 23 14" fill="#5D934A" stroke="#2B3318" stroke-width="1.35" stroke-linejoin="round"/>
    <path d="M25 13 C29 6, 34 7, 35 11 C31 12, 28 13, 25 14" fill="#82B967" stroke="#2B3318" stroke-width="1.35" stroke-linejoin="round"/>
    <path d="M24 12.5 L24 16.5" stroke="#377740" stroke-width="1.8" stroke-linecap="round"/>
  `;
  const earsAndHead = (fill = "#9EA1A6", innerEar = "#EBD1C4") => `
    <polygon points="10,22 14,12 20,18" fill="${fill}" stroke="#2B3318" stroke-width="1.5" stroke-linejoin="round"/>
    <polygon points="38,22 34,12 28,18" fill="${fill}" stroke="#2B3318" stroke-width="1.5" stroke-linejoin="round"/>
    <polygon points="13,20 15,15 18.5,18.5" fill="${innerEar}"/>
    <polygon points="35,20 33,15 29.5,18.5" fill="${innerEar}"/>
    <ellipse cx="24" cy="30" rx="15" ry="12.5" fill="${fill}" stroke="#2B3318" stroke-width="1.6"/>
    <ellipse cx="14.5" cy="32" rx="2.6" ry="1.5" fill="#F2992E" opacity="0.72"/>
    <ellipse cx="33.5" cy="32" rx="2.6" ry="1.5" fill="#F2992E" opacity="0.72"/>
  `;

  if (mood === "studentA") {
    return `<svg viewBox="0 0 48 48" class="${sizeClass} shrink-0" aria-hidden="true">
      <circle cx="24" cy="24" r="22" fill="#FFF3DC" stroke="#F0CFA0" stroke-width="1.5"/>
      ${sprout}
      ${earsAndHead("#9EA1A6")}
      <circle cx="18.5" cy="28.5" r="1.8" fill="#2B3318"/>
      <circle cx="29.5" cy="28.5" r="1.8" fill="#2B3318"/>
      <circle cx="19.1" cy="27.9" r="0.6" fill="#FFF"/>
      <circle cx="30.1" cy="27.9" r="0.6" fill="#FFF"/>
      <path d="M21 31.5 Q22.5 33.4 24 31.5 Q25.5 33.4 27 31.5" fill="none" stroke="#2B3318" stroke-width="1.5" stroke-linecap="round"/>
      <path d="M13 38.5 Q24 43 35 38.5" fill="none" stroke="#C2592B" stroke-width="3.2" stroke-linecap="round"/>
    </svg>`;
  }

  if (mood === "studentB") {
    return `<svg viewBox="0 0 48 48" class="${sizeClass} shrink-0" aria-hidden="true">
      <circle cx="24" cy="24" r="22" fill="#E8F6F3" stroke="#B7E1D8" stroke-width="1.5"/>
      <polygon points="10,22 14,12 20,18" fill="#E9B97A" stroke="#2B3318" stroke-width="1.5" stroke-linejoin="round"/>
      <polygon points="38,22 34,12 28,18" fill="#E9B97A" stroke="#2B3318" stroke-width="1.5" stroke-linejoin="round"/>
      <ellipse cx="24" cy="30" rx="15" ry="12.5" fill="#F2CA8E" stroke="#2B3318" stroke-width="1.6"/>
      <path d="M21 18.5 L21 22 M24 18 L24 22.5 M27 18.5 L27 22" stroke="#B67932" stroke-width="1.5" stroke-linecap="round"/>
      <circle cx="18.5" cy="28.5" r="1.8" fill="#2B3318"/>
      <circle cx="29.5" cy="28.5" r="1.8" fill="#2B3318"/>
      <ellipse cx="14.5" cy="32" rx="2.5" ry="1.4" fill="#E57A54" opacity="0.55"/>
      <ellipse cx="33.5" cy="32" rx="2.5" ry="1.4" fill="#E57A54" opacity="0.55"/>
      <path d="M21 31.5 Q22.5 33.4 24 31.5 Q25.5 33.4 27 31.5" fill="none" stroke="#2B3318" stroke-width="1.5" stroke-linecap="round"/>
      <path d="M13 38.5 Q24 43 35 38.5" fill="none" stroke="#0F766E" stroke-width="3.2" stroke-linecap="round"/>
    </svg>`;
  }

  let face = `
    <circle cx="18.5" cy="28.5" r="1.85" fill="#2B3318"/>
    <circle cx="29.5" cy="28.5" r="1.85" fill="#2B3318"/>
    <circle cx="19.1" cy="27.8" r="0.65" fill="#FFFFFF"/>
    <circle cx="30.1" cy="27.8" r="0.65" fill="#FFFFFF"/>
    <path d="M21 31.5 Q22.5 33.4 24 31.5 Q25.5 33.4 27 31.5" fill="none" stroke="#2B3318" stroke-width="1.5" stroke-linecap="round"/>
  `;
  let extra = "";
  let bg = "#FFF8E8";
  let ring = "#E5D7B8";

  if (mood === "cheer") {
    bg = "#ECF8EF"; ring = "#BCE2C6";
    face = `
      <path d="M16.2 28.8 Q18.5 26 20.8 28.8" fill="none" stroke="#2B3318" stroke-width="1.8" stroke-linecap="round"/>
      <path d="M27.2 28.8 Q29.5 26 31.8 28.8" fill="none" stroke="#2B3318" stroke-width="1.8" stroke-linecap="round"/>
      <path d="M21 31.2 Q24 35.2 27 31.2 Z" fill="#F28C28" stroke="#2B3318" stroke-width="1.2" stroke-linejoin="round"/>
    `;
    extra = `<path d="M8 12 L9.5 8.5 L11 12 L14.5 13.5 L11 15 L9.5 18.5 L8 15 L4.5 13.5 Z" fill="#F4C055"/>
      <circle cx="40" cy="11" r="2.2" fill="#F28C28"/>`;
  } else if (mood === "think") {
    bg = "#FFF4E8"; ring = "#F2D1AE";
    face = `
      <circle cx="18.5" cy="28.5" r="1.8" fill="#2B3318"/>
      <circle cx="29.5" cy="28.5" r="1.8" fill="#2B3318"/>
      <path d="M21.5 32.5 Q24 31.2 26.5 32.5" fill="none" stroke="#2B3318" stroke-width="1.5" stroke-linecap="round"/>
    `;
    extra = `<circle cx="38" cy="13" r="3" fill="#FFF" stroke="#C2592B" stroke-width="1.4"/>
      <text x="38" y="15.2" text-anchor="middle" font-size="6.5" font-weight="800" fill="#C2592B">?</text>`;
  } else if (mood === "exam" || mood === "study") {
    bg = "#EEF6FF"; ring = "#C4DCF8";
    face = `
      <circle cx="18.5" cy="28.5" r="4.1" fill="#FFFDF8" fill-opacity="0.7" stroke="#5A3E24" stroke-width="1.5"/>
      <circle cx="29.5" cy="28.5" r="4.1" fill="#FFFDF8" fill-opacity="0.7" stroke="#5A3E24" stroke-width="1.5"/>
      <line x1="22.6" y1="28.5" x2="25.4" y2="28.5" stroke="#5A3E24" stroke-width="1.4"/>
      <circle cx="18.5" cy="28.5" r="1.5" fill="#2B3318"/>
      <circle cx="29.5" cy="28.5" r="1.5" fill="#2B3318"/>
      <path d="M21.5 32.2 Q24 33.8 26.5 32.2" fill="none" stroke="#2B3318" stroke-width="1.4" stroke-linecap="round"/>
    `;
  } else if (mood === "paint") {
    bg = "#F5F0FF"; ring = "#D8C8FA";
    extra = `<path d="M35 37 L42 30 L44 32 L37 39 Z" fill="#F28C28" stroke="#2B3318" stroke-width="1.2" stroke-linejoin="round"/>
      <path d="M33 40 Q34 36.5 36.5 38 Q35.5 41 33 40 Z" fill="#0F766E"/>`;
  } else if (mood === "mic") {
    bg = "#EEF9F1"; ring = "#BFE3C8";
    extra = `<path d="M10 27 A14 14 0 0 1 38 27" fill="none" stroke="#435622" stroke-width="2.4" stroke-linecap="round"/>
      <rect x="7" y="25" width="4.5" height="8" rx="2.2" fill="#F28C28" stroke="#2B3318" stroke-width="1.2"/>
      <rect x="36.5" y="25" width="4.5" height="8" rx="2.2" fill="#F28C28" stroke="#2B3318" stroke-width="1.2"/>`;
  } else if (mood === "tea") {
    bg = "#F2F7E9"; ring = "#CBE0AE";
    face = `
      <path d="M16.5 29 Q18.5 31 20.5 29" fill="none" stroke="#2B3318" stroke-width="1.6" stroke-linecap="round"/>
      <path d="M27.5 29 Q29.5 31 31.5 29" fill="none" stroke="#2B3318" stroke-width="1.6" stroke-linecap="round"/>
      <path d="M22 32.2 Q24 33.6 26 32.2" fill="none" stroke="#2B3318" stroke-width="1.4" stroke-linecap="round"/>
    `;
    extra = `<rect x="31" y="34" width="9" height="7" rx="2" fill="#6E994B" stroke="#2B3318" stroke-width="1.3"/>
      <path d="M40 36 Q43 36 43 38 Q43 40 40 40" fill="none" stroke="#2B3318" stroke-width="1.3"/>`;
  }

  return `<svg viewBox="0 0 48 48" class="${sizeClass} shrink-0" aria-hidden="true">
    <circle cx="24" cy="24" r="22" fill="${bg}" stroke="${ring}" stroke-width="1.5"/>
    ${sprout}
    ${earsAndHead("#9EA1A6")}
    ${face}
    ${extra}
  </svg>`;
}

/**
 * Render one of 9 bespoke Illustrated Duotone Skill Stickers (Japanese stationery vibe).
 */
export function renderSkillSticker(skill = "theory", sizeClass = "w-9 h-9") {
  const stickers = {
    dashboard: `<svg viewBox="0 0 40 40" class="${sizeClass} shrink-0" aria-hidden="true">
      <rect x="2" y="2" width="36" height="36" rx="12" fill="#FFF3DC" stroke="#F0D09E" stroke-width="1.5"/>
      <path d="M10 21 L20 12 L30 21 V30 H10 Z" fill="#F4C055" fill-opacity="0.45" stroke="#435622" stroke-width="1.8" stroke-linejoin="round"/>
      <rect x="17" y="23" width="6" height="7" rx="1.5" fill="#F28C28" stroke="#435622" stroke-width="1.5"/>
      <circle cx="29" cy="11" r="3" fill="#F28C28"/>
    </svg>`,
    theory: `<svg viewBox="0 0 40 40" class="${sizeClass} shrink-0" aria-hidden="true">
      <rect x="2" y="2" width="36" height="36" rx="12" fill="#EBF5F3" stroke="#B9DED7" stroke-width="1.5"/>
      <path d="M9 13 C9 11.3 10.3 10 12 10 H20 V29 H12 C10.3 29 9 27.7 9 26 Z" fill="#0F766E" fill-opacity="0.22" stroke="#0F766E" stroke-width="1.7" stroke-linejoin="round"/>
      <path d="M31 13 C31 11.3 29.7 10 28 10 H20 V29 H28 C29.7 29 31 27.7 31 26 Z" fill="#FFFDF8" stroke="#0F766E" stroke-width="1.7" stroke-linejoin="round"/>
      <path d="M23 15 H27.5 M23 19 H27.5 M23 23 H26" stroke="#C2592B" stroke-width="1.6" stroke-linecap="round"/>
    </svg>`,
    flashcards: `<svg viewBox="0 0 40 40" class="${sizeClass} shrink-0" aria-hidden="true">
      <rect x="2" y="2" width="36" height="36" rx="12" fill="#FFF5E6" stroke="#F6D2A2" stroke-width="1.5"/>
      <rect x="11" y="14" width="20" height="15" rx="3" fill="#F4C055" fill-opacity="0.35" stroke="#B45A08" stroke-width="1.6" transform="rotate(6 21 21)"/>
      <rect x="9" y="12" width="20" height="15" rx="3" fill="#FFFDF8" stroke="#B45A08" stroke-width="1.7"/>
      <circle cx="13" cy="16" r="1.7" fill="#F28C28"/>
      <path d="M17 17 H25 M13 22 H24" stroke="#B45A08" stroke-width="1.6" stroke-linecap="round"/>
    </svg>`,
    quiz: `<svg viewBox="0 0 40 40" class="${sizeClass} shrink-0" aria-hidden="true">
      <rect x="2" y="2" width="36" height="36" rx="12" fill="#EEF6FF" stroke="#C4DCF8" stroke-width="1.5"/>
      <rect x="10" y="9" width="20" height="23" rx="3.5" fill="#FFFDF8" stroke="#1E568E" stroke-width="1.7"/>
      <rect x="15" y="7" width="10" height="4" rx="2" fill="#93C5FD" stroke="#1E568E" stroke-width="1.5"/>
      <path d="M14 19 L17 22 L23 15.5" fill="none" stroke="#377740" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M14 26 H25" stroke="#1E568E" stroke-width="1.7" stroke-linecap="round"/>
    </svg>`,
    reading: `<svg viewBox="0 0 40 40" class="${sizeClass} shrink-0" aria-hidden="true">
      <rect x="2" y="2" width="36" height="36" rx="12" fill="#EEF9F1" stroke="#C0E5CA" stroke-width="1.5"/>
      <rect x="9" y="10" width="17" height="21" rx="3" fill="#FFFDF8" stroke="#29693A" stroke-width="1.7"/>
      <path d="M13 15 H22 M13 19 H22 M13 23 H19" stroke="#29693A" stroke-width="1.6" stroke-linecap="round"/>
      <circle cx="26.5" cy="24.5" r="5" fill="#C5E9CE" stroke="#29693A" stroke-width="1.7"/>
      <path d="M30.2 28.2 L33 31" stroke="#29693A" stroke-width="2" stroke-linecap="round"/>
    </svg>`,
    writing: `<svg viewBox="0 0 40 40" class="${sizeClass} shrink-0" aria-hidden="true">
      <rect x="2" y="2" width="36" height="36" rx="12" fill="#F5F0FF" stroke="#D8C9FA" stroke-width="1.5"/>
      <path d="M11 29 L14 21 L25.5 9.5 C26.6 8.4 28.4 8.4 29.5 9.5 L30.5 10.5 C31.6 11.6 31.6 13.4 30.5 14.5 L19 26 Z" fill="#C4B5FD" fill-opacity="0.45" stroke="#5D42A3" stroke-width="1.7" stroke-linejoin="round"/>
      <path d="M23 12 L28 17" stroke="#5D42A3" stroke-width="1.6"/>
      <path d="M11 31 H29" stroke="#5D42A3" stroke-width="1.6" stroke-linecap="round" stroke-dasharray="2 3"/>
    </svg>`,
    speaking: `<svg viewBox="0 0 40 40" class="${sizeClass} shrink-0" aria-hidden="true">
      <rect x="2" y="2" width="36" height="36" rx="12" fill="#FFF1F3" stroke="#FBC7D1" stroke-width="1.5"/>
      <rect x="16" y="9" width="8" height="13" rx="4" fill="#FDA4AF" fill-opacity="0.55" stroke="#BE123C" stroke-width="1.7"/>
      <path d="M12 19 A8 8 0 0 0 28 19" fill="none" stroke="#BE123C" stroke-width="1.8" stroke-linecap="round"/>
      <path d="M20 27 V31 M16 31 H24" stroke="#BE123C" stroke-width="1.8" stroke-linecap="round"/>
    </svg>`,
    exam: `<svg viewBox="0 0 40 40" class="${sizeClass} shrink-0" aria-hidden="true">
      <rect x="2" y="2" width="36" height="36" rx="12" fill="#FFF3E0" stroke="#F7CE97" stroke-width="1.5"/>
      <circle cx="20" cy="22" r="9.5" fill="#FDE68A" fill-opacity="0.45" stroke="#C2592B" stroke-width="1.8"/>
      <path d="M17 9 H23 M20 9 V12.5 M20 17 V22 L23.5 24" stroke="#C2592B" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`,
    sketchpad: `<svg viewBox="0 0 40 40" class="${sizeClass} shrink-0" aria-hidden="true">
      <rect x="2" y="2" width="36" height="36" rx="12" fill="#F1F7E7" stroke="#C7DF9F" stroke-width="1.5"/>
      <rect x="9" y="10" width="22" height="18" rx="3" fill="#FFFDF8" stroke="#435622" stroke-width="1.7"/>
      <path d="M13 22 C15 16, 19 25, 22 17 C24 13, 26 20, 28 18" fill="none" stroke="#F28C28" stroke-width="2" stroke-linecap="round"/>
      <path d="M15 28 L12 32 M25 28 L28 32" stroke="#435622" stroke-width="1.8" stroke-linecap="round"/>
    </svg>`
  };
  return stickers[skill] || stickers.theory;
}

/**
 * Decorative pastel Japanese washi-tape accent strip.
 */
export function renderWashiTape(variant = "honey", extraClass = "") {
  const palette = {
    honey: "bg-[#F9D98C]/75 border-[#E5BE63]/50",
    olive: "bg-[#C7DC9B]/75 border-[#9FBD6B]/50",
    teal: "bg-[#B5E5DC]/75 border-[#82C9BC]/50",
    coral: "bg-[#FBC9BE]/75 border-[#E8A394]/50",
    lavender: "bg-[#DDD1FB]/75 border-[#BFAEEB]/50"
  };
  const tone = palette[variant] || palette.honey;
  return `<span aria-hidden="true" class="nyan-washi-tape ${tone} ${extraClass}"></span>`;
}
