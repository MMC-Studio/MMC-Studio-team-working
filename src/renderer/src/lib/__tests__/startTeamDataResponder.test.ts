import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { TeamDataRequestMessage, TeamDataResponse } from '@shared/teamData'

const UID = '11111111-1111-4111-8111-111111111111'
const REQ_ID = '55555555-5555-4555-8555-555555555555'

let listener: ((m: TeamDataRequestMessage) => void) | null = null
const respond = vi.fn<(r: TeamDataResponse) => Promise<void>>()
const answer = vi.fn()

vi.mock('../api', () => ({
  api: {
    teamData: {
      onRequest: (l: (m: TeamDataRequestMessage) => void) => {
        listener = l
        return () => {
          listener = null
        }
      },
      respond: (r: TeamDataResponse) => respond(r)
    }
  }
}))
vi.mock('../supabase', () => ({ supabase: {} }))
vi.mock('../teamDataResponder', () => ({ answerTeamDataRequest: (...a: unknown[]) => answer(...a) }))
vi.mock('@renderer/stores/auth', () => ({ useAuth: { getState: () => ({ session: { user: { id: UID } } }) } }))
vi.mock('@renderer/stores/team', () => ({ useTeam: { getState: () => ({ currentTeamId: 'team' }) } }))

const { startTeamDataResponder } = await import('../startTeamDataResponder')

const message = { id: REQ_ID, uid: UID, kind: 'listTasks', args: {} } as TeamDataRequestMessage
const okResponse: TeamDataResponse = { id: REQ_ID, uid: UID, result: { ok: true, data: { tasks: [], truncated: false } } }
const flush = (): Promise<void> => new Promise((r) => setTimeout(r, 0))

describe('startTeamDataResponder', () => {
  beforeEach(() => {
    respond.mockReset()
    answer.mockReset().mockResolvedValue(okResponse)
    listener = null
  })

  it('trả kết quả của responder về main', async () => {
    respond.mockResolvedValue(undefined)
    const stop = startTeamDataResponder()
    listener!(message)
    await flush()
    expect(respond).toHaveBeenCalledTimes(1)
    expect(respond).toHaveBeenCalledWith(okResponse)
    stop()
    expect(listener).toBeNull()
  })

  it('main từ chối gói trả lời → gửi lại gói lỗi invalid_response cùng id / uid (không để trợ lý chờ 10 giây)', async () => {
    const unhandled = vi.fn()
    process.on('unhandledRejection', unhandled)
    respond.mockRejectedValueOnce(new Error('invalid_input')).mockResolvedValueOnce(undefined)
    startTeamDataResponder()
    listener!(message)
    await flush()
    expect(respond).toHaveBeenCalledTimes(2)
    expect(respond.mock.calls[1][0]).toEqual({ id: REQ_ID, uid: UID, result: { ok: false, error: 'invalid_response' } })
    // Gói lỗi không mang dữ liệu của kết quả bị từ chối.
    expect(JSON.stringify(respond.mock.calls[1][0])).not.toContain('tasks')
    await flush()
    process.off('unhandledRejection', unhandled)
    expect(unhandled).not.toHaveBeenCalled()
  })

  it('gói lỗi cũng bị từ chối → nuốt lỗi, không có Promise bị từ chối mà không ai bắt', async () => {
    const unhandled = vi.fn()
    process.on('unhandledRejection', unhandled)
    respond.mockRejectedValue(new Error('no window'))
    startTeamDataResponder()
    listener!(message)
    await flush()
    await flush()
    process.off('unhandledRejection', unhandled)
    expect(respond).toHaveBeenCalledTimes(2)
    expect(unhandled).not.toHaveBeenCalled()
  })
})
