import { z } from 'zod'

/**
 * Dự án cá nhân: hướng dẫn + file ngữ cảnh luôn gửi kèm trợ lý trong mọi cuộc trò chuyện của dự án.
 * Chỉ trên máy, theo tài khoản (khác "Dự án team" trên Supabase).
 */

export const PROJECT_NAME_MAX = 80
export const PROJECT_DESCRIPTION_MAX = 300
/** Hướng dẫn luôn gửi đầy đủ (không bao giờ bị cắt) nên giới hạn ngay lúc nhập. */
export const PROJECT_INSTRUCTIONS_MAX = 4_000
/**
 * Phần "Dự án" trong system prompt (hướng dẫn + file ngữ cảnh) tối đa bấy nhiêu ký tự — cộng thêm vào giới hạn
 * chung của prompt, chỉ ở cuộc trò chuyện thuộc dự án. Lớn hơn → mỗi tin tốn thêm hạn mức.
 */
export const PROJECT_PROMPT_CHARS = 16_000
export const PROJECT_FILE_MAX_BYTES = 512 * 1024
export const PROJECT_MAX_FILES = 20

export type Project = {
  id: string
  name: string
  description: string
  instructions: string
  pinned: boolean
  fileCount: number
  createdAt: number
  updatedAt: number
}

/**
 * File ngữ cảnh đưa vào prompt thế nào: đầy đủ / bị cắt bớt / chỉ gửi tên (hết chỗ).
 * Hiện cho người dùng biết ở cột phải trang dự án.
 */
export type ProjectFileUsage = 'full' | 'clipped' | 'omitted'

export type ProjectFile = {
  id: string
  name: string
  size: number
  /** Số ký tự nội dung. */
  chars: number
  usage: ProjectFileUsage
  createdAt: number
}

export type ProjectDetail = Project & {
  files: ProjectFile[]
  /** Số ký tự phần dự án trong prompt (≤ PROJECT_PROMPT_CHARS). */
  promptChars: number
}

/** Hộp xác nhận xoá dự án ghi rõ những gì sẽ mất / được giữ. */
export type ProjectDeleteInfo = {
  files: number
  memories: number
  suggestions: number
  conversations: number
  /** Lịch hẹn của dự án: giữ lại nhưng bị tạm dừng. */
  schedules: number
}

export type ProjectFileRejectReason = 'not_text' | 'too_large' | 'too_many' | 'unreadable'
export type ProjectAddFilesResult = {
  added: number
  rejected: { name: string; reason: ProjectFileRejectReason }[]
}

/** Ô nhập ở trang Dự án — "thư mục đã dùng trong dự án này" để chọn nhanh: tối đa bấy nhiêu mục. */
export const PROJECT_USED_FOLDERS_MAX = 5

/** Thư mục chính của các cuộc trong dự án (không tính cuộc do lịch hẹn tạo), mới dùng gần nhất trước. */
export type ProjectUsedFolder = { path: string; lastUsedAt: number; exists: boolean }

/** Thư mục người dùng vừa chọn trong hộp thoại cho cuộc sắp tạo. `pickId` dùng một lần, mất khi đóng app. */
export type ProjectFolderPick = { pickId: string; path: string }

/**
 * Thư mục cho cuộc mới tạo từ ô nhập của dự án — renderer KHÔNG gửi đường dẫn tuỳ ý:
 * `pickId` (vừa chọn trong hộp thoại) hoặc `usedFolder` (main tự tính lại danh sách đã dùng, không có thì từ chối).
 * Mặc định chỉ đọc; `write` chỉ đúng khi người dùng đã tick và đồng ý ở hộp xác nhận.
 */
export const newChatFolderSchema = z.union([
  z.strictObject({ pickId: z.uuid(), write: z.boolean().default(false) }),
  z.strictObject({ usedFolder: z.string().min(1).max(4_096), write: z.boolean().default(false) })
])
export type NewChatFolder = z.input<typeof newChatFolderSchema>

/** Lựa chọn trong nháp còn dùng được không: `needs_repick` = pickId đã mất (vd mở lại app) / không còn trong danh sách. */
export type NewChatFolderStatus = 'ok' | 'needs_repick' | 'missing'
export const newChatFolderCheckSchema = z.object({ projectId: z.uuid(), folder: newChatFolderSchema })

export const projectNameSchema = z.string().trim().min(1).max(PROJECT_NAME_MAX)

export const projectCreateSchema = z.object({
  name: projectNameSchema,
  description: z.string().trim().max(PROJECT_DESCRIPTION_MAX).default('')
})

export const projectUpdateSchema = z.object({
  id: z.uuid(),
  name: projectNameSchema.optional(),
  description: z.string().trim().max(PROJECT_DESCRIPTION_MAX).optional(),
  instructions: z.string().max(PROJECT_INSTRUCTIONS_MAX).optional(),
  pinned: z.boolean().optional()
})
export type ProjectUpdate = z.infer<typeof projectUpdateSchema>
