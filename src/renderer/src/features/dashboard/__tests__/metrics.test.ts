import { describe, expect, it } from 'vitest'
import type { MetricEvent, MetricTask } from '@shared/teamMetrics'
import { buildDashboardMetrics, changePercent, loadRange, previousNow, ratioPercent, saveRange } from '../metrics'

// Thứ Tư 2026-12-16 14:00 giờ máy. Tuần này = T2 14/12 → T2 21/12; tuần trước = 7/12 → 14/12.
const NOW = new Date(2026, 11, 16, 14)
const at = (day: number, h = 10): string => new Date(2026, 11, day, h).toISOString()

let n = 0
const task = (p: Partial<MetricTask>): MetricTask => ({
  id: `t${++n}`,
  assignee_id: 'a',
  status: 'done',
  due_date: null,
  estimate_hours: null,
  completed_at: null,
  ...p
})
let e = 0
const ev = (task_id: string, to_status: string, day: number): MetricEvent =>
  ({ id: ++e, task_id, from_status: null, to_status, at: at(day) }) as MetricEvent

describe('buildDashboardMetrics', () => {
  it('tuần không có task xong → 0 việc, 2 tỉ lệ null ("—"), không delta', () => {
    const m = buildDashboardMetrics([task({ status: 'todo' })], { events: [], truncated: false }, ['a'], 'week', NOW)
    expect(m.completed).toEqual({ value: 0, previous: 0, delta: null })
    expect(ratioPercent(m.onTime)).toBeNull()
    expect(ratioPercent(m.firstPass)).toBeNull()
  })

  it('so với tuần trước; tuần trước 0 → không có delta vô hạn', () => {
    const tasks = [task({ completed_at: at(15) }), task({ completed_at: at(16) }), task({ completed_at: at(9) })]
    const m = buildDashboardMetrics(tasks, undefined, [], 'week', NOW)
    expect(m.completed).toEqual({ value: 2, previous: 1, delta: { value: 100, good: 'up' } })
    expect(buildDashboardMetrics(tasks.slice(0, 2), undefined, [], 'week', NOW).completed.delta).toBeNull()
  })

  it('Hôm nay so với hôm qua', () => {
    const tasks = [task({ completed_at: at(16) }), task({ completed_at: at(15) }), task({ completed_at: at(15, 20) })]
    const m = buildDashboardMetrics(tasks, undefined, [], 'day', NOW)
    expect(m.completed).toEqual({ value: 1, previous: 2, delta: { value: -50, good: 'up' } })
  })

  it('đúng hạn giữ tử / mẫu số; task không hạn không vào mẫu số', () => {
    const tasks = [
      task({ completed_at: at(15), due_date: '2026-12-15' }),
      task({ completed_at: at(16), due_date: '2026-12-14' }),
      task({ completed_at: at(16) })
    ]
    const m = buildDashboardMetrics(tasks, undefined, [], 'week', NOW)
    expect(m.onTime).toEqual({ rate: 0.5, numerator: 1, denominator: 2 })
    expect(ratioPercent(m.onTime)).toBe(50)
  })

  it('qua review lần đầu dùng TOÀN BỘ lịch sử (vào review trước khoảng vẫn tính)', () => {
    const ok = task({ completed_at: at(15) })
    const back = task({ completed_at: at(16) })
    const events = [ev(ok.id, 'review', 10), ev(ok.id, 'done', 15), ev(back.id, 'review', 14), ev(back.id, 'in_progress', 14), ev(back.id, 'done', 16)]
    const m = buildDashboardMetrics([ok, back], { events, truncated: false }, [], 'week', NOW)
    expect(m.firstPass).toEqual({ rate: 0.5, numerator: 1, denominator: 2 })
  })

  it('lịch sử chạm trần hoặc chưa tải → "Chưa đủ dữ liệu" thay vì số sai', () => {
    const t = task({ completed_at: at(15) })
    const events = [ev(t.id, 'review', 15)]
    expect(buildDashboardMetrics([t], { events, truncated: true }, [], 'week', NOW).firstPass.rate).toBeNull()
    expect(buildDashboardMetrics([t], undefined, [], 'week', NOW).firstPass.rate).toBeNull()
  })

  it('số việc xong theo từng người lấy từ computeMemberStats (người được giao hiện tại)', () => {
    const tasks = [task({ assignee_id: 'a', completed_at: at(15) }), task({ assignee_id: 'b', completed_at: at(9) }), task({ assignee_id: 'b', completed_at: at(16) })]
    const m = buildDashboardMetrics(tasks, undefined, ['a', 'b', 'c'], 'week', NOW)
    expect([...m.completedByMember]).toEqual([
      ['a', 1],
      ['b', 1],
      ['c', 0]
    ])
  })
})

describe('khoảng trước + delta', () => {
  it('previousNow lùi 1 ngày / 7 ngày theo lịch', () => {
    expect(previousNow('day', NOW)).toEqual(new Date(2026, 11, 15, 14))
    expect(previousNow('week', NOW)).toEqual(new Date(2026, 11, 9, 14))
  })
  it('changePercent làm tròn 1 số lẻ', () => {
    expect(changePercent(4, 3)).toEqual({ value: 33.3, good: 'up' })
    expect(changePercent(3, 3)).toEqual({ value: 0, good: 'up' })
    expect(changePercent(5, 0)).toBeNull()
  })
})

describe('lưu khoảng theo team', () => {
  it('mặc định Tuần này; giá trị lạ / không có team / storage lỗi → Tuần này', () => {
    const store = new Map<string, string>()
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) }
    expect(loadRange(storage, 'team-1')).toBe('week')
    saveRange(storage, 'team-1', 'day')
    expect(loadRange(storage, 'team-1')).toBe('day')
    expect(loadRange(storage, 'team-2')).toBe('week')
    store.set('mmc.dashboard.range.team-1', 'month')
    expect(loadRange(storage, 'team-1')).toBe('week')
    expect(loadRange(storage, null)).toBe('week')
    expect(loadRange({ getItem: () => { throw new Error('blocked') } }, 'team-1')).toBe('week')
    expect(() => saveRange({ setItem: () => { throw new Error('full') } }, 'team-1', 'day')).not.toThrow()
  })
})
