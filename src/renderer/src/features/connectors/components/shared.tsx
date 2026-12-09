import { useTranslation } from 'react-i18next'
import { Badge } from '@renderer/components/ui/badge'

/** Đang chờ (đăng nhập / mã / mật khẩu) dùng màu "đang làm" của task: không phải lỗi, cũng chưa xong. */
const PENDING = 'bg-status-progress/15 text-status-progress'

const TONE: Record<string, { variant?: 'success' | 'warning'; className?: string }> = {
  connected: { variant: 'success' },
  expired: { variant: 'warning' },
  connecting: { className: PENDING },
  code_sent: { className: PENDING },
  password_needed: { className: PENDING },
  disconnected: { className: 'text-muted-foreground' }
}

export function ConnectionBadge({ state, testId }: { state: string; testId: string }) {
  const { t } = useTranslation('connectors')
  return (
    <Badge {...TONE[state]} data-testid={testId} data-state={state}>
      {t(`state.${state}`)}
    </Badge>
  )
}

export function ErrorText({ error }: { error: string | null }) {
  const { t } = useTranslation('connectors')
  if (!error) return null
  return (
    <p className="text-sm text-destructive" role="alert">
      {t(`errors.${error}`, { defaultValue: t('errors.generic', { message: error }) })}
    </p>
  )
}

/** Hướng dẫn tự tạo key / OAuth client — mở sẵn khi chưa cấu hình. */
export function SetupSteps({
  title,
  steps,
  open
}: {
  title: string
  steps: string[]
  open: boolean
}) {
  return (
    <details className="rounded-md border bg-muted/30 px-3 py-2 text-sm" open={open}>
      <summary className="cursor-pointer font-medium">{title}</summary>
      <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs text-muted-foreground">
        {steps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
    </details>
  )
}
