import { cva, type VariantProps } from 'class-variance-authority'
import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@renderer/lib/utils'

const calloutVariants = cva(
  'flex items-start gap-2 rounded-md border px-3 py-2 text-xs [&>svg]:mt-px [&>svg]:size-4 [&>svg]:shrink-0',
  {
    variants: {
      tone: {
        /** Cần người dùng để ý (chưa an toàn, thiếu cấu hình…). */
        warning: 'border-warning/40 bg-warning/10 [&>svg]:text-warning',
        /** Lỗi / bị chặn. */
        destructive: 'border-destructive/40 bg-destructive/10 [&>svg]:text-destructive',
        /** Đã xong / đang ổn. */
        success: 'border-success/40 bg-success/10 [&>svg]:text-success'
      }
    },
    defaultVariants: { tone: 'warning' }
  }
)

/**
 * Khung nhắc trong trang: icon (tuỳ chọn) + nội dung. Chữ giữ màu thường cho dễ đọc, chỉ viền / nền / icon theo `tone`.
 * Cỡ chữ mặc định `text-xs`; khung to hơn thì truyền `className="text-sm"`.
 */
export function Callout({
  tone,
  icon,
  className,
  children,
  ...props
}: Omit<ComponentProps<'div'>, 'children'> & VariantProps<typeof calloutVariants> & { icon?: ReactNode; children: ReactNode }) {
  return (
    <div data-slot="callout" className={cn(calloutVariants({ tone }), className)} {...props}>
      {icon}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}
