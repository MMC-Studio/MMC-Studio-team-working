import { api } from './api'

/**
 * Ghi ngay localStorage xuống đĩa (main gọi `session.flushStorageData()`). Chromium tự ghi trễ vài giây, nên app bị
 * tắt cứng (Ctrl+C ở `npm run dev`, End task, mất điện) ngay sau khi lưu nháp là mất nháp — lỗi test tay #63.
 * Gọi sau mỗi lần lưu nháp; lỗi bỏ qua (nháp vẫn còn trong bộ nhớ và sẽ được Chromium ghi sau).
 */
export function flushStorage(): void {
  try {
    void api.app.flushStorage().catch(() => undefined)
  } catch {
    // Không có window.api (test đơn vị) — bỏ qua.
  }
}
