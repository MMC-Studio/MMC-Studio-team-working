import { randomUUID } from 'node:crypto'
import type { BrowserWindow } from 'electron'
import { IPC } from '@shared/ipc'
import {
  TEAM_DATA_MAX_PENDING,
  TEAM_DATA_TIMEOUT_MS,
  teamDataQuerySchema,
  teamDataResultSchema,
  type TeamDataArgs,
  type TeamDataError,
  type TeamDataKind,
  type TeamDataRequestMessage,
  type TeamDataResponse,
  type TeamDataResult
} from '@shared/teamData'
import { LOCAL_OWNER } from '../db/repositories'

export type TeamDataBridgeDeps = {
  getWindow(): Pick<BrowserWindow, 'isDestroyed' | 'webContents'> | null
  /** Người main đang phục vụ (`AccountScope.current`); `LOCAL_OWNER` = chưa đăng nhập. */
  getAccount(): string
  log: { info(msg: string): void; warn(msg: string): void }
  timeoutMs?: number
  maxPending?: number
  now?: () => number
}

type Pending = {
  kind: TeamDataKind
  uid: string
  startedAt: number
  timer: ReturnType<typeof setTimeout>
  resolve(result: TeamDataResult<TeamDataKind>): void
}

/**
 * Cầu dữ liệu team (B0.1, `docs/tasks/b0.1-team-data-bridge.md`): main hỏi renderer, renderer truy vấn
 * Supabase bằng phiên của chính người dùng (RLS chặn quyền). Main không có key / token, không chọn câu truy vấn.
 * `request` không bao giờ ném lỗi. Log chỉ ghi kind, thời gian, số dòng, mã lỗi — không ghi nội dung.
 */
export class TeamDataBridge {
  private readonly pending = new Map<string, Pending>()
  /** Đã nhận lần `account:set` đầu tiên — trước đó `local` nghĩa là "chưa biết", không phải "chưa đăng nhập". */
  private ready = false
  private readonly timeoutMs: number
  private readonly maxPending: number
  private readonly now: () => number

  constructor(private readonly deps: TeamDataBridgeDeps) {
    this.timeoutMs = deps.timeoutMs ?? TEAM_DATA_TIMEOUT_MS
    this.maxPending = deps.maxPending ?? TEAM_DATA_MAX_PENDING
    this.now = deps.now ?? Date.now
  }

  /** Gọi trong handler `account:set`, sau `accountScope.set(uid)`. */
  markReady(): void {
    this.ready = true
  }

  get pendingCount(): number {
    return this.pending.size
  }

  request<K extends TeamDataKind>(kind: K, args?: TeamDataArgs<K>): Promise<TeamDataResult<K>> {
    const early = this.precheck()
    if (early) return this.fail(kind, early)

    const query = teamDataQuerySchema.safeParse({ kind, args })
    if (!query.success) {
      // Bên gọi đã có kiểu, tool của trợ lý kiểm bằng `teamDataArgsSchemas` trước → tới đây là lỗi code.
      this.deps.log.warn(`Cầu dữ liệu team: tham số ${kind} không hợp lệ`)
      return this.fail(kind, 'invalid_response')
    }
    if (this.pending.size >= this.maxPending) return this.fail(kind, 'busy')

    const win = this.deps.getWindow()
    if (!win || win.isDestroyed() || win.webContents.isDestroyed()) return this.fail(kind, 'renderer_unavailable')

    const id = randomUUID()
    const uid = this.deps.getAccount()
    const message: TeamDataRequestMessage = { ...query.data, id, uid }
    return new Promise<TeamDataResult<K>>((resolve) => {
      const timer = setTimeout(() => this.settle(id, { ok: false, error: 'timeout' }), this.timeoutMs)
      timer.unref?.()
      this.pending.set(id, {
        kind,
        uid,
        startedAt: this.now(),
        timer,
        resolve: resolve as Pending['resolve']
      })
      try {
        win.webContents.send(IPC.teamDataRequest, message)
      } catch {
        this.settle(id, { ok: false, error: 'renderer_unavailable' })
      }
    })
  }

  /** Kết quả từ renderer (`teamData:respond`, đã qua `teamDataResponseSchema`). */
  respond({ id, uid, result }: TeamDataResponse): void {
    const entry = this.pending.get(id)
    if (!entry) {
      // id lạ, hoặc yêu cầu đã hết giờ / đã huỷ khi đổi tài khoản → bỏ dữ liệu.
      this.deps.log.warn('Cầu dữ liệu team: bỏ kết quả của yêu cầu không còn chờ')
      return
    }
    if (uid !== entry.uid || this.deps.getAccount() !== entry.uid) {
      this.settle(id, { ok: false, error: 'account_changed' })
      return
    }
    const parsed = teamDataResultSchema(entry.kind).safeParse(result)
    this.settle(id, parsed.success ? parsed.data : { ok: false, error: 'invalid_response' })
  }

  /** Huỷ mọi yêu cầu đang chờ (vd đổi tài khoản → `account_changed`); kết quả về sau bị bỏ. */
  rejectAll(error: TeamDataError): void {
    for (const id of [...this.pending.keys()]) this.settle(id, { ok: false, error })
  }

  private precheck(): TeamDataError | null {
    if (!this.ready) return 'not_ready'
    if (this.deps.getAccount() === LOCAL_OWNER) return 'not_signed_in'
    return null
  }

  private fail<K extends TeamDataKind>(kind: K, error: TeamDataError): Promise<TeamDataResult<K>> {
    this.deps.log.info(`Cầu dữ liệu team: ${kind} lỗi ${error} (không gửi renderer)`)
    return Promise.resolve({ ok: false, error })
  }

  private settle(id: string, result: TeamDataResult<TeamDataKind>): void {
    const entry = this.pending.get(id)
    if (!entry) return
    this.pending.delete(id)
    clearTimeout(entry.timer)
    const ms = this.now() - entry.startedAt
    this.deps.log.info(
      result.ok
        ? `Cầu dữ liệu team: ${entry.kind} ok ${ms}ms ${rowCount(result.data)} dòng`
        : `Cầu dữ liệu team: ${entry.kind} lỗi ${result.error} ${ms}ms`
    )
    entry.resolve(result)
  }
}

/** Số dòng để ghi log (không ghi nội dung). */
function rowCount(data: unknown): number {
  const d = data as { tasks?: unknown[]; groups?: { tasks: unknown[] }[]; members?: unknown[] }
  if (Array.isArray(d.tasks)) return d.tasks.length
  if (Array.isArray(d.groups)) return d.groups.reduce((n, g) => n + g.tasks.length, 0)
  if (Array.isArray(d.members)) return d.members.length
  return 1
}
