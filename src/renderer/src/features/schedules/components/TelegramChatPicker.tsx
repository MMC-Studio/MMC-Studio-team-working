import { Loader2, Lock } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { SCHEDULE_TELEGRAM_CHATS_MAX } from '@shared/schedules'
import { Badge } from '@renderer/components/ui/badge'
import { Button } from '@renderer/components/ui/button'
import { useScheduleTelegramChats } from '../telegramChats'
import { pickerChats } from '../view'

/**
 * Chọn chat lịch được đọc. `value = null` = lịch cũ (mọi chat được phép) → chỉ hiện dòng đó + nút "Chọn chat cụ thể".
 * Chỉ chat đang được phép tick được; chat bị khoá hiện nhưng không tick được; chat đã chọn mà nay không còn được phép
 * hiện kèm chip cảnh báo (chỉ bỏ tick được).
 */
export function TelegramChatPicker({ value, onChange }: { value: string[] | null; onChange(next: string[] | null): void }) {
  const { t } = useTranslation('schedules')
  const { chats, error, reload } = useScheduleTelegramChats(true)

  if (value === null)
    return (
      <div className="flex flex-wrap items-center gap-2 pl-6" data-testid="schedule-telegram-all">
        <span className="text-muted-foreground">{t('telegramChats.all')}</span>
        <Button type="button" size="sm" variant="outline" onClick={() => onChange([])} data-testid="schedule-telegram-pick-specific">
          {t('telegramChats.pickSpecific')}
        </Button>
      </div>
    )

  const rows = chats ? pickerChats(chats, value) : null
  const full = value.length >= SCHEDULE_TELEGRAM_CHATS_MAX
  return (
    <div className="space-y-1.5 pl-6" data-testid="schedule-telegram-chats">
      {error ? (
        <p className="flex flex-wrap items-center gap-2 text-xs text-destructive" data-testid="schedule-telegram-chats-error">
          {t('telegramChats.loadError')}
          <Button type="button" size="sm" variant="outline" onClick={reload}>
            {t('telegramChats.retry')}
          </Button>
        </p>
      ) : !rows ? (
        <p className="flex items-center gap-2 text-xs text-muted-foreground" data-testid="schedule-telegram-chats-loading">
          <Loader2 className="size-3.5 animate-spin" />
          {t('telegramChats.loading')}
        </p>
      ) : rows.length === 0 ? (
        <p className="text-xs text-muted-foreground">{t('telegramChats.none')}</p>
      ) : (
        <ul className="thin-scroll max-h-48 space-y-1 overflow-y-auto rounded-md border p-2">
          {rows.map((c) => {
            const checked = value.includes(c.id)
            const disabled = !checked && (!c.allowed || full)
            return (
              <li key={c.id}>
                <label className="flex items-center gap-2" title={c.locked ? t('telegramChats.locked') : undefined}>
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={disabled}
                    onChange={(e) => onChange(e.target.checked ? [...value, c.id] : value.filter((x) => x !== c.id))}
                    data-testid={`schedule-telegram-chat-${c.id}`}
                  />
                  <span className={disabled ? 'min-w-0 truncate text-muted-foreground' : 'min-w-0 truncate'}>{c.title ?? t('telegramChats.unknown', { id: c.id })}</span>
                  {c.locked && <Lock className="size-3.5 shrink-0 text-muted-foreground" aria-label={t('telegramChats.locked')} />}
                  {checked && !c.allowed && (
                    <Badge variant="warning" data-testid={`schedule-telegram-chat-revoked-${c.id}`}>
                      {t('telegramChats.notAllowed')}
                    </Badge>
                  )}
                </label>
              </li>
            )
          })}
        </ul>
      )}
      {value.length === 0 && (
        <p className="text-xs text-warning" data-testid="schedule-telegram-chats-required">
          {t('telegramChats.required')}
        </p>
      )}
    </div>
  )
}
