import { describe, expect, it } from 'vitest'
import type { TaskStatus } from '../schemas'
import {
  completedCount,
  computeMemberStats,
  firstPassReviewRate,
  onTimeRate,
  openHours,
  rangeBounds,
  type MetricEvent,
  type MetricTask
} from '../teamMetrics'

/**
 * Mọi mốc dựng bằng `new Date(y, m, d, …)` = GIỜ MÁY (quy ước đề xuất, chờ chủ dự án xác nhận: cuối ngày hạn và khoảng day/week theo giờ máy),
 * nên test đúng ở mọi múi giờ. Chạy thêm với TZ=Asia/Ho_Chi_Minh và TZ=UTC để chắc không lệch.
 */
const local = (y: number, m: number, d: number, h = 0, mi = 0, s = 0, ms = 0): string =>
  new Date(y, m - 1, d, h, mi, s, ms).toISOString()

const ME = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'

let seq = 0
function task(p: Partial<MetricTask> = {}): MetricTask {
  seq++
  return {
    id: `t${seq}`,
    assignee_id: ME,
    status: 'done',
    due_date: null,
    estimate_hours: null,
    completed_at: null,
    ...p
  }
}

let eventId = 0
/** Lịch sử trạng thái của một task: mỗi bước cách nhau 1 phút, bắt đầu 2026-12-01 09:00 giờ máy. */
function history(taskId: string, statuses: TaskStatus[]): MetricEvent[] {
  return statuses.map((to, i) => ({
    id: ++eventId,
    task_id: taskId,
    from_status: i === 0 ? null : statuses[i - 1],
    to_status: to,
    at: local(2026, 12, 1, 9, i)
  }))
}

// Thứ Tư 2026-12-09 15:00; tuần = thứ Hai 07/12 → thứ Hai 14/12.
const NOW = new Date(2026, 11, 9, 15, 0)
const WEEK = rangeBounds('week', NOW)
const DAY = rangeBounds('day', NOW)
const IN_WEEK = local(2026, 12, 8, 10)

describe('rangeBounds (theo lịch, giờ máy, tuần bắt đầu thứ Hai)', () => {
  it('day: 00:00 hôm nay → 00:00 mai, cả lúc 00:00 và 23:59', () => {
    for (const now of [new Date(2026, 11, 9, 0, 0), new Date(2026, 11, 9, 23, 59, 59)]) {
      const b = rangeBounds('day', now)
      expect(b.start).toEqual(new Date(2026, 11, 9))
      expect(b.end).toEqual(new Date(2026, 11, 10))
    }
  })

  it('week: thứ Hai và Chủ nhật cùng một tuần', () => {
    const monday = rangeBounds('week', new Date(2026, 11, 7, 0, 0))
    const sunday = rangeBounds('week', new Date(2026, 11, 13, 23, 59))
    for (const b of [monday, sunday]) {
      expect(b.start).toEqual(new Date(2026, 11, 7))
      expect(b.end).toEqual(new Date(2026, 11, 14))
    }
  })

  it('week vắt qua năm', () => {
    const b = rangeBounds('week', new Date(2027, 0, 1, 12)) // thứ Sáu 01/01/2027
    expect(b.start).toEqual(new Date(2026, 11, 28))
    expect(b.end).toEqual(new Date(2027, 0, 4))
  })

  it('qua nửa đêm: 23:59:59.999 còn trong khoảng, 00:00 hôm sau thì không', () => {
    const tasks = [
      task({ completed_at: local(2026, 12, 9, 23, 59, 59, 999) }),
      task({ completed_at: local(2026, 12, 10, 0, 0) }),
      task({ completed_at: local(2026, 12, 9, 0, 0) }),
      task({ completed_at: local(2026, 12, 8, 23, 59, 59, 999) })
    ]
    expect(completedCount(tasks, DAY)).toBe(2)
    // Chủ nhật 23:59 vào tuần, thứ Hai 00:00 tuần sau thì không.
    const weekEdge = [
      task({ completed_at: local(2026, 12, 13, 23, 59, 59, 999) }),
      task({ completed_at: local(2026, 12, 14, 0, 0) }),
      task({ completed_at: local(2026, 12, 6, 23, 59, 59, 999) })
    ]
    expect(completedCount(weekEdge, WEEK)).toBe(1)
  })
})

describe('completedCount', () => {
  it('đếm task done có completed_at trong khoảng', () => {
    const tasks = [
      task({ completed_at: IN_WEEK }),
      task({ completed_at: local(2026, 12, 9, 8) }),
      task({ completed_at: local(2026, 11, 30, 8) }) // tuần trước
    ]
    expect(completedCount(tasks, WEEK)).toBe(2)
  })

  it('rỗng → 0', () => {
    expect(completedCount([], WEEK)).toBe(0)
  })

  it('dữ liệu thiếu / lỗi: done thiếu completed_at, completed_at hỏng, chưa done mà còn completed_at → không đếm', () => {
    const tasks = [
      task({ completed_at: null }),
      task({ completed_at: 'không-phải-ngày' }),
      task({ status: 'in_progress', completed_at: IN_WEEK })
    ]
    expect(completedCount(tasks, WEEK)).toBe(0)
  })

  it('completed_at dạng Supabase thật (micro giây, +00:00) đọc được', () => {
    const t = task({ completed_at: '2026-12-09T08:12:33.123456+00:00', due_date: '2026-12-09' })
    expect(completedCount([t], WEEK)).toBe(1)
    expect(onTimeRate([t], WEEK)).toEqual({ rate: 1, numerator: 1, denominator: 1 })
  })
})

describe('onTimeRate (% đúng hạn, cuối ngày hạn theo giờ máy)', () => {
  it('bình thường: 2/3 đúng hạn', () => {
    const tasks = [
      task({ due_date: '2026-12-09', completed_at: local(2026, 12, 8, 10) }),
      task({ due_date: '2026-12-08', completed_at: local(2026, 12, 8, 18) }),
      task({ due_date: '2026-12-07', completed_at: local(2026, 12, 9, 9) })
    ]
    expect(onTimeRate(tasks, WEEK)).toEqual({ rate: 2 / 3, numerator: 2, denominator: 3 })
  })

  it('xong 23:59:59.999 ngày hạn → đúng hạn; xong 00:00 hôm sau → trễ', () => {
    // Nếu ai đó đổi sang new Date('YYYY-MM-DD') (giờ UTC), ca "00:00 hôm sau" sẽ thành đúng hạn khi chạy TZ=Asia/Ho_Chi_Minh.
    const tasks = [
      task({ due_date: '2026-12-08', completed_at: local(2026, 12, 8, 23, 59, 59, 999) }),
      task({ due_date: '2026-12-08', completed_at: local(2026, 12, 9, 0, 0) })
    ]
    expect(onTimeRate(tasks, WEEK)).toEqual({ rate: 0.5, numerator: 1, denominator: 2 })
  })

  it('rỗng → rate null (không phải 0%)', () => {
    expect(onTimeRate([], WEEK)).toEqual({ rate: null, numerator: 0, denominator: 0 })
  })

  it('chỉ có task không hạn → null', () => {
    expect(onTimeRate([task({ completed_at: IN_WEEK })], WEEK)).toEqual({ rate: null, numerator: 0, denominator: 0 })
  })

  it('dữ liệu lỗi: hạn hỏng / ngày không tồn tại, completed_at thiếu, xong ngoài khoảng, chưa done → không vào mẫu số', () => {
    const tasks = [
      task({ due_date: '09/12/2026', completed_at: IN_WEEK }),
      task({ due_date: '2026-02-30', completed_at: IN_WEEK }),
      task({ due_date: '2026-12-09', completed_at: null }),
      task({ due_date: '2026-12-09', completed_at: local(2026, 11, 30, 9) }),
      task({ status: 'review', due_date: '2026-12-09', completed_at: IN_WEEK }),
      task({ due_date: '2026-12-09', completed_at: IN_WEEK })
    ]
    expect(onTimeRate(tasks, WEEK)).toEqual({ rate: 1, numerator: 1, denominator: 1 })
  })
})

describe('firstPassReviewRate (% qua review lần đầu)', () => {
  const done = (): MetricTask => task({ completed_at: IN_WEEK })

  it('review → done: qua', () => {
    const t = done()
    const ev = history(t.id, ['todo', 'in_progress', 'review', 'done'])
    expect(firstPassReviewRate([t], ev, WEEK)).toEqual({ rate: 1, numerator: 1, denominator: 1 })
  })

  it('review → in_progress → review → done: không qua', () => {
    const t = done()
    const ev = history(t.id, ['todo', 'in_progress', 'review', 'in_progress', 'review', 'done'])
    expect(firstPassReviewRate([t], ev, WEEK)).toEqual({ rate: 0, numerator: 0, denominator: 1 })
  })

  it('review → todo → … → done: không qua', () => {
    const t = done()
    const ev = history(t.id, ['todo', 'review', 'todo', 'review', 'done'])
    expect(firstPassReviewRate([t], ev, WEEK).numerator).toBe(0)
  })

  it('review → blocked → review → done: qua (blocked không phải trả về)', () => {
    const t = done()
    const ev = history(t.id, ['in_progress', 'review', 'blocked', 'review', 'done'])
    expect(firstPassReviewRate([t], ev, WEEK)).toEqual({ rate: 1, numerator: 1, denominator: 1 })
  })

  it('review → blocked → in_progress → review → done: không qua', () => {
    const t = done()
    const ev = history(t.id, ['in_progress', 'review', 'blocked', 'in_progress', 'review', 'done'])
    expect(firstPassReviewRate([t], ev, WEEK).numerator).toBe(0)
  })

  it('mở lại sau done (review → done → todo → … → done): không qua — theo câu chữ tài liệu, chờ xác nhận', () => {
    const t = done()
    const ev = history(t.id, ['in_progress', 'review', 'done', 'todo', 'in_progress', 'done'])
    expect(firstPassReviewRate([t], ev, WEEK)).toEqual({ rate: 0, numerator: 0, denominator: 1 })
  })

  it('done → review → done: lần đầu vào review sau đó không bị trả về → qua', () => {
    const t = done()
    const ev = history(t.id, ['done', 'review', 'done'])
    expect(firstPassReviewRate([t], ev, WEEK)).toEqual({ rate: 1, numerator: 1, denominator: 1 })
  })

  it('task tạo thẳng ở review (from_status null) → có vào review', () => {
    const t = done()
    const ev = history(t.id, ['review', 'done'])
    expect(ev[0].from_status).toBeNull()
    expect(firstPassReviewRate([t], ev, WEEK).denominator).toBe(1)
  })

  it('sự kiện truyền vào lộn thứ tự vẫn tính đúng', () => {
    const t = done()
    const ev = history(t.id, ['todo', 'review', 'in_progress', 'review', 'done']).reverse()
    expect(firstPassReviewRate([t], ev, WEEK).numerator).toBe(0)
  })

  it('hai sự kiện trùng at → xếp theo id', () => {
    const t = done()
    const at = local(2026, 12, 2, 9)
    // review(id 10) rồi in_progress(id 11) cùng một mốc → đã bị trả về.
    const sentBack: MetricEvent[] = [
      { id: 11, task_id: t.id, from_status: 'review', to_status: 'in_progress', at },
      { id: 10, task_id: t.id, from_status: 'in_progress', to_status: 'review', at },
      { id: 12, task_id: t.id, from_status: 'in_progress', to_status: 'done', at: local(2026, 12, 3, 9) }
    ]
    expect(firstPassReviewRate([t], sentBack, WEEK).numerator).toBe(0)
    // in_progress(id 10) rồi review(id 11) cùng một mốc → in_progress xảy ra TRƯỚC review → qua.
    const before: MetricEvent[] = [
      { id: 11, task_id: t.id, from_status: 'in_progress', to_status: 'review', at },
      { id: 10, task_id: t.id, from_status: 'todo', to_status: 'in_progress', at },
      { id: 12, task_id: t.id, from_status: 'review', to_status: 'done', at: local(2026, 12, 3, 9) }
    ]
    expect(firstPassReviewRate([t], before, WEEK)).toEqual({ rate: 1, numerator: 1, denominator: 1 })
  })

  it('tỉ lệ trên nhiều task: 1 qua, 1 không qua, 1 chưa từng review (không tính)', () => {
    const [a, b, c] = [done(), done(), done()]
    const ev = [
      ...history(a.id, ['todo', 'review', 'done']),
      ...history(b.id, ['todo', 'review', 'in_progress', 'review', 'done']),
      ...history(c.id, ['todo', 'in_progress', 'done'])
    ]
    expect(firstPassReviewRate([a, b, c], ev, WEEK)).toEqual({ rate: 0.5, numerator: 1, denominator: 2 })
  })

  it('rỗng: không task, không sự kiện, hoặc chưa task nào từng review → null', () => {
    const t = done()
    expect(firstPassReviewRate([], [], WEEK)).toEqual({ rate: null, numerator: 0, denominator: 0 })
    expect(firstPassReviewRate([t], [], WEEK).rate).toBeNull()
    expect(firstPassReviewRate([t], history(t.id, ['todo', 'done']), WEEK).rate).toBeNull()
  })

  it('task xong ngoài khoảng / chưa done → không tính dù có review', () => {
    const old = task({ completed_at: local(2026, 11, 30, 9) })
    const open = task({ status: 'review', completed_at: null })
    const ev = [...history(old.id, ['review', 'done']), ...history(open.id, ['review'])]
    expect(firstPassReviewRate([old, open], ev, WEEK).rate).toBeNull()
  })

  it('dữ liệu lỗi: at hỏng bị bỏ qua, sự kiện của task lạ bị bỏ qua', () => {
    const t = done()
    const ev: MetricEvent[] = [
      ...history(t.id, ['todo', 'review', 'done']),
      { id: 999, task_id: t.id, from_status: 'review', to_status: 'in_progress', at: 'hỏng' },
      ...history('task-khac', ['review', 'in_progress'])
    ]
    expect(firstPassReviewRate([t], ev, WEEK)).toEqual({ rate: 1, numerator: 1, denominator: 1 })
  })
})

describe('openHours (giờ còn mở)', () => {
  it('cộng giờ task chưa done, kể cả blocked; bỏ task done', () => {
    const tasks = [
      task({ status: 'todo', estimate_hours: 2 }),
      task({ status: 'blocked', estimate_hours: 3 }),
      task({ status: 'review', estimate_hours: 1.25 }),
      task({ status: 'in_progress', estimate_hours: 0.5 }),
      task({ status: 'done', estimate_hours: 100 })
    ]
    expect(openHours(tasks)).toEqual({ hours: 6.75, unestimatedCount: 0 })
  })

  it('rỗng → 0 giờ, 0 task chưa ước lượng', () => {
    expect(openHours([])).toEqual({ hours: 0, unestimatedCount: 0 })
  })

  it('không ước lượng đếm riêng; ước lượng 0 vẫn là có ước lượng; số hỏng tính như chưa ước lượng', () => {
    const tasks = [
      task({ status: 'todo', estimate_hours: null }),
      task({ status: 'todo', estimate_hours: 0 }),
      task({ status: 'todo', estimate_hours: Number.NaN }),
      task({ status: 'todo', estimate_hours: -1 }),
      task({ status: 'done', estimate_hours: null })
    ]
    expect(openHours(tasks)).toEqual({ hours: 0, unestimatedCount: 3 })
  })

  it('làm tròn 2 số lẻ (0.1 + 0.2)', () => {
    const tasks = [task({ status: 'todo', estimate_hours: 0.1 }), task({ status: 'todo', estimate_hours: 0.2 })]
    expect(openHours(tasks).hours).toBe(0.3)
  })
})

describe('computeMemberStats', () => {
  it('chỉ tính task của người được giao hiện tại; task của người khác / chưa giao bị loại', () => {
    const mine = task({ due_date: '2026-12-09', completed_at: local(2026, 12, 9, 10) })
    const mineOpen = task({ status: 'todo', estimate_hours: 4 })
    const others = task({ assignee_id: OTHER, due_date: '2026-12-01', completed_at: local(2026, 12, 9, 10) })
    const unassigned = task({ assignee_id: null, status: 'todo', estimate_hours: 8 })
    const ev = [...history(mine.id, ['todo', 'review', 'done']), ...history(others.id, ['review', 'todo', 'done'])]

    expect(computeMemberStats([mine, mineOpen, others, unassigned], ev, ME, 'day', NOW)).toEqual({
      memberId: ME,
      range: 'day',
      onTime: { rate: 1, numerator: 1, denominator: 1 },
      firstPassReview: { rate: 1, numerator: 1, denominator: 1 },
      openHours: { hours: 4, unestimatedCount: 0 },
      completedCount: 1
    })
  })

  it('day khác week: task xong hôm qua chỉ vào week', () => {
    const t = task({ completed_at: local(2026, 12, 8, 10) })
    expect(computeMemberStats([t], [], ME, 'day', NOW).completedCount).toBe(0)
    expect(computeMemberStats([t], [], ME, 'week', NOW).completedCount).toBe(1)
  })

  it('thành viên không có task → tỉ lệ null, đếm 0', () => {
    expect(computeMemberStats([task({ assignee_id: OTHER })], [], ME, 'week', NOW)).toEqual({
      memberId: ME,
      range: 'week',
      onTime: { rate: null, numerator: 0, denominator: 0 },
      firstPassReview: { rate: null, numerator: 0, denominator: 0 },
      openHours: { hours: 0, unestimatedCount: 0 },
      completedCount: 0
    })
  })
})
