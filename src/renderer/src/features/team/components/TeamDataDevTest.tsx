import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@renderer/components/ui/button'
import { Select } from '@renderer/components/ui/input'
import { SettingRow } from '@renderer/features/settings/components/rows'
import { api } from '@renderer/lib/api'
import { useAuth } from '@renderer/stores/auth'
import { TEAM_DATA_KINDS, type TeamDataKind, type TeamDataQueryInput, type TeamDataResult } from '@shared/teamData'

/**
 * CHỈ bản dev (B0.1c): thử cầu dữ liệu team đi hết main → renderer → Supabase → main, hiện JSON trả về.
 * SettingsTabs chỉ render khi `import.meta.env.DEV` — bản cài bỏ hẳn component này, main cũng không có kênh.
 */
export function TeamDataDevTest() {
  const { t } = useTranslation('team')
  const uid = useAuth((s) => s.session?.user.id)
  const [kind, setKind] = useState<TeamDataKind>('getTeamSummary')
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<TeamDataResult<TeamDataKind> | null>(null)

  const run = async (): Promise<void> => {
    setRunning(true)
    try {
      // getMemberStats cần memberId: thử với chính mình (chưa đăng nhập → uuid rỗng, cầu trả not_signed_in trước).
      const query: TeamDataQueryInput =
        kind === 'getMemberStats'
          ? { kind, args: { memberId: uid ?? '00000000-0000-4000-8000-000000000000' } }
          : { kind, args: {} }
      setResult(await api.teamData.devRequest(query))
    } finally {
      setRunning(false)
    }
  }

  return (
    <SettingRow
      id="teamDataDevTest"
      label={t('teamData.devTest.label')}
      description={t('teamData.devTest.description')}
      control={
        <div className="flex items-center gap-2">
          <Select
            aria-label={t('teamData.devTest.kind')}
            data-testid="team-data-kind"
            value={kind}
            onChange={(e) => setKind(e.target.value as TeamDataKind)}
          >
            {TEAM_DATA_KINDS.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </Select>
          <Button size="sm" data-testid="team-data-run" disabled={running} onClick={() => void run()}>
            {running ? t('teamData.devTest.running') : t('teamData.devTest.run')}
          </Button>
        </div>
      }
    >
      {result && (
        <div className="mt-3 space-y-1" data-testid="team-data-result">
          {!result.ok && <p className="text-sm text-destructive">{t(`teamData.errors.${result.error}`)}</p>}
          <pre className="max-h-80 overflow-auto rounded-md bg-muted p-3 text-xs">{JSON.stringify(result, null, 2)}</pre>
        </div>
      )}
    </SettingRow>
  )
}
