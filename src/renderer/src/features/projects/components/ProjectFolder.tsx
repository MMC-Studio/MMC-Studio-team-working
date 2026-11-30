import { FolderOpen, FolderPlus, Lock, ShieldAlert, X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { NewChatFolder, ProjectUsedFolder } from '@shared/projects'
import { Button } from '@renderer/components/ui/button'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@renderer/components/ui/menu'
import { WriteConfirmDialog } from '@renderer/features/chat/components/WriteConfirmDialog'
import { errorCode } from '@renderer/features/chat/store'
import { useDrafts } from '@renderer/features/chat/drafts'
import { api } from '@renderer/lib/api'
import { useSyncedState } from '@renderer/lib/sync'
import { cn } from '@renderer/lib/utils'
import { toNewChatFolder, useProjectFolderDrafts } from '../folderDraft'

const folderName = (path: string): string => path.split(/[\\/]/).filter(Boolean).pop() ?? path

/**
 * Thư mục cho cuộc SẮP tạo từ ô nhập của dự án (giống thanh thư mục ở trang Chat — LESSONS 1.5).
 * Thư mục gắn theo từng cuộc, KHÔNG gắn cả dự án: chọn ở đây chỉ áp cho cuộc tạo bằng tin gửi tiếp theo.
 * Mặc định chỉ đọc; tick "Cho phép sửa" luôn qua hộp xác nhận. Quyền thật do main cấp lúc tạo cuộc.
 */
export function useProjectFolder(projectId: string): {
  tools: ReactNode
  top: ReactNode
  /** Tham số `folder` cho `conversations.create` (undefined = không chọn thư mục). */
  input(): NewChatFolder | undefined
  /** Tạo cuộc xong: bỏ lựa chọn (cuộc sau phải chọn lại). */
  done(): void
  /** Tạo cuộc lỗi: báo lý do; pickId hết hạn / thư mục không dùng được → bỏ lựa chọn để người dùng chọn lại. */
  fail(err: unknown): void
} {
  const { t } = useTranslation('projects')
  const owner = useDrafts((s) => s.owner)
  const load = useProjectFolderDrafts((s) => s.load)
  useEffect(() => {
    if (owner) load(owner)
  }, [owner, load])
  const draft = useProjectFolderDrafts((s) => s.folders[projectId])
  const setDraft = (d: Parameters<ReturnType<typeof useProjectFolderDrafts.getState>['set']>[1]): void =>
    useProjectFolderDrafts.getState().set(projectId, d)
  const [error, setError] = useState<string | null>(null)
  const [confirm, setConfirm] = useState(false)
  // Danh sách đổi khi có cuộc mới / đổi thư mục / xoá cuộc → nghe mục `conversations`.
  const { data: used } = useSyncedState<ProjectUsedFolder[]>('conversations', () => api.projects.usedFolders(projectId))

  const pick = async (): Promise<void> => {
    setError(null)
    try {
      const res = await api.code.pickFolderForNew(projectId)
      if (res) setDraft({ source: 'pick', pickId: res.pickId, path: res.path, write: false })
    } catch (err) {
      setError(errorCode(err))
    }
  }
  const choose = (path: string): void => {
    setError(null)
    // Chọn nhanh: KHÔNG mang theo quyền sửa cũ của cuộc trước — luôn bắt đầu chỉ đọc.
    setDraft({ source: 'used', path, write: false })
  }

  const tools = (
    <Menu>
      <MenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" title={t('folder.add')} aria-label={t('folder.add')} data-testid="project-folder-add">
          <FolderPlus />
        </Button>
      </MenuTrigger>
      <MenuContent align="start" className="max-w-96" data-testid="project-folder-menu">
        <MenuItem icon={<FolderOpen />} onSelect={() => void pick()} data-testid="project-folder-pick">
          {t('folder.pick')}
        </MenuItem>
        {used && used.length > 0 && (
          <>
            <p className="px-2 pt-2 pb-1 text-xs text-muted-foreground">{t('folder.used')}</p>
            {used.map((f) => (
              <MenuItem
                key={f.path}
                disabled={!f.exists}
                title={f.exists ? f.path : t('folder.missing', { path: f.path })}
                onSelect={() => choose(f.path)}
                data-testid="project-folder-used"
                data-path={f.path}
                className="data-[disabled]:opacity-50"
              >
                <span className="flex min-w-0 flex-col">
                  <span className="truncate">{folderName(f.path)}</span>
                  <span className="truncate text-xs text-muted-foreground">{f.exists ? f.path : t('folder.missingShort')}</span>
                </span>
              </MenuItem>
            ))}
          </>
        )}
      </MenuContent>
    </Menu>
  )

  const top =
    draft || error ? (
      <div className="flex flex-col gap-1 px-1 pt-1.5 text-xs">
        {draft && (
          <div
            className={cn(
              'flex min-w-0 max-w-full items-center gap-1.5 self-start rounded-full border bg-background py-0.5 pr-0.5 pl-2',
              draft.write && 'border-orange-300 dark:border-orange-800'
            )}
            data-testid="project-folder"
            data-path={draft.path}
          >
            <FolderOpen className="size-3.5 shrink-0 text-muted-foreground" />
            <code className="min-w-0 truncate" title={draft.path}>
              {folderName(draft.path)}
            </code>
            <label className={cn('flex shrink-0 items-center gap-1', draft.write && 'text-orange-700 dark:text-orange-300')}>
              <input
                type="checkbox"
                checked={draft.write}
                onChange={(e) => (e.target.checked ? setConfirm(true) : setDraft({ ...draft, write: false }))}
                data-testid="project-folder-write"
              />
              {draft.write ? <ShieldAlert className="size-3.5" /> : <Lock className="size-3.5" />}
              {draft.write ? t('folder.writeOn') : t('folder.readOnly')}
            </label>
            <Button
              size="icon-sm"
              variant="ghost"
              className="size-5"
              aria-label={t('folder.remove', { name: folderName(draft.path) })}
              title={t('folder.removeHint')}
              data-testid="project-folder-clear"
              onClick={() => setDraft(null)}
            >
              <X />
            </Button>
          </div>
        )}
        {error && (
          <p className="text-destructive" role="alert" data-testid="project-folder-error">
            {t(`folder.errors.${error}`, { defaultValue: t('folder.errors.unknown', { code: error }) })}
          </p>
        )}
        <WriteConfirmDialog
          folder={confirm && draft ? draft.path : null}
          onCancel={() => setConfirm(false)}
          onConfirm={() => {
            if (draft) setDraft({ ...draft, write: true })
            setConfirm(false)
          }}
        />
      </div>
    ) : null

  return {
    tools,
    top,
    input: () => toNewChatFolder(useProjectFolderDrafts.getState().folders[projectId]),
    done: () => {
      setError(null)
      setDraft(null)
    },
    fail: (err) => {
      const code = errorCode(err)
      setError(code)
      // Lựa chọn không còn dùng được → bỏ để người dùng chọn lại (chữ đang gõ vẫn giữ — Composer chưa xoá nháp).
      if (code.startsWith('folder_')) setDraft(null)
    }
  }
}
