import { cva, type VariantProps } from 'class-variance-authority'
import type { ComponentProps } from 'react'
import { cn } from '@renderer/lib/utils'

const badgeVariants = cva(
  'inline-flex h-5 shrink-0 items-center gap-1 rounded-full px-2 text-[11px] leading-none font-medium whitespace-nowrap [&_svg]:size-3 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        /** Nhãn thường (gói, vai trò…): nền `--surface-2`. */
        default: 'bg-surface-2 text-foreground',
        /** Nhãn được nhấn: nền màu nhấn đậm. */
        strong: 'bg-primary text-primary-foreground',
        /** Không nền, chỉ viền: đặt trên nền `--surface-2` (thẻ lồng). */
        outline: 'border text-muted-foreground',
        /** Cảnh báo nhẹ (cần xem lại, sắp hết hạn…): nền + chữ `--warning`. */
        warning: 'bg-warning/15 text-warning',
        /** Đã ổn / đang bật: nền + chữ `--success`. */
        success: 'bg-success/15 text-success',
        /** Lỗi / bị chặn: nền + chữ `--destructive`. */
        destructive: 'bg-destructive/15 text-destructive',
        /** Nổi nhẹ theo màu nhấn (nguồn đã duyệt, có bản mới…): nền + chữ `--primary`. */
        accent: 'bg-primary/10 text-primary',
        /** Phụ / đã tắt / không áp dụng (đã cài, đang tắt, từ chối…): nền `--surface-2`, chữ mờ. */
        muted: 'bg-surface-2 text-muted-foreground'
      }
    },
    defaultVariants: { variant: 'default' }
  }
)

/** Nhãn viên thuốc nhỏ. Nhãn trạng thái task: đặt `StatusDot` bên trong. */
export function Badge({ className, variant, ...props }: ComponentProps<'span'> & VariantProps<typeof badgeVariants>) {
  return <span data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />
}
