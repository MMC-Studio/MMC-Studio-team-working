import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IPC } from '@shared/ipc'
import { TEAM_DATA_MAX_PENDING, TEAM_DATA_TIMEOUT_MS, type TeamDataRequestMessage } from '@shared/teamData'
import { TeamDataBridge } from '../bridge'

const ALICE = '11111111-1111-4111-8111-111111111111'
const BOB = '22222222-2222-4222-8222-222222222222'
const LIST_OK = { ok: true, data: { tasks: [], truncated: false } } as const

function setup(opts: { ready?: boolean; account?: string; window?: boolean } = {}) {
  const sent: TeamDataRequestMessage[] = []
  let account = opts.account ?? ALICE
  let destroyed = false
  const win = {
    isDestroyed: () => destroyed,
    webContents: {
      isDestroyed: () => destroyed,
      send: (channel: string, msg: TeamDataRequestMessage) => {
        expect(channel).toBe(IPC.teamDataRequest)
        sent.push(msg)
      }
    }
  }
  const logs: string[] = []
  const log = { info: (m: string) => logs.push(m), warn: (m: string) => logs.push(m) }
  const bridge = new TeamDataBridge({
    getWindow: () => (opts.window === false ? null : (win as never)),
    getAccount: () => account,
    log
  })
  if (opts.ready !== false) bridge.markReady()
  return {
    bridge,
    sent,
    logs,
    setAccount: (uid: string) => void (account = uid),
    destroy: () => void (destroyed = true),
    /** Như handler account:set: huỷ yêu cầu đang chờ TRƯỚC khi đổi phạm vi. */
    switchAccount(uid: string) {
      if (uid !== account) bridge.rejectAll('account_changed')
      account = uid
      bridge.markReady()
    }
  }
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('TeamDataBridge', () => {
  it('gửi kind + args đã validate kèm id ngẫu nhiên + uid, trả kết quả đúng', async () => {
    const t = setup()
    const p = t.bridge.request('listTasks', { status: 'todo' })
    expect(t.sent).toHaveLength(1)
    const msg = t.sent[0]
    expect(msg).toMatchObject({ kind: 'listTasks', args: { status: 'todo', limit: 50 }, uid: ALICE })
    expect(msg.id).toMatch(/^[0-9a-f-]{36}$/)
    t.bridge.respond({ id: msg.id, uid: ALICE, result: LIST_OK })
    await expect(p).resolves.toEqual(LIST_OK)
    expect(t.bridge.pendingCount).toBe(0)
  })

  it('mỗi yêu cầu một id khác nhau', () => {
    const t = setup()
    void t.bridge.request('getTeamSummary')
    void t.bridge.request('getTeamSummary')
    expect(t.sent[0].id).not.toBe(t.sent[1].id)
  })

  it('lỗi do renderer trả (trong danh sách mã) được chuyển nguyên', async () => {
    const t = setup()
    const p = t.bridge.request('getOverdue')
    t.bridge.respond({ id: t.sent[0].id, uid: ALICE, result: { ok: false, error: 'no_team' } })
    await expect(p).resolves.toEqual({ ok: false, error: 'no_team' })
  })

  it('trước lần account:set đầu tiên → not_ready, không gửi renderer', async () => {
    const t = setup({ ready: false, account: 'local' })
    await expect(t.bridge.request('getTeamSummary')).resolves.toEqual({ ok: false, error: 'not_ready' })
    expect(t.sent).toHaveLength(0)
  })

  it('chưa đăng nhập / đã đăng xuất (local sau account:set) → not_signed_in, không gửi renderer', async () => {
    const t = setup()
    t.switchAccount('local')
    await expect(t.bridge.request('getTeamSummary')).resolves.toEqual({ ok: false, error: 'not_signed_in' })
    expect(t.sent).toHaveLength(0)
  })

  it('không có cửa sổ hoặc cửa sổ đã huỷ → renderer_unavailable', async () => {
    await expect(setup({ window: false }).bridge.request('getTeamSummary')).resolves.toEqual({
      ok: false,
      error: 'renderer_unavailable'
    })
    const t = setup()
    t.destroy()
    await expect(t.bridge.request('getTeamSummary')).resolves.toEqual({ ok: false, error: 'renderer_unavailable' })
    expect(t.sent).toHaveLength(0)
  })

  it('hết giờ → timeout; kết quả đến sau bị bỏ', async () => {
    const t = setup()
    const p = t.bridge.request('getTeamSummary')
    vi.advanceTimersByTime(TEAM_DATA_TIMEOUT_MS)
    await expect(p).resolves.toEqual({ ok: false, error: 'timeout' })
    expect(t.bridge.pendingCount).toBe(0)
    expect(() => t.bridge.respond({ id: t.sent[0].id, uid: ALICE, result: LIST_OK })).not.toThrow()
    expect(t.bridge.pendingCount).toBe(0)
  })

  it('chưa tới hạn thì vẫn chờ', () => {
    const t = setup()
    void t.bridge.request('getTeamSummary')
    vi.advanceTimersByTime(TEAM_DATA_TIMEOUT_MS - 1)
    expect(t.bridge.pendingCount).toBe(1)
  })

  it('uid trong kết quả lệch uid lúc gửi → account_changed, bỏ dữ liệu', async () => {
    const t = setup()
    const p = t.bridge.request('listTasks')
    t.bridge.respond({ id: t.sent[0].id, uid: BOB, result: LIST_OK })
    await expect(p).resolves.toEqual({ ok: false, error: 'account_changed' })
  })

  it('main kiểm lại AccountScope.current khi nhận kết quả: đã lệch → account_changed', async () => {
    const t = setup()
    const p = t.bridge.request('listTasks')
    t.setAccount(BOB) // đổi mà không qua rejectAll
    t.bridge.respond({ id: t.sent[0].id, uid: ALICE, result: LIST_OK })
    await expect(p).resolves.toEqual({ ok: false, error: 'account_changed' })
  })

  it('đổi tài khoản khi đang có yêu cầu chờ → tất cả account_changed; kết quả về sau bị bỏ', async () => {
    const t = setup()
    const ps = [t.bridge.request('listTasks'), t.bridge.request('getOverdue'), t.bridge.request('getTeamSummary')]
    t.switchAccount(BOB)
    for (const r of await Promise.all(ps)) expect(r).toEqual({ ok: false, error: 'account_changed' })
    expect(t.bridge.pendingCount).toBe(0)
    t.bridge.respond({ id: t.sent[0].id, uid: ALICE, result: LIST_OK })
    t.bridge.respond({ id: t.sent[0].id, uid: BOB, result: LIST_OK })
    expect(t.bridge.pendingCount).toBe(0)
    // Yêu cầu mới sau khi đổi mang uid mới.
    void t.bridge.request('getTeamSummary')
    expect(t.sent[3].uid).toBe(BOB)
  })

  it('đăng xuất khi đang chờ → account_changed, yêu cầu sau đó not_signed_in', async () => {
    const t = setup()
    const p = t.bridge.request('listTasks')
    t.switchAccount('local')
    await expect(p).resolves.toEqual({ ok: false, error: 'account_changed' })
    await expect(t.bridge.request('listTasks')).resolves.toEqual({ ok: false, error: 'not_signed_in' })
  })

  it('kết quả sai schema của kind → invalid_response', async () => {
    const t = setup()
    const p = t.bridge.request('listTasks')
    // data của getOverdue gửi cho yêu cầu listTasks
    t.bridge.respond({ id: t.sent[0].id, uid: ALICE, result: { ok: true, data: { groups: [], truncated: false } } })
    await expect(p).resolves.toEqual({ ok: false, error: 'invalid_response' })

    const q = t.bridge.request('listTasks')
    t.bridge.respond({ id: t.sent[1].id, uid: ALICE, result: { ok: false, error: 'boom' } })
    await expect(q).resolves.toEqual({ ok: false, error: 'invalid_response' })
  })

  it(`yêu cầu thứ ${TEAM_DATA_MAX_PENDING + 1} khi đã đủ ${TEAM_DATA_MAX_PENDING} đang chờ → busy, không gửi`, async () => {
    const t = setup()
    for (let i = 0; i < TEAM_DATA_MAX_PENDING; i++) void t.bridge.request('getTeamSummary')
    await expect(t.bridge.request('getTeamSummary')).resolves.toEqual({ ok: false, error: 'busy' })
    expect(t.sent).toHaveLength(TEAM_DATA_MAX_PENDING)
    // Một yêu cầu xong → lại nhận được.
    t.bridge.respond({ id: t.sent[0].id, uid: ALICE, result: { ok: false, error: 'no_team' } })
    void t.bridge.request('getTeamSummary')
    expect(t.sent).toHaveLength(TEAM_DATA_MAX_PENDING + 1)
  })

  it('id lạ → bỏ qua, không ảnh hưởng yêu cầu đang chờ', async () => {
    const t = setup()
    const p = t.bridge.request('listTasks')
    t.bridge.respond({ id: '33333333-3333-4333-8333-333333333333', uid: ALICE, result: LIST_OK })
    expect(t.bridge.pendingCount).toBe(1)
    t.bridge.respond({ id: t.sent[0].id, uid: ALICE, result: LIST_OK })
    await expect(p).resolves.toEqual(LIST_OK)
  })

  it('args sai (lỗi code) → invalid_response, không gửi renderer', async () => {
    const t = setup()
    const r = await t.bridge.request('listTasks', { limit: 500 } as never)
    expect(r).toEqual({ ok: false, error: 'invalid_response' })
    expect(t.sent).toHaveLength(0)
  })

  it('log không chứa nội dung (tên task)', async () => {
    const t = setup()
    const p = t.bridge.request('listTasks')
    const task = {
      id: ALICE,
      title: 'Bí mật dự án X',
      status: 'todo',
      priority: 'high',
      assigneeId: null,
      dueDate: null,
      estimateHours: null,
      projectName: 'Dự án X'
    }
    t.bridge.respond({ id: t.sent[0].id, uid: ALICE, result: { ok: true, data: { tasks: [task], truncated: false } } })
    await p
    expect(t.logs.join('\n')).not.toMatch(/Bí mật|Dự án X/)
    expect(t.logs.at(-1)).toMatch(/listTasks ok \d+ms 1 dòng/)
  })
})
