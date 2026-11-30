import { useTranslation } from 'react-i18next'
import { Button } from '@renderer/components/ui/button'
import { Dialog, DialogClose, DialogContent } from '@renderer/components/ui/dialog'

/**
 * Hộp xác nhận trước khi cho trợ lý sửa file trong một thư mục — dùng chung cho thanh thư mục (`CodeBar`) và
 * ô nhập ở trang Dự án. `folder` = null → hộp đóng.
 */
export function WriteConfirmDialog({
  folder,
  extra = false,
  onConfirm,
  onCancel
}: {
  folder: string | null
  /** Thư mục phụ (D): tiêu đề riêng + thêm dòng "luôn hỏi". */
  extra?: boolean
  onConfirm(): void
  onCancel(): void
}) {
  const { t } = useTranslation('chat')
  return (
    <Dialog open={folder !== null} onOpenChange={(open) => !open && onCancel()}>
      <DialogContent title={t(extra ? 'code.extraEnableTitle' : 'code.enableTitle')} description={t('code.enableBody', { folder: folder ?? '' })}>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>{t('code.rule1')}</li>
          <li>{t('code.rule2')}</li>
          <li>{t('code.rule3')}</li>
          {extra && <li>{t('code.extraRule')}</li>}
        </ul>
        <div className="mt-4 flex justify-end gap-2">
          <DialogClose asChild>
            <Button variant="outline">{t('common:actions.cancel')}</Button>
          </DialogClose>
          <Button data-testid="code-write-confirm" onClick={onConfirm}>
            {t('code.enable')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
