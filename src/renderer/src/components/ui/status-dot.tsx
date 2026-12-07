import type { ReactNode } from 'react'
import { cn } from '@renderer/lib/utils'
import type { TaskStatus } from '@shared/schemas'
import { STATUS_BG } from './status'

/**
 * Chấm tròn màu trạng thái + chữ. Chữ do nơi dùng truyền vào (đã dịch, vd `t('status.done')` của trang
 * Công việc) — màu không đủ để phân biệt với người mù màu nên luôn có chữ.
 */
export function StatusDot({ status, children, className }: { status: TaskStatus; children: ReactNode; className?: string }) {
  return (
    <span data-status={status} className={cn('inline-flex items-center gap-1.5 text-xs', className)}>
      <span aria-hidden className={cn('size-2 shrink-0 rounded-full', STATUS_BG[status])} />
      {children}
    </span>
  )
}
