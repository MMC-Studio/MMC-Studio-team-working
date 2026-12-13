import { z } from 'zod'

/**
 * A1.1 (`docs/tasks/a1.1-assistant-team-data.md`): trợ lý đọc dữ liệu team qua cầu B0.1 bằng tool `team_data`.
 * Quyền mới → mặc định TẮT; người dùng tự bật qua hộp xác nhận. Bật theo TỪNG tài khoản: người khác đăng nhập
 * trên cùng máy không thừa hưởng lần đồng ý của người trước.
 */
export const TEAM_DATA_TOOL = 'team_data'

/** Bảng settings, khoá `teamData`: các tài khoản (owner) đã bật. */
export const teamDataToolSettingsSchema = z.object({ owners: z.array(z.string().min(1).max(100)).max(50) }).strict()
export type TeamDataToolSettings = z.infer<typeof teamDataToolSettingsSchema>
export const DEFAULT_TEAM_DATA_TOOL_SETTINGS: TeamDataToolSettings = { owners: [] }

export type TeamDataToolStatus = { enabled: boolean }

export const teamDataToolSetEnabledSchema = z.object({ enabled: z.boolean() }).strict()
