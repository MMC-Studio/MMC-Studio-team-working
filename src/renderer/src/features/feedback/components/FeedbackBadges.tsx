import { EyeOff, Globe, Lock } from 'lucide-react'
import type { ComponentProps } from 'react'
import { useTranslation } from 'react-i18next'
import type { FeedbackCategory, FeedbackRow, FeedbackStatus, FeedbackVisibility } from '@shared/supabase.types'
import { Badge } from '@renderer/components/ui/badge'

type BadgeVariant = NonNullable<ComponentProps<typeof Badge>['variant']>

const CATEGORY_BADGE: Record<FeedbackCategory, BadgeVariant> = {
  praise: 'success',
  improve: 'warning',
  suggestion: 'accent'
}

const STATUS_BADGE: Record<FeedbackStatus, BadgeVariant> = {
  open: 'accent',
  acknowledged: 'muted',
  resolved: 'success'
}

const VISIBILITY_ICON: Record<FeedbackVisibility, typeof Globe> = { public: Globe, anonymous: EyeOff, private: Lock }

export function FeedbackBadges({ feedback }: { feedback: Pick<FeedbackRow, 'category' | 'visibility' | 'status' | 'kind'> }) {
  const { t } = useTranslation('feedback')
  const Icon = VISIBILITY_ICON[feedback.visibility]
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Badge variant={CATEGORY_BADGE[feedback.category]}>{t(`categories.${feedback.category}`)}</Badge>
      <Badge variant="muted">
        <Icon />
        {t(`visibility.${feedback.visibility}`)}
      </Badge>
      <Badge variant="muted">{t(`kinds.${feedback.kind}`)}</Badge>
      <Badge variant={STATUS_BADGE[feedback.status]}>{t(`status.${feedback.status}`)}</Badge>
    </div>
  )
}
