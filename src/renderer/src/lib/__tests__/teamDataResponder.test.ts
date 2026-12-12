import { describe, expect, it } from 'vitest'
import {
  TEAM_DATA_LIMIT_MAX,
  TEAM_DATA_SCAN_TASKS_MAX,
  teamDataResultSchema,
  type TeamDataKind,
  type TeamDataRequestMessage
} from '@shared/teamData'
import { answerTeamDataRequest, type ResponderDeps } from '../teamDataResponder'
import type { Supabase } from '../supabase'

const UID = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'
const TEAM = '33333333-3333-4333-8333-333333333333'
const PROJECT = '44444444-4444-4444-8444-444444444444'
const REQ_ID = '55555555-5555-4555-8555-555555555555'
/**
 * 2026-12-11 01:30 GIỜ MÁY — "hôm nay" = 2026-12-11 ở mọi múi giờ. Chạy test cả TZ=Asia/Ho_Chi_Minh và TZ=UTC
 * (như B0.1a): nếu code dùng `toISOString()` (giờ UTC) thay vì giờ máy, TZ=Asia/Ho_Chi_Minh sẽ ra 2026-12-10 → đỏ.
 */
const NOW = new Date(2026, 11, 11, 1, 30)

type Call = { method: string; args: unknown[] }
type Query = { table: string; calls: Call[] }
type Result = { data?: unknown; error?: unknown; count?: number | null }
const MUTATIONS = ['insert', 'update', 'delete', 'upsert', 'rpc']

/** Client giả: ghi lại mọi lời gọi của từng câu truy vấn; `answer` quyết định kết quả. */
function fakeClient(answer: (q: Query) => Result) {
  const queries: Query[] = []
  const builder = (q: Query): unknown =>
    new Proxy(
      {},
      {
        get(_t, method: string) {
          if (method === 'then') {
            const r = answer(q)
            const res = { data: r.data ?? null, error: r.error ?? null, count: r.count ?? null }
            return (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => Promise.resolve(res).then(ok, bad)
          }
          return (...args: unknown[]) => {
            q.calls.push({ method, args })
            return builder(q)
          }
        }
      }
    )
  const client = {
    from(table: string) {
      const q: Query = { table, calls: [] }
      queries.push(q)
      return builder(q)
    },
    rpc() {
      throw new Error('rpc bị cấm')
    }
  }
  return { client: client as unknown as Supabase, queries }
}

const has = (q: Query, method: string, ...args: unknown[]): boolean =>
  q.calls.some((c) => c.method === method && args.every((a, i) => JSON.stringify(c.args[i]) === JSON.stringify(a)))
const isHead = (q: Query): boolean => q.calls.some((c) => c.method === 'select' && (c.args[1] as { head?: boolean })?.head)

function deps(client: Supabase | null, over: Partial<ResponderDeps> = {}): ResponderDeps {
  return { getClient: () => client, getUid: () => UID, getTeamId: () => TEAM, now: () => NOW, ...over }
}

function message(kind: TeamDataKind, args: unknown = {}): TeamDataRequestMessage {
  return { id: REQ_ID, uid: UID, kind, args } as TeamDataRequestMessage
}

function task(i: number, over: Record<string, unknown> = {}) {
  return {
    id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
    title: `Task ${i}`,
    status: 'todo',
    priority: 'medium',
    assignee_id: UID,
    due_date: '2026-12-01',
    estimate_hours: 2,
    project_id: PROJECT,
    ...over
  }
}

/** Kiểm chung cho MỌI câu truy vấn: chỉ select, không '*', limit ≤ trần. */
function expectSafe(queries: Query[]): void {
  for (const q of queries) {
    for (const c of q.calls) {
      expect(MUTATIONS).not.toContain(c.method)
      if (c.method === 'select') {
        expect(String(c.args[0])).not.toContain('*')
        expect(String(c.args[0])).not.toMatch(/email|description/)
      }
      if (c.method === 'limit') expect(c.args[0]).toBeLessThanOrEqual(10_001)
    }
    expect(q.calls.some((c) => c.method === 'select')).toBe(true)
  }
}

describe('answerTeamDataRequest — chặn trước khi truy vấn', () => {
  it('chưa cấu hình Supabase / chưa đăng nhập → not_signed_in, không truy vấn', async () => {
    const { client, queries } = fakeClient(() => ({}))
    expect((await answerTeamDataRequest(message('getTeamSummary'), deps(null))).result).toEqual({
      ok: false,
      error: 'not_signed_in'
    })
    expect((await answerTeamDataRequest(message('getTeamSummary'), deps(client, { getUid: () => null }))).result).toEqual({
      ok: false,
      error: 'not_signed_in'
    })
    expect(queries).toHaveLength(0)
  })

  it('uid của yêu cầu khác phiên hiện tại → account_changed; gói trả về giữ id + uid của yêu cầu', async () => {
    const { client, queries } = fakeClient(() => ({}))
    const res = await answerTeamDataRequest(message('getTeamSummary'), deps(client, { getUid: () => OTHER }))
    expect(res).toEqual({ id: REQ_ID, uid: UID, result: { ok: false, error: 'account_changed' } })
    expect(queries).toHaveLength(0)
  })

  it('không có team đang chọn → no_team', async () => {
    const { client } = fakeClient(() => ({}))
    const res = await answerTeamDataRequest(message('listTasks'), deps(client, { getTeamId: () => null }))
    expect(res.result).toEqual({ ok: false, error: 'no_team' })
  })

  it('kind lạ hoặc tham số thừa → invalid_response, không truy vấn (không có kiểu "truyền tên bảng")', async () => {
    const { client, queries } = fakeClient(() => ({}))
    const bad = { id: REQ_ID, uid: UID, kind: 'readTable', args: { table: 'profiles' } } as unknown as TeamDataRequestMessage
    expect((await answerTeamDataRequest(bad, deps(client))).result).toEqual({ ok: false, error: 'invalid_response' })
    expect((await answerTeamDataRequest(message('getTeamSummary', { table: 'x' }), deps(client))).result).toEqual({
      ok: false,
      error: 'invalid_response'
    })
    expect(queries).toHaveLength(0)
  })

  it('đổi tài khoản trong lúc truy vấn → account_changed, bỏ dữ liệu', async () => {
    let uid = UID
    const { client } = fakeClient(() => {
      uid = OTHER
      return { data: [] }
    })
    const res = await answerTeamDataRequest(message('listTasks'), deps(client, { getUid: () => uid }))
    expect(res.result).toEqual({ ok: false, error: 'account_changed' })
  })

  it('đổi team đang chọn trong lúc truy vấn → team_changed, không trả dữ liệu của team cũ', async () => {
    let teamId = TEAM
    const { client, queries } = fakeClient(() => {
      teamId = OTHER
      return { data: [task(1)] }
    })
    const res = await answerTeamDataRequest(message('listTasks'), deps(client, { getTeamId: () => teamId }))
    expect(res).toEqual({ id: REQ_ID, uid: UID, result: { ok: false, error: 'team_changed' } })
    // Truy vấn vẫn chạy theo team lúc nhận yêu cầu (không lẫn team mới).
    expect(queries.filter((q) => q.table === 'tasks').every((q) => has(q, 'eq', 'team_id', TEAM))).toBe(true)
    expect(teamDataResultSchema('listTasks').safeParse(res.result).success).toBe(true)
  })

  it('team không đổi → trả dữ liệu bình thường', async () => {
    const { client } = fakeClient(() => ({ data: [task(1)] }))
    const res = await answerTeamDataRequest(message('listTasks'), deps(client))
    expect(res.result).toMatchObject({ ok: true })
  })
})

describe('answerTeamDataRequest — lỗi Supabase', () => {
  it('lỗi mạng → network_error', async () => {
    const { client } = fakeClient(() => ({ error: { message: 'TypeError: Failed to fetch' } }))
    expect((await answerTeamDataRequest(message('listTasks'), deps(client))).result).toEqual({
      ok: false,
      error: 'network_error'
    })
  })

  it('RLS chặn → not_allowed; lỗi lạ → invalid_response (không lộ nội dung lỗi)', async () => {
    const rls = fakeClient(() => ({ error: { message: 'new row violates row-level security policy' } }))
    expect((await answerTeamDataRequest(message('getOverdue'), deps(rls.client))).result).toEqual({
      ok: false,
      error: 'not_allowed'
    })
    const odd = fakeClient(() => ({ error: { message: 'column tasks.secret does not exist' } }))
    expect((await answerTeamDataRequest(message('getOverdue'), deps(odd.client))).result).toEqual({
      ok: false,
      error: 'invalid_response'
    })
  })

  it('team bị RLS ẩn (không có dòng) → not_allowed', async () => {
    const { client } = fakeClient((q) => (q.table === 'teams' ? { data: null } : { data: [], count: 0 }))
    expect((await answerTeamDataRequest(message('getTeamSummary'), deps(client))).result).toEqual({
      ok: false,
      error: 'not_allowed'
    })
  })
})

describe('answerTeamDataRequest — 4 câu truy vấn cố định', () => {
  it.each([
    [new Date(2026, 11, 11, 0, 0, 0), '2026-12-11'],
    [new Date(2026, 11, 11, 23, 59, 59), '2026-12-11'],
    [new Date(2026, 11, 12, 0, 0, 0), '2026-12-12']
  ])('"hôm nay" theo giờ máy: %s → quá hạn khi hạn trước %s', async (now, today) => {
    const { client, queries } = fakeClient(() => ({ data: [] }))
    await answerTeamDataRequest(message('getOverdue'), deps(client, { now: () => now }))
    expect(has(queries[0], 'lt', 'due_date', today)).toBe(true)
  })

  it('getTeamSummary: đếm bằng count head:true, thành viên không có email, kết quả khớp schema', async () => {
    const { client, queries } = fakeClient((q) => {
      if (q.table === 'teams') return { data: { name: 'MMC' } }
      if (q.table === 'team_members') return { data: [{ user_id: UID, role: 'owner' }] }
      if (q.table === 'profiles') return { data: [{ id: UID, display_name: 'Kha' }] }
      if (isHead(q)) return { count: has(q, 'eq', 'status', 'done') ? 3 : has(q, 'lt') ? 2 : 10 }
      return { data: [{ estimate_hours: 1.5 }, { estimate_hours: '2.25' }] }
    })
    const res = await answerTeamDataRequest(message('getTeamSummary'), deps(client))
    expect(res.result).toEqual({
      ok: true,
      data: {
        teamName: 'MMC',
        members: [{ id: UID, name: 'Kha', role: 'owner' }],
        totalTasks: 10,
        doneTasks: 3,
        overdueTasks: 2,
        openEstimateHours: 3.75,
        truncated: false
      }
    })
    expect(teamDataResultSchema('getTeamSummary').safeParse(res.result).success).toBe(true)
    // 3 phép đếm không đọc dòng; quá hạn = chưa done, hạn trước hôm nay (giờ máy).
    const counts = queries.filter(isHead)
    expect(counts).toHaveLength(3)
    expect(counts.some((q) => has(q, 'neq', 'status', 'done') && has(q, 'lt', 'due_date', '2026-12-11'))).toBe(true)
    expect(queries.every((q) => q.table !== 'tasks' || has(q, 'eq', 'team_id', TEAM))).toBe(true)
    expectSafe(queries)
  })

  it('getTeamSummary: giờ còn mở chạm trần đọc → truncated', async () => {
    const many = Array.from({ length: TEAM_DATA_SCAN_TASKS_MAX + 1 }, () => ({ estimate_hours: 1 }))
    const { client, queries } = fakeClient((q) => {
      if (q.table === 'teams') return { data: { name: 'MMC' } }
      if (q.table === 'team_members') return { data: [] }
      if (isHead(q)) return { count: 0 }
      return { data: many }
    })
    const res = await answerTeamDataRequest(message('getTeamSummary'), deps(client))
    expect(res.result).toMatchObject({ ok: true, data: { openEstimateHours: TEAM_DATA_SCAN_TASKS_MAX, truncated: true } })
    expect(queries.some((q) => has(q, 'limit', TEAM_DATA_SCAN_TASKS_MAX + 1))).toBe(true)
  })

  it('getTeamSummary: hơn 100 thành viên → trả 100, truncated (đọc 101 dòng để biết)', async () => {
    const people = Array.from({ length: TEAM_DATA_LIMIT_MAX + 1 }, (_, i) => ({
      user_id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
      role: 'member'
    }))
    const { client, queries } = fakeClient((q) => {
      if (q.table === 'teams') return { data: { name: 'MMC' } }
      if (q.table === 'team_members') return { data: people }
      if (q.table === 'profiles') return { data: [] }
      if (isHead(q)) return { count: 0 }
      return { data: [] }
    })
    const res = await answerTeamDataRequest(message('getTeamSummary'), deps(client))
    expect(res.result).toMatchObject({ ok: true, data: { truncated: true } })
    const data = (res.result as { data: { members: unknown[] } }).data
    expect(data.members).toHaveLength(TEAM_DATA_LIMIT_MAX)
    const members = queries.find((q) => q.table === 'team_members')!
    expect(has(members, 'limit', TEAM_DATA_LIMIT_MAX + 1)).toBe(true)
    // Chỉ hỏi tên của 100 người được trả về.
    const profiles = queries.find((q) => q.table === 'profiles')!
    expect((profiles.calls.find((c) => c.method === 'in')!.args[1] as unknown[]).length).toBe(TEAM_DATA_LIMIT_MAX)
    expect(teamDataResultSchema('getTeamSummary').safeParse(res.result).success).toBe(true)
  })

  it('getTeamSummary: đúng 100 thành viên → không truncated', async () => {
    const people = Array.from({ length: TEAM_DATA_LIMIT_MAX }, (_, i) => ({
      user_id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
      role: 'member'
    }))
    const { client } = fakeClient((q) => {
      if (q.table === 'teams') return { data: { name: 'MMC' } }
      if (q.table === 'team_members') return { data: people }
      if (q.table === 'profiles') return { data: [] }
      if (isHead(q)) return { count: 0 }
      return { data: [] }
    })
    const res = await answerTeamDataRequest(message('getTeamSummary'), deps(client))
    expect(res.result).toMatchObject({ ok: true, data: { truncated: false } })
  })

  it('listTasks: đúng cột, lọc theo tham số, lấy limit+1 để biết truncated, tên dự án', async () => {
    const rows = [task(1), task(2), task(3)]
    const { client, queries } = fakeClient((q) => (q.table === 'projects' ? { data: [{ id: PROJECT, name: 'App' }] } : { data: rows }))
    const res = await answerTeamDataRequest(
      message('listTasks', { assigneeId: UID, status: 'todo', dueBefore: '2026-12-20', limit: 2 }),
      deps(client)
    )
    expect(res.result).toMatchObject({ ok: true, data: { truncated: true } })
    const data = (res.result as { data: { tasks: unknown[] } }).data
    expect(data.tasks).toHaveLength(2)
    expect(data.tasks[0]).toEqual({
      id: rows[0].id,
      title: 'Task 1',
      status: 'todo',
      priority: 'medium',
      assigneeId: UID,
      dueDate: '2026-12-01',
      estimateHours: 2,
      projectName: 'App'
    })
    expect(teamDataResultSchema('listTasks').safeParse(res.result).success).toBe(true)
    const q = queries.find((x) => x.table === 'tasks')!
    expect(has(q, 'select', 'id, title, status, priority, assignee_id, due_date, estimate_hours, project_id')).toBe(true)
    expect(has(q, 'eq', 'team_id', TEAM)).toBe(true)
    expect(has(q, 'eq', 'assignee_id', UID)).toBe(true)
    expect(has(q, 'eq', 'status', 'todo')).toBe(true)
    expect(has(q, 'lt', 'due_date', '2026-12-20')).toBe(true)
    expect(has(q, 'limit', 3)).toBe(true)
    expectSafe(queries)
  })

  it('listTasks: mặc định limit 50 → đọc tối đa 51, không bao giờ trả quá 100', async () => {
    const { client, queries } = fakeClient(() => ({ data: [] }))
    await answerTeamDataRequest(message('listTasks'), deps(client))
    expect(has(queries[0], 'limit', 51)).toBe(true)
    // limit > 100 bị chặn ngay ở schema
    const over = await answerTeamDataRequest(message('listTasks', { limit: 101 }), deps(client))
    expect(over.result).toEqual({ ok: false, error: 'invalid_response' })
  })

  it('getOverdue: chưa done, hạn trước hôm nay (giờ máy), nhóm theo người, hạn cũ nhất trước, ≤ 100', async () => {
    const rows = [
      task(1, { due_date: '2026-11-01', assignee_id: OTHER }),
      task(2, { due_date: '2026-11-05', assignee_id: UID }),
      task(3, { due_date: '2026-11-07', assignee_id: OTHER }),
      task(4, { due_date: '2026-11-09', assignee_id: null })
    ]
    const { client, queries } = fakeClient((q) => (q.table === 'projects' ? { data: [] } : { data: rows }))
    const res = await answerTeamDataRequest(message('getOverdue'), deps(client))
    expect(teamDataResultSchema('getOverdue').safeParse(res.result).success).toBe(true)
    const data = (res.result as { data: { groups: { assigneeId: string | null; tasks: { id: string }[] }[]; truncated: boolean } })
      .data
    expect(data.groups.map((g) => g.assigneeId)).toEqual([OTHER, UID, null])
    expect(data.groups[0].tasks.map((t) => t.id)).toEqual([rows[0].id, rows[2].id])
    expect(data.truncated).toBe(false)
    const q = queries.find((x) => x.table === 'tasks')!
    expect(has(q, 'neq', 'status', 'done')).toBe(true)
    expect(has(q, 'lt', 'due_date', '2026-12-11')).toBe(true)
    expect(has(q, 'order', 'due_date', { ascending: true })).toBe(true)
    expect(has(q, 'limit', TEAM_DATA_LIMIT_MAX + 1)).toBe(true)
    expectSafe(queries)
  })

  it('getOverdue: hơn 100 task → trả 100, truncated', async () => {
    const rows = Array.from({ length: TEAM_DATA_LIMIT_MAX + 1 }, (_, i) => task(i))
    const { client } = fakeClient((q) => (q.table === 'projects' ? { data: [] } : { data: rows }))
    const res = await answerTeamDataRequest(message('getOverdue'), deps(client))
    const data = (res.result as { data: { groups: { tasks: unknown[] }[]; truncated: boolean } }).data
    expect(data.groups.reduce((n, g) => n + g.tasks.length, 0)).toBe(TEAM_DATA_LIMIT_MAX)
    expect(data.truncated).toBe(true)
  })

  it('getMemberStats: đọc toàn bộ lịch sử sự kiện của task đã xong (không lọc theo khoảng)', async () => {
    const doneTask = {
      id: task(1).id,
      assignee_id: UID,
      status: 'done',
      due_date: '2026-12-09',
      estimate_hours: null,
      completed_at: '2026-12-09T03:00:00Z'
    }
    const openTask = { ...doneTask, id: task(2).id, status: 'todo', estimate_hours: '3', completed_at: null }
    const events = [
      { id: 1, task_id: doneTask.id, from_status: 'todo', to_status: 'review', at: '2026-11-01T00:00:00Z' },
      { id: 2, task_id: doneTask.id, from_status: 'review', to_status: 'done', at: '2026-12-09T03:00:00Z' }
    ]
    const { client, queries } = fakeClient((q) => (q.table === 'task_status_events' ? { data: events } : { data: [doneTask, openTask] }))
    const res = await answerTeamDataRequest(message('getMemberStats', { memberId: UID, range: 'week' }), deps(client))
    expect(teamDataResultSchema('getMemberStats').safeParse(res.result).success).toBe(true)
    expect(res.result).toMatchObject({
      ok: true,
      data: {
        memberId: UID,
        completedCount: 1,
        firstPassReview: { rate: 1, numerator: 1, denominator: 1 },
        openHours: { hours: 3, unestimatedCount: 0 },
        truncated: false
      }
    })
    const ev = queries.find((q) => q.table === 'task_status_events')!
    expect(has(ev, 'in', 'task_id', [doneTask.id])).toBe(true)
    expect(ev.calls.some((c) => ['gte', 'lt', 'lte', 'gt'].includes(c.method))).toBe(false)
    const tq = queries.find((q) => q.table === 'tasks')!
    expect(has(tq, 'eq', 'assignee_id', UID)).toBe(true)
    expect(has(tq, 'eq', 'team_id', TEAM)).toBe(true)
    expectSafe(queries)
  })

  it('getMemberStats: task vượt trần đọc → truncated', async () => {
    const rows = Array.from({ length: TEAM_DATA_SCAN_TASKS_MAX + 1 }, (_, i) => ({
      id: task(i).id,
      assignee_id: UID,
      status: 'todo',
      due_date: null,
      estimate_hours: 1,
      completed_at: null
    }))
    const { client } = fakeClient(() => ({ data: rows }))
    const res = await answerTeamDataRequest(message('getMemberStats', { memberId: UID }), deps(client))
    expect(res.result).toMatchObject({ ok: true, data: { truncated: true, openHours: { hours: TEAM_DATA_SCAN_TASKS_MAX } } })
  })
})
