import { Tooltip as TooltipPrimitive } from 'radix-ui'
import { createContext, Fragment, useContext, type ReactElement, type ReactNode } from 'react'
import { cn } from '@renderer/lib/utils'

/** Thời gian rê chuột trước khi hiện (ms). Focus bằng Tab thì hiện ngay (radix lo). */
export const TOOLTIP_DELAY_MS = 400
/** Trong `TooltipGroup`: vừa đóng tooltip này, rê sang nút bên cạnh trong khoảng này thì hiện ngay. */
export const TOOLTIP_SKIP_DELAY_MS = 300

const InGroup = createContext(false)

/**
 * Bọc một dãy nút có tooltip (thanh công cụ): chỉ chờ 400 ms ở nút ĐẦU, rê sang nút kế bên thì tooltip
 * hiện ngay. Không bọc thì mỗi tooltip tự có Provider riêng và nút nào cũng phải chờ 400 ms (review #61).
 */
export function TooltipGroup({ children }: { children: ReactNode }) {
  return (
    <TooltipPrimitive.Provider delayDuration={TOOLTIP_DELAY_MS} skipDelayDuration={TOOLTIP_SKIP_DELAY_MS}>
      <InGroup.Provider value>{children}</InGroup.Provider>
    </TooltipPrimitive.Provider>
  )
}

function OwnProvider({ children }: { children: ReactNode }) {
  return <TooltipPrimitive.Provider delayDuration={TOOLTIP_DELAY_MS}>{children}</TooltipPrimitive.Provider>
}

/**
 * Chú thích nhỏ khi rê chuột hoặc focus bằng bàn phím. `children` phải là MỘT phần tử nhận được ref
 * (vd `Button`, thẻ `<button>`). Ngoài `TooltipGroup` thì tooltip tự có Provider, dùng được ở bất cứ đâu.
 */
export function Tooltip({
  content,
  children,
  side = 'top',
  className
}: {
  content: ReactNode
  children: ReactElement
  side?: 'top' | 'right' | 'bottom' | 'left'
  className?: string
}) {
  // Provider riêng lồng trong nhóm sẽ che Provider của nhóm → chỉ tạo khi đứng một mình.
  const Wrap = useContext(InGroup) ? Fragment : OwnProvider
  return (
    <Wrap>
      <TooltipPrimitive.Root>
        <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
        <TooltipPrimitive.Portal>
          <TooltipPrimitive.Content
            side={side}
            sideOffset={6}
            collisionPadding={8}
            data-testid="tooltip"
            className={cn(
              // Màu đảo theo theme (chữ sáng trên nền tối ở chế độ sáng và ngược lại) — đọc rõ trên mọi nền.
              'z-50 max-w-64 rounded-md bg-foreground px-2 py-1 text-xs text-background shadow-md',
              'animate-in fade-in-0 duration-(--dur-base) ease-(--ease-out) data-[state=closed]:animate-out data-[state=closed]:fade-out-0',
              className
            )}
          >
            {content}
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      </TooltipPrimitive.Root>
    </Wrap>
  )
}
