import { cn } from '@renderer/lib/utils'
import type { TaskStatus } from '@shared/schemas'
import { progressRatio } from './stats'
import { STATUS_BG } from './status'

/**
 * Thanh tiến độ mảnh (4 px, `size="md"` 6 px). Phần đầy dùng màu nhấn, hoặc màu trạng thái task (`tone`).
 * Phần đầy co giãn bằng `transform: scaleX` (không animate chiều rộng).
 */
export function Progress({
  value,
  max = 100,
  tone,
  size = 'sm',
  label,
  className
}: {
  value: number
  max?: number
  tone?: TaskStatus
  size?: 'sm' | 'md'
  /** Tên cho trình đọc màn hình, vd "Tiến độ dự án". */
  label: string
  className?: string
}) {
  const ratio = progressRatio(value, max)
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.round(ratio * max)}
      className={cn('w-full overflow-hidden rounded-full bg-input', size === 'sm' ? 'h-1' : 'h-1.5', className)}
    >
      <div
        data-slot="progress-fill"
        className={cn(
          'h-full w-full origin-left rounded-full transition-transform duration-(--dur-slow) ease-(--ease-out)',
          tone ? STATUS_BG[tone] : 'bg-primary'
        )}
        style={{ transform: `scaleX(${ratio})` }}
      />
    </div>
  )
}
