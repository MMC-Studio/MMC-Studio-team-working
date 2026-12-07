import type { ComponentProps } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@renderer/lib/utils'

/**
 * Khối xám nhấp nháy nhẹ khi đang tải. Dùng `animate-pulse` (chỉ đổi độ mờ) — styles.css giữ hiệu ứng này cả
 * khi Giảm chuyển động, để người dùng vẫn biết app đang tải.
 */
export function Skeleton({ className, ...props }: ComponentProps<'div'>) {
  return <div aria-hidden data-slot="skeleton" className={cn('animate-pulse rounded-md bg-muted', className)} {...props} />
}

/** Vài dòng chữ, dòng cuối ngắn hơn. */
export function SkeletonText({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <div className={cn('space-y-2', className)}>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className={cn('h-3', i === lines - 1 && lines > 1 ? 'w-3/5' : 'w-full')} />
      ))}
    </div>
  )
}

export function SkeletonAvatar({ className }: { className?: string }) {
  return <Skeleton className={cn('size-9 rounded-full', className)} />
}

/** Khung thẻ đang tải (avatar + 2 dòng + thân). Có chữ "Đang tải…" cho trình đọc màn hình. */
export function SkeletonCard({ className }: { className?: string }) {
  const { t } = useTranslation()
  return (
    <div
      role="status"
      data-testid="skeleton-card"
      className={cn('space-y-4 rounded-(--radius-card) border bg-card p-5', className)}
    >
      <span className="sr-only">{t('ui.loading')}</span>
      <div className="flex items-center gap-3">
        <SkeletonAvatar />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-3 w-2/5" />
          <Skeleton className="h-3 w-3/5" />
        </div>
      </div>
      <SkeletonText lines={2} />
    </div>
  )
}
