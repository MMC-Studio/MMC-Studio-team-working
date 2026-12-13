import { useMemo, useState } from 'react'
import type { TelegramChatInfo } from '@shared/connectors'
import { useSync } from '@renderer/lib/sync'
import { chatAllowed, useConnectors } from '@renderer/features/connectors/store'

/**
 * Tải danh sách chat Telegram cho lịch hẹn (C1.2): khi mở / quay lại cửa sổ / Telegram đổi (docs/state-sync.md).
 * `allowed` tính lại theo allow/block đang có trong store → bỏ cho phép một chat ở Cài đặt hiện ngay.
 */
export function useScheduleTelegramChats(enabled: boolean): { chats: TelegramChatInfo[] | null; error: string | null; reload(): void } {
  const [error, setError] = useState<string | null>(null)
  const load = async (): Promise<void> => {
    if (!enabled) return
    setError(await useConnectors.getState().loadChats())
  }
  useSync('telegram', load)
  const raw = useConnectors((s) => s.chats)
  const status = useConnectors((s) => s.telegram)
  const chats = useMemo(() => (raw && status ? raw.map((c) => ({ ...c, allowed: chatAllowed(status, c) })) : raw), [raw, status])
  return { chats, error, reload: () => void load() }
}
