import { describe, expect, it } from 'vitest'
import { parseFolderDrafts, toNewChatFolder } from '../folderDraft'

describe('nháp thư mục của ô nhập dự án', () => {
  it('đọc lại đúng hai kiểu, bỏ dữ liệu hỏng', () => {
    const raw = JSON.stringify({
      p1: { source: 'pick', pickId: 'id-1', path: 'C:\\game', write: true },
      p2: { source: 'used', path: 'D:\\web', write: false },
      p3: { source: 'pick', path: 'C:\\no-id' },
      p4: { source: 'used', path: '' },
      p5: { source: 'other', path: 'C:\\x' },
      p6: null
    })
    expect(parseFolderDrafts(raw)).toEqual({
      p1: { source: 'pick', pickId: 'id-1', path: 'C:\\game', write: true },
      p2: { source: 'used', path: 'D:\\web', write: false }
    })
    expect(parseFolderDrafts('{không phải json')).toEqual({})
    expect(parseFolderDrafts(null)).toEqual({})
  })

  it('write chỉ đúng khi là true thật', () => {
    expect(parseFolderDrafts(JSON.stringify({ p: { source: 'used', path: 'C:\\a', write: 'yes' } })).p.write).toBe(false)
  })

  it('→ tham số folder gửi main: pickId hoặc usedFolder, không bao giờ cả hai', () => {
    expect(toNewChatFolder({ source: 'pick', pickId: 'id-1', path: 'C:\\game', write: true })).toEqual({ pickId: 'id-1', write: true })
    expect(toNewChatFolder({ source: 'used', path: 'D:\\web', write: false })).toEqual({ usedFolder: 'D:\\web', write: false })
    expect(toNewChatFolder(undefined)).toBeUndefined()
  })
})
