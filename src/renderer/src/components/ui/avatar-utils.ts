/**
 * Chữ cái viết tắt: chữ cái đầu của `max` từ CUỐI (tên người Việt: "Nguyễn Minh Anh" → "MA", max 1 → "A").
 */
export function initials(name: string | null | undefined, max = 2): string {
  return (name || '?')
    .trim()
    .split(/\s+/)
    .map((w) => w[0])
    .slice(-max)
    .join('')
    .toUpperCase()
}

/** Chia danh sách: hiện tối đa `max` người; quá thì hiện `max - 1` người + ô "+M" (ô cũng chiếm một chỗ). */
export function splitStack<T>(people: T[], max: number): { shown: T[]; rest: T[] } {
  if (people.length <= max) return { shown: people, rest: [] }
  const keep = Math.max(1, max - 1)
  return { shown: people.slice(0, keep), rest: people.slice(keep) }
}
