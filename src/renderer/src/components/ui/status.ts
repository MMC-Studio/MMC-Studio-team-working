import type { TaskStatus } from '@shared/schemas'

// Viết đủ tên lớp (Tailwind chỉ sinh lớp thấy nguyên văn trong code). Màu lấy từ biến theme --status-*.
// Khoá = 5 trạng thái task trong Supabase (`TASK_STATUSES`), thêm trạng thái mới thì typecheck báo thiếu ở đây.
export const STATUS_BG: Record<TaskStatus, string> = {
  todo: 'bg-status-todo',
  in_progress: 'bg-status-progress',
  review: 'bg-status-review',
  done: 'bg-status-done',
  blocked: 'bg-status-blocked'
}
