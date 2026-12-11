import { beforeEach, describe, expect, it, vi } from 'vitest'

// Micro giả: test điều khiển lúc nào có khung âm thanh đầu tiên (live) và bản ghi trả về.
type On = { live?(): void; autoStop?(): void; level?(v: number): void }
const mic: { on: On | null; result: { wav: Uint8Array; durationMs: number } | null; startFails: boolean } = {
  on: null,
  result: null,
  startFails: false
}
vi.mock('../voice/recorder', () => ({
  MicSession: class {
    constructor(_mode: string, on: On) {
      mic.on = on
    }
    async start(): Promise<void> {
      if (mic.startFails) throw new Error('denied')
    }
    async stop(): Promise<{ wav: Uint8Array; durationMs: number } | null> {
      return mic.result
    }
  }
}))
const api = {
  voice: {
    transcribe: vi.fn(async () => ({ text: 'xin chào', recordingId: 'r1', durationMs: 900 })),
    setSpeaking: vi.fn()
  }
}
vi.mock('@renderer/lib/api', () => ({ api }))
vi.mock('@renderer/lib/sync', () => ({ coalesce: (f: unknown) => f, onSync: () => () => {} }))
vi.mock('../store', () => ({ useChat: { getState: () => ({ conversations: [], activeId: null }), subscribe: () => () => {} } }))

const { useVoice } = await import('../voice/store')

beforeEach(() => {
  mic.on = null
  mic.result = null
  mic.startFails = false
  api.voice.transcribe.mockClear()
  useVoice.setState({ mic: 'idle', live: false, error: null, draft: null, status: null })
})

describe('micro: bấm dừng khi chưa thu được gì', () => {
  it('báo too_short thay vì im lặng, không gọi chép lời', async () => {
    await useVoice.getState().toggleMic()
    expect(useVoice.getState().mic).toBe('recording')
    expect(useVoice.getState().live).toBe(false)
    await useVoice.getState().toggleMic() // dừng ngay: stop() trả null
    expect(useVoice.getState()).toMatchObject({ mic: 'idle', error: 'too_short', live: false })
    expect(api.voice.transcribe).not.toHaveBeenCalled()
  })

  it('bản ghi dưới 300 ms cũng là too_short', async () => {
    await useVoice.getState().toggleMic()
    mic.result = { wav: new Uint8Array(), durationMs: 120 }
    await useVoice.getState().toggleMic()
    expect(useVoice.getState().error).toBe('too_short')
    expect(api.voice.transcribe).not.toHaveBeenCalled()
  })

  it('live chỉ bật khi có khung âm thanh đầu tiên; đủ dài thì chép lời vào nháp', async () => {
    await useVoice.getState().toggleMic()
    expect(useVoice.getState().live).toBe(false)
    mic.on!.live!()
    expect(useVoice.getState().live).toBe(true)
    mic.result = { wav: new Uint8Array(), durationMs: 900 }
    await useVoice.getState().toggleMic()
    expect(useVoice.getState()).toMatchObject({ mic: 'idle', live: false, error: null })
    expect(useVoice.getState().draft?.text).toBe('xin chào')
  })

  it('khung âm thanh của lần thu cũ không bật live cho lần thu mới', async () => {
    await useVoice.getState().toggleMic()
    const old = mic.on!
    await useVoice.getState().toggleMic() // dừng
    await useVoice.getState().toggleMic() // lần mới
    old.live!()
    expect(useVoice.getState().live).toBe(false)
  })

  it('micro bị chặn: mic_denied, live tắt', async () => {
    mic.startFails = true
    await useVoice.getState().toggleMic()
    expect(useVoice.getState()).toMatchObject({ mic: 'idle', live: false, error: 'mic_denied' })
  })
})
