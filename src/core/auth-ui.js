import {
  isSupabaseConfigured,
  getCurrentUser,
  signInWithGoogle,
  signInWithEmail,
  signUpWithEmail,
  signOutAccount
} from "./supabase.js";
import { syncStatus, pushDeltaToCloud } from "./sync.js";
import { appState, saveState } from "./store.js";
import { escapeHtml, icon, showToast } from "./dom.js";

let authTabMode = "login"; // login | signup
let authLoading = false;

export function updateAccountHeaderUi() {
  const btn = document.getElementById("openAuthModalBtn");
  if (!btn) return;
  const user = getCurrentUser();

  if (!isSupabaseConfigured) {
    btn.title = "Chế độ cục bộ (Guest) — bấm để xem hướng dẫn bật đồng bộ đám mây Supabase";
    btn.className = "inline-flex items-center justify-center gap-1.5 w-9 h-9 sm:w-auto sm:h-9 sm:px-3 rounded-full bg-white hover:bg-honey-50 text-ink-800 text-xs font-extrabold shadow-nyan-pill border border-cream-border transition whitespace-nowrap";
    btn.innerHTML = `${icon("cloud-off", "w-4 h-4 text-ink-400")}<span class="hidden md:inline">Cục bộ</span>`;
    return;
  }

  if (!user) {
    btn.title = "Đăng nhập Google / Email để đồng bộ tiến độ giữa điện thoại và máy tính";
    btn.className = "inline-flex items-center justify-center gap-1.5 w-9 h-9 sm:w-auto sm:h-9 sm:px-3.5 rounded-full bg-white hover:bg-honey-50 text-ink-800 text-xs font-extrabold shadow-nyan-pill border border-cream-border transition whitespace-nowrap";
    btn.innerHTML = `${icon("user", "w-4 h-4 text-honey-600")}<span class="hidden sm:inline">Đăng nhập</span>`;
    return;
  }

  const name = (appState.studentProfile?.fullName || user.user_metadata?.full_name || user.email?.split("@")[0] || "Tài khoản").slice(0, 16);
  const dotCls = syncStatus.mode === "synced"
    ? "bg-leaf-500"
    : syncStatus.mode === "syncing"
      ? "bg-honey-500 animate-pulse"
      : syncStatus.mode === "offline"
        ? "bg-amber-400"
        : "bg-rose-500";
  const statusText = syncStatus.mode === "synced"
    ? "Đã đồng bộ đám mây"
    : syncStatus.mode === "syncing"
      ? "Đang đồng bộ..."
      : syncStatus.mode === "offline"
        ? "Đang ngoại tuyến (tự đồng bộ khi có mạng)"
        : "Lỗi đồng bộ (bấm để thử lại)";

  btn.title = `${name} • ${statusText}`;
  btn.className = "inline-flex items-center gap-1.5 h-9 px-3 rounded-full bg-white hover:bg-honey-50 text-ink-900 text-xs font-extrabold shadow-nyan-pill border border-leaf-500/40 transition whitespace-nowrap";
  btn.innerHTML = `
    <span class="w-2 h-2 rounded-full ${dotCls} shrink-0"></span>
    ${icon("cloud", "w-4 h-4 text-leaf-600")}
    <span class="hidden md:inline max-w-[110px] truncate">${escapeHtml(name)}</span>
  `;
}

export function openAuthModal() {
  const modal = document.getElementById("authModal");
  if (!modal) return;
  renderAuthModalBody();
  modal.classList.remove("hidden");
  modal.classList.add("flex");
}

export function closeAuthModal() {
  const modal = document.getElementById("authModal");
  if (!modal) return;
  modal.classList.add("hidden");
  modal.classList.remove("flex");
}

export function renderAuthModalBody() {
  const body = document.getElementById("authModalBody");
  if (!body) return;

  if (!isSupabaseConfigured) {
    body.innerHTML = `
      <div class="space-y-4 text-sm">
        <div class="p-4 rounded-2xl bg-honey-50 border border-honey-200 space-y-2">
          <div class="font-extrabold text-honey-700 flex items-center gap-2">
            ${icon("cloud-off", "w-4 h-4")} Đang chạy chế độ Cục bộ (Guest Local-First)
          </div>
          <p class="text-xs sm:text-[13px] text-ink-700 leading-relaxed">
            Bản này chưa gắn khóa Supabase nên mọi tiến độ SRS, Quiz, Writing và Thi ảo được lưu hoàn toàn trên trình duyệt máy bạn — hoạt động <strong>100% không cần mạng</strong>.
          </p>
        </div>
        <div class="p-4 rounded-2xl bg-cream-bg border border-cream-border space-y-2 text-xs text-ink-700 leading-relaxed">
          <div class="font-extrabold text-ink-900">Cách bật Đồng bộ Đám mây (miễn phí 0đ):</div>
          <ol class="list-decimal pl-4 space-y-1">
            <li>Tạo project miễn phí tại <strong>supabase.com</strong> và chạy file SQL <code class="px-1.5 py-0.5 rounded bg-white border border-cream-border font-mono">supabase/migrations/001_init.sql</code>.</li>
            <li>Điền <code class="font-mono">VITE_SUPABASE_URL</code> và <code class="font-mono">VITE_SUPABASE_ANON_KEY</code> vào <code class="font-mono">.env.local</code> (hoặc biến môi trường Cloudflare Pages / Vercel).</li>
            <li>Build lại — nút <strong>Đăng nhập Google / Email</strong>, cache IPA chung và Bảng xếp hạng nhóm bạn sẽ tự động kích hoạt!</li>
          </ol>
        </div>
      </div>
    `;
    return;
  }

  const user = getCurrentUser();
  if (user) {
    const curName = appState.studentProfile?.fullName || user.user_metadata?.full_name || user.email?.split("@")[0] || "";
    const syncedStr = syncStatus.lastSyncedAt ? new Date(syncStatus.lastSyncedAt).toLocaleTimeString("vi-VN") : "Chưa đồng bộ";
    body.innerHTML = `
      <div class="space-y-4 text-sm">
        <div class="p-4 rounded-2xl bg-leaf-50 border border-leaf-500/30 flex items-center justify-between gap-3">
          <div class="min-w-0">
            <div class="text-xs font-extrabold uppercase text-leaf-600">Đang đồng bộ Supabase</div>
            <div class="font-extrabold text-ink-900 truncate">${escapeHtml(user.email || curName)}</div>
            <div class="text-xs text-ink-600 mt-0.5">
              Trạng thái: <strong>${syncStatus.mode === "synced" ? `Đã đồng bộ (${syncedStr})` : syncStatus.mode === "syncing" ? "Đang đồng bộ..." : syncStatus.mode === "offline" ? "Ngoại tuyến" : "Cần đồng bộ lại"}</strong>
            </div>
          </div>
          <button id="authSyncNowBtn" type="button" class="px-3.5 py-2 rounded-xl bg-white hover:bg-honey-50 border border-cream-border text-xs font-extrabold text-ink-900 inline-flex items-center gap-1.5 shrink-0">
            ${icon("refresh-cw", "w-3.5 h-3.5 text-honey-600")} Đồng bộ ngay
          </button>
        </div>

        <form id="authProfileForm" class="space-y-3">
          <div>
            <label class="block text-xs font-extrabold text-ink-600 mb-1">Tên hiển thị (hiện trên Bảng xếp hạng nếu bật)</label>
            <input id="authDisplayNameInput" type="text" maxlength="60" value="${escapeHtml(curName)}" placeholder="vd: Minh Anh • SE18"
              class="w-full px-3.5 py-2.5 rounded-xl border border-cream-border bg-cream-bg focus:outline-none focus:border-honey-500 font-bold text-ink-900" />
          </div>

          <label class="flex items-start gap-2.5 p-3.5 rounded-2xl bg-cream-bg border border-cream-border cursor-pointer">
            <input id="authLeaderboardToggle" type="checkbox" ${appState.leaderboardOptIn ? "checked" : ""} class="mt-0.5 w-4 h-4 accent-honey-500 shrink-0" />
            <div class="text-xs leading-relaxed">
              <div class="font-extrabold text-ink-900">Tham gia Bảng xếp hạng nhóm bạn (Tự nguyện)</div>
              <div class="text-ink-500">Chỉ chia sẻ tên hiển thị, chuỗi ngày học, số từ thuộc và điểm thi cao nhất. Email và bài làm riêng tư luôn được khóa RLS tuyệt đối.</div>
            </div>
          </label>

          <button type="submit" class="w-full py-2.5 rounded-2xl bg-honey-500 hover:bg-honey-600 text-white font-extrabold text-sm shadow-sm transition">
            Lưu cài đặt hồ sơ
          </button>
        </form>

        <div class="pt-3 border-t border-cream-border">
          <button id="authSignOutBtn" type="button" class="w-full py-2.5 rounded-xl text-rose-600 hover:bg-rose-50 font-bold text-sm inline-flex items-center justify-center gap-2 transition">
            ${icon("log-out", "w-4 h-4")} Đăng xuất (vẫn giữ tiến độ trên máy)
          </button>
        </div>
      </div>
    `;

    document.getElementById("authSyncNowBtn")?.addEventListener("click", async () => {
      await pushDeltaToCloud(true);
      renderAuthModalBody();
      showToast(syncStatus.mode === "synced" ? "Đã đồng bộ dữ liệu lên Supabase!" : "Không thể đồng bộ lúc này.", syncStatus.mode === "synced" ? "success" : "error");
    });

    document.getElementById("authProfileForm")?.addEventListener("submit", async e => {
      e.preventDefault();
      if (!appState.studentProfile) appState.studentProfile = { fullName: "", classCode: "", dateStr: "" };
      appState.studentProfile.fullName = (document.getElementById("authDisplayNameInput")?.value || "").trim().slice(0, 60);
      appState.leaderboardOptIn = !!document.getElementById("authLeaderboardToggle")?.checked;
      saveState();
      await pushDeltaToCloud(true);
      updateAccountHeaderUi();
      showToast("Đã cập nhật hồ sơ & đồng bộ!", "success");
      closeAuthModal();
    });

    document.getElementById("authSignOutBtn")?.addEventListener("click", async () => {
      await signOutAccount();
      showToast("Đã đăng xuất. Bạn vẫn có thể tiếp tục học ở chế độ Guest.", "info");
      closeAuthModal();
    });
    return;
  }

  // Not signed in: Google OAuth + Email/Password tabs
  body.innerHTML = `
    <div class="space-y-4 text-sm">
      <div class="p-3.5 rounded-2xl bg-honey-50/90 border border-honey-200 text-xs text-ink-700 leading-relaxed">
        <strong>Tự động giữ nguyên tiến độ hiện tại:</strong> Khi đăng nhập, toàn bộ SRS, Quiz, bài Writing và lịch sử Thi ảo trên máy bạn sẽ tự động gộp lên Supabase để học tiếp trên điện thoại hoặc máy khác.
      </div>

      <button id="authGoogleBtn" type="button" ${authLoading ? "disabled" : ""}
        class="w-full py-3 px-4 rounded-2xl bg-white hover:bg-cream-bg border-2 border-cream-border text-ink-900 font-extrabold text-sm shadow-nyan-sm flex items-center justify-center gap-2.5 transition disabled:opacity-50">
        <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
          <path fill="#EA4335" d="M12 5c1.6 0 3 .6 4.1 1.6l3.1-3.1C17.3 1.7 14.8 1 12 1 7.4 1 3.5 3.6 1.6 7.4l3.7 2.8C6.2 7.2 8.9 5 12 5z"/>
          <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.7-2.4 3.6l3.7 2.9c2.2-2 3.7-5 3.7-8.7z"/>
          <path fill="#FBBC05" d="M5.3 14.8c-.2-.8-.4-1.8-.4-2.8s.2-2 .4-2.8L1.6 6.4C.6 8.3 0 10.1 0 12s.6 3.7 1.6 5.6l3.7-2.8z"/>
          <path fill="#34A853" d="M12 23c3.2 0 6-1.1 8-3l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3.1 0-5.8-2.1-6.7-5l-3.7 2.8C3.5 20.4 7.4 23 12 23z"/>
        </svg>
        <span>Tiếp tục nhanh với Google (1 chạm)</span>
      </button>

      <div class="flex items-center gap-3 text-[11px] font-bold uppercase text-ink-400">
        <span class="flex-1 h-px bg-cream-border"></span>
        <span>Hoặc dùng Email</span>
        <span class="flex-1 h-px bg-cream-border"></span>
      </div>

      <div class="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-cream-sand">
        <button type="button" data-atab="login" class="auth-tab-btn py-2 rounded-xl text-xs font-extrabold transition ${authTabMode === "login" ? "bg-white text-ink-900 shadow-xs" : "text-ink-500"}">Đăng nhập</button>
        <button type="button" data-atab="signup" class="auth-tab-btn py-2 rounded-xl text-xs font-extrabold transition ${authTabMode === "signup" ? "bg-white text-ink-900 shadow-xs" : "text-ink-500"}">Tạo tài khoản</button>
      </div>

      <form id="authEmailForm" class="space-y-3">
        ${authTabMode === "signup" ? `
          <div>
            <label class="block text-xs font-extrabold text-ink-600 mb-1">Tên hiển thị</label>
            <input id="authSignupName" type="text" maxlength="60" placeholder="vd: Thảo Vy" class="w-full px-3.5 py-2.5 rounded-xl border border-cream-border bg-cream-bg focus:outline-none focus:border-honey-500 font-bold text-ink-900" />
          </div>
        ` : ""}
        <div>
          <label class="block text-xs font-extrabold text-ink-600 mb-1">Email *</label>
          <input id="authEmailInput" type="email" required placeholder="ban@email.com" class="w-full px-3.5 py-2.5 rounded-xl border border-cream-border bg-cream-bg focus:outline-none focus:border-honey-500 font-bold text-ink-900" />
        </div>
        <div>
          <label class="block text-xs font-extrabold text-ink-600 mb-1">Mật khẩu * (tối thiểu 6 ký tự)</label>
          <input id="authPasswordInput" type="password" required minlength="6" placeholder="••••••" class="w-full px-3.5 py-2.5 rounded-xl border border-cream-border bg-cream-bg focus:outline-none focus:border-honey-500 font-bold text-ink-900" />
        </div>
        <div id="authErrorMsg" class="hidden p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700"></div>
        <button type="submit" ${authLoading ? "disabled" : ""} class="w-full py-3 rounded-2xl bg-honey-500 hover:bg-honey-600 text-white font-extrabold text-sm shadow-sm transition disabled:opacity-50">
          ${authLoading ? "Đang xử lý..." : authTabMode === "login" ? "Đăng nhập & Đồng bộ" : "Tạo tài khoản mới"}
        </button>
      </form>
    </div>
  `;

  body.querySelectorAll(".auth-tab-btn").forEach(btn => btn.addEventListener("click", () => {
    authTabMode = btn.dataset.atab;
    renderAuthModalBody();
  }));

  document.getElementById("authGoogleBtn")?.addEventListener("click", async () => {
    authLoading = true;
    renderAuthModalBody();
    const { error } = await signInWithGoogle();
    authLoading = false;
    if (error) {
      renderAuthModalBody();
      const errBox = document.getElementById("authErrorMsg");
      if (errBox) {
        const msg = /provider is not enabled/i.test(error.message || "")
          ? "Đăng nhập Google chưa được bật trong Supabase (Authentication → Providers → Google). Bạn có thể dùng Email ngay bên dưới!"
          : error.message;
        errBox.textContent = msg;
        errBox.classList.remove("hidden");
      }
    }
  });

  document.getElementById("authEmailForm")?.addEventListener("submit", async e => {
    e.preventDefault();
    const email = document.getElementById("authEmailInput")?.value || "";
    const password = document.getElementById("authPasswordInput")?.value || "";
    const name = document.getElementById("authSignupName")?.value || "";
    const errBox = document.getElementById("authErrorMsg");
    if (errBox) errBox.classList.add("hidden");
    authLoading = true;
    renderAuthModalBody();

    const res = authTabMode === "login"
      ? await signInWithEmail(email, password)
      : await signUpWithEmail(email, password, name);

    authLoading = false;
    if (res.error) {
      renderAuthModalBody();
      const box = document.getElementById("authErrorMsg");
      if (box) { box.textContent = res.error.message; box.classList.remove("hidden"); }
      return;
    }

    if (authTabMode === "signup" && !res.data?.session) {
      showToast("Đã gửi email xác nhận! Hãy mở hộp thư để kích hoạt tài khoản.", "success");
      closeAuthModal();
    } else {
      showToast("Đăng nhập thành công! Đang đồng bộ tiến độ của bạn...", "success");
      closeAuthModal();
    }
  });
}
