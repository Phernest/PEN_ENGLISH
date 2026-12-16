import "./styles/app.css";
import { db, ensureDatasets, areDatasetsReady, preloadCoreDatasets } from "./core/data-loader.js";
import {
  appState,
  uiState,
  appHooks,
  defaultState,
  replaceAppState,
  getTodayStr,
  touchStreak,
  saveState,
  setStateSavedListener,
  setStateCloudSyncListener,
  getAllVocabCards,
  getTotalVocabCount
} from "./core/store.js";
import { initSupabaseAuth, subscribeAuth } from "./core/supabase.js";
import { pullAndMergeFromCloud, scheduleCloudSync, resetSyncSession, subscribeSyncStatus } from "./core/sync.js";
import { updateAccountHeaderUi, openAuthModal, closeAuthModal, renderAuthModalBody } from "./core/auth-ui.js";
import { lookupVocabAudioAndIpa } from "./core/vocab-lookup.js";
import { updateNavDueBadge, applySrsRating } from "./core/srs.js";
import {
  playKeyClick,
  playCorrectSound,
  playWrongSound,
  playFlipSound,
  speakEnglish,
  updateSoundToggleUi,
  toggleSoundPopover
} from "./core/audio.js";
import { mountIconSprite, showToast, renderLoadingSkeleton } from "./core/dom.js";

// Cached lazy-loaded view modules
const viewCache = {};

async function loadViewModule(name) {
  if (viewCache[name]) return viewCache[name];
  let mod;
  switch (name) {
    case "dashboard":
      mod = await import("./views/dashboard.js");
      break;
    case "mindmap":
      mod = await import("./views/mindmap.js");
      break;
    case "theory":
      mod = await import("./views/theory.js");
      appHooks.buildTheoryUnitMarkup = mod.buildTheoryUnitMarkup;
      appHooks.closeTheoryDrawer = mod.closeTheoryDrawer;
      break;
    case "flashcards":
      mod = await import("./views/flashcards.js");
      appHooks.buildFlashcardQueue = mod.buildFlashcardQueue;
      break;
    case "quiz":
      mod = await import("./views/quiz.js");
      break;
    case "reading":
      mod = await import("./views/reading.js");
      break;
    case "writing":
      mod = await import("./views/writing.js");
      break;
    case "speaking":
      mod = await import("./views/speaking.js");
      break;
    case "exam":
      mod = await import("./views/exam.js");
      appHooks.syncExamTimer = mod.syncExamTimer;
      break;
    case "sketchpad":
      mod = await import("./views/sketchpad.js");
      break;
    default:
      throw new Error(`Unknown view: ${name}`);
  }
  viewCache[name] = mod;
  return mod;
}

const TAB_DATASETS = {
  dashboard: ["study-plan"],
  theory: ["workbook", "theory", "vocab"],
  flashcards: ["vocab"],
  quiz: ["quiz"],
  reading: ["reading"],
  writing: ["writing", "vocab"],
  speaking: ["speaking"],
  exam: ["exam", "fe-clones", "quiz", "reading"],
  sketchpad: []
};

const VALID_TABS = new Set(["dashboard", "mindmap", "theory", "flashcards", "quiz", "reading", "writing", "speaking", "exam", "sketchpad", "dictionary", "practice"]);

const TAB_BREADCRUMBS = {
  dashboard: "Góc học tập Nyan",
  theory: "Lý thuyết PEN301",
  flashcards: "Sổ từ vựng & SRS",
  quiz: "Trắc nghiệm (500 câu)",
  reading: "Đọc hiểu (10 bài)",
  writing: "Xưởng Luyện Viết (52 đề)",
  speaking: "Phòng Speaking (U1–8)",
  exam: "Phòng Thi Ảo (PT2 & FE • 25p)",
  sketchpad: "Bảng vẽ Nyan Sketchpad"
};

const FC_SUBVIEW_BREADCRUMBS = {
  hub: "Từ vựng.",
  srs_review: "Từ vựng. / Ôn tập SRS",
  study: "Từ vựng. / Học theo Unit",
  dictionary: "Từ vựng. / Tra cứu IPA"
};

export function updateWorkspaceBreadcrumb(label) {
  const bcEl = document.getElementById("workspaceBreadcrumb");
  if (!bcEl) return;
  if (uiState.currentTab === "dashboard") {
    const profileName = (appState.studentProfile?.fullName || "").trim();
    bcEl.textContent = profileName ? `Chào ${profileName}` : "Chào bạn, cùng học PEN301 nhé!";
    return;
  }
  if (label) bcEl.textContent = label;
}

export function syncSidebarSubNav() {
  const tab = uiState.currentTab;
  const subVocab = document.getElementById("sbSubVocab");
  if (tab === "theory") {
    const uObj = (db.WORKBOOK_UNITS || []).find(u => u.unitId === uiState.activeTheoryUnit);
    updateWorkspaceBreadcrumb(uObj ? `Lý thuyết. / Unit ${uObj.unitId}: ${uObj.title}` : "Lý thuyết.");
  }
  if (subVocab) {
    const showV = tab === "flashcards";
    subVocab.classList.toggle("hidden", !showV);
    if (showV) {
      const sv = uiState.fcState?.subView || "hub";
      subVocab.querySelectorAll("[data-sb-fc-view]").forEach(btn => {
        btn.classList.toggle("is-active", btn.dataset.sbFcView === sv);
      });
      updateWorkspaceBreadcrumb(FC_SUBVIEW_BREADCRUMBS[sv] || TAB_BREADCRUMBS.flashcards);
    }
  }
}

export function syncSidebarExamFocus() {
  const inLiveExam = uiState.currentTab === "exam" && appState.activeExam?.status === "in_progress";
  document.body.classList.toggle("exam-focus-mode", inLiveExam);
}

export function updateSidebarProgressUi() {
  const answeredQ = Object.keys(appState.quizProgress || {}).length;
  const learnedV = Object.values(appState.srs || {}).filter(s => s && s.lastReviewed).length;
  const answeredR = Object.keys(appState.readingProgress || {}).length;
  const totalUnitsWeight = 500 + getTotalVocabCount() + (db.TOTAL_READING_QUESTIONS || 50);
  const doneTotal = answeredQ + learnedV + answeredR;
  const rawPct = Math.round((doneTotal / totalUnitsWeight) * 100);
  const pct = doneTotal > 0 && rawPct === 0 ? 1 : Math.min(100, rawPct);
  const pctEl = document.getElementById("sbOverallPct");
  const barEl = document.getElementById("sbOverallBar");
  const streakEl = document.getElementById("sbStreakLine");
  if (pctEl) pctEl.textContent = `${pct}%`;
  if (barEl) barEl.style.width = `${pct}%`;
  if (streakEl) streakEl.textContent = `Chuỗi ${appState.streak?.count || 0} ngày • ${learnedV} từ SRS`;
}

let pendingNavToken = 0;

export async function switchTab(tab, opts = {}) {
  if (!VALID_TABS.has(tab)) tab = "dashboard";
  if (tab === "mindmap") tab = "theory";
  if (tab === "practice") {
    tab = uiState.lastPracticeTab || "quiz";
  }
  if (tab === "quiz" || tab === "reading" || tab === "writing" || tab === "speaking") {
    uiState.lastPracticeTab = tab;
  }
  if (tab === "dictionary") {
    uiState.fcState.subView = "dictionary";
    tab = "flashcards";
  }
  const token = ++pendingNavToken;
  uiState.currentTab = tab;

  // Sync URL hash for native browser Back/Forward & F5 persistence
  // NEVER clobber OAuth callback tokens (#access_token=...) before Supabase parses them!
  if (!opts.fromHash && typeof window !== "undefined") {
    const hasOAuthHash = /(?:access_token=|refresh_token=|provider_token=)/.test(window.location.hash || "");
    const desiredHash = `#${tab}`;
    if (!hasOAuthHash && window.location.hash !== desiredHash) {
      try {
        if (opts.replaceHash) {
          window.history.replaceState(null, "", desiredHash);
        } else {
          window.history.pushState(null, "", desiredHash);
        }
      } catch (e) {
        // Fallback for restricted file:// environments
        window.location.hash = desiredHash;
      }
    }
  }

  document.querySelectorAll(".app-view").forEach(v => v.classList.add("hidden"));
  const target = document.getElementById(`view-${tab}`);
  if (target) target.classList.remove("hidden");

  document.querySelectorAll(".nav-btn").forEach(btn => {
    const active = btn.dataset.tab === tab;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-current", active ? "page" : "false");
    if (active) {
      const grp = btn.closest(".sb-group");
      if (grp && grp.classList.contains("is-group-collapsed")) {
        grp.classList.remove("is-group-collapsed");
        grp.querySelector(".sb-group-hdr")?.setAttribute("aria-expanded", "true");
      }
    }
  });
  updateWorkspaceBreadcrumb(TAB_BREADCRUMBS[tab] || "PEN_ENGLISH");
  syncSidebarSubNav();
  // Show Quick-Theory Cat Pill inside Header during Quiz & Reading (Zero floating overlap!)
  const catBtn = document.getElementById("floatingCatBtn");
  if (catBtn) {
    const showCat = tab === "quiz" || tab === "reading";
    catBtn.classList.toggle("hidden", !showCat);
    catBtn.classList.toggle("inline-flex", showCat);
  }
  const headerSketchBtn = document.getElementById("headerSketchBtn");
  if (headerSketchBtn) {
    const inLiveExam = tab === "exam" && appState.activeExam?.status === "in_progress";
    headerSketchBtn.classList.toggle("hidden", inLiveExam || tab === "sketchpad");
  }
  syncSidebarExamFocus();

  document.querySelectorAll(".mobile-nav-btn").forEach(btn => {
    const active = btn.dataset.tab === tab;
    const isExam = btn.dataset.tab === "exam";
    btn.className = `mobile-nav-btn w-full text-left px-4 py-3 rounded-2xl text-base flex items-center gap-3 ${
      active
        ? (isExam ? "font-extrabold bg-honey-500 text-white border border-honey-500 shadow-sm" : "font-bold bg-honey-50 text-honey-600 border border-honey-100")
        : (isExam ? "font-extrabold bg-honey-50 text-honey-700 border border-honey-200 hover:bg-honey-100" : "font-bold text-ink-700 hover:bg-cream-sand/60")
    }`;
  });
  const mobNav = document.getElementById("mobileNav");
  if (mobNav) mobNav.classList.add("hidden");

  // Sync Mobile Bottom Navigation active state (exact 5-pillar parity with Desktop Sidebar)
  document.querySelectorAll(".mobile-bottom-nav-btn").forEach(btn => {
    const isPractice = btn.dataset.bpractice === "true";
    const isTheory = btn.dataset.btheory === "true";
    const active = btn.dataset.btab === tab
      || (isTheory && (tab === "theory" || tab === "mindmap"))
      || (isPractice && (tab === "quiz" || tab === "reading" || tab === "writing" || tab === "speaking"));
    const isExam = btn.dataset.btab === "exam";
    btn.className = `mobile-bottom-nav-btn min-h-[48px] rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[11px] transition ${
      active
        ? (isExam ? "font-extrabold bg-honey-500 text-white shadow-xs" : "font-extrabold bg-honey-50 text-honey-700 border border-honey-200")
        : "font-bold text-ink-500 hover:text-ink-900"
    }`;
  });

  const needed = TAB_DATASETS[tab] || [];
  const isInstantReady = !!viewCache[tab] && areDatasetsReady(needed);
  let skeletonTimer = null;
  if (target && !target.innerHTML.trim() && !isInstantReady) {
    skeletonTimer = setTimeout(() => {
      if (token === pendingNavToken && !target.innerHTML.trim()) {
        renderLoadingSkeleton(target);
      }
    }, 110);
  }

  try {
    const [mod] = isInstantReady
      ? [viewCache[tab]]
      : await Promise.all([loadViewModule(tab), ensureDatasets(needed)]);
    if (skeletonTimer) clearTimeout(skeletonTimer);
    if (token !== pendingNavToken) return; // superseded by faster click

    if (tab === "dashboard") mod.renderDashboard();
    else if (tab === "mindmap") mod.renderMindMap();
    else if (tab === "quiz") mod.renderQuiz();
    else if (tab === "reading") mod.renderReading();
    else if (tab === "writing") mod.renderWriting();
    else if (tab === "speaking") mod.renderSpeaking();
    else if (tab === "theory") mod.renderTheory();
    else if (tab === "flashcards") {
      if (uiState.fcState.subView === "study" && uiState.fcState.deckFilter === "srs_due") {
        mod.openSrsReviewSession();
      } else if (uiState.fcState.subView === "study") {
        mod.buildFlashcardQueue(false);
        mod.renderFlashcards();
      } else {
        mod.renderFlashcards();
      }
    } else if (tab === "exam") mod.renderExam();
    else if (tab === "sketchpad") mod.renderSketchpad();

    if (viewCache.exam) viewCache.exam.syncExamTimer();
    syncSidebarExamFocus();
    updateSidebarProgressUi();
    updateNavDueBadge();
    window.scrollTo({ top: 0, behavior: "smooth" });
  } catch (err) {
    console.error("Failed loading tab:", tab, err);
    showToast("Không thể tải dữ liệu mục này. Hãy kiểm tra lại kết nối hoặc tải lại trang.", "error");
  }
}

// Register cross-view hooks
appHooks.switchTab = switchTab;
appHooks.setBreadcrumb = updateWorkspaceBreadcrumb;
appHooks.syncSidebarSubNav = syncSidebarSubNav;
appHooks.ensureTheoryModule = async () => {
  await Promise.all([loadViewModule("theory"), ensureDatasets(["theory"])]);
};
appHooks.openTheoryDrawer = async (unit = 1) => {
  const [mod] = await Promise.all([loadViewModule("theory"), ensureDatasets(["theory", "vocab"])]);
  mod.openTheoryDrawer(unit);
};
appHooks.closeTheoryDrawer = () => {
  if (viewCache.theory) viewCache.theory.closeTheoryDrawer();
  else {
    document.getElementById("theoryDrawerBackdrop")?.classList.add("hidden");
    document.getElementById("theoryDrawer")?.classList.add("translate-x-full", "invisible", "pointer-events-none");
  }
};
appHooks.openSketchpadDrawer = async (boardId) => {
  const mod = await loadViewModule("sketchpad");
  mod.openSketchpadDrawer(boardId);
};
appHooks.closeSketchpadDrawer = () => {
  if (viewCache.sketchpad) viewCache.sketchpad.closeSketchpadDrawer();
  else {
    document.getElementById("sketchpadDrawerBackdrop")?.classList.add("hidden");
    document.getElementById("sketchpadDrawer")?.classList.add("translate-x-full", "invisible", "pointer-events-none");
  }
};
appHooks.buildFlashcardQueue = (resetBatchIdx = false) => {
  if (viewCache.flashcards) {
    viewCache.flashcards.buildFlashcardQueue(resetBatchIdx);
  } else {
    if (resetBatchIdx) uiState.fcState.batchIdx = 0;
    uiState.fcState.batchIds = [];
  }
};

// Local Data Modal
function openDataModal() {
  const modal = document.getElementById("dataModal");
  modal.classList.remove("hidden");
  modal.classList.add("flex");
  document.getElementById("resetConfirmBox").classList.add("hidden");
  const kb = (JSON.stringify(appState).length / 1024).toFixed(1);
  const updated = new Date(appState.updatedAt || Date.now()).toLocaleString("vi-VN");
  const sketchCount = Object.values(appState.sketchpads || {}).filter(b => b && ((b.strokes && b.strokes.length) || (b.stickers && b.stickers.length))).length;
  document.getElementById("storageStatsBox").innerHTML = `
    <div><strong>Trạng thái:</strong> Lưu tự động tại máy người dùng</div>
    <div><strong>Dung lượng:</strong> ${kb} KB • <strong>Cập nhật:</strong> ${updated}</div>
    <div><strong>Đã lưu:</strong> ${Object.keys(appState.quizProgress).length} câu trắc nghiệm, ${Object.keys(appState.readingProgress).length} câu đọc hiểu, ${Object.keys(appState.srs).length} thẻ SRS, ${(appState.examHistory || []).length} đề thi ảo, ${Object.keys(appState.writingDrafts || {}).length} bài Writing, ${sketchCount} trang Bảng vẽ</div>
  `;
}

function closeDataModal() {
  const modal = document.getElementById("dataModal");
  modal.classList.add("hidden");
  modal.classList.remove("flex");
}

function exportBackupJson() {
  const blob = new Blob([JSON.stringify(appState, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `pen301_backup_${getTodayStr()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast("Đã tải xuống file sao lưu dữ liệu (.json)!", "success");
}

// Expose switchTab globally for quick debugging / QA
window.switchTab = switchTab;

document.addEventListener("DOMContentLoaded", async () => {
  mountIconSprite();
  setStateSavedListener(() => { updateNavDueBadge(); updateSidebarProgressUi(); });
  setStateCloudSyncListener(scheduleCloudSync);
  updateAccountHeaderUi();
  updateSidebarProgressUi();

  const applySidebarCollapsed = (collapsed) => {
    document.body.classList.toggle("sidebar-collapsed", collapsed);
    const expBtn = document.getElementById("sidebarExpandBtn");
    if (expBtn) {
      expBtn.classList.toggle("hidden", !collapsed);
      expBtn.classList.toggle("flex", collapsed);
    }
    try { localStorage.setItem("nyanpen301_sidebar_collapsed", collapsed ? "1" : "0"); } catch (e) {}
  };
  try {
    if (localStorage.getItem("nyanpen301_sidebar_collapsed") === "1") applySidebarCollapsed(true);
  } catch (e) {}
  document.getElementById("sidebarToggleBtn")?.addEventListener("click", () => applySidebarCollapsed(true));
  document.getElementById("sidebarExpandBtn")?.addEventListener("click", () => applySidebarCollapsed(false));
  document.getElementById("sidebarBrandBtn")?.addEventListener("click", () => switchTab("dashboard"));
  appHooks.syncSidebarExamFocus = syncSidebarExamFocus;

  // Collapsible Sidebar Section Groups (nyanenglish.com style)
  document.querySelectorAll(".sb-group-hdr").forEach(hdr => hdr.addEventListener("click", () => {
    const grp = hdr.closest(".sb-group");
    if (!grp) return;
    const willCollapse = !grp.classList.contains("is-group-collapsed");
    grp.classList.toggle("is-group-collapsed", willCollapse);
    hdr.setAttribute("aria-expanded", String(!willCollapse));
  }));

  // Sidebar Contextual Sub-Items (Từ vựng: Tổng quan / Ôn SRS / Học Unit / Tra cứu IPA)
  document.querySelectorAll("[data-sb-fc-view]").forEach(btn => btn.addEventListener("click", async () => {
    const sv = btn.dataset.sbFcView || "hub";
    uiState.fcState.subView = sv;
    if (sv === "srs_review") {
      uiState.fcState.deckFilter = "srs_due";
    } else if (sv === "study" && uiState.fcState.deckFilter === "srs_due") {
      uiState.fcState.deckFilter = "unit_1";
    }
    await switchTab("flashcards");
    if (sv === "srs_review" && viewCache.flashcards?.openSrsReviewSession) {
      viewCache.flashcards.openSrsReviewSession();
    }
    syncSidebarSubNav();
  }));

  document.getElementById("openAuthModalBtn")?.addEventListener("click", openAuthModal);
  document.getElementById("closeAuthModalBtn")?.addEventListener("click", closeAuthModal);

  subscribeSyncStatus(() => {
    updateAccountHeaderUi();
    const am = document.getElementById("authModal");
    if (am && !am.classList.contains("hidden")) renderAuthModalBody();
  });

  let lastMergedUid = null;
  subscribeAuth(async (event, session) => {
    updateAccountHeaderUi();
    if (session?.user && (event === "SIGNED_IN" || event === "INITIAL_SESSION")) {
      if (lastMergedUid !== session.user.id) {
        lastMergedUid = session.user.id;
        const ok = await pullAndMergeFromCloud(session.user);
        if (ok) {
          appHooks.buildFlashcardQueue(true);
          await switchTab(uiState.currentTab, { replaceHash: true });
          if (event === "SIGNED_IN") showToast("Đã gộp & đồng bộ tiến độ với Supabase!", "success");
        }
      }
    } else if (event === "SIGNED_OUT") {
      lastMergedUid = null;
      resetSyncSession();
      updateAccountHeaderUi();
    }
  });
  // Detect OAuth callback URL (#access_token=... or ?code=... or ?error=...)
  const rawHash = window.location.hash || "";
  const rawSearch = window.location.search || "";
  const hasOAuthCallback = /(?:access_token=|refresh_token=|error_description=)/.test(rawHash)
    || /[?&](?:code|error|error_description)=/.test(rawSearch);
  const urlParams = new URLSearchParams(rawSearch);
  const oauthErrDesc = urlParams.get("error_description") || new URLSearchParams(rawHash.replace(/^#/, "")).get("error_description");
  if (oauthErrDesc) {
    showToast(`Đăng nhập thất bại: ${oauthErrDesc}`, "error");
    try { window.history.replaceState(null, "", `${window.location.pathname}#dashboard`); } catch (e) {}
  }

  // If returning from Google OAuth, MUST await initSupabaseAuth() BEFORE switchTab()
  // so Supabase parses #access_token / ?code before hash routing updates to #dashboard!
  const authReadyPromise = initSupabaseAuth();
  if (hasOAuthCallback) {
    await authReadyPromise;
    try {
      if (window.location.search.includes("code=") || /(?:access_token=|refresh_token=)/.test(window.location.hash || "")) {
        window.history.replaceState(null, "", `${window.location.pathname}#dashboard`);
      }
    } catch (e) {}
  }

  document.getElementById("brandHomeBtn").addEventListener("click", () => switchTab("dashboard"));
  document.querySelectorAll(".nav-btn, .mobile-nav-btn").forEach(btn => btn.addEventListener("click", () => {
    if (!btn.dataset.tab) return;
    if (btn.dataset.tab === "flashcards") uiState.fcState.subView = "hub";
    switchTab(btn.dataset.tab);
  }));
  document.querySelectorAll(".mobile-bottom-nav-btn").forEach(btn => btn.addEventListener("click", () => {
    const t = btn.dataset.btab;
    if (!t) return;
    if (t === "flashcards") uiState.fcState.subView = "hub";
    switchTab(t);
  }));
  window.addEventListener("hashchange", () => {
    const hashTab = window.location.hash.replace(/^#/, "").trim();
    if (VALID_TABS.has(hashTab) && hashTab !== uiState.currentTab) {
      switchTab(hashTab, { fromHash: true });
    }
  });
  window.addEventListener("popstate", () => {
    const hashTab = window.location.hash.replace(/^#/, "").trim() || "dashboard";
    if (VALID_TABS.has(hashTab) && hashTab !== uiState.currentTab) {
      switchTab(hashTab, { fromHash: true });
    }
  });
  document.getElementById("mobileMenuBtn").addEventListener("click", () => {
    document.getElementById("mobileNav").classList.toggle("hidden");
  });

  const pracTrig = document.getElementById("desktopPracticeTrigger");
  const pracMenu = document.getElementById("desktopPracticeMenu");
  const pracWrap = document.getElementById("desktopPracticeWrap");
  if (pracTrig && pracMenu) {
    pracTrig.addEventListener("click", ev => {
      ev.stopPropagation();
      const willOpen = pracMenu.classList.contains("hidden");
      pracMenu.classList.toggle("hidden", !willOpen);
      pracTrig.setAttribute("aria-expanded", String(willOpen));
    });
    document.addEventListener("click", ev => {
      if (!pracMenu.classList.contains("hidden") && pracWrap && !pracWrap.contains(ev.target)) {
        pracMenu.classList.add("hidden");
        pracTrig.setAttribute("aria-expanded", "false");
      }
    });
  }
  document.querySelectorAll(".practice-menu-item").forEach(btn => btn.addEventListener("click", () => {
    if (pracMenu) pracMenu.classList.add("hidden");
    if (pracTrig) pracTrig.setAttribute("aria-expanded", "false");
    switchTab(btn.dataset.quickTab);
  }));

  document.getElementById("closeDiagnosticModalBtn")?.addEventListener("click", () => {
    if (viewCache.dashboard) viewCache.dashboard.closeDiagnosticModal();
    else {
      const m = document.getElementById("diagnosticModal");
      if (m) { m.classList.add("hidden"); m.classList.remove("flex"); }
    }
  });

  document.getElementById("floatingCatBtn").addEventListener("click", () => appHooks.openTheoryDrawer(uiState.drawerUnit));
  document.getElementById("floatingSketchBtn")?.addEventListener("click", () => appHooks.openSketchpadDrawer());
  document.getElementById("headerSketchBtn")?.addEventListener("click", () => appHooks.openSketchpadDrawer());
  document.getElementById("closeSketchpadDrawerBtn")?.addEventListener("click", () => appHooks.closeSketchpadDrawer());
  document.getElementById("sketchpadDrawerBackdrop")?.addEventListener("click", () => appHooks.closeSketchpadDrawer());
  document.getElementById("expandSketchpadBtn")?.addEventListener("click", () => {
    appHooks.closeSketchpadDrawer();
    switchTab("sketchpad");
  });
  document.getElementById("closeDrawerBtn").addEventListener("click", () => appHooks.closeTheoryDrawer());
  document.getElementById("theoryDrawerBackdrop").addEventListener("click", () => appHooks.closeTheoryDrawer());

  document.getElementById("openDataModalBtn").addEventListener("click", openDataModal);
  document.getElementById("closeDataModalBtn").addEventListener("click", closeDataModal);
  document.getElementById("exportDataBtn").addEventListener("click", exportBackupJson);

  document.getElementById("importDataInput").addEventListener("change", e => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (typeof parsed !== "object" || !parsed) throw new Error("Invalid");
        replaceAppState(parsed);
        closeDataModal();
        appHooks.buildFlashcardQueue(true);
        await switchTab(uiState.currentTab);
        showToast("Đã khôi phục dữ liệu thành công!", "success");
      } catch (err) {
        showToast("File sao lưu không hợp lệ.", "error");
      }
      e.target.value = "";
    };
    reader.readAsText(file);
  });

  document.getElementById("triggerResetBtn").addEventListener("click", () => {
    document.getElementById("resetConfirmBox").classList.remove("hidden");
  });
  document.getElementById("cancelResetBtn").addEventListener("click", () => {
    document.getElementById("resetConfirmBox").classList.add("hidden");
  });
  document.getElementById("confirmResetBtn").addEventListener("click", async () => {
    replaceAppState(defaultState());
    closeDataModal();
    appHooks.buildFlashcardQueue(true);
    await switchTab(uiState.currentTab);
    showToast("Đã đặt lại toàn bộ tiến độ học tập.", "info");
  });

  const closeCvModal = () => {
    const m = document.getElementById("customVocabModal");
    if (m) { m.classList.add("hidden"); m.classList.remove("flex"); }
    const stEl = document.getElementById("cvLookupStatus");
    if (stEl) { stEl.classList.add("hidden"); stEl.textContent = ""; }
  };
  document.getElementById("closeCustomVocabModalBtn").addEventListener("click", closeCvModal);
  document.getElementById("cancelCustomVocabBtn").addEventListener("click", closeCvModal);

  const runCvAutoLookup = async (silent = false) => {
    const en = (document.getElementById("cvEnInput")?.value || "").trim();
    const stEl = document.getElementById("cvLookupStatus");
    if (!en) {
      if (!silent) showToast("Hãy nhập từ tiếng Anh trước khi tra IPA.", "info");
      return null;
    }
    if (stEl) {
      stEl.textContent = "Đang tra IPA & link audio (cache Supabase / từ điển)...";
      stEl.className = "text-[11px] font-bold text-honey-700 mt-1";
    }
    const found = await lookupVocabAudioAndIpa(en);
    if (found) {
      const ipaEl = document.getElementById("cvIpaInput");
      const audUsEl = document.getElementById("cvAudioUsInput");
      const audUkEl = document.getElementById("cvAudioUkInput");
      if (ipaEl && !ipaEl.value.trim()) ipaEl.value = found.ipa_us || found.ipa_uk || "";
      if (audUsEl) audUsEl.value = found.audio_url_us || "";
      if (audUkEl) audUkEl.value = found.audio_url_uk || "";
      if (stEl) {
        const srcTag = found.fromCache ? "từ cache Supabase (0 API)" : "từ từ điển & đã lưu cache";
        stEl.textContent = `✓ Đã điền IPA ${found.ipa_us || found.ipa_uk || ""} • ${found.audio_url_us ? "Có audio MP3 chuẩn" : "Phát âm tự động Google Translate US/UK"} (${srcTag})`;
        stEl.className = "text-[11px] font-bold text-leaf-600 mt-1";
      }
      return found;
    }
    if (stEl) {
      stEl.textContent = "Cụm từ tự do — vẫn tự động phát âm chuẩn US/UK qua Google Translate TTS.";
      stEl.className = "text-[11px] font-semibold text-ink-500 mt-1";
    }
    return null;
  };
  document.getElementById("cvAutoLookupBtn")?.addEventListener("click", () => runCvAutoLookup(false));

  document.getElementById("customVocabForm").addEventListener("submit", e => {
    e.preventDefault();
    const en = document.getElementById("cvEnInput").value.trim();
    const vi = document.getElementById("cvViInput").value.trim();
    const ipaRaw = document.getElementById("cvIpaInput").value.trim();
    const audioUs = (document.getElementById("cvAudioUsInput")?.value || "").trim();
    const audioUk = (document.getElementById("cvAudioUkInput")?.value || "").trim();
    const unit = Number(document.getElementById("cvUnitSelect").value || 1);
    const ex = document.getElementById("cvExInput").value.trim() || `Example with ${en}.`;
    if (!en || !vi) return;

    const newId = `custom_${Date.now()}`;
    if (!Array.isArray(appState.customVocab)) appState.customVocab = [];
    appState.customVocab.unshift({
      id: newId,
      unit,
      cat: "Tự tạo",
      en,
      ipa: ipaRaw ? (ipaRaw.startsWith("/") ? ipaRaw : `/${ipaRaw}/`) : "/.../",
      audio_url_us: audioUs,
      audio_url_uk: audioUk,
      vi,
      ex
    });
    touchStreak();
    saveState();
    e.target.reset();
    const audUsEl = document.getElementById("cvAudioUsInput");
    const audUkEl = document.getElementById("cvAudioUkInput");
    if (audUsEl) audUsEl.value = "";
    if (audUkEl) audUkEl.value = "";
    closeCvModal();
    playCorrectSound();
    if (uiState.currentTab === "flashcards" && viewCache.flashcards) {
      viewCache.flashcards.renderFlashcards();
    }
    showToast(`Đã thêm từ "${en}" vào bộ từ vựng của bạn!`, "success");

    // Non-blocking background 1-time IPA + audio URL cache enrichment
    if ((!ipaRaw || (!audioUs && !audioUk)) && en.split(/\s+/).length <= 4) {
      lookupVocabAudioAndIpa(en).then(found => {
        if (!found) return;
        const card = (appState.customVocab || []).find(c => c.id === newId);
        if (!card) return;
        if (!ipaRaw && (found.ipa_us || found.ipa_uk)) card.ipa = found.ipa_us || found.ipa_uk;
        if (!card.audio_url_us && found.audio_url_us) card.audio_url_us = found.audio_url_us;
        if (!card.audio_url_uk && found.audio_url_uk) card.audio_url_uk = found.audio_url_uk;
        saveState();
        if (uiState.currentTab === "flashcards" && viewCache.flashcards) {
          viewCache.flashcards.renderFlashcards();
        }
      });
    }
  });
  ["cvEnInput", "cvIpaInput", "cvViInput", "cvExInput"].forEach(id => {
    const elIn = document.getElementById(id);
    if (elIn) elIn.addEventListener("keydown", e => {
      if (e.key.length === 1 || e.key === "Backspace" || e.key === " ") playKeyClick(e.key);
    });
  });

  document.getElementById("closeExamSubmitModalBtn").addEventListener("click", () => viewCache.exam?.closeExamSubmitModal());
  document.getElementById("cancelExamSubmitModalBtn")?.addEventListener("click", () => viewCache.exam?.closeExamSubmitModal());
  document.getElementById("cancelExamSubmitBtn").addEventListener("click", () => viewCache.exam?.closeExamSubmitModal());
  document.getElementById("confirmExamSubmitBtn").addEventListener("click", () => {
    viewCache.exam?.closeExamSubmitModal();
    viewCache.exam?.gradeAndFinishExam(false);
  });

  // Sound Mixer Popover
  document.getElementById("toggleSoundBtn").addEventListener("click", ev => {
    ev.stopPropagation();
    toggleSoundPopover();
  });
  document.addEventListener("click", ev => {
    const wrap = document.getElementById("soundControlWrap");
    const pop = document.getElementById("soundMixerPopover");
    if (pop && !pop.classList.contains("hidden") && wrap && !wrap.contains(ev.target)) {
      toggleSoundPopover(false);
    }
  });
  document.getElementById("sndMasterToggle").addEventListener("change", ev => {
    appState.soundEnabled = !!ev.target.checked;
    saveState();
    updateSoundToggleUi();
    if (appState.soundEnabled) playCorrectSound(true);
  });
  document.getElementById("sndTypingVolSlider").addEventListener("input", ev => {
    appState.typingVolume = Number(ev.target.value);
    if (appState.typingVolume > 0 && !appState.soundEnabled) appState.soundEnabled = true;
    saveState();
    updateSoundToggleUi();
    playKeyClick("a", true);
  });
  document.getElementById("sndTestTypingBtn").addEventListener("click", () => {
    playKeyClick("a", true);
    setTimeout(() => playKeyClick("s", true), 95);
    setTimeout(() => playKeyClick(" ", true), 195);
  });
  document.getElementById("sndSfxVolSlider").addEventListener("input", ev => {
    appState.sfxVolume = Number(ev.target.value);
    if (appState.sfxVolume > 0 && !appState.soundEnabled) appState.soundEnabled = true;
    saveState();
    updateSoundToggleUi();
  });
  document.getElementById("sndTestCorrectBtn").addEventListener("click", () => playCorrectSound(true));
  document.getElementById("sndTestWrongBtn").addEventListener("click", () => playWrongSound(true));
  document.querySelectorAll(".snd-pack-btn").forEach(btn => btn.addEventListener("click", () => {
    appState.sfxPack = btn.dataset.pack;
    if (!appState.soundEnabled) appState.soundEnabled = true;
    saveState();
    updateSoundToggleUi();
    playCorrectSound(true);
  }));

  // Global Keyboard Shortcuts
  document.addEventListener("keydown", e => {
    // Esc always closes the topmost open modal / drawer / popover (even when typing inside an input)
    if (e.key === "Escape") {
      const diagM = document.getElementById("diagnosticModal");
      if (diagM && !diagM.classList.contains("hidden")) {
        if (viewCache.dashboard) viewCache.dashboard.closeDiagnosticModal();
        else { diagM.classList.add("hidden"); diagM.classList.remove("flex"); }
        return;
      }
      const exSubM = document.getElementById("examSubmitModal");
      if (exSubM && !exSubM.classList.contains("hidden")) {
        exSubM.classList.add("hidden"); exSubM.classList.remove("flex");
        return;
      }
      const cvM = document.getElementById("customVocabModal");
      if (cvM && !cvM.classList.contains("hidden")) {
        cvM.classList.add("hidden"); cvM.classList.remove("flex");
        return;
      }
      const authM = document.getElementById("authModal");
      if (authM && !authM.classList.contains("hidden")) {
        closeAuthModal();
        return;
      }
      const dM = document.getElementById("dataModal");
      if (dM && !dM.classList.contains("hidden")) {
        closeDataModal();
        return;
      }
      const skDrawer = document.getElementById("sketchpadDrawer");
      if (skDrawer && !skDrawer.classList.contains("translate-x-full")) {
        appHooks.closeSketchpadDrawer();
        return;
      }
      const drawer = document.getElementById("theoryDrawer");
      if (drawer && !drawer.classList.contains("translate-x-full")) {
        appHooks.closeTheoryDrawer();
        return;
      }
      const sndPop = document.getElementById("soundMixerPopover");
      if (sndPop && !sndPop.classList.contains("hidden")) {
        sndPop.classList.add("hidden");
        return;
      }
      const pracM = document.getElementById("desktopPracticeMenu");
      if (pracM && !pracM.classList.contains("hidden")) {
        pracM.classList.add("hidden");
        document.getElementById("desktopPracticeTrigger")?.setAttribute("aria-expanded", "false");
        return;
      }
      const mNav = document.getElementById("mobileNav");
      if (mNav && !mNav.classList.contains("hidden")) {
        mNav.classList.add("hidden");
        return;
      }
    }

    if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.target.tagName === "SELECT") return;

    if (uiState.currentTab === "exam" && appState.activeExam && appState.activeExam.status === "in_progress" && viewCache.exam) {
      const ex = appState.activeExam;
      if (ex.activeSection === "vg" && ex.vgViewMode === "focus") {
        const curItem = ex.items[ex.currentIdx];
        if (!curItem) return;
        if (["1", "2", "3", "4"].includes(e.key)) {
          const dispIdx = Number(e.key) - 1;
          if (dispIdx < curItem.optOrder.length) {
            ex.answers[curItem.qid] = dispIdx;
            playKeyClick();
            saveState();
            viewCache.exam.renderExam();
          }
        } else if (e.key.toLowerCase() === "f") {
          ex.flags[curItem.qid] = !ex.flags[curItem.qid];
          saveState();
          viewCache.exam.renderExam();
        } else if (e.key === "ArrowRight") {
          const vgItems = ex.items.map((it, idx) => ({ ...it, globalIdx: idx })).filter(it => it.section === "vg");
          const pos = vgItems.findIndex(x => x.globalIdx === ex.currentIdx);
          if (pos < vgItems.length - 1) { ex.currentIdx = vgItems[pos + 1].globalIdx; saveState(); viewCache.exam.renderExam(); }
        } else if (e.key === "ArrowLeft") {
          const vgItems = ex.items.map((it, idx) => ({ ...it, globalIdx: idx })).filter(it => it.section === "vg");
          const pos = vgItems.findIndex(x => x.globalIdx === ex.currentIdx);
          if (pos > 0) { ex.currentIdx = vgItems[pos - 1].globalIdx; saveState(); viewCache.exam.renderExam(); }
        }
      }
      return;
    }

    if (uiState.currentTab === "theory" && viewCache.theory) {
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        viewCache.theory.flipWorkbookPage?.(-1);
        return;
      }
      if (e.key === "ArrowRight") {
        e.preventDefault();
        viewCache.theory.flipWorkbookPage?.(1);
        return;
      }
      if (e.key === "Enter") {
        if (viewCache.theory.handleWorkbookEnter?.()) {
          e.preventDefault();
          return;
        }
      }
    }

    if (uiState.currentTab !== "flashcards" || !viewCache.flashcards) return;
    const fc = uiState.fcState;
    const fcMod = viewCache.flashcards;

    // 1. Dedicated 5-Level SRS Review Shortcuts (Every word: Step 1 Flashcard -> Step 2 Typing -> Rate 1-4)
    if (fc.subView === "srs_review") {
      const sess = fc.srsSession;
      if (!sess || sess.done || !sess.queue.length) return;
      const curCard = getAllVocabCards().find(c => c.id === sess.queue[0]);
      const cardMode = fcMod.getCurrentSrsCardMode ? fcMod.getCurrentSrsCardMode(sess) : "flashcard";
      const bothMode = fcMod.isSrsBothMode ? fcMod.isSrsBothMode(sess) : false;
      const isRevealed = cardMode === "typing" ? sess.typingResult !== null : !!sess.flipped;
      const canRate = bothMode ? (cardMode === "typing" && sess.typingResult !== null) : isRevealed;

      if (cardMode === "typing" && !isRevealed) {
        // Re-focus hidden typing input if user starts typing outside input
        const hid = document.getElementById("srsDirectHiddenInput");
        if (hid && !hid.disabled) hid.focus();
        if (e.key === "Enter") {
          e.preventDefault();
          fcMod.submitSrsTypingCheck();
        }
        return;
      }

      if (e.key.toLowerCase() === "s" && curCard) {
        e.preventDefault();
        speakEnglish(curCard.en, appState.accent, 0.94);
      } else if (cardMode === "flashcard" && bothMode && sess.flipped && (e.key === "Enter" || e.code === "Space")) {
        e.preventDefault();
        fcMod.advanceSrsToTypingStep();
      } else if (cardMode === "flashcard" && e.code === "Space") {
        e.preventDefault();
        fcMod.flipCurrentSrsCard();
      } else if (canRate && ["1", "2", "3", "4"].includes(e.key)) {
        e.preventDefault();
        fcMod.rateCurrentSrsCard(Number(e.key) - 1);
      } else if (cardMode === "typing" && sess.typingResult === "correct" && e.key === "Enter") {
        e.preventDefault();
        fcMod.rateCurrentSrsCard(2); // Quick "Đã nhớ" after typing correctly!
      }
      return;
    }

    // 2. Study Room Completion Screen: Enter -> Next Batch / Next Unit
    if (fc.subView === "study" && fc.batchDone) {
      if (e.key === "Enter") {
        const nextBatchBtn = document.getElementById("fcNextBatchBtn");
        const nextUnitBtn = document.getElementById("fcJumpNextUnitBtn");
        if (nextBatchBtn && document.activeElement !== nextBatchBtn) {
          e.preventDefault();
          nextBatchBtn.click();
        } else if (nextUnitBtn && document.activeElement !== nextUnitBtn) {
          e.preventDefault();
          nextUnitBtn.click();
        }
      }
      return;
    }

    if (fc.subView !== "study" || fc.batchDone) return;
    const card = getAllVocabCards().find(c => c.id === fc.activeCardId);
    if (!card) return;
    const st = fcMod.getActiveCardDisplayStage(card.id);

    if (st !== 4 && e.key.toLowerCase() === "s") {
      e.preventDefault();
      speakEnglish(card.en, appState.accent, 0.94);
      return;
    }

    if (st === 1) {
      if (e.code === "Space" && fc.hideMeaningFlip) {
        e.preventDefault();
        fc.flipped = !fc.flipped;
        playFlipSound();
        fcMod.renderFlashcards();
      } else if (e.key === "1") {
        fcMod.pushWordToEndOfStage(card.id, 1, null);
        playFlipSound();
        fcMod.advanceSeamlessFlow();
      } else if (e.key === "2" || e.key === "3" || e.key === "Enter") {
        e.preventDefault();
        fc.wordStages[card.id] = 2;
        playFlipSound();
        fcMod.advanceSeamlessFlow();
      }
    } else if (st === 2) {
      if (fc.mcqSelected === null && ["1", "2", "3", "4"].includes(e.key)) {
        const idx = Number(e.key) - 1;
        if (fc.mcqOptions[idx]) {
          fc.checkedStage = 2;
          fc.mcqSelected = idx;
          const isRight = fc.mcqOptions[idx].id === card.id;
          if (isRight) {
            fc.mcqCorrectCount += 1;
            fc.combo += 1;
            fc.wordStages[card.id] = 3;
            playCorrectSound();
          } else {
            fcMod.pushWordToEndOfStage(card.id, 2, null);
            playWrongSound();
          }
          fcMod.renderFlashcards();
          if (appState.autoSpeak) speakEnglish(card.en, appState.accent, 0.94);
        }
      } else if (fc.mcqSelected !== null && e.key === "Enter") {
        if (document.activeElement?.id === "fcNextAfterMcqBtn") return;
        e.preventDefault();
        fcMod.advanceSeamlessFlow();
      }
    } else if (st === 3) {
      if (fc.rewriteResult !== null && e.key === "Enter") {
        if (document.activeElement?.id === "fcNextAfterRewriteBtn") return;
        e.preventDefault();
        fcMod.advanceSeamlessFlow();
      }
    } else if (st === 4) {
      const ts = fc.tileState;
      if (!ts) return;
      if (e.key === "Control") {
        speakEnglish(ts.fullSentence, appState.accent, 0.92);
      } else if (e.key === "Enter") {
        if (document.activeElement?.id === "fcNextAfterTileBtn" || document.activeElement?.id === "fcTileCheckBtn" || document.activeElement?.id === "fcTileSkipBtn") return;
        e.preventDefault();
        if (ts.result !== null) fcMod.advanceSeamlessFlow();
        else if (!String(ts.input || "").trim()) fcMod.skipTileSentenceAsLearned();
        else fcMod.checkTileSentence();
      } else if (ts.result === null) {
        const s4Hid = document.getElementById("fcStage4HiddenInput");
        if (s4Hid && !s4Hid.disabled) s4Hid.focus();
      }
    }
  });

  updateSoundToggleUi();
  updateNavDueBadge();

  // Restore active virtual exam immediately on F5 reload if in progress; else honor URL hash!
  const initialHashTab = window.location.hash.replace(/^#/, "").trim();
  if (appState.activeExam && appState.activeExam.status === "in_progress") {
    await switchTab("exam", { replaceHash: true });
  } else if (VALID_TABS.has(initialHashTab)) {
    await switchTab(initialHashTab, { replaceHash: true });
  } else {
    await switchTab("dashboard", { replaceHash: true });
  }

  // Silently warm local JSON datasets & view chunks in idle time so tab switching is instant (zero "Đang tải..." flash)
  const warmCache = () => {
    preloadCoreDatasets();
    ["theory", "flashcards", "quiz", "reading", "writing", "exam"].forEach(v => {
      loadViewModule(v).catch(() => {});
    });
  };
  if (typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(warmCache, { timeout: 1200 });
  } else {
    setTimeout(warmCache, 250);
  }
});
