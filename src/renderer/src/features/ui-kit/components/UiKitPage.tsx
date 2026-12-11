import { AlertTriangle, Bold, CheckCircle2, Inbox, ShieldAlert, Italic, LayoutGrid, Link, MoreHorizontal, Plus, Settings, Table2, Trash2, Underline } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ACCENTS, MOTIONS, TASK_STATUSES, THEMES } from '@shared/schemas'
import { Avatar, AvatarStack } from '@renderer/components/ui/avatar'
import { Badge } from '@renderer/components/ui/badge'
import { Button } from '@renderer/components/ui/button'
import { Callout } from '@renderer/components/ui/callout'
import { Card, CardBody, CardHeader } from '@renderer/components/ui/card'
import { EmptyState } from '@renderer/components/ui/empty-state'
import { IconButton } from '@renderer/components/ui/icon-button'
import { Progress } from '@renderer/components/ui/progress'
import { Segmented } from '@renderer/components/ui/segmented'
import { SkeletonCard, SkeletonText } from '@renderer/components/ui/skeleton'
import { StatCard } from '@renderer/components/ui/stat-card'
import { StatusDot } from '@renderer/components/ui/status-dot'
import { Switch } from '@renderer/components/ui/switch'
import { toast } from '@renderer/components/ui/toast-store'
import { TooltipGroup } from '@renderer/components/ui/tooltip'
import { cn } from '@renderer/lib/utils'
import { usePreferences } from '@renderer/stores/preferences'
import { MemberDemo } from './MemberDemo'

const VARIANTS = ['default', 'destructive', 'outline', 'ghost', 'link'] as const
// Tên tự đặt, không phải người thật.
const PEOPLE = ['Lê Minh Anh', 'Trần Quốc Bảo', 'Phạm Thu Hà', 'Đỗ Gia Huy', 'Vũ Khánh Linh', 'Ngô Đức Nam'].map((name) => ({ name }))
const FORMATS = [
  ['bold', Bold],
  ['italic', Italic],
  ['underline', Underline],
  ['link', Link]
] as const

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section data-testid={`ui-kit-${id}`} className="space-y-3">
      <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</h2>
      <div className="rounded-(--radius-card) border bg-card p-5">{children}</div>
    </section>
  )
}

/** Đổi nền / màu nhấn / chuyển động ngay trên trang (lưu vào Cài đặt như bình thường). */
function Controls() {
  const { t } = useTranslation('ui-kit')
  const { t: ts } = useTranslation('settings')
  const appearance = usePreferences((s) => s.appearance)
  const save = usePreferences((s) => s.saveAppearance)
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
      <Segmented
        label={t('controls.theme')}
        value={appearance.theme}
        onValueChange={(theme) => void save({ ...appearance, theme })}
        items={THEMES.map((v) => ({ value: v, label: ts(`appearance.themes.${v}`), testId: `ui-kit-theme-${v}` }))}
      />
      <div role="group" aria-label={t('controls.accent')} className="flex gap-2">
        {ACCENTS.map((accent) => (
          <button
            key={accent}
            type="button"
            data-accent={accent}
            data-testid={`ui-kit-accent-${accent}`}
            aria-label={ts(`appearance.accents.${accent}`)}
            aria-pressed={appearance.accent === accent}
            className={cn(
              'size-6 rounded-full bg-primary ring-offset-2 ring-offset-background outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
              appearance.accent === accent && 'ring-2 ring-primary'
            )}
            onClick={() => void save({ ...appearance, accent })}
          />
        ))}
      </div>
      <Segmented
        label={t('controls.motion')}
        value={appearance.motion}
        onValueChange={(motion) => void save({ ...appearance, motion })}
        items={MOTIONS.map((v) => ({ value: v, label: ts(`appearance.motions.${v}`), testId: `ui-kit-motion-${v}` }))}
      />
    </div>
  )
}

export function UiKitPage() {
  const { t } = useTranslation('ui-kit')
  const [loading, setLoading] = useState(false)
  const [on, setOn] = useState(true)
  const [opened, setOpened] = useState(0)
  const [skeleton, setSkeleton] = useState(false)
  const [view, setView] = useState<'table' | 'cards'>('table')
  const [tab, setTab] = useState<'dashboard' | 'members' | 'tasks' | 'reports'>('dashboard')

  const tryLoading = (): void => {
    setLoading(true)
    setTimeout(() => setLoading(false), 1500)
  }

  return (
    <div className="thin-scroll h-full overflow-y-auto" data-testid="ui-kit-page">
      <div className="mx-auto max-w-4xl space-y-8 p-8">
        <header className="space-y-4">
          <div>
            <h1 className="text-2xl font-semibold">{t('title')}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{t('intro')}</p>
          </div>
          <Controls />
        </header>

        <Section id="buttons" title={t('sections.buttons')}>
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              {VARIANTS.map((variant) => (
                <Button key={variant} variant={variant}>
                  {variant === 'destructive' ? t('demo.delete') : variant === 'link' ? t('demo.link') : t('demo.save')}
                </Button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="outline">{t('demo.cancel')}</Button>
              <Button size="lg">{t('demo.save')}</Button>
              <Button size="pill" variant="outline">{t('demo.filter')}</Button>
              <Button size="pill">
                <Plus />
                {t('demo.add')}
              </Button>
              <Button loading={loading} onClick={tryLoading} data-testid="ui-kit-loading">
                {t('demo.loading')}
              </Button>
              <Button disabled variant="outline">{t('demo.locked')}</Button>
            </div>
          </div>
        </Section>

        <Section id="icon-buttons" title={t('sections.iconButtons')}>
          <div className="flex items-center gap-2">
            <IconButton label={t('demo.add')} icon={<Plus />} data-testid="ui-kit-icon-add" />
            <IconButton label={t('demo.settings')} icon={<Settings />} variant="outline" />
            <IconButton label={t('demo.delete')} icon={<Trash2 />} size="icon-sm" />
            <IconButton label={t('demo.lockedTip')} icon={<Trash2 />} disabled data-testid="ui-kit-icon-locked" />
            <IconButton label={t('demo.loading')} icon={<Settings />} loading={loading} onClick={tryLoading} />
          </div>
          {/* Thanh công cụ: rê sang nút kế bên thì tooltip hiện ngay, không chờ lại 400 ms. */}
          <TooltipGroup>
            <div role="toolbar" aria-label={t('demo.toolbar')} className="mt-4 inline-flex gap-0.5 rounded-lg bg-surface-2 p-0.5">
              {FORMATS.map(([key, Icon]) => (
                <IconButton key={key} size="icon-sm" label={t(`demo.format.${key}`)} icon={<Icon />} />
              ))}
            </div>
          </TooltipGroup>
        </Section>

        <Section id="switches" title={t('sections.switches')}>
          <div className="flex flex-wrap items-center gap-6 text-sm">
            <label className="flex items-center gap-2">
              <Switch checked={on} onChange={(e) => setOn(e.target.checked)} data-testid="ui-kit-switch" />
              {on ? t('demo.on') : t('demo.off')}
            </label>
            <label className="flex items-center gap-2 text-muted-foreground">
              <Switch checked disabled readOnly />
              {t('demo.locked')}
            </label>
            <label className="flex items-center gap-2 text-muted-foreground">
              <Switch checked={false} disabled readOnly />
              {t('demo.locked')}
            </label>
          </div>
        </Section>

        <Section id="segmented" title={t('sections.segmented')}>
          <div className="flex flex-col items-start gap-5">
            <Segmented
              label={t('demo.view')}
              value={view}
              onValueChange={setView}
              testId="ui-kit-view"
              items={[
                { value: 'table', label: t('demo.table'), icon: <Table2 /> },
                { value: 'cards', label: t('demo.cards'), icon: <LayoutGrid /> }
              ]}
            />
            <Segmented
              size="lg"
              label={t('demo.pageTabs')}
              value={tab}
              onValueChange={setTab}
              testId="ui-kit-tabs"
              items={(['dashboard', 'members', 'tasks', 'reports'] as const).map((v) => ({ value: v, label: t(`demo.${v}`) }))}
            />
          </div>
        </Section>

        <Section id="cards" title={t('sections.cards')}>
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard label={t('demo.statDone')} value={128} delta={{ value: 8.2 }} hint={t('demo.vsLastMonth')} />
            <StatCard label={t('demo.statLate')} value={6} delta={{ value: 20, good: 'down' }} hint={t('demo.vsLastMonth')} />
            <StatCard label={t('demo.statVelocity')} value={null} />
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Card onClick={() => setOpened((n) => n + 1)} data-testid="ui-kit-card-click">
              <CardHeader
                title={t('demo.cardClickable')}
                description={t('demo.cardOpened', { count: opened })}
                action={<IconButton size="icon-sm" label={t('demo.more')} icon={<MoreHorizontal />} />}
              />
              <CardBody className="space-y-3">
                <Progress value={65} label={t('demo.progress')} />
                <Progress value={30} tone="blocked" size="md" label={t('demo.progress')} />
              </CardBody>
            </Card>
            <Card>
              <CardHeader title={t('demo.cardStatic')} />
              <CardBody className="flex flex-wrap gap-2">
                <Badge>{t('demo.plan')}</Badge>
                <Badge variant="strong">{t('demo.planPro')}</Badge>
                <Badge variant="outline">{t('demo.member')}</Badge>
                <Badge variant="warning">{t('demo.badgeWarning')}</Badge>
                <Badge variant="success">{t('demo.badgeSuccess')}</Badge>
                <Badge variant="destructive">{t('demo.badgeError')}</Badge>
                <Badge variant="accent">{t('demo.badgeAccent')}</Badge>
                <Badge variant="muted">{t('demo.badgeMuted')}</Badge>
                {TASK_STATUSES.map((s) => (
                  <Badge key={s}>
                    <StatusDot status={s}>{t(`demo.status.${s}`)}</StatusDot>
                  </Badge>
                ))}
              </CardBody>
            </Card>
          </div>
        </Section>

        <Section id="avatars" title={t('sections.avatars')}>
          <div className="flex flex-wrap items-center gap-6">
            <div className="flex items-center gap-2">
              <Avatar name="Lê Minh Anh" />
              <Avatar name="Trần Quốc Bảo" size="md" />
              <Avatar name="Phạm Thu Hà" size="lg" />
            </div>
            <AvatarStack people={PEOPLE} max={4} />
            <AvatarStack people={PEOPLE.slice(0, 3)} size="md" />
          </div>
        </Section>

        <Section id="states" title={t('sections.states')}>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-4">
              <SkeletonCard />
              <SkeletonText />
            </div>
            <Card>
              <EmptyState
                icon={<Inbox />}
                title={t('demo.emptyTitle')}
                description={t('demo.emptyHint')}
                action={
                  <Button size="pill">
                    <Plus />
                    {t('demo.add')}
                  </Button>
                }
              />
            </Card>
          </div>
          <div className="mt-4 space-y-2" data-testid="ui-kit-callouts">
            <Callout icon={<AlertTriangle />}>{t('demo.calloutWarning')}</Callout>
            <Callout tone="destructive" icon={<ShieldAlert />}>
              {t('demo.calloutError')}
            </Callout>
            <Callout tone="success" icon={<CheckCircle2 />} className="text-sm">
              {t('demo.calloutSuccess')}
            </Callout>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => toast(t('demo.toastInfo'))} data-testid="ui-kit-toast">
              {t('demo.toast')}
            </Button>
            <Button variant="outline" onClick={() => toast(t('demo.toastSaved'), 'success')}>
              {t('demo.toastSuccess')}
            </Button>
            <Button variant="outline" onClick={() => toast(t('demo.toastFailed'), 'error')}>
              {t('demo.toastError')}
            </Button>
          </div>
        </Section>

        <Section id="members" title={t('sections.members')}>
          <div className="mb-4 flex items-center gap-2 text-sm">
            <Switch checked={skeleton} onChange={(e) => setSkeleton(e.target.checked)} id="ui-kit-skeleton" />
            <label htmlFor="ui-kit-skeleton">{t('demo.fakeLoading')}</label>
          </div>
          <MemberDemo loading={skeleton} />
        </Section>
      </div>
    </div>
  )
}
