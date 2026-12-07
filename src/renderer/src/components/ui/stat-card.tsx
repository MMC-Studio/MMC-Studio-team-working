import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@renderer/lib/utils'
import { Card } from './card'
import { deltaTone, useCountUp, type StatDelta } from './stats'

const TONE = {
  good: 'text-success',
  bad: 'text-destructive',
  flat: 'text-muted-foreground'
} as const

/**
 * Thẻ chỉ số kiểu bento: nhãn nhỏ, số to (đếm lên lần đầu), mũi tên tăng / giảm, dòng phụ.
 * `value = null` (chưa đủ dữ liệu, vd chỉ số của B0.1 trả null) → "—" + chú thích, không đếm, không delta.
 */
export function StatCard({
  label,
  value,
  format,
  delta,
  hint,
  className
}: {
  label: ReactNode
  value: number | null
  /** Mặc định: số theo ngôn ngữ đang dùng (1.234 / 1,234). */
  format?: (n: number) => string
  delta?: StatDelta | null
  /** Dòng phụ, vd "so với tháng trước". */
  hint?: ReactNode
  className?: string
}) {
  const { t, i18n } = useTranslation()
  const shown = useCountUp(value)
  const fmt = format ?? ((n: number) => Math.round(n).toLocaleString(i18n.language))
  const tone = delta ? deltaTone(delta) : 'flat'
  const Arrow = !delta || delta.value === 0 ? Minus : delta.value > 0 ? ArrowUpRight : ArrowDownRight
  return (
    <Card className={cn('flex flex-col gap-1 p-5', className)} data-testid="stat-card">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="flex items-baseline gap-2">
        <span className="text-3xl font-semibold tracking-tight tabular-nums" data-testid="stat-value">
          {value === null ? '—' : fmt(shown)}
        </span>
        {value !== null && delta && (
          <span className={cn('inline-flex items-center gap-0.5 text-xs font-medium tabular-nums', TONE[tone])} data-tone={tone}>
            <Arrow aria-hidden className="size-3.5" />
            {`${delta.value.toLocaleString(i18n.language, { maximumFractionDigits: 1, signDisplay: 'exceptZero' })}%`}
          </span>
        )}
      </div>
      <div className="text-xs text-muted-foreground">{value === null ? t('ui.noData') : hint}</div>
    </Card>
  )
}
