import { METRIC_RANGES, type MetricRange, type MetricRatio } from '@shared/teamData'
import { computeMemberStats, completedCount, firstPassReviewRate, onTimeRate, rangeBounds, type MetricEvent, type MetricTask } from '@shared/teamMetrics'
import type { StatDelta } from '@renderer/components/ui/stats'

/**
 * Gom 3 chỉ số B1.3 cho trang Tiến độ team. Hàm thuần: mọi phép tính nằm ở `@shared/teamMetrics` (dùng chung với
 * trợ lý ở B0.1), file này chỉ ghép lại cho giao diện. "Hôm nay" / "Tuần này" theo giờ máy người xem.
 */

export type TeamEvents = { events: MetricEvent[]; truncated: boolean }

export type DashboardMetrics = {
  completed: { value: number; previous: number; delta: StatDelta | null }
  onTime: MetricRatio
  /** `rate: null` khi chưa tải xong lịch sử hoặc lịch sử quá trần (không đủ dữ liệu → không đưa số sai). */
  firstPass: MetricRatio
  completedByMember: Map<string, number>
}

/** Cùng thời điểm này của khoảng trước (hôm qua / tuần trước), theo giờ máy. */
export function previousNow(range: MetricRange, now: Date): Date {
  const prev = new Date(now)
  prev.setDate(prev.getDate() - (range === 'day' ? 1 : 7))
  return prev
}

/** % thay đổi so với khoảng trước. Khoảng trước 0 → không có delta (tránh "+∞%"). */
export function changePercent(current: number, previous: number): StatDelta | null {
  if (previous === 0) return null
  return { value: Math.round(((current - previous) / previous) * 1000) / 10, good: 'up' }
}

const NO_DATA: MetricRatio = { rate: null, numerator: 0, denominator: 0 }

export function buildDashboardMetrics(
  tasks: readonly MetricTask[],
  history: TeamEvents | undefined,
  memberIds: readonly string[],
  range: MetricRange,
  now: Date
): DashboardMetrics {
  const bounds = rangeBounds(range, now)
  const value = completedCount(tasks, bounds)
  const previous = completedCount(tasks, rangeBounds(range, previousNow(range, now)))
  const events = history && !history.truncated ? history.events : null
  return {
    completed: { value, previous, delta: changePercent(value, previous) },
    onTime: onTimeRate(tasks, bounds),
    firstPass: events ? firstPassReviewRate(tasks, events, bounds) : NO_DATA,
    completedByMember: new Map(
      memberIds.map((id) => [id, computeMemberStats(tasks, events ?? [], id, range, now).completedCount] as const)
    )
  }
}

/** Tỉ lệ → % làm tròn cho `StatCard`; `null` giữ nguyên để thẻ hiện "—". */
export function ratioPercent(r: MetricRatio): number | null {
  return r.rate === null ? null : Math.round(r.rate * 100)
}

// ---- Khoảng đã chọn: lưu trên máy theo team (chỉ là lựa chọn xem của chính người này) ----

const rangeKey = (teamId: string): string => `mmc.dashboard.range.${teamId}`

export function loadRange(storage: Pick<Storage, 'getItem'> | undefined, teamId: string | null): MetricRange {
  try {
    const v = teamId ? storage?.getItem(rangeKey(teamId)) : null
    return (METRIC_RANGES as readonly string[]).includes(v ?? '') ? (v as MetricRange) : 'week'
  } catch {
    return 'week'
  }
}

export function saveRange(storage: Pick<Storage, 'setItem'> | undefined, teamId: string | null, range: MetricRange): void {
  if (!teamId) return
  try {
    storage?.setItem(rangeKey(teamId), range)
  } catch {
    // Hết chỗ / bị chặn: chỉ mất lựa chọn lần sau, không ảnh hưởng số liệu.
  }
}
