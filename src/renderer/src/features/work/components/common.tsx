import { useTranslation } from 'react-i18next'
import type { TaskPriority, TaskStatus } from '@shared/schemas'
import { cn } from '@renderer/lib/utils'
import { Badge } from '@renderer/components/ui/badge'
import { StatusDot } from '@renderer/components/ui/status-dot'

const PRIORITY_STYLE: Record<TaskPriority, string> = {
  low: 'text-muted-foreground',
  medium: 'text-foreground',
  high: 'text-warning',
  urgent: 'text-destructive font-semibold'
}

export function StatusBadge({ status }: { status: TaskStatus }) {
  const { t } = useTranslation('work')
  return (
    <Badge>
      <StatusDot status={status}>{t(`status.${status}`)}</StatusDot>
    </Badge>
  )
}

export function PriorityLabel({ priority }: { priority: TaskPriority }) {
  const { t } = useTranslation('work')
  return <span className={cn('text-xs whitespace-nowrap', PRIORITY_STYLE[priority])}>{t(`priority.${priority}`)}</span>
}
