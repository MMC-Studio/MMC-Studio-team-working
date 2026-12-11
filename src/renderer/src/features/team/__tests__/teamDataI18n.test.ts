import { describe, expect, it } from 'vitest'
import { TEAM_DATA_ERRORS } from '@shared/teamData'
import en from '../i18n/en.json'
import vi from '../i18n/vi.json'

describe('i18n cầu dữ liệu team (B0.1c)', () => {
  it.each([
    ['vi', vi],
    ['en', en]
  ])('%s: có chữ cho mọi mã lỗi, không thừa mã lạ', (_lang, dict) => {
    const errors = (dict as { teamData: { errors: Record<string, string> } }).teamData.errors
    expect(Object.keys(errors).sort()).toEqual([...TEAM_DATA_ERRORS].sort())
    for (const text of Object.values(errors)) expect(text.trim()).not.toBe('')
  })
})
