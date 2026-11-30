import { create } from 'zustand'
import type { NewChatFolder } from '@shared/projects'
import { flushStorage } from '@renderer/lib/flushStorage'

/**
 * Thư mục đang chọn cho cuộc SẮP tạo ở ô nhập của một dự án (bản nháp, LESSONS 1.1): giữ khi đổi trang / tắt app.
 * - `pick`: vừa chọn trong hộp thoại — `pickId` mất khi đóng app, nên sau khi mở lại main sẽ báo "chọn lại".
 * - `used`: chọn nhanh từ danh sách đã dùng trong dự án — main tính lại danh sách lúc tạo cuộc.
 * Lưu theo tài khoản (localStorage, chỉ là lựa chọn dở của chính người này); quyền thật chỉ cấp lúc tạo cuộc.
 */
export type ProjectFolderDraft =
  | { source: 'pick'; pickId: string; path: string; write: boolean }
  | { source: 'used'; path: string; write: boolean }

const STORAGE_PREFIX = 'mmc.projectFolderDrafts.'

export function parseFolderDrafts(raw: string | null): Record<string, ProjectFolderDraft> {
  if (!raw) return {}
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return {}
  }
  if (!data || typeof data !== 'object') return {}
  const out: Record<string, ProjectFolderDraft> = {}
  for (const [projectId, value] of Object.entries(data as Record<string, unknown>)) {
    const d = value as Partial<{ source: string; pickId: string; path: string; write: boolean }> | null
    if (!d || typeof d.path !== 'string' || !d.path) continue
    const write = d.write === true
    if (d.source === 'pick' && typeof d.pickId === 'string') out[projectId] = { source: 'pick', pickId: d.pickId, path: d.path, write }
    else if (d.source === 'used') out[projectId] = { source: 'used', path: d.path, write }
  }
  return out
}

/** Lựa chọn trong nháp → tham số `folder` của `conversations.create` (main tự kiểm lại). */
export function toNewChatFolder(d: ProjectFolderDraft | undefined): NewChatFolder | undefined {
  if (!d) return undefined
  return d.source === 'pick' ? { pickId: d.pickId, write: d.write } : { usedFolder: d.path, write: d.write }
}

function storage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

type State = {
  owner: string | null
  folders: Record<string, ProjectFolderDraft>
  /** Đổi tài khoản / mở app: đọc nháp thư mục của tài khoản này. */
  load(owner: string): void
  set(projectId: string, draft: ProjectFolderDraft | null): void
}

export const useProjectFolderDrafts = create<State>((set, get) => {
  const save = (): void => {
    const { owner, folders } = get()
    if (!owner) return
    try {
      storage()?.setItem(STORAGE_PREFIX + owner, JSON.stringify(folders))
      flushStorage()
    } catch {
      // Ổ đầy / bị chặn: lựa chọn vẫn còn trong lúc app mở.
    }
  }
  return {
    owner: null,
    folders: {},
    load(owner) {
      if (get().owner === owner) return
      let raw: string | null = null
      try {
        raw = storage()?.getItem(STORAGE_PREFIX + owner) ?? null
      } catch {
        raw = null
      }
      set({ owner, folders: parseFolderDrafts(raw) })
    },
    set(projectId, draft) {
      set((s) => {
        const folders = { ...s.folders }
        if (draft) folders[projectId] = draft
        else delete folders[projectId]
        return { folders }
      })
      save()
    }
  }
})
