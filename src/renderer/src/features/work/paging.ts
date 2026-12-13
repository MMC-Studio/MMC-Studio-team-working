/**
 * Đọc hết một bảng theo từng trang, có trần.
 *
 * Supabase (PostgREST) cắt mỗi lần gọi ở `max_rows` (mặc định 1.000 dòng) mà KHÔNG báo lỗi, nên `.limit(10_000)`
 * vẫn chỉ ra 1.000 dòng và số tính từ đó sai mà không ai biết. Ở đây đếm tổng trước (`count`), rồi đọc từng
 * trang tới khi đủ; tổng vượt trần → `truncated: true` để nơi dùng hiện "Chưa đủ dữ liệu" thay vì số sai.
 */
export type Page<T> = { rows: T[]; count: number | null }
export type Paged<T> = { rows: T[]; truncated: boolean }

export const PAGE_SIZE = 1000

export async function readPaged<T>(
  page: (from: number, to: number) => Promise<Page<T>>,
  max: number,
  pageSize = PAGE_SIZE
): Promise<Paged<T>> {
  const rows: T[] = []
  let total: number | null = null
  for (;;) {
    const limit = total === null ? max : Math.min(total, max)
    if (rows.length >= limit) break
    const res = await page(rows.length, Math.min(rows.length + pageSize, limit) - 1)
    total ??= res.count
    if (res.rows.length === 0) break
    rows.push(...res.rows)
    // Không có tổng (server không trả count) → trang thiếu là trang cuối.
    if (total === null && res.rows.length < pageSize) break
  }
  const truncated = (total ?? rows.length) > max
  return { rows: rows.slice(0, max), truncated }
}
