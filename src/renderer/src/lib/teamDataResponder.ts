import {
  TEAM_DATA_ERRORS,
  TEAM_DATA_LIMIT_MAX,
  TEAM_DATA_SCAN_EVENTS_MAX,
  TEAM_DATA_SCAN_TASKS_MAX,
  teamDataQuerySchema,
  type MemberStatsResult,
  type Overdue,
  type TaskList,
  type TeamDataError,
  type TeamDataKind,
  type TeamDataQuery,
  type TeamDataRequestMessage,
  type TeamDataResponse,
  type TeamDataResult,
  type TeamSummary,
  type TeamTask
} from '@shared/teamData'
import { computeMemberStats, rangeBounds, type MetricEvent, type MetricTask } from '@shared/teamMetrics'
import type { TaskRow } from '@shared/supabase.types'
import { localDate } from '@renderer/features/work/logic'
import { dbErrorCode, type Supabase } from './supabase'

/**
 * Responder của cầu dữ liệu team (B0.1c, `docs/tasks/b0.1-team-data-bridge.md`): nhận yêu cầu từ main, truy vấn
 * Supabase bằng phiên của CHÍNH người dùng (RLS chặn quyền), trả kết quả về main.
 *
 * Quy tắc an toàn (PR vi phạm sẽ không được merge):
 * - CHỈ ĐỌC: chỉ `.select(...)`, không insert / update / delete / upsert / rpc.
 * - Đúng 4 hàm cố định theo `kind`; cột liệt kê cụ thể, không `'*'`; không email, không description.
 * - Trả ≤ `TEAM_DATA_LIMIT_MAX` dòng; số tổng đếm bằng `count` + `head: true`; đọc để cộng / tính chỉ số thì có trần,
 *   chạm trần → `truncated: true`.
 * - Không ghi log nội dung (tên task, tên người).
 */

export type ResponderDeps = {
  /** null = chưa cấu hình Supabase (chế độ cá nhân). */
  getClient(): Supabase | null
  /** uid của phiên Supabase đang đăng nhập; null = chưa đăng nhập. */
  getUid(): string | null
  /** Team đang chọn trong app (`useTeam.currentTeamId`). */
  getTeamId(): string | null
  now?: () => Date
}

/** Lỗi đã biết → dừng hàm và trả mã lỗi (không phải lỗi code). */
class TeamDataFailure extends Error {
  constructor(readonly code: TeamDataError) {
    super(code)
  }
}

const TASK_COLUMNS = 'id, title, status, priority, assignee_id, due_date, estimate_hours, project_id'
type TaskPick = Pick<
  TaskRow,
  'id' | 'title' | 'status' | 'priority' | 'assignee_id' | 'due_date' | 'estimate_hours' | 'project_id'
>
/** Số task_id mỗi lần `.in(...)` — giữ URL của PostgREST ngắn. */
const IN_CHUNK = 200

/** Lỗi Supabase → mã của cầu. Lỗi lạ (không phải quyền / mạng) → `invalid_response`, không lộ nội dung lỗi. */
export function toTeamDataError(err: unknown): TeamDataError {
  if (err instanceof TeamDataFailure) return err.code
  const code = dbErrorCode(err)
  return (TEAM_DATA_ERRORS as readonly string[]).includes(code) ? (code as TeamDataError) : 'invalid_response'
}

function check<T>(res: { data: T | null; error: unknown }): T {
  if (res.error) throw res.error
  if (res.data === null) throw new TeamDataFailure('invalid_response')
  return res.data
}

function checkCount(res: { count: number | null; error: unknown }): number {
  if (res.error) throw res.error
  if (res.count === null) throw new TeamDataFailure('invalid_response')
  return res.count
}

function chunks<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

async function projectNames(db: Supabase, rows: readonly TaskPick[]): Promise<Map<string, string>> {
  const ids = [...new Set(rows.map((r) => r.project_id))]
  if (!ids.length) return new Map()
  const projects = check(await db.from('projects').select('id, name').in('id', ids))
  return new Map(projects.map((p) => [p.id, p.name]))
}

function toTask(row: TaskPick, names: Map<string, string>): TeamTask {
  return {
    id: row.id,
    title: row.title,
    status: row.status,
    priority: row.priority,
    assigneeId: row.assignee_id,
    dueDate: row.due_date,
    estimateHours: row.estimate_hours === null ? null : Number(row.estimate_hours),
    projectName: names.get(row.project_id) ?? ''
  }
}

async function getTeamSummary(db: Supabase, teamId: string, now: Date): Promise<TeamSummary> {
  // "Hôm nay" theo giờ máy, giống trang Tiến độ team (`progressOf`) — task quá hạn = chưa xong, hạn trước ngày này.
  const today = localDate(now)
  const head = { count: 'exact', head: true } as const
  const [team, memberRows, total, done, overdue, open] = await Promise.all([
    db.from('teams').select('name').eq('id', teamId).maybeSingle(),
    // Đọc thêm 1 dòng để biết có hơn 100 thành viên không (giống `listTasks`).
    db.from('team_members').select('user_id, role').eq('team_id', teamId).order('user_id').limit(TEAM_DATA_LIMIT_MAX + 1),
    db.from('tasks').select('id', head).eq('team_id', teamId),
    db.from('tasks').select('id', head).eq('team_id', teamId).eq('status', 'done'),
    db.from('tasks').select('id', head).eq('team_id', teamId).neq('status', 'done').lt('due_date', today),
    db
      .from('tasks')
      .select('estimate_hours')
      .eq('team_id', teamId)
      .neq('status', 'done')
      .not('estimate_hours', 'is', null)
      .limit(TEAM_DATA_SCAN_TASKS_MAX + 1)
  ])
  if (team.error) throw team.error
  // RLS ẩn team người dùng không thuộc → không có dòng.
  if (!team.data) throw new TeamDataFailure('not_allowed')
  const memberList = check(memberRows)
  const members = memberList.slice(0, TEAM_DATA_LIMIT_MAX)
  const profiles = members.length
    ? check(await db.from('profiles').select('id, display_name').in('id', members.map((m) => m.user_id)))
    : []
  const names = new Map(profiles.map((p) => [p.id, p.display_name]))
  const openRows = check(open)
  const truncated = openRows.length > TEAM_DATA_SCAN_TASKS_MAX || memberList.length > TEAM_DATA_LIMIT_MAX
  const hours = openRows.slice(0, TEAM_DATA_SCAN_TASKS_MAX).reduce((h, r) => h + Number(r.estimate_hours ?? 0), 0)
  return {
    teamName: team.data.name,
    members: members.map((m) => ({ id: m.user_id, name: names.get(m.user_id) ?? '', role: m.role })),
    totalTasks: checkCount(total),
    doneTasks: checkCount(done),
    overdueTasks: checkCount(overdue),
    openEstimateHours: Math.round(hours * 100) / 100,
    truncated
  }
}

async function listTasks(
  db: Supabase,
  teamId: string,
  args: Extract<TeamDataQuery, { kind: 'listTasks' }>['args']
): Promise<TaskList> {
  const limit = Math.min(args.limit, TEAM_DATA_LIMIT_MAX)
  let q = db.from('tasks').select(TASK_COLUMNS).eq('team_id', teamId)
  if (args.projectId) q = q.eq('project_id', args.projectId)
  if (args.assigneeId) q = q.eq('assignee_id', args.assigneeId)
  if (args.status) q = q.eq('status', args.status)
  if (args.dueBefore) q = q.lt('due_date', args.dueBefore)
  const rows = check(
    await q.order('due_date', { ascending: true, nullsFirst: false }).order('id').limit(limit + 1)
  ) as TaskPick[]
  const kept = rows.slice(0, limit)
  const names = await projectNames(db, kept)
  return { tasks: kept.map((r) => toTask(r, names)), truncated: rows.length > limit }
}

async function getOverdue(db: Supabase, teamId: string, assigneeId: string | undefined, now: Date): Promise<Overdue> {
  let q = db
    .from('tasks')
    .select(TASK_COLUMNS)
    .eq('team_id', teamId)
    .neq('status', 'done')
    .lt('due_date', localDate(now))
  if (assigneeId) q = q.eq('assignee_id', assigneeId)
  const rows = check(await q.order('due_date', { ascending: true }).order('id').limit(TEAM_DATA_LIMIT_MAX + 1)) as TaskPick[]
  const kept = rows.slice(0, TEAM_DATA_LIMIT_MAX)
  const names = await projectNames(db, kept)
  // Giữ thứ tự hạn cũ nhất: nhóm xuất hiện theo task cũ nhất của người đó.
  const groups = new Map<string | null, TeamTask[]>()
  for (const r of kept) {
    const list = groups.get(r.assignee_id) ?? []
    list.push(toTask(r, names))
    groups.set(r.assignee_id, list)
  }
  return {
    groups: [...groups].map(([id, tasks]) => ({ assigneeId: id, tasks })),
    truncated: rows.length > TEAM_DATA_LIMIT_MAX
  }
}

async function getMemberStats(
  db: Supabase,
  teamId: string,
  args: Extract<TeamDataQuery, { kind: 'getMemberStats' }>['args'],
  now: Date
): Promise<MemberStatsResult> {
  const { start } = rangeBounds(args.range, now)
  // Task cần cho 4 chỉ số: chưa xong (giờ còn mở) + xong từ đầu khoảng (đúng hạn, review, số task xong).
  const tasks = check(
    await db
      .from('tasks')
      .select('id, assignee_id, status, due_date, estimate_hours, completed_at')
      .eq('team_id', teamId)
      .eq('assignee_id', args.memberId)
      .or(`status.neq.done,completed_at.gte.${start.toISOString()}`)
      .order('id')
      .limit(TEAM_DATA_SCAN_TASKS_MAX + 1)
  ) as MetricTask[]
  let truncated = tasks.length > TEAM_DATA_SCAN_TASKS_MAX
  const kept = tasks.slice(0, TEAM_DATA_SCAN_TASKS_MAX).map((t) => ({
    ...t,
    estimate_hours: t.estimate_hours === null ? null : Number(t.estimate_hours)
  }))
  // % qua review lần đầu cần TOÀN BỘ lịch sử của task đã xong (không lọc theo khoảng) — chỉ đọc cho task done.
  const doneIds = kept.filter((t) => t.status === 'done').map((t) => t.id)
  const events: MetricEvent[] = []
  for (const ids of chunks(doneIds, IN_CHUNK)) {
    const room = TEAM_DATA_SCAN_EVENTS_MAX - events.length
    if (room <= 0) {
      truncated = true
      break
    }
    const rows = check(
      await db
        .from('task_status_events')
        .select('id, task_id, from_status, to_status, at')
        .in('task_id', ids)
        .order('at')
        .order('id')
        .limit(room + 1)
    ) as MetricEvent[]
    if (rows.length > room) truncated = true
    events.push(...rows.slice(0, room))
  }
  return { ...computeMemberStats(kept, events, args.memberId, args.range, now), truncated }
}

async function run(db: Supabase, teamId: string, query: TeamDataQuery, now: Date): Promise<unknown> {
  switch (query.kind) {
    case 'getTeamSummary':
      return getTeamSummary(db, teamId, now)
    case 'listTasks':
      return listTasks(db, teamId, query.args)
    case 'getOverdue':
      return getOverdue(db, teamId, query.args.assigneeId, now)
    case 'getMemberStats':
      return getMemberStats(db, teamId, query.args, now)
  }
}

/** Trả lời một yêu cầu của main. Không bao giờ ném lỗi; `uid` trả về là của yêu cầu để main đối chiếu. */
export async function answerTeamDataRequest(
  message: TeamDataRequestMessage,
  deps: ResponderDeps
): Promise<TeamDataResponse> {
  const reply = (result: TeamDataResult<TeamDataKind> | { ok: true; data: unknown }): TeamDataResponse => ({
    id: message.id,
    uid: message.uid,
    result
  })
  const fail = (error: TeamDataError): TeamDataResponse => reply({ ok: false, error })
  try {
    const db = deps.getClient()
    const uid = deps.getUid()
    if (!db || !uid) return fail('not_signed_in')
    if (uid !== message.uid) return fail('account_changed')
    const teamId = deps.getTeamId()
    if (!teamId) return fail('no_team')
    // Main đã kiểm, kiểm lại ở đây: chỉ 4 kind cố định, tham số không thừa.
    const query = teamDataQuerySchema.safeParse({ kind: message.kind, args: message.args })
    if (!query.success) return fail('invalid_response')
    const data = await run(db, teamId, query.data, deps.now?.() ?? new Date())
    // Đổi tài khoản / đổi team trong lúc truy vấn → bỏ dữ liệu (không trả dữ liệu team cũ như của team đang chọn).
    if (deps.getUid() !== message.uid) return fail('account_changed')
    if (deps.getTeamId() !== teamId) return fail('team_changed')
    return reply({ ok: true, data })
  } catch (err) {
    return fail(toTeamDataError(err))
  }
}
