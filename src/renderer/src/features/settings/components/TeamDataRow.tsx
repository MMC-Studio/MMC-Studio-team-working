import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@renderer/components/ui/button'
import { Dialog, DialogClose, DialogContent } from '@renderer/components/ui/dialog'
import { api } from '@renderer/lib/api'
import { optimistic, useSyncedState } from '@renderer/lib/sync'
import { SettingRow, Switch } from './rows'

/**
 * "Trả lời câu hỏi về team" (A1.1): trợ lý đọc dữ liệu team (chỉ đọc) qua tool `team_data`. Quyền mới → mặc định tắt;
 * BẬT phải qua hộp xác nhận nói rõ dữ liệu nào được đọc và gửi cho Claude. Tắt thì tắt ngay. Bật theo tài khoản.
 */
export function TeamDataRow() {
  const { t } = useTranslation('settings')
  const { data, setData } = useSyncedState('teamData', () => api.teamDataTool.status())
  const [confirming, setConfirming] = useState(false)
  const save = (enabled: boolean): void => {
    if (!data) return
    void optimistic({
      topic: 'teamData',
      apply: () => setData({ enabled }),
      rollback: () => setData(data),
      save: () => api.teamDataTool.setEnabled(enabled)
    })
  }
  return (
    <SettingRow
      id="teamData"
      htmlFor="team-data-switch"
      // Hộp xác nhận (portal) nằm cạnh công tắc — không thêm khoảng trống dưới dòng.
      control={
        <>
          <Switch
            id="team-data-switch"
            checked={!!data?.enabled}
            disabled={!data}
            onChange={(e) => (e.target.checked ? setConfirming(true) : save(false))}
            data-testid="team-data-switch"
          />
          <Dialog open={confirming} onOpenChange={setConfirming}>
            <DialogContent
              title={t('teamData.confirmTitle')}
              description={t('teamData.confirmBody')}
            >
              <ul className="list-disc space-y-1 pl-5 text-sm">
                <li>{t('teamData.rule1')}</li>
                <li>{t('teamData.rule2')}</li>
                <li>{t('teamData.rule3')}</li>
                <li>{t('teamData.rule4')}</li>
              </ul>
              <div className="mt-4 flex justify-end gap-2">
                <DialogClose asChild>
                  <Button variant="outline">{t('common:actions.cancel')}</Button>
                </DialogClose>
                <Button
                  data-testid="team-data-confirm"
                  onClick={() => {
                    setConfirming(false)
                    save(true)
                  }}
                >
                  {t('teamData.enable')}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </>
      }
    />
  )
}
