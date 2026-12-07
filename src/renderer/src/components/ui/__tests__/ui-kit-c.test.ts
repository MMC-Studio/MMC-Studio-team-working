import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { initI18n } from '@renderer/i18n'
import { UserAvatar } from '../../UserAvatar'
import { Avatar, AvatarStack } from '../avatar'
import { initials, splitStack } from '../avatar-utils'
import { EmptyState } from '../empty-state'
import { Skeleton, SkeletonCard } from '../skeleton'
import { ToastView } from '../toast'
import { TOAST_MAX, TOAST_MS, toast, useToasts } from '../toast-store'

beforeAll(() => {
  initI18n([])
})

describe('Avatar', () => {
  it('chữ viết tắt lấy từ CUỐI tên (tên gọi người Việt); 1 chữ cho cụm chồng', () => {
    expect(initials('Nguyễn Minh Anh')).toBe('MA')
    expect(initials('  lê   thu  hà ')).toBe('TH')
    expect(initials('Nguyễn Minh Anh', 1)).toBe('A')
    expect(initials('')).toBe('?')
    expect(initials(null)).toBe('?')
  })

  it('chỉ nhận ảnh https; không có ảnh → chữ viết tắt, ẩn với trình đọc màn hình', () => {
    expect(renderToStaticMarkup(h(Avatar, { name: 'Lê Minh Anh', src: 'https://x.test/a.png' }))).toMatch(/<img[^>]*alt=""/)
    const http = renderToStaticMarkup(h(Avatar, { name: 'Lê Minh Anh', src: 'http://x.test/a.png' }))
    expect(http).not.toContain('<img')
    expect(http).toContain('aria-hidden="true"')
    expect(http).toContain('>MA<')
  })

  it('UserAvatar dùng lại Avatar, giữ nguyên cỡ / chữ như cũ', () => {
    const html = renderToStaticMarkup(h(UserAvatar, { user: { display_name: 'Trần Quốc Bảo', avatar_url: null } }))
    expect(html).toContain('size-7')
    expect(html).toContain('>QB<')
    expect(renderToStaticMarkup(h(UserAvatar, { user: null }))).toContain('>?<')
  })
})

describe('AvatarStack', () => {
  it('quá max → max-1 người + ô "+M" (ô cũng chiếm một chỗ)', () => {
    expect(splitStack([1, 2, 3], 4)).toEqual({ shown: [1, 2, 3], rest: [] })
    expect(splitStack([1, 2, 3, 4], 4)).toEqual({ shown: [1, 2, 3, 4], rest: [] })
    expect(splitStack([1, 2, 3, 4, 5, 6], 4)).toEqual({ shown: [1, 2, 3], rest: [4, 5, 6] })
    expect(splitStack([1, 2, 3], 1)).toEqual({ shown: [1], rest: [2, 3] })
  })

  it('HTML: tên mọi người trong aria-label, ô "+3"', () => {
    const people = ['Lê Minh Anh', 'Trần Quốc Bảo', 'Phạm Thu Hà', 'Đỗ Gia Huy', 'Vũ Khánh Linh', 'Ngô Đức Nam'].map((name) => ({
      name
    }))
    const html = renderToStaticMarkup(h(AvatarStack, { people, max: 4 }))
    expect(html).toContain('aria-label="Lê Minh Anh, Trần Quốc Bảo, Phạm Thu Hà, Đỗ Gia Huy, Vũ Khánh Linh, Ngô Đức Nam"')
    expect(html).toContain('>+3<')
    expect(html.match(/ring-card/g)).toHaveLength(4)
  })
})

describe('Skeleton, EmptyState', () => {
  it('Skeleton nhấp nháy bằng animate-pulse (vẫn chạy khi Giảm chuyển động), ẩn với trình đọc màn hình', () => {
    const html = renderToStaticMarkup(h(Skeleton))
    expect(html).toContain('animate-pulse')
    expect(html).toContain('aria-hidden="true"')
  })

  it('SkeletonCard báo "Đang tải…" cho trình đọc màn hình', () => {
    const html = renderToStaticMarkup(h(SkeletonCard))
    expect(html).toContain('role="status"')
    expect(html).toContain('Đang tải…')
  })

  it('EmptyState: icon + câu + nút hành động', () => {
    const html = renderToStaticMarkup(
      h(EmptyState, { icon: h('svg'), title: 'Chưa có task nào', action: h('button', null, 'Thêm task') })
    )
    expect(html).toContain('Chưa có task nào')
    expect(html).toContain('<button>Thêm task</button>')
  })
})

describe('Toast', () => {
  afterEach(() => {
    for (const item of useToasts.getState().items) useToasts.getState().dismiss(item.id)
    vi.useRealTimers()
  })

  it('tự tắt sau ~4 giây; lỗi giữ 8 giây', () => {
    vi.useFakeTimers()
    toast('Đã lưu', 'success')
    toast('Không lưu được', 'error')
    expect(useToasts.getState().items).toHaveLength(2)
    vi.advanceTimersByTime(TOAST_MS.success)
    expect(useToasts.getState().items.map((t) => t.tone)).toEqual(['error'])
    vi.advanceTimersByTime(TOAST_MS.error - TOAST_MS.success)
    expect(useToasts.getState().items).toHaveLength(0)
  })

  it(`tối đa ${TOAST_MAX} thông báo, cái cũ nhất bị đẩy ra; đóng tay được`, () => {
    for (const m of ['1', '2', '3', '4']) toast(m)
    expect(useToasts.getState().items.map((t) => t.message)).toEqual(['2', '3', '4'])
    useToasts.getState().dismiss(useToasts.getState().items[0].id)
    expect(useToasts.getState().items.map((t) => t.message)).toEqual(['3', '4'])
  })

  it('lỗi → role alert (đọc ngay); còn lại role status; nút đóng có tên', () => {
    const err = renderToStaticMarkup(h(ToastView, { tone: 'error', onClose: () => {}, children: 'x' }))
    expect(err).toContain('role="alert"')
    expect(err).toContain('aria-label="Đóng"')
    expect(renderToStaticMarkup(h(ToastView, { onClose: () => {}, children: 'x' }))).toContain('role="status"')
  })
})
