import type { ReactNode } from 'react'
import { cn } from '@renderer/lib/utils'

/** Chỗ trống có hướng dẫn: icon + câu ngắn (+ dòng phụ) + một nút hành động, vd "Chưa có task nào — Thêm task". */
export function EmptyState({
  icon,
  title,
  description,
  action,
  className
}: {
  icon: ReactNode
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <div data-testid="empty-state" className={cn('flex flex-col items-center gap-3 px-6 py-10 text-center', className)}>
      <div
        className="flex size-12 items-center justify-center rounded-full bg-surface-2 text-muted-foreground [&_svg]:size-5"
        aria-hidden
      >
        {icon}
      </div>
      <div className="space-y-1">
        <p className="text-sm font-medium">{title}</p>
        {description && <p className="max-w-xs text-xs text-muted-foreground">{description}</p>}
      </div>
      {action}
    </div>
  )
}
