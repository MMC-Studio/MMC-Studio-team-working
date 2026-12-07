import { CircleAlert, CircleCheck, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@renderer/lib/utils'
import { useToasts, type ToastTone } from './toast-store'

/**
 * Một thông báo nổi (cách hiển thị chung với thông báo lỗi lưu đồng bộ). Lỗi → `role="alert"` (đọc ngay),
 * còn lại `role="status"` (không ngắt lời trình đọc màn hình).
 */
export function ToastView({
  tone = 'default',
  children,
  onClose,
  testId
}: {
  tone?: ToastTone
  children: ReactNode
  onClose: () => void
  testId?: string
}) {
  const { t } = useTranslation()
  const Icon = tone === 'error' ? CircleAlert : tone === 'success' ? CircleCheck : null
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      data-testid={testId ?? 'toast'}
      data-tone={tone}
      className={cn(
        'pointer-events-auto flex w-80 max-w-full items-start gap-2 rounded-lg border bg-background p-3 text-sm shadow-lg',
        'animate-in fade-in-0 slide-in-from-bottom-2 duration-(--dur-base) ease-(--ease-out)',
        tone === 'error' && 'border-destructive/40'
      )}
    >
      {Icon && (
        <Icon aria-hidden className={cn('mt-0.5 size-4 shrink-0', tone === 'error' ? 'text-destructive' : 'text-success')} />
      )}
      <span className={cn('min-w-0 flex-1', tone === 'error' && 'text-destructive')}>{children}</span>
      <button
        type="button"
        className="rounded text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary/50"
        onClick={onClose}
        aria-label={t('ui.close')}
      >
        <X className="size-4" />
      </button>
    </div>
  )
}

/** Chồng thông báo góc dưới phải, gắn một lần ở AppShell. `children`: thông báo riêng xếp cùng chồng (lỗi lưu đồng bộ). */
export function Toaster({ children }: { children?: ReactNode }) {
  const items = useToasts((s) => s.items)
  const dismiss = useToasts((s) => s.dismiss)
  return (
    <div className="pointer-events-none fixed right-4 bottom-4 z-50 flex flex-col items-end gap-2">
      {items.map((item) => (
        <ToastView key={item.id} tone={item.tone} onClose={() => dismiss(item.id)}>
          {item.message}
        </ToastView>
      ))}
      {children}
    </div>
  )
}
