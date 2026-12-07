import type { ComponentProps, KeyboardEvent, ReactNode } from 'react'
import { cn } from '@renderer/lib/utils'

export type CardProps = ComponentProps<'div'> & {
  /**
   * Có `onClick` → thẻ bấm được: nổi 2 px khi rê (chỉ khi không giảm chuyển động), Tab tới được,
   * Enter / Space như bấm chuột. Không có → thẻ tĩnh.
   */
  onClick?: () => void
}

/** Thẻ "bento": bo `--radius-card`, nền `--card`, viền mảnh. Lồng thẻ trong thẻ thì dùng nền `bg-surface-2`. */
export function Card({ className, onClick, onKeyDown, ...props }: CardProps) {
  const interactive = !!onClick
  const keyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    onKeyDown?.(e)
    // Chỉ khi chính thẻ đang focus — Enter trong nút ⋯ / ô nhập bên trong không được mở thẻ.
    if (e.defaultPrevented || e.target !== e.currentTarget) return
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onClick?.()
    }
  }
  return (
    <div
      data-slot="card"
      className={cn(
        'rounded-(--radius-card) border bg-card',
        interactive &&
          'cursor-pointer transition-transform duration-(--dur-fast) ease-(--ease-out) outline-none hover:border-foreground/20 focus-visible:ring-2 focus-visible:ring-primary/50 motion-ok:hover:-translate-y-0.5',
        className
      )}
      {...(interactive ? { role: 'button', tabIndex: 0, onClick, onKeyDown: keyDown } : { onKeyDown })}
      {...props}
    />
  )
}

/**
 * Phần đầu thẻ: tiêu đề (+ dòng phụ) bên trái, `action` (vd nút ⋯) bên phải. Bấm vào `action` không mở thẻ.
 */
export function CardHeader({
  title,
  description,
  action,
  className
}: {
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex items-start gap-3 px-5 pt-4', className)}>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium">{title}</div>
        {description && <div className="mt-0.5 truncate text-xs text-muted-foreground">{description}</div>}
      </div>
      {action && (
        // Chặn bấm / phím lan lên thẻ bấm được.
        <div className="-mt-1 -mr-2 shrink-0" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
          {action}
        </div>
      )}
    </div>
  )
}

export function CardBody({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('px-5 pt-3 pb-5', className)} {...props} />
}
