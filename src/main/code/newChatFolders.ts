import { randomUUID } from 'node:crypto'
import { lstat, stat } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { ChatMode } from '@shared/ai'
import type { Conversation } from '@shared/types'
import { PROJECT_USED_FOLDERS_MAX, type NewChatFolder, type NewChatFolderStatus, type ProjectFolderPick, type ProjectUsedFolder } from '@shared/projects'

export type NewChatFoldersDeps = {
  getOwner(): string
  ownsProject(projectId: string): boolean
  /** Thư mục chính đã dùng trong dự án của tài khoản hiện tại (không tính cuộc do lịch hẹn tạo). */
  usedFolders(projectId: string, limit: number): { path: string; lastUsedAt: number }[]
  /** Hộp chọn thư mục của Windows (e2e: `MMC_FAKE_FOLDER`). null = huỷ. */
  pickFolder(): Promise<string | null>
  createInProject(mode: ChatMode, projectId: string): Conversation | null
  /** Đúng đường cấp quyền của thẻ "trợ lý xin quyền thư mục" (`grantFolder` ở boot/approvals.ts). */
  grant(conversationId: string, path: string, write: boolean): Promise<Conversation | null>
  remove(conversationId: string): void
  log?(message: string): void
  newId?(): string
  isDirectory?(path: string): Promise<boolean>
  /** Thư mục hoặc một thư mục cha là junction / symlink? (mặc định: `lstat` từng cấp). */
  passesThroughLink?(path: string): Promise<boolean>
}

type Pick = { owner: string; projectId: string; path: string }

/**
 * Đường dẫn có đi qua junction / symlink nào không (chính nó hoặc thư mục cha) — hỏi từng cấp bằng `lstat`.
 * KHÔNG so chuỗi với `realpath`: trên Windows `realpath` đổi tên ngắn 8.3 (`RUNNER~1`) sang tên dài, khác hoa thường…
 * nên so chữ báo nhầm "là lối tắt" cho thư mục bình thường (LESSONS 2.1).
 */
export async function passesThroughLink(path: string): Promise<boolean> {
  let current = resolve(path)
  for (;;) {
    const info = await lstat(current).catch(() => null)
    if (!info) return true // không đọc được một cấp → coi như không an toàn
    if (info.isSymbolicLink()) return true // Node báo junction trên Windows cũng là symbolic link
    const parent = dirname(current)
    if (parent === current) return false
    current = parent
  }
}

/**
 * Thư mục cho cuộc SẮP tạo từ ô nhập ở trang Dự án. Renderer không bao giờ gửi đường dẫn tuỳ ý:
 * - chọn trong hộp thoại → `pickId` ngẫu nhiên, dùng MỘT lần, gắn tài khoản + dự án, chỉ trong bộ nhớ (mất khi đóng app);
 * - chọn nhanh → đường dẫn phải nằm trong danh sách đã dùng của dự án, tính lại NGAY lúc tạo cuộc.
 * Quyền thật vẫn cấp qua đúng đường của thẻ "trợ lý xin quyền thư mục" (`grant` ở boot/approvals.ts).
 */
export class NewChatFolders {
  private readonly picks = new Map<string, Pick>()
  private readonly newId: () => string
  private readonly isDirectory: (path: string) => Promise<boolean>
  private readonly passesThroughLink: (path: string) => Promise<boolean>

  constructor(private readonly deps: NewChatFoldersDeps) {
    this.newId = deps.newId ?? randomUUID
    this.isDirectory = deps.isDirectory ?? (async (p) => (await stat(p).catch(() => null))?.isDirectory() ?? false)
    this.passesThroughLink = deps.passesThroughLink ?? passesThroughLink
  }

  /** Danh sách chọn nhanh: tối đa 5, kèm thư mục còn tồn tại không (không còn → hiện nhưng không chọn được). */
  async used(projectId: string): Promise<ProjectUsedFolder[]> {
    const list = this.deps.usedFolders(projectId, PROJECT_USED_FOLDERS_MAX)
    return Promise.all(list.map(async (f) => ({ ...f, exists: await this.isDirectory(f.path) })))
  }

  /** Mở hộp chọn thư mục cho cuộc sắp tạo trong dự án. Dự án không phải của tài khoản này → lỗi. */
  async pick(projectId: string): Promise<ProjectFolderPick | null> {
    if (!this.deps.ownsProject(projectId)) throw new Error('project_not_found')
    const owner = this.deps.getOwner()
    const path = await this.deps.pickFolder()
    if (!path) return null
    if (!(await this.isDirectory(path))) throw new Error('folder_missing')
    const pickId = this.newId()
    this.picks.set(pickId, { owner, projectId, path })
    return { pickId, path }
  }

  /**
   * Đổi lựa chọn của renderer thành đường dẫn đã kiểm. `pickId` bị xoá ngay khi dùng (kể cả khi bước sau lỗi);
   * `pickId` của dự án / tài khoản khác → từ chối và KHÔNG xoá (chủ thật vẫn dùng được).
   */
  async resolve(projectId: string, folder: NewChatFolder): Promise<string> {
    if (!this.deps.ownsProject(projectId)) throw new Error('project_not_found')
    if ('pickId' in folder) {
      const p = this.picks.get(folder.pickId)
      if (!p) throw new Error('folder_pick_expired')
      if (p.owner !== this.deps.getOwner() || p.projectId !== projectId) throw new Error('folder_pick_mismatch')
      this.picks.delete(folder.pickId)
      if (!(await this.isDirectory(p.path))) throw new Error('folder_missing')
      return p.path
    }
    const path = folder.usedFolder
    const used = this.deps.usedFolders(projectId, PROJECT_USED_FOLDERS_MAX)
    if (!used.some((f) => f.path === path)) throw new Error('folder_not_used')
    if (!(await this.isDirectory(path))) throw new Error('folder_missing')
    // Thư mục cũ nay là junction / symlink trỏ chỗ khác → không cấp lại theo tên cũ; người dùng chọn lại trong hộp thoại.
    if (await this.passesThroughLink(path)) throw new Error('folder_is_link')
    return path
  }

  /**
   * Lựa chọn trong nháp còn dùng được không — CHỈ kiểm, không dùng hết pickId (chip ở ô nhập hiện "Cần chọn lại" /
   * "Không còn tồn tại", và chặn gửi). Lúc tạo cuộc `resolve` vẫn kiểm lại từ đầu.
   */
  async check(projectId: string, folder: NewChatFolder): Promise<NewChatFolderStatus> {
    if (!this.deps.ownsProject(projectId)) return 'needs_repick'
    if ('pickId' in folder) {
      const p = this.picks.get(folder.pickId)
      if (!p || p.owner !== this.deps.getOwner() || p.projectId !== projectId) return 'needs_repick'
      return (await this.isDirectory(p.path)) ? 'ok' : 'missing'
    }
    const path = folder.usedFolder
    if (!(await this.isDirectory(path))) return 'missing'
    if (!this.deps.usedFolders(projectId, PROJECT_USED_FOLDERS_MAX).some((f) => f.path === path)) return 'needs_repick'
    if (await this.passesThroughLink(path)) return 'needs_repick'
    return 'ok'
  }

  /**
   * Tạo cuộc trong dự án kèm thư mục: kiểm lựa chọn TRƯỚC (lỗi → không tạo cuộc), rồi cấp quyền như mọi đường khác.
   * Cấp lỗi → xoá cuộc vừa tạo (không để lại cuộc rỗng); renderer giữ nháp để người dùng chọn lại.
   */
  async create(mode: ChatMode, projectId: string, folder: NewChatFolder): Promise<Conversation> {
    const path = await this.resolve(projectId, folder)
    const created = this.deps.createInProject(mode, projectId)
    if (!created) throw new Error('project_not_found')
    try {
      const granted = await this.deps.grant(created.id, path, folder.write ?? false)
      if (!granted) throw new Error('conversation_not_found')
      this.deps.log?.(`Cấp quyền thư mục (${granted.codeWrite ? 'đọc + sửa' : 'chỉ đọc'}) cho hội thoại mới ${created.id} từ ô nhập của dự án`)
      return granted
    } catch (err) {
      this.deps.remove(created.id)
      throw err
    }
  }
}
