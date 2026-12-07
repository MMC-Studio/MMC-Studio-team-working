import { LayoutGrid, MoreHorizontal, Table2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { TaskStatus } from '@shared/schemas'
import { Avatar, AvatarStack } from '@renderer/components/ui/avatar'
import { Badge } from '@renderer/components/ui/badge'
import { Card, CardBody } from '@renderer/components/ui/card'
import { IconButton } from '@renderer/components/ui/icon-button'
import { Progress } from '@renderer/components/ui/progress'
import { Segmented } from '@renderer/components/ui/segmented'
import { SkeletonCard } from '@renderer/components/ui/skeleton'
import { StatusDot } from '@renderer/components/ui/status-dot'
import { cn } from '@renderer/lib/utils'

// Dữ liệu mẫu — tên tự đặt, không phải người thật (yêu cầu C0.1).
const MEMBERS: Array<{ name: string; email: string; role: 'lead' | 'member'; status: TaskStatus; tasks: number; done: number }> =
  [
    { name: 'Lê Minh Anh', email: 'minhanh@example.com', role: 'lead', status: 'in_progress', tasks: 12, done: 9 },
    { name: 'Trần Quốc Bảo', email: 'quocbao@example.com', role: 'member', status: 'review', tasks: 8, done: 4 },
    { name: 'Phạm Thu Hà', email: 'thuha@example.com', role: 'member', status: 'blocked', tasks: 5, done: 1 }
  ]

/** Mẫu "thẻ thành viên" (ảnh 2 của tài liệu C0.1) cho B1.3: Bảng ↔ Thẻ, thẻ hiện dần, dòng bảng được chọn sáng nhẹ. */
export function MemberDemo({ loading }: { loading: boolean }) {
  const { t } = useTranslation('ui-kit')
  const [view, setView] = useState<'table' | 'cards'>('cards')
  const [selected, setSelected] = useState(0)
  const pct = (m: (typeof MEMBERS)[number]): number => Math.round((m.done / m.tasks) * 100)
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <AvatarStack people={[...MEMBERS, { name: 'Đỗ Gia Huy' }, { name: 'Vũ Khánh Linh' }]} max={4} />
        <Segmented
          label={t('demo.view')}
          value={view}
          onValueChange={setView}
          testId="ui-kit-member-view"
          items={[
            { value: 'table', label: t('demo.table'), icon: <Table2 /> },
            { value: 'cards', label: t('demo.cards'), icon: <LayoutGrid /> }
          ]}
        />
      </div>
      {loading ? (
        <div className="grid gap-4 sm:grid-cols-3">
          {MEMBERS.map((m) => (
            <SkeletonCard key={m.email} />
          ))}
        </div>
      ) : view === 'cards' ? (
        <div className="grid gap-4 sm:grid-cols-3">
          {MEMBERS.map((m, i) => (
            // Hiện dần từng thẻ, lệch 30 ms (chỉ 10 thẻ đầu); Giảm chuyển động thì hiện ngay.
            <Card
              key={m.email}
              onClick={() => setSelected(i)}
              className="motion-ok:animate-in motion-ok:fade-in-0 motion-ok:slide-in-from-bottom-2 fill-mode-backwards duration-(--dur-slow)"
              style={{ animationDelay: `${Math.min(i, 10) * 30}ms` }}
            >
              <CardBody className="space-y-4 pt-5">
                <div className="flex items-center gap-3">
                  <Avatar name={m.name} size="md" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{m.name}</div>
                    <div className="truncate text-xs text-muted-foreground">{m.email}</div>
                  </div>
                  <IconButton
                    size="icon-sm"
                    label={t('demo.more')}
                    icon={<MoreHorizontal />}
                    onClick={(e) => e.stopPropagation()}
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Badge variant={m.role === 'lead' ? 'strong' : 'default'}>{t(`demo.role.${m.role}`)}</Badge>
                  <Badge>
                    <StatusDot status={m.status}>{t(`demo.status.${m.status}`)}</StatusDot>
                  </Badge>
                </div>
                <dl className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <dt className="text-muted-foreground">{t('demo.tasksCol')}</dt>
                    <dd className="font-medium tabular-nums">{m.tasks}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{t('demo.doneCol')}</dt>
                    <dd className="font-medium tabular-nums">{pct(m)}%</dd>
                  </div>
                </dl>
                <Progress value={pct(m)} label={t('demo.progress')} />
              </CardBody>
            </Card>
          ))}
        </div>
      ) : (
        // Quy ước bảng: dòng cao, không kẻ dọc, chỉ kẻ ngang mảnh; dòng được chọn nền --surface-2.
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th className="px-3 py-2 font-medium">{t('demo.nameCol')}</th>
              <th className="px-3 py-2 font-medium">{t('demo.statusCol')}</th>
              <th className="px-3 py-2 text-right font-medium">{t('demo.tasksCol')}</th>
              <th className="w-40 px-3 py-2 font-medium">{t('demo.doneCol')}</th>
            </tr>
          </thead>
          <tbody>
            {MEMBERS.map((m, i) => (
              <tr
                key={m.email}
                aria-selected={selected === i}
                onClick={() => setSelected(i)}
                className={cn(
                  'h-14 cursor-pointer border-b last:border-0 hover:bg-surface-2/60',
                  selected === i && 'bg-surface-2'
                )}
              >
                <td className="px-3">
                  <div className="flex items-center gap-3">
                    <Avatar name={m.name} />
                    <span className="font-medium">{m.name}</span>
                  </div>
                </td>
                <td className="px-3">
                  <StatusDot status={m.status}>{t(`demo.status.${m.status}`)}</StatusDot>
                </td>
                <td className="px-3 text-right tabular-nums">{m.tasks}</td>
                <td className="px-3">
                  <Progress value={pct(m)} label={t('demo.progress')} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
