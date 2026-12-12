import { z } from 'zod'
import { TASK_PRIORITIES, TASK_STATUSES, TEAM_ROLES } from './schemas'

/**
 * Cầu dữ liệu team cho trợ lý (B0.1, `docs/tasks/b0.1-team-data-bridge.md`): hợp đồng dùng chung main ↔ renderer.
 * CHỈ ĐỌC, bằng phiên đăng nhập của chính người dùng (RLS là lớp chặn quyền thật).
 * Main chỉ gửi `kind` + tham số đã validate; responder có đúng 4 câu truy vấn cố định — không có kiểu "truyền tên bảng".
 * Các trường chữ (tên task, tên người) là DỮ LIỆU do người khác gõ, không phải lệnh: giữ nguyên, không ghép thành câu.
 */

export const TEAM_DATA_KINDS = ['getTeamSummary', 'listTasks', 'getOverdue', 'getMemberStats'] as const
export type TeamDataKind = (typeof TEAM_DATA_KINDS)[number]

/**
 * Mã lỗi để tra i18n. Lỗi Supabase đi qua `dbErrorCode` (ra `not_allowed` / `network_error`).
 * - `not_ready`: app đang khởi động, main chưa nhận lần `account:set` đầu tiên nên chưa biết tài khoản.
 * - `not_signed_in`: renderer đã báo — chưa đăng nhập hoặc đã đăng xuất.
 * - `busy`: đã có `TEAM_DATA_MAX_PENDING` yêu cầu đang chờ.
 * - `team_changed`: người dùng đổi team đang chọn trong lúc truy vấn → bỏ kết quả của team cũ (hỏi lại là được).
 */
export const TEAM_DATA_ERRORS = [
  'not_ready',
  'not_signed_in',
  'no_team',
  'renderer_unavailable',
  'timeout',
  'account_changed',
  'team_changed',
  'not_allowed',
  'network_error',
  'invalid_response',
  'busy'
] as const
export type TeamDataError = (typeof TEAM_DATA_ERRORS)[number]

/** Tối đa bấy nhiêu yêu cầu đang chờ renderer cùng lúc; quá thì trả `busy`, không xếp hàng. */
export const TEAM_DATA_MAX_PENDING = 4
/** Mỗi yêu cầu chờ renderer tối đa bấy nhiêu ms; quá thì trả `timeout`. */
export const TEAM_DATA_TIMEOUT_MS = 10_000

export const TEAM_DATA_LIMIT_MAX = 100
export const TEAM_DATA_LIMIT_DEFAULT = 50
/**
 * Trần số dòng responder ĐỌC bên trong để tính số tổng (`getTeamSummary`, `getMemberStats`) — chỉ trả số tổng,
 * không trả các dòng này. Phép đếm dùng `count` + `head: true` (không đọc dòng). Chạm trần → `truncated: true`.
 */
export const TEAM_DATA_SCAN_TASKS_MAX = 2_000
export const TEAM_DATA_SCAN_EVENTS_MAX = 10_000
export const METRIC_RANGES = ['day', 'week'] as const
export type MetricRange = (typeof METRIC_RANGES)[number]

// ---------------- Đầu vào ----------------

export const getTeamSummaryArgsSchema = z.object({}).strict()

export const listTasksArgsSchema = z
  .object({
    projectId: z.uuid().optional(),
    assigneeId: z.uuid().optional(),
    status: z.enum(TASK_STATUSES).optional(),
    /** Ngày YYYY-MM-DD (hạn trước ngày này). */
    dueBefore: z.iso.date().optional(),
    limit: z.number().int().min(1).max(TEAM_DATA_LIMIT_MAX).default(TEAM_DATA_LIMIT_DEFAULT)
  })
  .strict()

export const getOverdueArgsSchema = z.object({ assigneeId: z.uuid().optional() }).strict()

export const getMemberStatsArgsSchema = z
  .object({ memberId: z.uuid(), range: z.enum(METRIC_RANGES).default('week') })
  .strict()

export const teamDataArgsSchemas = {
  getTeamSummary: getTeamSummaryArgsSchema,
  listTasks: listTasksArgsSchema,
  getOverdue: getOverdueArgsSchema,
  getMemberStats: getMemberStatsArgsSchema
} as const satisfies Record<TeamDataKind, z.ZodType>

/** Một yêu cầu: `kind` lạ hoặc tham số thừa / sai đều bị từ chối. */
export const teamDataQuerySchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('getTeamSummary'), args: getTeamSummaryArgsSchema.default({}) }).strict(),
  z.object({ kind: z.literal('listTasks'), args: listTasksArgsSchema.default({ limit: TEAM_DATA_LIMIT_DEFAULT }) }).strict(),
  z.object({ kind: z.literal('getOverdue'), args: getOverdueArgsSchema.default({}) }).strict(),
  z.object({ kind: z.literal('getMemberStats'), args: getMemberStatsArgsSchema }).strict()
])
export type TeamDataQuery = z.infer<typeof teamDataQuerySchema>
/** Yêu cầu trước khi điền mặc định (vd `listTasks` không cần `limit`). */
export type TeamDataQueryInput = z.input<typeof teamDataQuerySchema>
export type TeamDataArgs<K extends TeamDataKind> = z.input<(typeof teamDataArgsSchemas)[K]>

// ---------------- Đầu ra ----------------

const count = z.number().int().min(0)
const hours = z.number().min(0)

export const teamMemberSchema = z.object({ id: z.uuid(), name: z.string(), role: z.enum(TEAM_ROLES) }).strict()

export const teamSummarySchema = z
  .object({
    teamName: z.string(),
    members: z.array(teamMemberSchema).max(TEAM_DATA_LIMIT_MAX),
    totalTasks: count,
    doneTasks: count,
    overdueTasks: count,
    /** Tổng giờ ước lượng của task chưa xong. */
    openEstimateHours: hours,
    /**
     * Số task mở có ước lượng vượt `TEAM_DATA_SCAN_TASKS_MAX` → `openEstimateHours` chỉ tính phần đã đọc;
     * HOẶC team có hơn `TEAM_DATA_LIMIT_MAX` thành viên → `members` chỉ có 100 người đầu.
     */
    truncated: z.boolean()
  })
  .strict()

export const teamTaskSchema = z
  .object({
    id: z.uuid(),
    title: z.string(),
    status: z.enum(TASK_STATUSES),
    priority: z.enum(TASK_PRIORITIES),
    assigneeId: z.uuid().nullable(),
    dueDate: z.iso.date().nullable(),
    estimateHours: hours.nullable(),
    projectName: z.string()
  })
  .strict()

export const taskListSchema = z
  .object({ tasks: z.array(teamTaskSchema).max(TEAM_DATA_LIMIT_MAX), truncated: z.boolean() })
  .strict()

/**
 * Task chưa xong có hạn trước hôm nay, nhóm theo người (`assigneeId` null = chưa giao), hạn cũ nhất lên đầu.
 * Tổng số task trong MỌI nhóm ≤ `TEAM_DATA_LIMIT_MAX`; còn nhiều hơn thì `truncated: true` (như `listTasks`).
 */
export const overdueSchema = z
  .object({
    groups: z.array(z.object({ assigneeId: z.uuid().nullable(), tasks: z.array(teamTaskSchema) }).strict()),
    truncated: z.boolean()
  })
  .strict()
  .refine((o) => o.groups.reduce((n, g) => n + g.tasks.length, 0) <= TEAM_DATA_LIMIT_MAX, {
    message: 'too_many_rows'
  })

/** Tỉ lệ kèm tử / mẫu số. Mẫu số 0 → `rate: null` ("chưa đủ dữ liệu"), không phải 0%. */
export const metricRatioSchema = z
  .object({ rate: z.number().min(0).max(1).nullable(), numerator: count, denominator: count })
  .strict()
  .refine((r) => r.numerator <= r.denominator && (r.rate === null) === (r.denominator === 0), {
    message: 'ratio_inconsistent'
  })

export const memberStatsSchema = z
  .object({
    memberId: z.uuid(),
    range: z.enum(METRIC_RANGES),
    /** % đúng hạn: task xong trong khoảng, có hạn. */
    onTime: metricRatioSchema,
    /** % qua review lần đầu: task xong trong khoảng, từng vào review. */
    firstPassReview: metricRatioSchema,
    /** Giờ còn mở (task chưa done, không phụ thuộc khoảng); task không ước lượng đếm riêng. */
    openHours: z.object({ hours, unestimatedCount: count }).strict(),
    /** Số task có `completed_at` trong khoảng. */
    completedCount: count
  })
  .strict()

/** Kết quả `getMemberStats`: 4 chỉ số + `truncated` khi task / sự kiện vượt trần đọc (chỉ số chỉ tính phần đã đọc). */
export const memberStatsResultSchema = memberStatsSchema.extend({ truncated: z.boolean() }).strict()

export type TeamMember = z.infer<typeof teamMemberSchema>
export type TeamSummary = z.infer<typeof teamSummarySchema>
export type TeamTask = z.infer<typeof teamTaskSchema>
export type TaskList = z.infer<typeof taskListSchema>
export type Overdue = z.infer<typeof overdueSchema>
export type MetricRatio = z.infer<typeof metricRatioSchema>
export type MemberStats = z.infer<typeof memberStatsSchema>
export type MemberStatsResult = z.infer<typeof memberStatsResultSchema>

export const teamDataOutputSchemas = {
  getTeamSummary: teamSummarySchema,
  listTasks: taskListSchema,
  getOverdue: overdueSchema,
  getMemberStats: memberStatsResultSchema
} as const satisfies Record<TeamDataKind, z.ZodType>

export type TeamDataOutput<K extends TeamDataKind> = z.infer<(typeof teamDataOutputSchemas)[K]>

/** Kết quả luôn ở dạng này — `teamData.request` không bao giờ ném lỗi ra ngoài. */
export type TeamDataResult<K extends TeamDataKind> =
  | { ok: true; data: TeamDataOutput<K> }
  | { ok: false; error: TeamDataError }

/** Schema kết quả của một `kind` (main kiểm kết quả từ renderer trước khi trả). */
export function teamDataResultSchema<K extends TeamDataKind>(kind: K): z.ZodType<TeamDataResult<K>> {
  return z.discriminatedUnion('ok', [
    z.object({ ok: z.literal(true), data: teamDataOutputSchemas[kind] }).strict(),
    z.object({ ok: z.literal(false), error: z.enum(TEAM_DATA_ERRORS) }).strict()
  ]) as unknown as z.ZodType<TeamDataResult<K>>
}

// ---------------- IPC main ↔ renderer ----------------

/** Main → renderer (`teamData:request`): `uid` là người main đang phục vụ (`AccountScope.current`). */
export type TeamDataRequestMessage = TeamDataQuery & { id: string; uid: string }

/**
 * Renderer → main (`teamData:respond`). `result` kiểm sau bằng `teamDataResultSchema(kind)` trong
 * `TeamDataBridge`, vì chỉ main biết `kind` của `id` đó.
 */
export const teamDataResponseSchema = z.object({ id: z.uuid(), uid: z.string().min(1), result: z.unknown() }).strict()
export type TeamDataResponse = z.infer<typeof teamDataResponseSchema>
