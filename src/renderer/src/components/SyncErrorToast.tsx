import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { ToastView } from '@renderer/components/ui/toast'
import { TOAST_MS } from '@renderer/components/ui/toast-store'
import { useSyncErrors } from '@renderer/lib/sync'

/** Lưu thay đổi thất bại (đã hoàn tác trên giao diện) → báo ở góc màn hình (trong chồng thông báo của `Toaster`). */
export function SyncErrorToast() {
  const { t } = useTranslation()
  const error = useSyncErrors((s) => s.error)
  const clear = useSyncErrors((s) => s.clear)
  useEffect(() => {
    if (!error) return
    const timer = setTimeout(clear, TOAST_MS.error)
    return () => clearTimeout(timer)
  }, [error, clear])
  if (!error) return null
  return (
    <ToastView tone="error" testId="sync-error" onClose={clear}>
      {t('sync.saveFailed', { code: error.code })}
    </ToastView>
  )
}
