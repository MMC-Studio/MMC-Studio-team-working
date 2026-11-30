import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { conversationCreateSchema } from '@shared/schemas'
import { openDatabase } from '../../db/client'
import { ConversationRepository } from '../../db/repositories'
import { conversations as conversationsTable, schedules } from '../../db/schema'
import { ProjectRepository } from '../../projects/repository'
import { NewChatFolders } from '../newChatFolders'

const migrations = join(__dirname, '..', '..', 'db', 'migrations')

let base: string
let handle: ReturnType<typeof openDatabase>
let owner: string
let conversations: ConversationRepository
let projects: ProjectRepository
let picked: string | null
let folders: NewChatFolders
let projectId: string
let otherProjectId: string
const dir = (name: string): string => {
  const p = join(base, name)
  mkdirSync(p, { recursive: true })
  return p
}

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'mmc-newchat-'))
  handle = openDatabase(':memory:', migrations)
  owner = 'me'
  conversations = new ConversationRepository(handle.db, () => owner)
  projects = new ProjectRepository(handle.db, () => owner)
  projectId = projects.create({ name: 'Game', description: '' }).id
  otherProjectId = projects.create({ name: 'Web', description: '' }).id
  picked = null
  // Cấp quyền như grantFolder thật (setCwd + setCodeWrite) — phần kiểm chồng lấn / huỷ thẻ không liên quan cuộc mới.
  folders = new NewChatFolders({
    getOwner: () => owner,
    ownsProject: (id) => conversations.ownsProject(id),
    usedFolders: (id, limit) => conversations.usedFolders(id, limit),
    pickFolder: async () => picked,
    createInProject: (mode, id) => conversations.createInProject(mode, id),
    grant: async (id, path, write) => {
      const conv = conversations.setCwd(id, path)
      return conv && write ? conversations.setCodeWrite(id, true) : conv
    },
    remove: (id) => conversations.remove(id)
  })
})
afterEach(() => {
  handle.close()
  rmSync(base, { recursive: true, force: true })
})

/** Một cuộc cũ trong dự án đã dùng thư mục `path` (đặt updatedAt để kiểm thứ tự). */
function usedIn(project: string, path: string, at: number, opts: { write?: boolean; scheduleId?: string } = {}): string {
  const conv = conversations.createInProject('free', project)!
  conversations.setCwd(conv.id, path)
  if (opts.write) conversations.setCodeWrite(conv.id, true)
  handle.db.update(conversationsTable).set({ updatedAt: at }).where(eq(conversationsTable.id, conv.id)).run()
  if (opts.scheduleId) {
    handle.db
      .insert(schedules)
      .values({ id: opts.scheduleId, owner, name: 'l', prompt: 'p', recurrence: {} as never, grants: {} as never })
      .run()
    handle.db.update(conversationsTable).set({ scheduleId: opts.scheduleId }).where(eq(conversationsTable.id, conv.id)).run()
  }
  return conv.id
}

describe('danh sách "thư mục đã dùng trong dự án"', () => {
  it('mới dùng gần nhất trước, không trùng, tối đa 5, có cờ còn tồn tại', async () => {
    const paths = ['a', 'b', 'c', 'd', 'e', 'f'].map(dir)
    paths.forEach((p, i) => usedIn(projectId, p, 1000 + i))
    usedIn(projectId, paths[0], 5000) // a dùng lại gần nhất → lên đầu, không trùng
    rmSync(paths[5], { recursive: true })
    const list = await folders.used(projectId)
    expect(list.map((f) => f.path)).toEqual([paths[0], paths[5], paths[4], paths[3], paths[2]])
    expect(list.find((f) => f.path === paths[5])?.exists).toBe(false)
    expect(list.find((f) => f.path === paths[0])?.exists).toBe(true)
  })

  it('KHÔNG tính cuộc do lịch hẹn tạo, cuộc của dự án khác, cuộc ngoài dự án', async () => {
    usedIn(projectId, dir('own'), 1)
    usedIn(projectId, dir('by-schedule'), 2, { scheduleId: '00000000-0000-4000-8000-000000000001' })
    usedIn(otherProjectId, dir('other-project'), 3)
    conversations.setCwd(conversations.create('free').id, dir('no-project'))
    expect((await folders.used(projectId)).map((f) => f.path)).toEqual([join(base, 'own')])
  })

  it('dự án của tài khoản khác → rỗng', async () => {
    usedIn(projectId, dir('own'), 1)
    owner = 'someone-else'
    expect(await folders.used(projectId)).toEqual([])
  })
})

describe('chọn trong hộp thoại → pickId dùng một lần', () => {
  it('tạo cuộc trong dự án với thư mục vừa chọn, mặc định chỉ đọc', async () => {
    picked = dir('proj')
    const res = await folders.pick(projectId)
    expect(res?.path).toBe(picked)
    const conv = await folders.create('free', projectId, { pickId: res!.pickId })
    expect(conv).toMatchObject({ projectId, cwd: picked, codeWrite: false })
  })

  it('tick sửa (đã qua hộp xác nhận) → cuộc được sửa file', async () => {
    picked = dir('proj')
    const res = await folders.pick(projectId)
    const conv = await folders.create('free', projectId, { pickId: res!.pickId, write: true })
    expect(conv.codeWrite).toBe(true)
  })

  it('pickId dùng lần 2 → bị từ chối, không tạo thêm cuộc', async () => {
    picked = dir('proj')
    const res = (await folders.pick(projectId))!
    await folders.create('free', projectId, { pickId: res.pickId })
    const before = conversations.list().length
    await expect(folders.create('free', projectId, { pickId: res.pickId })).rejects.toThrow('folder_pick_expired')
    expect(conversations.list()).toHaveLength(before)
  })

  it('pickId của dự án khác → từ chối; KHÔNG bị xoá nên dự án đúng vẫn dùng được', async () => {
    picked = dir('proj')
    const res = (await folders.pick(projectId))!
    await expect(folders.create('free', otherProjectId, { pickId: res.pickId })).rejects.toThrow('folder_pick_mismatch')
    expect(conversations.list()).toHaveLength(0)
    expect((await folders.create('free', projectId, { pickId: res.pickId })).cwd).toBe(picked)
  })

  it('pickId của tài khoản khác → từ chối (kể cả dự án cùng id không phải của họ)', async () => {
    picked = dir('proj')
    const res = (await folders.pick(projectId))!
    owner = 'someone-else'
    await expect(folders.create('free', projectId, { pickId: res.pickId })).rejects.toThrow('project_not_found')
    const theirProject = projects.create({ name: 'Của họ', description: '' }).id
    await expect(folders.create('free', theirProject, { pickId: res.pickId })).rejects.toThrow('folder_pick_mismatch')
    expect(conversations.list()).toHaveLength(0)
  })

  it('pickId không có (vd app vừa mở lại) → folder_pick_expired', async () => {
    await expect(folders.create('free', projectId, { pickId: '00000000-0000-4000-8000-0000000000aa' })).rejects.toThrow('folder_pick_expired')
  })

  it('huỷ hộp thoại → null; dự án không phải của mình → không mở hộp thoại', async () => {
    expect(await folders.pick(projectId)).toBeNull()
    owner = 'someone-else'
    picked = dir('proj')
    await expect(folders.pick(projectId)).rejects.toThrow('project_not_found')
  })

  it('thư mục bị xoá giữa lúc chọn và lúc gửi → folder_missing, không tạo cuộc', async () => {
    picked = dir('proj')
    const res = (await folders.pick(projectId))!
    rmSync(picked, { recursive: true })
    await expect(folders.create('free', projectId, { pickId: res.pickId })).rejects.toThrow('folder_missing')
    expect(conversations.list()).toHaveLength(0)
  })
})

describe('chọn nhanh (usedFolder) — main tính lại danh sách lúc tạo cuộc', () => {
  it('đường dẫn có trong danh sách → tạo được; KHÔNG mang theo quyền sửa của cuộc cũ', async () => {
    const p = dir('proj')
    usedIn(projectId, p, 1, { write: true })
    const conv = await folders.create('free', projectId, { usedFolder: p })
    expect(conv).toMatchObject({ cwd: p, codeWrite: false })
  })

  it('đường dẫn tuỳ ý (không có trong danh sách) → folder_not_used', async () => {
    await expect(folders.create('free', projectId, { usedFolder: dir('random') })).rejects.toThrow('folder_not_used')
    expect(conversations.list()).toHaveLength(0)
  })

  it('thư mục của dự án khác / của cuộc do lịch hẹn tạo → folder_not_used', async () => {
    usedIn(otherProjectId, dir('other'), 1)
    usedIn(projectId, dir('sched'), 2, { scheduleId: '00000000-0000-4000-8000-000000000002' })
    await expect(folders.create('free', projectId, { usedFolder: join(base, 'other') })).rejects.toThrow('folder_not_used')
    await expect(folders.create('free', projectId, { usedFolder: join(base, 'sched') })).rejects.toThrow('folder_not_used')
  })

  it('đã ra khỏi top 5 lúc tạo cuộc → folder_not_used', async () => {
    const old = dir('old')
    usedIn(projectId, old, 1)
    for (const n of ['a', 'b', 'c', 'd', 'e']) usedIn(projectId, dir(n), 100)
    await expect(folders.create('free', projectId, { usedFolder: old })).rejects.toThrow('folder_not_used')
  })

  it('thư mục cũ nay là junction trỏ chỗ khác → folder_is_link (so theo đường dẫn thật)', async () => {
    const p = join(base, 'proj')
    usedIn(projectId, dir('proj'), 1)
    rmSync(p, { recursive: true })
    symlinkSync(dir('elsewhere'), p, 'junction')
    await expect(folders.create('free', projectId, { usedFolder: p })).rejects.toThrow('folder_is_link')
    expect(conversations.list().filter((c) => c.cwd === p)).toHaveLength(1) // chỉ cuộc cũ
  })

  it('thư mục CHA nay là junction → folder_is_link', async () => {
    const parent = join(base, 'parent')
    const p = join(parent, 'proj')
    mkdirSync(p, { recursive: true })
    usedIn(projectId, p, 1)
    rmSync(parent, { recursive: true })
    mkdirSync(join(base, 'elsewhere', 'proj'), { recursive: true })
    symlinkSync(join(base, 'elsewhere'), parent, 'junction')
    await expect(folders.create('free', projectId, { usedFolder: p })).rejects.toThrow('folder_is_link')
  })

  // Lỗi đã gặp trên CI: thư mục tạm của runner là tên ngắn 8.3 (C:UsersRUNNER~1…) → so chữ với realpath báo nhầm "lối tắt".
  it.runIf(process.platform === 'win32')('đường dẫn lưu dạng tên ngắn 8.3 / khác hoa thường (không có junction) → vẫn tạo được', async () => {
    const p = dir('Thu Muc Dai Ten')
    // windowsVerbatimArguments: để cmd nhận đúng dấu ngoặc kép (Node mặc định escape thành \").
    const short = spawnSync('cmd', ['/d', '/c', `for %I in ("${p}") do @echo %~sI`], { encoding: 'utf8', windowsVerbatimArguments: true }).stdout.trim()
    expect(short).not.toContain('"')
    const variants = [p.toUpperCase(), ...(short && short !== p ? [short] : [])]
    for (const [i, variant] of variants.entries()) {
      usedIn(projectId, variant, 10 + i)
      expect((await folders.create('free', projectId, { usedFolder: variant })).cwd).toBe(variant)
    }
  })

  it('thư mục cũ không còn → folder_missing', async () => {
    const p = dir('proj')
    usedIn(projectId, p, 1)
    rmSync(p, { recursive: true })
    await expect(folders.create('free', projectId, { usedFolder: p })).rejects.toThrow('folder_missing')
  })
})

describe('cấp quyền lỗi → không để lại cuộc rỗng', () => {
  it('grant ném lỗi → xoá cuộc vừa tạo, lỗi đi tiếp', async () => {
    picked = dir('proj')
    const grant = vi.fn().mockRejectedValue(new Error('folder_overlaps_extra'))
    const f = new NewChatFolders({
      getOwner: () => owner,
      ownsProject: (id) => conversations.ownsProject(id),
      usedFolders: (id, limit) => conversations.usedFolders(id, limit),
      pickFolder: async () => picked,
      createInProject: (mode, id) => conversations.createInProject(mode, id),
      grant,
      remove: (id) => conversations.remove(id)
    })
    const res = (await f.pick(projectId))!
    await expect(f.create('code', projectId, { pickId: res.pickId, write: true })).rejects.toThrow('folder_overlaps_extra')
    expect(grant).toHaveBeenCalledWith(expect.any(String), picked, true)
    expect(conversations.list()).toHaveLength(0)
  })
})

describe('schema conversations:create', () => {
  it('folder chỉ đi kèm projectId; không nhận cả pickId lẫn usedFolder; write mặc định false', () => {
    const projectId = '00000000-0000-4000-8000-000000000003'
    const pickId = '00000000-0000-4000-8000-000000000004'
    expect(conversationCreateSchema.safeParse({ folder: { pickId } }).success).toBe(false)
    expect(conversationCreateSchema.safeParse({ projectId, folder: { pickId, usedFolder: 'C:\\x' } }).success).toBe(false)
    expect(conversationCreateSchema.safeParse({ projectId, folder: { path: 'C:\\x' } }).success).toBe(false)
    expect(conversationCreateSchema.parse({ projectId, folder: { usedFolder: 'C:\\x' } }).folder).toEqual({ usedFolder: 'C:\\x', write: false })
  })
})

describe('check — trạng thái lựa chọn trong nháp (chỉ kiểm, không dùng hết pickId)', () => {
  it('pickId còn → ok, và vẫn dùng được để tạo cuộc sau khi check', async () => {
    picked = dir('proj')
    const res = (await folders.pick(projectId))!
    expect(await folders.check(projectId, { pickId: res.pickId })).toBe('ok')
    expect(await folders.check(projectId, { pickId: res.pickId })).toBe('ok')
    expect((await folders.create('free', projectId, { pickId: res.pickId })).cwd).toBe(picked)
  })

  it('pickId không còn (mở lại app) / của dự án khác / tài khoản khác → needs_repick', async () => {
    picked = dir('proj')
    const res = (await folders.pick(projectId))!
    expect(await folders.check(projectId, { pickId: '00000000-0000-4000-8000-0000000000aa' })).toBe('needs_repick')
    expect(await folders.check(otherProjectId, { pickId: res.pickId })).toBe('needs_repick')
    owner = 'someone-else'
    expect(await folders.check(projectId, { pickId: res.pickId })).toBe('needs_repick')
  })

  it('thư mục đã chọn bị xoá → missing (cả pickId lẫn đã dùng)', async () => {
    picked = dir('proj')
    const res = (await folders.pick(projectId))!
    usedIn(projectId, picked, 1)
    rmSync(picked, { recursive: true })
    expect(await folders.check(projectId, { pickId: res.pickId })).toBe('missing')
    expect(await folders.check(projectId, { usedFolder: picked })).toBe('missing')
  })

  it('đã dùng: còn trong danh sách → ok; không còn trong danh sách / thành junction → needs_repick', async () => {
    const p = dir('proj')
    usedIn(projectId, p, 1)
    expect(await folders.check(projectId, { usedFolder: p })).toBe('ok')
    expect(await folders.check(projectId, { usedFolder: dir('random') })).toBe('needs_repick')
    rmSync(p, { recursive: true })
    symlinkSync(dir('elsewhere'), p, 'junction')
    expect(await folders.check(projectId, { usedFolder: p })).toBe('needs_repick')
  })
})
