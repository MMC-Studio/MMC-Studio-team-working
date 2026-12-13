import { describe, expect, it } from 'vitest'
import { keys } from '../api'
import { readPaged, type Page } from '../paging'

/** Giả lập Supabase: mỗi lần gọi trả tối đa `maxRows` dòng (như `max_rows` của PostgREST), kèm tổng. */
function server(total: number, maxRows = 1000, withCount = true) {
  const calls: Array<[number, number]> = []
  const page = async (from: number, to: number): Promise<Page<number>> => {
    calls.push([from, to])
    const end = Math.min(to + 1, from + maxRows, total)
    return { rows: Array.from({ length: Math.max(0, end - from) }, (_, i) => from + i), count: withCount ? total : null }
  }
  return { page, calls }
}

describe('readPaged', () => {
  it('đọc đủ qua nhiều trang dù server cắt 1.000 dòng / lần', async () => {
    const s = server(2500)
    const r = await readPaged(s.page, 10_000)
    expect(r.rows).toHaveLength(2500)
    expect(r.truncated).toBe(false)
    expect(s.calls).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2499]
    ])
  })

  it('vượt trần → truncated, không đọc quá trần', async () => {
    const s = server(12_000)
    const r = await readPaged(s.page, 10_000)
    expect(r.rows).toHaveLength(10_000)
    expect(r.truncated).toBe(true)
    expect(s.calls.at(-1)).toEqual([9000, 9999])
  })

  it('đúng bằng trần → không truncated; bảng rỗng → 1 lần gọi', async () => {
    expect((await readPaged(server(3000).page, 3000)).truncated).toBe(false)
    const empty = server(0)
    expect(await readPaged(empty.page, 10_000)).toEqual({ rows: [], truncated: false })
    expect(empty.calls).toHaveLength(1)
  })

  it('server cắt nhỏ hơn trang (max_rows 500) vẫn đọc đủ nhờ tổng', async () => {
    const r = await readPaged(server(1800, 500).page, 10_000)
    expect(r.rows).toHaveLength(1800)
  })

  it('không có tổng → dừng ở trang thiếu', async () => {
    const r = await readPaged(server(1500, 1000, false).page, 10_000)
    expect(r).toEqual({ rows: Array.from({ length: 1500 }, (_, i) => i), truncated: false })
  })
})

describe('khoá truy vấn', () => {
  it('lịch sử theo team chung tiền tố "status-events" để realtime làm mới', () => {
    expect(keys.teamEvents('t')[0]).toBe(keys.events('p')[0])
  })
})
