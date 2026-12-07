import { useEffect, useRef, useState } from 'react'
import { isMotionReduced } from '@renderer/stores/preferences'

/** Thời gian số đếm lên khi trang mở lần đầu (yêu cầu C0.1: dưới 600 ms). */
export const COUNT_UP_MS = 500

/** Giá trị hiện ở khung hình `elapsed` ms. Ra nhanh vào chậm; hết giờ (hoặc giảm chuyển động) → đúng số cuối. */
export function countUpValue(target: number, elapsed: number, reduced: boolean, duration = COUNT_UP_MS): number {
  if (reduced || elapsed >= duration || duration <= 0) return target
  const t = Math.max(0, elapsed) / duration
  return target * (1 - Math.pow(1 - t, 3))
}

/**
 * Số đếm từ 0 lên `target` MỘT lần, khi có số lần đầu (`null` = đang tải / chưa đủ dữ liệu thì chờ). Về sau
 * `target` đổi (dữ liệu đồng bộ) thì nhảy thẳng sang số mới, không đếm lại. Giảm chuyển động → hiện ngay số cuối.
 */
export function useCountUp(target: number | null): number {
  const [shown, setShown] = useState(() => (target === null ? 0 : countUpValue(target, 0, isMotionReduced())))
  const counted = useRef(false)
  useEffect(() => {
    if (target === null) return
    if (counted.current) {
      setShown(target)
      return
    }
    const start = performance.now()
    let frame = requestAnimationFrame(function step(now) {
      const elapsed = now - start
      setShown(countUpValue(target, elapsed, isMotionReduced()))
      if (elapsed < COUNT_UP_MS && !isMotionReduced()) frame = requestAnimationFrame(step)
      else counted.current = true
    })
    return () => cancelAnimationFrame(frame)
  }, [target])
  return shown
}

export type StatDelta = {
  /** Phần trăm thay đổi, vd 8.2 = +8,2 %. */
  value: number
  /** Chiều nào là TỐT — nơi dùng quyết (trễ hạn tăng là xấu → `'down'`). Mặc định `'up'`. */
  good?: 'up' | 'down'
}

/** Màu của `delta`: tốt → xanh, xấu → đỏ, 0 → xám. */
export function deltaTone(delta: StatDelta): 'good' | 'bad' | 'flat' {
  if (delta.value === 0) return 'flat'
  return delta.value > 0 === ((delta.good ?? 'up') === 'up') ? 'good' : 'bad'
}

/** Giữ giá trị trong [0, max]; max ≤ 0 hoặc giá trị lạ (NaN) → 0. Trả về tỉ lệ 0–1. */
export function progressRatio(value: number, max = 100): number {
  if (!(max > 0) || !Number.isFinite(value)) return 0
  return Math.min(1, Math.max(0, value / max))
}
