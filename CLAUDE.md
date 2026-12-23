<!--
metadata:
  last_verified: 2026-12-23
  review_every_days: 30
  depends_on:
    - file:package.json
    - file:src/main/ipc/register.ts
    - file:src/shared/types.ts
    - file:src/renderer/src/features/registry.ts
    - file:src/renderer/src/features/access.ts
    - file:supabase/migrations
    - file:assistant-skills
    - file:docs/release.md
    - file:docs/supabase-setup.md
    - file:.github/workflows/release.yml
    - file:CONTRIBUTING.md
    - cmd:npm
-->
# MMC studio — hướng dẫn cho Claude Code

App desktop Windows (Electron + React + TypeScript) — trợ lý AI cho học tập, quản lý team, giao việc, feedback, hỗ trợ code & thời gian. AI chạy qua Claude Code CLI đã đăng nhập bằng subscription của từng người dùng.

## Lệnh thường dùng
- `npm run dev` — chạy app ở chế độ dev
- `npm run lint` / `npm run typecheck` / `npm test` — trong lúc làm chỉ chạy test liên quan phần vừa sửa (`npx vitest run <đường dẫn>`); chạy đủ cả ba một lần trước khi push, phải pass
- `npm run test:e2e` — build + Playwright for Electron (`E2E_REAL_CLI=1` chat thật qua Claude, tốn hạn mức: chỉ dùng khi được yêu cầu)
- `npm run build:win` — build installer Windows (cục bộ, không publish; phát hành thật qua tag `v*` → `.github/workflows/release.yml`, xem `docs/release.md`)
- `npm run db:generate` — sinh migration Drizzle (local SQLite)
- `npx supabase migration new <tên>` — tạo migration Supabase; test RLS chạy trong `npm test` (PGlite, không cần Docker)
- Môi trường: `.env` = project dev, `.env.production` = project prod (xem `docs/supabase-setup.md`)

## Kiến trúc
- `src/main/` — Electron main process: `index.ts` (cửa sổ + vòng đời app, gọi `boot/`), `boot/` (khởi tạo dịch vụ theo mảng, mỗi file một `createX(env, …)`; thứ tự gọi trong `bootstrap()` = thứ tự `before-quit`, không đổi; dịch vụ tạo sau mà phần trước cần gọi lúc chạy đi qua `LateRefs` trong `boot/context.ts`), `ipc/register.ts` (handler + zod), `ai/` (AIProvider, ClaudeCliProvider, parser stream-json, system prompt), `db/` (SQLite + Drizzle, migrations), `services/` (chat, logger…).
- `src/preload/` — API có kiểu expose qua `contextBridge` (`window.api`, kiểu `TeamWorkingApi` trong `src/shared/types.ts`). Phần cài đặt nằm trong `api/<nhóm>.ts`, `index.ts` chỉ gộp lại. Renderer không bao giờ truy cập Node trực tiếp.
- `src/renderer/src/` — React UI. `features/<tên>/` cho từng module, đăng ký trong `features/registry.ts` (`roles` lọc menu theo vai trò qua `features/access.ts`).
- `.github/` — CI (lint/typecheck/test + e2e trên windows-latest), release, mẫu issue/PR, CODEOWNERS. Hướng dẫn đóng góp: `CONTRIBUTING.md`.
- `src/shared/` — types, zod schemas, tên kênh IPC dùng chung main/renderer. Kiểu `window.api` nằm trong `api/<nhóm>.ts`, tên kênh trong `ipc/<nhóm>.ts`; `types.ts` và `ipc.ts` chỉ gộp các nhóm lại, nên import giữ nguyên `@shared/types` / `@shared/ipc`. Nhóm: `common` (chung), `assistant` (A), `team` (B), `integrations` (C). Test `ipc.test.ts` chặn kênh trùng tên.
- `supabase/migrations/` — schema dữ liệu team; mọi bảng bật RLS vì app phát hành kèm anon key — RLS là lớp chặn duy nhất giữa người dùng và dữ liệu team khác (chi tiết: skill `supabase-migration`).
- `assistant-skills/` — skill dành cho con trợ lý lúc chạy; app đọc `SKILL.md` theo chế độ hội thoại và chèn vào system prompt (đóng gói qua `extraResources`).
- Dữ liệu người dùng: `%APPDATA%/Team Working/` (`team-working.db`, `logs/main.log`, `workspace/`). Thư mục giữ tên cũ dù app đã đổi tên thành MMC studio (`LEGACY_USER_DATA_DIR` trong `src/shared/appConfig.ts`); đổi nó là người dùng mất dữ liệu. Tên hiển thị lấy từ `APP_NAME`.

## Quy tắc
- Mọi IPC input validate bằng zod. Không bật `nodeIntegration`.
- Đồng bộ trạng thái: tính năng có trạng thái hiện trên UI PHẢI dùng cơ chế chung (`docs/state-sync.md`) — IPC đổi trạng thái khai báo `{ changes: '<mục>' }`, việc nền gọi `sync.changed`; trang dùng `useSync` / `useSyncedState`, thao tác người dùng qua `optimistic` (hiện ngay, lỗi thì hoàn tác + báo). Không tự làm mới theo chu kỳ, không lấy trạng thái một lần rồi để đứng yên — vì người dùng thấy giao diện sai mà không biết phải bật/tắt hay mở lại trang. E2E: thao tác → UI đổi trong 1 giây.
- Không commit secret, API key, service-role key vì repo public (app tải bản cập nhật từ Releases public) — lộ là phải xoay key. Dùng `.env.example`.
- Không chia sẻ/đóng gói thông tin đăng nhập Claude; mỗi user dùng tài khoản của chính họ.
- Trợ lý **đề xuất**, người dùng **duyệt**: memory mới, task do AI tạo, thay đổi file code — luôn qua bước xác nhận.
- UI text đi qua i18next (`vi` mặc định). Không hard-code chuỗi tiếng Việt trong component.
- Commit theo Conventional Commits (`feat:`, `fix:`, `docs:`…). Mỗi tính năng mới kèm test.
- Trước khi thêm tính năng, đọc `docs/LESSONS.md`. Tính năng có nhập liệu bắt buộc có bản nháp (mục 1.1). Sửa xong một lỗi đáng nhớ thì tự thêm bài học vào `docs/LESSONS.md` trong cùng PR, theo mục 0 của file đó, và báo lại trong báo cáo cuối.
- Thêm tính năng: dùng skill `add-feature-module`. Gọi Claude: skill `claude-bridge`. Đổi schema team: skill `supabase-migration`. Phát hành: skill `release-update`.

## Quy trình làm việc (cố định — không cần nhắc lại)
- Không tự merge PR, không tạo / sửa Release, không push lên `main`. Người dùng tự merge, vì repo public và cả team tự cập nhật từ Releases.
- Mỗi việc làm trên nhánh mới tạo từ `main` mới nhất, mở PR riêng.
- Trước khi sửa file trong bảng "File nóng" (`CONTRIBUTING.md` → Làm việc song song), kiểm tra người giữ và ghi trong mô tả PR là đã đụng file nào. Tài liệu giao việc nằm ở `docs/tasks/`.
- Kiểm tra lint / typecheck / test bằng **mã thoát** của lệnh, không lọc chữ trong output.
- Chỉ chạy e2e khi đổi UI, IPC hoặc phần gọi Claude, một lần trước khi push, cả ở chế độ không có Claude CLI (bỏ `~/.local/bin` khỏi PATH; dùng `MMC_FAKE_*` cho phần cần Claude / giọng nói). Việc khác để CI chạy, vì e2e phải build cả app và chạy lâu.
- Chỉ làm việc được giao; việc khác thấy cần làm thì ghi ở cuối báo cáo. Không đo hiệu năng hay chạy lại test đã pass khi code chưa đổi, trừ khi được yêu cầu, vì chỉ tốn thời gian và hạn mức. Riêng lỗi khó tái hiện hoặc thay đổi rủi ro (migration, RLS, phát hành, dữ liệu người dùng) thì kiểm tra kỹ đến khi chắc chắn, vì sai ở đó khó gỡ.
- Push xong chờ CI xanh rồi mới báo, kèm danh sách test tay (bấm gì, phải thấy gì).
- Danh sách test tay luôn mở đầu bằng bước: **tắt hẳn MMC studio đang chạy** (cả icon dưới khay, cả bản `win-unpacked`) — app chỉ cho chạy một bản, nên `npm run dev` sẽ tự tắt và hiện lại cửa sổ cũ, người dùng test nhầm bản cũ.
- Trả lời người dùng ngắn gọn; tiến độ và quyết định ghi trong `docs/PROGRESS.md`.

## Bảo trì cấu hình agent
- Khi bị người dùng sửa lỗi, hoặc mắc cùng một lỗi lần thứ hai, gợi ý chạy `/learn` để biến nó thành rule. Không tự sửa skill hay CLAUDE.md khi chưa được duyệt, vì rule sai sẽ ảnh hưởng mọi phiên sau.
- Hook SessionStart nhắc khi có skill quá hạn review; khi đó gợi ý `/health-check`. Chi tiết: `.claude/README-maintenance.md`.
