import { describe, expect, it } from 'vitest'
import { addedGrants, NO_GRANTS, normalizeGrants, scheduleGrantsSchema, SCHEDULE_TELEGRAM_CHATS_MAX, type ScheduleGrants } from '../schedules'

const tg = (telegramChats: string[] | null, telegram = true): ScheduleGrants => ({ ...NO_GRANTS, telegram, telegramChats })

describe('normalizeGrants — telegramChats (C1.2)', () => {
  it('lịch cũ thiếu trường → null (mọi chat được phép, như trước)', () => {
    expect(normalizeGrants({ folder: null, gmailAccounts: [], telegram: true }).telegramChats).toBeNull()
  })

  it('telegram: false → null (không giữ danh sách rác)', () => {
    expect(normalizeGrants({ telegram: false, telegramChats: ['1001'] }).telegramChats).toBeNull()
  })

  it('giữ danh sách khi bật Telegram', () => {
    expect(normalizeGrants({ telegram: true, telegramChats: ['1001'] }).telegramChats).toEqual(['1001'])
  })
})

describe('scheduleGrantsSchema — telegramChats', () => {
  const base = { folder: null, gmailAccounts: [], folderWrite: false, drafts: false }

  it('telegram: true + mảng rỗng → từ chối', () => {
    const r = scheduleGrantsSchema.safeParse({ ...base, telegram: true, telegramChats: [] })
    expect(r.success).toBe(false)
    expect(r.error?.issues[0]?.message).toBe('telegram_chats_empty')
  })

  it('trùng id → bỏ trùng; thiếu trường → null', () => {
    expect(scheduleGrantsSchema.parse({ ...base, telegram: true, telegramChats: ['1001', '1001', '-1002'] }).telegramChats).toEqual(['1001', '-1002'])
    expect(scheduleGrantsSchema.parse({ ...base, telegram: true }).telegramChats).toBeNull()
  })

  it('telegram: false → bỏ danh sách; id không phải số → từ chối; quá giới hạn → từ chối', () => {
    expect(scheduleGrantsSchema.parse({ ...base, telegram: false, telegramChats: ['1001'] }).telegramChats).toBeNull()
    expect(scheduleGrantsSchema.safeParse({ ...base, telegram: true, telegramChats: ['@ten'] }).success).toBe(false)
    const many = Array.from({ length: SCHEDULE_TELEGRAM_CHATS_MAX + 1 }, (_, i) => String(i + 1))
    expect(scheduleGrantsSchema.safeParse({ ...base, telegram: true, telegramChats: many }).success).toBe(false)
  })
})

describe('addedGrants — chat Telegram', () => {
  const title = (id: string): string => `chat ${id}`

  it('lịch mới: hỏi TỪNG chat (không còn mục Telegram chung)', () => {
    expect(addedGrants(null, tg(['1001', '1002']), undefined, title)).toEqual([
      { kind: 'telegramChat', chatId: '1001', title: 'chat 1001' },
      { kind: 'telegramChat', chatId: '1002', title: 'chat 1002' }
    ])
  })

  it('thêm chat → chỉ chat mới; bớt chat → rỗng', () => {
    expect(addedGrants(tg(['1001']), tg(['1001', '1002']), undefined, title)).toEqual([{ kind: 'telegramChat', chatId: '1002', title: 'chat 1002' }])
    expect(addedGrants(tg(['1001', '1002']), tg(['1002']))).toEqual([])
  })

  it('null (mọi chat) → danh sách cụ thể là bớt quyền → rỗng', () => {
    expect(addedGrants(tg(null), tg(['1001']))).toEqual([])
  })

  it('trước tắt Telegram (dù còn danh sách cũ) → bật lại: hỏi mọi chat', () => {
    expect(addedGrants(tg(['1001'], false), tg(['1001']))).toEqual([{ kind: 'telegramChat', chatId: '1001', title: '1001' }])
  })
})
