import type { TaskRow, TaskStatusEventRow } from './supabase.types'
import type { MemberStats, MetricRange, MetricRatio } from './teamData'

/**
 * 4 chỉ số thành viên của B0.1 (`getMemberStats`) — hàm thuần, không gọi mạng.
 *
 * Quy ước thời gian: mọi mốc tính theo GIỜ MÁY người xem (đề xuất, chờ chủ dự án xác nhận; tài liệu B0.1 còn để là câu hỏi mở).
 * - Khoảng theo lịch, nửa mở [start, end): `day` = 00:00 hôm nay → 00:00 mai; `week` = thứ Hai 00:00 → thứ Hai tuần sau.
 * - "Cuối ngày hạn" = trước 00:00 ngày hôm sau theo giờ máy.
 *
 * Giới hạn đã biết: task đổi người làm thì tính hết cho người được giao HIỆN TẠI (`assignee_id`),
 * vì lịch sử đổi người không được lưu.
 */

export type MetricTask = Pick<TaskRow, 'id' | 'assignee_id' | 'status' | 'due_date' | 'estimate_hours' | 'completed_at'>
export type MetricEvent = Pick<TaskStatusEventRow, 'id' | 'task_id' | 'from_status' | 'to_status' | 'at'>
export type Bounds = { start: Date; end: Date }

/** Mốc thời gian dạng timestamptz của Supabase → mili giây; chuỗi hỏng / null → null. */
function parseTimestamp(value: string | null | undefined): number | null {
  if (!value) return null
  const ms = Date.parse(value)
  return Number.isNaN(ms) ? null : ms
}

/**
 * Hết ngày hạn: `'YYYY-MM-DD'` → 00:00 ngày HÔM SAU theo giờ máy (mốc loại trừ).
 * Cố ý không dùng `new Date('YYYY-MM-DD')`: chuỗi chỉ có ngày bị hiểu là giờ UTC, lệch 7 tiếng ở Việt Nam.
 */
function dueDeadline(due: string | null | undefined): number | null {
  const m = due ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(due) : null
  if (!m) return null
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const day = new Date(y, mo - 1, d)
  // Ngày không tồn tại (vd 2026-02-30) bị Date tự đẩy sang tháng sau → coi là hỏng.
  if (day.getFullYear() !== y || day.getMonth() !== mo - 1 || day.getDate() !== d) return null
  return new Date(y, mo - 1, d + 1).getTime()
}

function ratio(numerator: number, denominator: number): MetricRatio {
  return { rate: denominator === 0 ? null : numerator / denominator, numerator, denominator }
}

/** Khoảng theo lịch chứa `now`, theo giờ máy. Tuần bắt đầu thứ Hai. */
export function rangeBounds(range: MetricRange, now: Date): Bounds {
  const [y, m, d] = [now.getFullYear(), now.getMonth(), now.getDate()]
  if (range === 'day') return { start: new Date(y, m, d), end: new Date(y, m, d + 1) }
  const sinceMonday = (now.getDay() + 6) % 7
  return { start: new Date(y, m, d - sinceMonday), end: new Date(y, m, d - sinceMonday + 7) }
}

/** Task `done` có `completed_at` hợp lệ nằm trong [start, end). Thiếu / hỏng `completed_at` → không tính. */
export function completedInRange<T extends MetricTask>(tasks: readonly T[], bounds: Bounds): T[] {
  const [start, end] = [bounds.start.getTime(), bounds.end.getTime()]
  return tasks.filter((t) => {
    if (t.status !== 'done') return false
    const at = parseTimestamp(t.completed_at)
    return at !== null && at >= start && at < end
  })
}

/** Số task xong trong khoảng. */
export function completedCount(tasks: readonly MetricTask[], bounds: Bounds): number {
  return completedInRange(tasks, bounds).length
}

/**
 * % đúng hạn: trong các task xong trong khoảng VÀ có hạn hợp lệ, bao nhiêu xong không muộn hơn cuối ngày hạn.
 * Task không hạn / hạn hỏng không vào mẫu số.
 */
export function onTimeRate(tasks: readonly MetricTask[], bounds: Bounds): MetricRatio {
  let onTime = 0
  let withDue = 0
  for (const t of completedInRange(tasks, bounds)) {
    const deadline = dueDeadline(t.due_date)
    if (deadline === null) continue
    withDue++
    if ((parseTimestamp(t.completed_at) as number) < deadline) onTime++
  }
  return ratio(onTime, withDue)
}

const SENT_BACK = new Set<string>(['todo', 'in_progress'])

/**
 * % qua review lần đầu: trong các task xong trong khoảng và TỪNG vào `review`, bao nhiêu KHÔNG bị chuyển
 * về `todo` / `in_progress` sau lần đầu vào review. Task chưa từng vào review không vào mẫu số.
 *
 * Theo đúng câu chữ tài liệu B0.1 (chờ chủ dự án xác nhận): BẤT KỲ lần về todo / in_progress nào sau lần đầu
 * vào review đều tính là không qua — kể cả sau khi đã done rồi bị mở lại. Chuyển sang `blocked` không tính là trả về.
 *
 * `events` PHẢI là TOÀN BỘ lịch sử trạng thái của các task (không lọc theo khoảng) — lọc theo khoảng sẽ làm mất
 * lần vào review trước khoảng và cho kết quả sai (ghi chú cho B0.1b khi viết câu truy vấn).
 * Sắp theo (`at`, `id`) để hai sự kiện trùng giờ vẫn đúng thứ tự; sự kiện có `at` hỏng bị bỏ qua.
 */
export function firstPassReviewRate(
  tasks: readonly MetricTask[],
  events: readonly MetricEvent[],
  bounds: Bounds
): MetricRatio {
  const byTask = new Map<string, { at: number; id: number; to: string }[]>()
  for (const e of events) {
    const at = parseTimestamp(e.at)
    if (at === null) continue
    const list = byTask.get(e.task_id) ?? []
    list.push({ at, id: e.id, to: e.to_status })
    byTask.set(e.task_id, list)
  }
  let passed = 0
  let reviewed = 0
  for (const t of completedInRange(tasks, bounds)) {
    const history = (byTask.get(t.id) ?? []).sort((a, b) => a.at - b.at || a.id - b.id)
    const firstReview = history.findIndex((e) => e.to === 'review')
    if (firstReview === -1) continue
    reviewed++
    if (!history.slice(firstReview + 1).some((e) => SENT_BACK.has(e.to))) passed++
  }
  return ratio(passed, reviewed)
}

function isEstimate(h: unknown): h is number {
  return typeof h === 'number' && Number.isFinite(h) && h >= 0
}

/** Giờ còn mở: tổng `estimate_hours` của task chưa `done` (kể cả `blocked`). Không có / hỏng → đếm riêng. */
export function openHours(tasks: readonly MetricTask[]): MemberStats['openHours'] {
  let hours = 0
  let unestimatedCount = 0
  for (const t of tasks) {
    if (t.status === 'done') continue
    if (isEstimate(t.estimate_hours)) hours += t.estimate_hours
    else unestimatedCount++
  }
  // estimate_hours là numeric(6,2): làm tròn 2 số lẻ để không ra 0.30000000000000004.
  return { hours: Math.round(hours * 100) / 100, unestimatedCount }
}

/** 4 chỉ số của một thành viên: chỉ task có `assignee_id` = `memberId` (người được giao hiện tại). */
export function computeMemberStats(
  tasks: readonly MetricTask[],
  events: readonly MetricEvent[],
  memberId: string,
  range: MetricRange,
  now: Date
): MemberStats {
  const mine = tasks.filter((t) => t.assignee_id === memberId)
  const bounds = rangeBounds(range, now)
  return {
    memberId,
    range,
    onTime: onTimeRate(mine, bounds),
    firstPassReview: firstPassReviewRate(mine, events, bounds),
    openHours: openHours(mine),
    completedCount: completedCount(mine, bounds)
  }
}
