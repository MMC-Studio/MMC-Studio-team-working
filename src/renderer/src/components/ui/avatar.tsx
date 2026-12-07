import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@renderer/lib/utils'
import { initials, splitStack } from './avatar-utils'
import { Tooltip, TooltipGroup } from './tooltip'

const SIZES = { sm: 'size-7 text-xs', md: 'size-9 text-sm', lg: 'size-12 text-base' } as const

// Chồng ~25% (sm 7/28 px, md 9/36 px, lg 12/48 px).
const STACK_OVERLAP = { sm: '-space-x-[7px]', md: '-space-x-[9px]', lg: '-space-x-3' } as const

export type AvatarPerson = { name: string; src?: string | null }

/**
 * Avatar tròn: ảnh (chỉ https) hoặc chữ cái viết tắt khi không có ảnh / ảnh lỗi. Chỉ để trang trí (tên đã
 * có ở chữ bên cạnh hoặc tooltip) nên ẩn với trình đọc màn hình.
 */
export function Avatar({
  name,
  src,
  size = 'sm',
  letters = 2,
  className
}: AvatarPerson & { size?: keyof typeof SIZES; letters?: 1 | 2; className?: string }) {
  const [broken, setBroken] = useState(false)
  const base = cn(
    'inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted font-medium',
    SIZES[size],
    className
  )
  if (src?.startsWith('https://') && !broken) {
    return (
      <img src={src} alt="" className={cn(base, 'object-cover')} referrerPolicy="no-referrer" onError={() => setBroken(true)} />
    )
  }
  return (
    <span aria-hidden className={base}>
      {initials(name, letters)}
    </span>
  )
}

/** Cụm avatar chồng nhau (~28%), quá `max` thì có ô "+M". Rê vào từng avatar hiện tên, ô "+M" hiện tên những người còn lại. */
export function AvatarStack({
  people,
  max = 4,
  size = 'sm',
  className
}: {
  people: AvatarPerson[]
  max?: number
  size?: keyof typeof SIZES
  className?: string
}) {
  const { t } = useTranslation()
  const { shown, rest } = splitStack(people, max)
  const label = people.map((p) => p.name).join(', ')
  return (
    <TooltipGroup>
      <div role="img" aria-label={label} className={cn('flex items-center', STACK_OVERLAP[size], className)}>
        {shown.map((p, i) => (
          <Tooltip key={`${p.name}-${i}`} content={p.name}>
            <span className="inline-flex rounded-full ring-2 ring-card">
              {/* Một chữ cái (tên gọi): avatar sau che ~25% avatar trước, 2 chữ cái sẽ bị che mất chữ thứ hai. */}
              <Avatar {...p} size={size} letters={1} />
            </span>
          </Tooltip>
        ))}
        {rest.length > 0 && (
          <Tooltip content={rest.map((p) => p.name).join(', ')}>
            <span
              aria-hidden
              data-testid="avatar-stack-more"
              className={cn(
                'inline-flex items-center justify-center rounded-full bg-surface-2 font-medium text-muted-foreground ring-2 ring-card',
                SIZES[size]
              )}
            >
              {t('ui.more', { count: rest.length })}
            </span>
          </Tooltip>
        )}
      </div>
    </TooltipGroup>
  )
}
