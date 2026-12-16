---
version: "3.0"
name: "PEN_ENGLISH — Nyan Study Desk Edition (Cozy Japanese Stationery)"
inspiredBy:
  - "https://getdesign.md/design-md/airbnb"
  - "https://getdesign.md/design-md/clay"
  - "https://getdesign.md/design-md/basecamp"
  - "Hobonichi Techo & Studio Ghibli Cozy Lofi Study Desk"
description: >-
  Cozy Japanese Stationery & Lofi Study Desk EdTech workspace for PEN_ENGLISH (PEN301 / Connectivity 2).
  Features a fixed collapsible Olive-Green Left Sidebar (#435622) with Honey Gold active pills (#F4C055),
  Warm Cream paper canvas (#FFFAF0), Hobonichi dot-grid & washi-tape cards, bespoke offline watercolor
  Nyan cat illustrations (public/illustrations/*.webp), Duotone SVG icon sprite + 9 illustrated skill
  stickers, 4 local Vietnamese-complete fonts (Quicksand Display + Be Vietnam Pro Body + Patrick Hand
  Notes + JetBrains Mono), Ring-bound Tangochō vocabulary flashcards, and an interactive vector Nyan
  Sketchpad (saved per Unit in localStorage with PNG export).

colors:
  # Core Surfaces (High-Contrast Warm Stone Canvas + Pure White Bento Cards)
  canvas: "#F3EFE7"
  canvas-warm: "#EFE9DD"
  surface: "#FFFFFF"
  surface-soft: "#FAF7F0"
  surface-sand: "#ECE5D6"
  surface-dark: "#1E241E"
  surface-dark-elevated: "#2A312A"

  # Brand & Primary Action (Honey Apricot — warm, energetic, never harsh)
  primary: "#F28C28"
  primary-hover: "#E27B18"
  primary-active: "#C8670E"
  primary-soft: "#FFF5E6"
  primary-border: "#FBD8A8"
  on-primary: "#FFFFFF"

  # Ink & Readability Hierarchy (Warm Deep Espresso — softer than pure #000)
  ink: "#1E241E"
  ink-strong: "#2C342C"
  body: "#424B42"
  muted: "#656F64"
  muted-soft: "#8B9489"

  # Borders & Rings (Airbnb hairline softness)
  hairline: "#EAE2D2"
  hairline-soft: "#F2ECE0"
  border-strong: "#D8CCB6"
  ring-focus: "rgba(242, 140, 40, 0.32)"

  # Playful Pastel Skill Tints (Clay-inspired semantic color coding)
  skill-vocab-bg: "#FFF5E6"
  skill-vocab-border: "#FBD8A8"
  skill-vocab-ink: "#B45A08"

  skill-theory-bg: "#EEF6FF"
  skill-theory-border: "#C9E0FA"
  skill-theory-ink: "#1E568E"

  skill-reading-bg: "#EEF9F1"
  skill-reading-border: "#C5E9CE"
  skill-reading-ink: "#29693A"

  skill-writing-bg: "#F5F0FF"
  skill-writing-border: "#DDD0FB"
  skill-writing-ink: "#5D42A3"

  skill-exam-bg: "#FFF1F3"
  skill-exam-border: "#FECDD5"
  skill-exam-ink: "#BE123C"

  # Semantic Feedback & Basecamp Marker Highlight
  success: "#3F8E4F"
  success-soft: "#ECF8EF"
  warning: "#D97706"
  warning-soft: "#FFF8E1"
  error: "#DC3553"
  error-soft: "#FFF0F2"
  marker-yellow: "#FFE27A"

typography:
  display-xl:
    fontFamily: "'Be Vietnam Pro', Inter, system-ui, sans-serif"
    fontSize: "36px"
    fontWeight: 800
    lineHeight: 1.16
    letterSpacing: "-0.028em"
  display-lg:
    fontFamily: "'Be Vietnam Pro', Inter, system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 800
    lineHeight: 1.22
    letterSpacing: "-0.022em"
  title-lg:
    fontFamily: "'Be Vietnam Pro', Inter, system-ui, sans-serif"
    fontSize: "21px"
    fontWeight: 800
    lineHeight: 1.3
    letterSpacing: "-0.015em"
  title-md:
    fontFamily: "'Be Vietnam Pro', Inter, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 700
    lineHeight: 1.38
    letterSpacing: "-0.01em"
  body-md:
    fontFamily: "'Be Vietnam Pro', Inter, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.65
    letterSpacing: "0"
  body-sm:
    fontFamily: "'Be Vietnam Pro', Inter, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 500
    lineHeight: 1.55
    letterSpacing: "0"
  caption:
    fontFamily: "'Be Vietnam Pro', Inter, system-ui, sans-serif"
    fontSize: "12.5px"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "0.005em"
  micro-caps:
    fontFamily: "'Be Vietnam Pro', Inter, system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 800
    lineHeight: 1.2
    letterSpacing: "0.06em"
  mono-ipa:
    fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace"
    fontSize: "14px"
    fontWeight: 600
    lineHeight: 1.5
    letterSpacing: "0"
  button:
    fontFamily: "'Be Vietnam Pro', Inter, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "-0.005em"

rounded:
  xs: "8px"
  sm: "12px"
  md: "16px"
  lg: "22px"
  xl: "28px"
  pill: "9999px"

spacing:
  xxs: "4px"
  xs: "8px"
  sm: "12px"
  md: "16px"
  lg: "24px"
  xl: "32px"
  xxl: "48px"

elevation:
  ring: "0 0 0 1px rgba(42, 36, 24, 0.07)"
  card: "0 1px 2px rgba(42, 36, 24, 0.04), 0 8px 24px -10px rgba(68, 52, 26, 0.09)"
  card-hover: "0 2px 6px rgba(42, 36, 24, 0.06), 0 14px 32px -12px rgba(68, 52, 26, 0.14)"
  pill: "0 2px 8px -2px rgba(68, 52, 26, 0.10), 0 0 0 1px rgba(42, 36, 24, 0.06)"
  popover: "0 18px 44px -12px rgba(34, 28, 18, 0.18), 0 0 0 1px rgba(42, 36, 24, 0.07)"
  tactile-primary: "0 3px 0 #C8670E, 0 8px 18px -6px rgba(242, 140, 40, 0.42)"
  tactile-neutral: "0 2px 0 #DDD2BC, 0 4px 10px -4px rgba(68, 52, 26, 0.08)"

components:
  top-nav:
    height: "68px"
    backgroundColor: "rgba(255, 252, 245, 0.94)"
    borderBottom: "1px solid {colors.hairline}"
  study-sheet-card:
    backgroundColor: "{colors.surface}"
    border: "1px solid {colors.hairline}"
    rounded: "{rounded.xl}"
    shadow: "{elevation.card}"
    padding: "24px"
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.md}"
    shadow: "{elevation.tactile-primary}"
    minHeight: "44px"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    border: "1px solid {colors.hairline}"
    rounded: "{rounded.md}"
    shadow: "{elevation.tactile-neutral}"
    minHeight: "44px"
  pill-badge:
    rounded: "{rounded.pill}"
    padding: "4px 12px"
    typography: "{typography.caption}"
  mobile-bottom-nav:
    backgroundColor: "rgba(255, 255, 255, 0.96)"
    rounded: "24px 24px 0 0"
    borderTop: "1px solid {colors.hairline}"
    itemMinHeight: "48px"
---

## 1. Overview & Visual Philosophy

`nyanpen301` is a **Warm Playful Modern** learning companion designed to feel welcoming on minute 1 and calm on minute 60. Rather than sterile gray SaaS dashboards or fatiguing retro wireframe grids, the interface blends three proven principles from `getdesign.md`:

1. **Airbnb Generosity & Pill Geometry:** Generous whitespace, pill-shaped interactive controls (`rounded-full`), softly curved cards (`22px–28px`), and multi-layered subtle shadow rings that let content breathe.
2. **Clay Playful Warmth & Pastel Skill Coding:** A cozy cream canvas (`#FFFCF5`) paired with cute Nyan mascot touches and clear pastel tints per study skill (Vocab Peach, Theory Sky, Reading Mint, Writing Lavender, Exam Rose) so learners instantly recognize where they are.
3. **Basecamp Calm Study Sheets & Marker Highlights:** Floating pure-white paper cards (`#FFFFFF`) for active reading/testing, eliminating busy background grid noise, while warm yellow highlighter strokes (`#FFE27A`) draw eyes directly to exam traps and formulas.

---

## 2. Color Palette & Skill Coding

- **Canvas & Sheet Contrast:** Always place `#FFFFFF` study sheets on top of `#FFFCF5` / `#FAF5EB` warm canvas so card boundaries read naturally without heavy dark outlines.
- **Single Primary Action Voltage:** Honey Apricot (`#F28C28`) carries the primary CTA on every screen ("Tiếp tục học", "Bắt đầu", "Nộp bài"). Never put two competing saturated primary buttons side by side.
- **Skill Color Language (Consistent across Dashboard, Nav, Practice & Badges):**
  - **Từ vựng & SRS:** Warm Peach / Honey (`#FFF5E6` tint, `#B45A08` text)
  - **Lý thuyết & Ngữ pháp:** Soft Sky (`#EEF6FF` tint, `#1E568E` text)
  - **Đọc hiểu:** Fresh Mint / Leaf (`#EEF9F1` tint, `#29693A` text)
  - **Luyện Viết:** Gentle Lavender (`#F5F0FF` tint, `#5D42A3` text)
  - **Phòng Thi Ảo & Bẫy thi:** Coral Rose (`#FFF1F3` tint, `#BE123C` text)
- **Color-Blind Safe States:** Every interactive state (Selected, Correct, Wrong, Flagged) pairs color with an explicit icon or letter/status badge.

---

## 3. Typography & Vietnamese Readability

- **Primary Face:** `Be Vietnam Pro` (bundled locally in `.woff2` — 0 CDN delay) for full Vietnamese diacritic balance.
- **Monospace Face:** `JetBrains Mono` strictly for IPA transcriptions (`/ˌæk.sɪˈden.təl/`), grammar formula tokens, countdown timers (`tabular-nums`), and keyboard keycaps.
- **Reading Comfort:** Base body is `16px` with `line-height: 1.65` on reading passages and theory cards; active reading/question columns stay within `max-w-3xl` to prevent eye fatigue.
- **Calm Heading Scale:** Display headings use tight tracking (`-0.02em`) and weight `800` sparingly; card titles stay warm and crisp (`17px–21px`), never screaming all-caps sentences.

---

## 4. Surfaces, Elevation & Depth

- **Goodbye Background Grid Clutter:** Replace the full-page `32px` grid lines with an ultra-subtle warm cream ambient backdrop (soft radial honey/mint glow at top corners, < 4% saturation) so 45-minute study sessions feel effortless on the eyes.
- **Stacked Shadow Rings (Airbnb / Basecamp style):** Cards gain lift through a crisp `1px` warm hairline border (`#EAE2D2`) combined with a soft multi-stop ambient shadow instead of thick `2px` hard drop borders.
- **Interactive Lift:** Clickable cards (Unit decks, Skill hubs, Exam presets) respond on hover with a gentle `-2px` translate and elevated warm shadow (`transition: 180ms cubic-bezier(0.22, 1, 0.36, 1)`).

---

## 5. Shapes & Tactile Components

- **Primary CTA (`.tactile-btn-honey`):** Rounded `16px` (or `pill` in compact toolbars), warm Honey Apricot fill (`#F28C28`), crisp `3px` tactile bottom lip (`#C8670E`) + soft honey ambient glow that presses down cleanly (`translateY(2px)`).
- **Secondary Button (`.tactile-btn`):** Crisp white surface, warm hairline border, subtle `2px` sand lip; turns soft cream on hover.
- **Floating Segmented Pill Nav:** Desktop navigation sits inside a cohesive soft sand pill container (`bg-cream-sand/75 p-1 rounded-full`) with the active tab popping forward as a crisp white floating pill (`shadow-nyan-pill`) — inspired by Airbnb & Clay nav bars.
- **Modals & Drawers:** `rounded-[28px]`, calm warm header strip, generous `24px` body padding, smooth scale-in (`animate-fade-slide`), and `Esc` dismissal.
- **Mobile Bottom Navigation:** Floating-feel frosted white dock (`md:hidden`) with `48px` tap targets, clear icon + Vietnamese label, and active pill indicator for effortless 1-handed study.

---

## 6. Layout, Accessibility & Anti-Patterns

- **Touch Targets:** Minimum `44px` height on primary actions, answer options, and mobile nav buttons (`>= 38px` for compact unit pills).
- **Zero Horizontal Overflow:** Verified across `1440×900`, `1280×800`, `768×1024`, and `390×844`.
- **Reduced Motion:** Respect `@media (prefers-reduced-motion: reduce)` by disabling translate/bounce transitions cleanly.
- **Strict Anti-Patterns (Never Do):**
  - Never wrap every bullet item inside its own bordered white box ("box-in-box fatigue").
  - Never use harsh `#000000` dark blocks for grammar formulas inside warm cream pages.
  - Never put `backdrop-blur` on large scrolling sticky bars that degrade FPS on tablets/mobile.
  - Never leak answers, explanations, or Unit badges while `activeExam.status === "in_progress"`.
