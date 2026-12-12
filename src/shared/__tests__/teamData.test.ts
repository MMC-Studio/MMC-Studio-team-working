import { describe, expect, it } from 'vitest'
import {
  TEAM_DATA_ERRORS,
  TEAM_DATA_KINDS,
  TEAM_DATA_MAX_PENDING,
  memberStatsSchema,
  metricRatioSchema,
  teamDataArgsSchemas,
  teamDataOutputSchemas,
  teamDataQuerySchema,
  teamDataResponseSchema,
  teamDataResultSchema,
  type MemberStats
} from '../teamData'
import { computeMemberStats } from '../teamMetrics'

const UUID = '11111111-1111-4111-8111-111111111111'

describe('teamDataQuerySchema (đầu vào)', () => {
  it('có đúng 4 kind, mỗi kind có schema vào và ra', () => {
    expect([...TEAM_DATA_KINDS].sort()).toEqual(['getMemberStats', 'getOverdue', 'getTeamSummary', 'listTasks'])
    expect(Object.keys(teamDataArgsSchemas).sort()).toEqual([...TEAM_DATA_KINDS].sort())
    expect(Object.keys(teamDataOutputSchemas).sort()).toEqual([...TEAM_DATA_KINDS].sort())
  })

  it('kind lạ bị từ chối (không có kiểu "truyền tên bảng")', () => {
    expect(teamDataQuerySchema.safeParse({ kind: 'select', args: { table: 'profiles' } }).success).toBe(false)
    expect(teamDataQuerySchema.safeParse({ args: {} }).success).toBe(false)
  })

  it('listTasks: limit mặc định 50, tối đa 100, phải là số nguyên ≥ 1', () => {
    expect(teamDataQuerySchema.parse({ kind: 'listTasks' })).toEqual({ kind: 'listTasks', args: { limit: 50 } })
    expect(teamDataQuerySchema.parse({ kind: 'listTasks', args: {} })).toEqual({ kind: 'listTasks', args: { limit: 50 } })
    expect(teamDataQuerySchema.safeParse({ kind: 'listTasks', args: { limit: 100 } }).success).toBe(true)
    for (const limit of [0, 101, 1.5, '10']) {
      expect(teamDataQuerySchema.safeParse({ kind: 'listTasks', args: { limit } }).success).toBe(false)
    }
  })

  it('listTasks: status phải hợp lệ, dueBefore là ngày YYYY-MM-DD, id là uuid', () => {
    const ok = { projectId: UUID, assigneeId: UUID, status: 'review', dueBefore: '2026-12-31' }
    expect(teamDataQuerySchema.safeParse({ kind: 'listTasks', args: ok }).success).toBe(true)
    for (const bad of [{ status: 'archived' }, { dueBefore: '31/12/2026' }, { projectId: 'abc' }]) {
      expect(teamDataQuerySchema.safeParse({ kind: 'listTasks', args: bad }).success).toBe(false)
    }
  })

  it('tham số thừa bị từ chối', () => {
    expect(teamDataQuerySchema.safeParse({ kind: 'listTasks', args: { columns: '*' } }).success).toBe(false)
    expect(teamDataQuerySchema.safeParse({ kind: 'getTeamSummary', args: { teamId: UUID } }).success).toBe(false)
    expect(teamDataQuerySchema.safeParse({ kind: 'getOverdue', args: {}, uid: UUID }).success).toBe(false)
  })

  it('getMemberStats: memberId bắt buộc, range mặc định week', () => {
    expect(teamDataQuerySchema.safeParse({ kind: 'getMemberStats', args: {} }).success).toBe(false)
    expect(teamDataQuerySchema.parse({ kind: 'getMemberStats', args: { memberId: UUID } })).toEqual({
      kind: 'getMemberStats',
      args: { memberId: UUID, range: 'week' }
    })
    expect(teamDataQuerySchema.safeParse({ kind: 'getMemberStats', args: { memberId: UUID, range: 'month' } }).success).toBe(
      false
    )
  })
})

describe('schema đầu ra', () => {
  it('metricRatio: rate null ↔ mẫu số 0; tử số không vượt mẫu số', () => {
    expect(metricRatioSchema.safeParse({ rate: null, numerator: 0, denominator: 0 }).success).toBe(true)
    expect(metricRatioSchema.safeParse({ rate: 0.5, numerator: 1, denominator: 2 }).success).toBe(true)
    expect(metricRatioSchema.safeParse({ rate: 0, numerator: 0, denominator: 0 }).success).toBe(false)
    expect(metricRatioSchema.safeParse({ rate: null, numerator: 0, denominator: 3 }).success).toBe(false)
    expect(metricRatioSchema.safeParse({ rate: 1, numerator: 3, denominator: 2 }).success).toBe(false)
  })

  it('kết quả của computeMemberStats luôn khớp memberStatsSchema (kiểu lấy từ z.infer)', () => {
    const stats: MemberStats = computeMemberStats([], [], UUID, 'day', new Date())
    expect(memberStatsSchema.safeParse(stats).success).toBe(true)
  })

  it('teamDataResultSchema: ok + data đúng kind, hoặc lỗi trong danh sách mã', () => {
    const schema = teamDataResultSchema('listTasks')
    expect(schema.safeParse({ ok: true, data: { tasks: [], truncated: false } }).success).toBe(true)
    expect(schema.safeParse({ ok: false, error: 'timeout' }).success).toBe(true)
    expect(schema.safeParse({ ok: false, error: 'boom' }).success).toBe(false)
    // data của kind khác → sai
    expect(schema.safeParse({ ok: true, data: { groups: [] } }).success).toBe(false)
  })

  it('task trả về không có trường thừa (vd description, email)', () => {
    const task = {
      id: UUID,
      title: 'Viết test',
      status: 'todo',
      priority: 'medium',
      assigneeId: null,
      dueDate: '2026-12-10',
      estimateHours: 2,
      projectName: 'MMC'
    }
    const result = teamDataResultSchema('listTasks')
    expect(result.safeParse({ ok: true, data: { tasks: [task], truncated: false } }).success).toBe(true)
    expect(
      result.safeParse({ ok: true, data: { tasks: [{ ...task, description: 'x' }], truncated: false } }).success
    ).toBe(false)
    const tooMany = Array.from({ length: 101 }, () => task)
    expect(result.safeParse({ ok: true, data: { tasks: tooMany, truncated: true } }).success).toBe(false)
  })

  it('getOverdue: tổng task mọi nhóm ≤ 100, bắt buộc có truncated', () => {
    const task = {
      id: UUID,
      title: 'Trễ',
      status: 'in_progress',
      priority: 'high',
      assigneeId: UUID,
      dueDate: '2026-12-01',
      estimateHours: null,
      projectName: 'MMC'
    }
    const tasks = (n: number): (typeof task)[] => Array.from({ length: n }, () => task)
    const result = teamDataResultSchema('getOverdue')
    // Rỗng
    expect(result.safeParse({ ok: true, data: { groups: [], truncated: false } }).success).toBe(true)
    // Đúng 100, chia 2 nhóm (kể cả nhóm chưa giao)
    const hundred = { groups: [{ assigneeId: UUID, tasks: tasks(60) }, { assigneeId: null, tasks: tasks(40) }], truncated: true }
    expect(result.safeParse({ ok: true, data: hundred }).success).toBe(true)
    // 101: từng nhóm đều < 100 nhưng tổng vượt → sai
    const over = { groups: [{ assigneeId: UUID, tasks: tasks(60) }, { assigneeId: null, tasks: tasks(41) }], truncated: true }
    expect(result.safeParse({ ok: true, data: over }).success).toBe(false)
    // Thiếu truncated → sai
    expect(result.safeParse({ ok: true, data: { groups: [] } }).success).toBe(false)
  })

  it('getTeamSummary: thành viên chỉ có id, name, role (không email)', () => {
    const data = {
      teamName: 'MMC',
      members: [{ id: UUID, name: 'A', role: 'owner' }],
      totalTasks: 3,
      doneTasks: 1,
      overdueTasks: 1,
      openEstimateHours: 4.5,
      truncated: false
    }
    const result = teamDataResultSchema('getTeamSummary')
    expect(result.safeParse({ ok: true, data }).success).toBe(true)
    const withEmail = { ...data, members: [{ ...data.members[0], email: 'a@b.c' }] }
    expect(result.safeParse({ ok: true, data: withEmail }).success).toBe(false)
    // Thiếu truncated → sai
    const { truncated: _t, ...noFlag } = data
    expect(result.safeParse({ ok: true, data: noFlag }).success).toBe(false)
  })

  it('getTeamSummary: tối đa 100 thành viên trả về (đủ hơn thì responder cắt + bật truncated)', () => {
    const member = { id: UUID, name: 'A', role: 'member' }
    const data = (n: number) => ({
      teamName: 'MMC',
      members: Array.from({ length: n }, () => member),
      totalTasks: 0,
      doneTasks: 0,
      overdueTasks: 0,
      openEstimateHours: 0,
      truncated: true
    })
    const result = teamDataResultSchema('getTeamSummary')
    expect(result.safeParse({ ok: true, data: data(100) }).success).toBe(true)
    expect(result.safeParse({ ok: true, data: data(101) }).success).toBe(false)
  })

  it('có team_changed (đổi team giữa chừng), tách khỏi account_changed', () => {
    expect(TEAM_DATA_ERRORS).toContain('team_changed')
    expect(teamDataResultSchema('listTasks').safeParse({ ok: false, error: 'team_changed' }).success).toBe(true)
  })

  it('getMemberStats: 4 chỉ số + truncated (B0.1c), không trường thừa', () => {
    const stats = computeMemberStats([], [], UUID, 'week', new Date())
    const result = teamDataResultSchema('getMemberStats')
    expect(result.safeParse({ ok: true, data: { ...stats, truncated: true } }).success).toBe(true)
    expect(result.safeParse({ ok: true, data: stats }).success).toBe(false)
    expect(result.safeParse({ ok: true, data: { ...stats, truncated: false, extra: 1 } }).success).toBe(false)
  })
})

describe('mã lỗi và gói trả về của cầu (B0.1b)', () => {
  it('có not_ready (đang khởi động) và busy (quá nhiều yêu cầu chờ), tách khỏi not_signed_in', () => {
    for (const code of ['not_ready', 'not_signed_in', 'busy', 'account_changed', 'timeout']) {
      expect(TEAM_DATA_ERRORS).toContain(code)
    }
    expect(new Set(TEAM_DATA_ERRORS).size).toBe(TEAM_DATA_ERRORS.length)
    expect(TEAM_DATA_MAX_PENDING).toBe(4)
    const schema = teamDataResultSchema('getTeamSummary')
    expect(schema.safeParse({ ok: false, error: 'not_ready' }).success).toBe(true)
    expect(schema.safeParse({ ok: false, error: 'busy' }).success).toBe(true)
  })

  it('teamDataResponseSchema: id uuid, uid bắt buộc, không trường thừa', () => {
    const ok = { id: UUID, uid: UUID, result: { ok: false, error: 'timeout' } }
    expect(teamDataResponseSchema.safeParse(ok).success).toBe(true)
    expect(teamDataResponseSchema.safeParse({ ...ok, id: 'abc' }).success).toBe(false)
    expect(teamDataResponseSchema.safeParse({ id: UUID, result: null }).success).toBe(false)
    expect(teamDataResponseSchema.safeParse({ ...ok, uid: '' }).success).toBe(false)
    expect(teamDataResponseSchema.safeParse({ ...ok, token: 'x' }).success).toBe(false)
  })
})
