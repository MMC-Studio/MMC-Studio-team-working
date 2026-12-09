import { describe, expect, it } from 'vitest'
import {
  TEAM_DATA_KINDS,
  memberStatsSchema,
  metricRatioSchema,
  teamDataArgsSchemas,
  teamDataOutputSchemas,
  teamDataQuerySchema,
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
      openEstimateHours: 4.5
    }
    const result = teamDataResultSchema('getTeamSummary')
    expect(result.safeParse({ ok: true, data }).success).toBe(true)
    const withEmail = { ...data, members: [{ ...data.members[0], email: 'a@b.c' }] }
    expect(result.safeParse({ ok: true, data: withEmail }).success).toBe(false)
  })
})
