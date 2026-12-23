---
name: add-feature-module
description: Cách thêm một tính năng mới vào MMC studio theo kiến trúc module (UI, store, IPC, migration, test, đăng ký registry). Dùng khi người dùng hoặc thành viên team muốn thêm/phát triển tính năng mới.
metadata:
  last_verified: 2026-12-23
  review_every_days: 30
  depends_on:
    - file:src/renderer/src/features/registry.ts
    - file:src/renderer/src/features/chat
    - file:src/renderer/src/features/__tests__/i18n-keys.test.ts
    - file:src/main/ipc
    - file:src/main/boot
    - file:src/shared/ipc
    - file:src/shared/schemas.ts
    - file:src/shared/api
    - file:src/preload/api
    - file:.github/PULL_REQUEST_TEMPLATE.md
    - file:CHANGELOG.md
    - npm:drizzle-kit
---

# Thêm feature module

1. Hỏi rõ: tính năng làm gì, ai dùng (Owner/Manager/Member), dữ liệu local hay team, cần AI không.
2. Tạo `src/renderer/src/features/<ten-tinh-nang>/` (xem `features/chat` làm mẫu):
   - `index.ts` — export `FeatureDefinition` `{ id, titleKey, icon, route, roles, component, i18n, nav, navButton?, setup?, useBadge?, useDot?, overlay? }` (kiểu đầy đủ: `features/types.ts`). `id` cũng là namespace i18n. `nav`: `'top' | 'bottom' | false` (false = không hiện trên menu, vẫn có route). `navButton`: nút riêng thay cho link tới `route` (vd Cài đặt mở cửa sổ nổi). `setup`: chạy một lần lúc app khởi động (vd đăng ký listener IPC), trả về hàm dọn dẹp. `useBadge`: hook trả số hiện trên biểu tượng menu (0 = ẩn). `useDot`: hook hiện chấm báo hiệu (vd đang bấm giờ). `overlay`: thành phần luôn gắn trong app (vd hộp thoại duyệt thay đổi file)
   - `components/`, `store.ts` (Zustand), `api.ts` (gọi preload/Supabase), `i18n/vi.json`, `i18n/en.json`
   - `__tests__/`
3. Nếu cần main process: logic thuần trong `src/main/<ten>/` (kèm `__tests__/`), handler IPC trong `src/main/ipc/<khu-vực>.ts` (thêm vào file sẵn có như `work.ts`/`team.ts`/`app.ts` hoặc tạo `register<Ten>Ipc` mới và gọi trong `createIpc` của `src/main/boot/ipc.ts`; dịch vụ mới tạo trong file `src/main/boot/<mảng>.ts` của mảng mình, đừng đổi thứ tự gọi trong `bootstrap()` vì đó là thứ tự `before-quit`). Tên kênh trong `src/shared/ipc/<nhóm>.ts`, schema zod trong `src/shared/schemas.ts`, kiểu API trong `src/shared/api/<nhóm>.ts`, expose qua `src/preload/api/<nhóm>.ts` dưới namespace `window.api.<ten>.*`. `<nhóm>` là mảng của bạn: `common` (chung), `assistant` (A), `team` (B), `integrations` (C).
4. Dữ liệu local → bảng Drizzle mới + `npm run db:generate`. Dữ liệu team → skill `supabase-migration`.
5. Cần AI → dùng `AIProvider` (skill `claude-bridge`); nếu cần hành vi riêng, thêm skill vào `assistant-skills/<ten>/SKILL.md`.
6. Đăng ký trong `src/renderer/src/features/registry.ts`: ở renderer đây là chỗ duy nhất chạm vào lõi (menu, route, i18n lấy từ đây) để các module không sửa đè nhau; phía main thì thêm lời gọi `register…Ipc` ở bước 3. Test `features/__tests__/i18n-keys.test.ts` đỏ nếu `vi.json`/`en.json` lệch khóa.
7. Chạy `npm run lint && npm run typecheck && npm test`, chạy thử app.
8. Cập nhật `CHANGELOG.md` mục Unreleased; commit `feat(<ten>): ...`; mở PR theo template.

Không sửa module của người khác trong cùng PR trừ khi bắt buộc — ghi rõ lý do trong PR.
