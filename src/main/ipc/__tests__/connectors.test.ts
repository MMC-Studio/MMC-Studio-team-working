import { describe, expect, it } from 'vitest'
import { IPC } from '@shared/ipc'
import { registerConnectorsIpc } from '../connectors'

type Deps = Parameters<typeof registerConnectorsIpc>[0]

function registered(): Map<string, { changes?: unknown } | undefined> {
  const options = new Map<string, { changes?: unknown } | undefined>()
  const handle = ((channel: string, _schema: unknown, _fn: unknown, opts?: { changes?: unknown }) => {
    options.set(channel, opts)
  }) as unknown as Deps['handle']
  registerConnectorsIpc({
    handle,
    gmail: {} as Deps['gmail'],
    telegram: {} as Deps['telegram'],
    approvals: {} as Deps['approvals'],
    hub: {} as Deps['hub']
  })
  return options
}

describe('registerConnectorsIpc — báo đồng bộ', () => {
  it('tải danh sách chat Telegram KHÔNG báo "telegram" đã đổi (nếu báo: nơi tải chat theo useSync("telegram") lặp vô hạn)', () => {
    const options = registered()
    expect(options.has(IPC.telegramChats)).toBe(true)
    expect(options.get(IPC.telegramChats)?.changes).toBeUndefined()
    expect(options.get(IPC.telegramStatus)?.changes).toBeUndefined()
  })

  it('thao tác đổi trạng thái Telegram vẫn báo đồng bộ', () => {
    const options = registered()
    expect(options.get(IPC.telegramSetLists)?.changes).toBe('telegram')
    expect(options.get(IPC.telegramLogout)?.changes).toBe('telegram')
  })
})
