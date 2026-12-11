import { describe, expect, it, vi } from 'vitest'
import { IPC } from '@shared/ipc'

vi.mock('electron', () => ({ Notification: { isSupported: () => false }, shell: {} }))

const { registerTeamIpc } = await import('../team')
type Deps = Parameters<typeof registerTeamIpc>[0]

type Handler = { schema: { safeParse(v: unknown): { success: boolean; data?: unknown } }; fn(input: unknown): unknown }

function setup(devTools: boolean) {
  const handlers = new Map<string, Handler>()
  const teamData = {
    respond: vi.fn(),
    request: vi.fn(async () => ({ ok: false as const, error: 'not_signed_in' as const }))
  }
  const handle = ((channel: string, schema: Handler['schema'], fn: Handler['fn']) => {
    handlers.set(channel, { schema, fn })
  }) as unknown as Deps['handle']
  registerTeamIpc({
    handle,
    teamData,
    devTools,
    oauth: {} as Deps['oauth'],
    accounts: {} as Deps['accounts'],
    supabaseUrl: undefined,
    getWindow: () => null,
    getProvider: () => ({}) as ReturnType<Deps['getProvider']>,
    loadSkill: async () => undefined,
    workspaceDir: '',
    log: { warn: vi.fn() }
  })
  return { handlers, teamData }
}

describe('registerTeamIpc — cầu dữ liệu team', () => {
  it('bản cài (packaged): KHÔNG có handler teamData:devRequest, vẫn có teamData:respond', () => {
    const { handlers } = setup(false)
    expect(handlers.has(IPC.teamDataDevRequest)).toBe(false)
    expect(handlers.has(IPC.teamDataRespond)).toBe(true)
  })

  it('bản dev: devRequest kiểm bằng zod rồi gọi bridge.request(kind, args)', async () => {
    const { handlers, teamData } = setup(true)
    const h = handlers.get(IPC.teamDataDevRequest)!
    expect(h).toBeDefined()
    expect(h.schema.safeParse({ kind: 'readTable', args: { table: 'profiles' } }).success).toBe(false)
    expect(h.schema.safeParse({ kind: 'listTasks', args: { limit: 500 } }).success).toBe(false)
    const parsed = h.schema.safeParse({ kind: 'listTasks', args: {} })
    expect(parsed.success).toBe(true)
    await expect(h.fn(parsed.data)).resolves.toEqual({ ok: false, error: 'not_signed_in' })
    expect(teamData.request).toHaveBeenCalledWith('listTasks', { limit: 50 })
  })
})
