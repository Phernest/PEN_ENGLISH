# nyanpen301 — PEN301 (Connectivity 2: Full Unit 1–10)

Ứng dụng web tự học & luyện thi PEN301 theo kiến trúc **Hybrid Local-First + Supabase Cloud Sync (tùy chọn)**:
- Chạy **100% offline ở chế độ Guest** (`localStorage` + sao lưu `.json`, 0 CDN runtime, CSS tĩnh, SVG Sprite, font `.woff2` cục bộ, nạp lười JSON 10 Unit).
- Khi gắn khóa **Supabase** miễn phí: mở khóa **Đăng nhập Google (1 chạm) / Email**, **đồng bộ tiến độ đa thiết bị** (điện thoại ↔ máy tính) theo từng mục, **bảng cache IPA + link audio dùng chung** (0 MB Storage + fallback Web Speech API) và **Bảng xếp hạng nhóm bạn tự nguyện (opt-in)** khóa RLS chặt.

---

## 1. Chạy trực tiếp trên máy tính (Offline Guest — không cần Supabase)

Mọi bộ khởi chạy đã được đóng gói sẵn trong thư mục gốc và trong **`dist/`**:

- **Trên Windows:** Nháy đúp chuột vào **`start-windows.bat`** (chuẩn CRLF, tự nhận diện Python / Node.js / PowerShell).
- **Trên macOS / Linux:** Chạy **`./start-mac-linux.sh`** (chuẩn POSIX LF, tự dùng `python3` hoặc `node` và mở trình duyệt).
- *(Tương thích ngược)* File polyglot **`start-nyanpen301.bat`** vẫn được giữ lại.

---

## 2. Thiết lập Supabase miễn phí (5 phút — 0 đồng, 0 MB Storage)

1. Tạo tài khoản tại **[supabase.com](https://supabase.com)** → bấm **New Project** → chọn Region **Southeast Asia (Singapore)** cho độ trễ thấp nhất tại Việt Nam.
2. Vào menu **SQL Editor → New Query**, dán toàn bộ nội dung file **`supabase/migrations/001_init.sql`** rồi bấm **Run**.
   - Tự tạo đủ 10 bảng chuẩn hóa (`profiles`, `vocab_audio_cache`, `custom_vocab`, `user_srs_progress`, `user_quiz_progress`, `user_reading_progress`, `user_writing_drafts`, `user_exam_history`, `user_theory_notes`, `user_guided_progress`), trigger tạo profile, khóa **RLS 100%** và 2 RPC an toàn (`upsert_vocab_audio_cache`, `get_study_leaderboard`).
3. Vào **Project Settings → API** copy:
   - `Project URL` → điền vào `VITE_SUPABASE_URL`
   - `anon public` key → điền vào `VITE_SUPABASE_ANON_KEY`
4. Copy `.env.example` thành `.env.local` và dán 2 giá trị trên để test ở máy (file `.env.local` đã được `.gitignore` bảo vệ).
5. *(Tùy chọn bật Đăng nhập Google 1 chạm)*:
   - Vào **Supabase → Authentication → Providers → Google**, copy **Callback URL** (`https://<project-ref>.supabase.co/auth/v1/callback`).
   - Tạo OAuth 2.0 Client ID (Web Application) trên Google Cloud Console, dán Callback URL trên vào *Authorized redirect URIs*, rồi nhập Client ID & Secret lại vào Supabase.
   - Tại **Authentication → URL Configuration**, thêm domain thật của bạn (ví dụ `https://nyanpen301.pages.dev`) vào **Site URL** và **Redirect URLs**.

---

## 3. Up Website miễn phí lên Cloudflare Pages (khuyên dùng) hoặc Vercel

### Cách A — Cloudflare Pages (Auto-deploy từ GitHub)
1. Đẩy thư mục dự án lên GitHub.
2. Vào **[dash.cloudflare.com](https://dash.cloudflare.com) → Workers & Pages → Create → Pages → Connect to Git**.
3. Chọn repo và cấu hình:
   - **Root directory:** `WEB/nyanpen301` (nếu đẩy cả repo cha `WEB_LUYENTHI`) hoặc để trống nếu chỉ đẩy riêng thư mục `nyanpen301`.
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
4. Vào **Settings → Environment variables**, thêm `VITE_SUPABASE_URL` và `VITE_SUPABASE_ANON_KEY` → bấm **Save and Deploy**.

### Cách B — Vercel
1. Đẩy lên GitHub → vào **[vercel.com](https://vercel.com) → Add New Project → Import Repo**.
2. Chọn **Root Directory** là `WEB/nyanpen301` (file `vercel.json` đã cấu hình sẵn build & cache header cho `.woff2` và `.json`).
3. Thêm 2 biến môi trường `VITE_SUPABASE_URL` và `VITE_SUPABASE_ANON_KEY` → bấm **Deploy**.

---

## 4. Lệnh phát triển & cập nhật học liệu

Học liệu tĩnh 10 Unit nằm gọn trong `public/data/*.json`:

```bash
npm install     # Cài công cụ build + @supabase/supabase-js
npm run dev     # Mở server dev tại http://localhost:5173
npm run build   # Xuất thư mục dist/ hoàn chỉnh
npm run preview # Xem trước bản dist/ tại http://localhost:4173
```
