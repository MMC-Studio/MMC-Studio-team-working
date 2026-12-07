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
        outline: 'border text-muted-foreground'
      }
    },
    defaultVariants: { variant: 'default' }
  }
)

/** Nhãn viên thuốc nhỏ. Nhãn trạng thái task: đặt `StatusDot` bên trong. */
export function Badge({ className, variant, ...props }: ComponentProps<'span'> & VariantProps<typeof badgeVariants>) {
  return <span data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />
}
