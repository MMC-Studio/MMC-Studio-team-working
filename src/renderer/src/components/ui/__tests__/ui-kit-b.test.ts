import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeAll, describe, expect, it } from 'vitest'
import { initI18n } from '@renderer/i18n'
import { Badge } from '../badge'
import { Button } from '../button'
import { Callout } from '../callout'
import { Card } from '../card'
import { IconButton } from '../icon-button'
import { Progress } from '../progress'
import { StatCard } from '../stat-card'
import { COUNT_UP_MS, countUpValue, deltaTone, progressRatio } from '../stats'
import { StatusDot } from '../status-dot'

// Môi trường node (không DOM): kiểm logic thuần + HTML dựng sẵn. Hiệu ứng thật xem ở trang mẫu (test tay).
beforeAll(() => {
  initI18n([])
})

describe('StatCard — số đếm lên', () => {
  it('Giảm chuyển động → hiện ngay số cuối, không đếm', () => {
    expect(countUpValue(128, 0, true)).toBe(128)
  })

  it('không giảm: bắt đầu từ 0, tăng dần, hết thời gian thì đúng số cuối', () => {
    expect(countUpValue(128, 0, false)).toBe(0)
    const mid = countUpValue(128, COUNT_UP_MS / 2, false)
    expect(mid).toBeGreaterThan(0)
    expect(mid).toBeLessThan(128)
    expect(countUpValue(128, COUNT_UP_MS, false)).toBe(128)
    expect(countUpValue(128, COUNT_UP_MS * 3, false)).toBe(128)
  })

  it('đếm dưới 600 ms (yêu cầu C0.1)', () => {
    expect(COUNT_UP_MS).toBeLessThan(600)
  })
})

describe('StatCard — hiển thị', () => {
  it('null → "—" + "Chưa đủ dữ liệu", không có delta', () => {
    const html = renderToStaticMarkup(h(StatCard, { label: 'Tốc độ', value: null, delta: { value: 5 } }))
    expect(html).toContain('—')
    expect(html).toContain('Chưa đủ dữ liệu')
    expect(html).not.toContain('data-tone')
  })

  it('"tốt" do nơi dùng quyết: tăng mà good=down (trễ hạn) → xấu', () => {
    expect(deltaTone({ value: 8.2 })).toBe('good')
    expect(deltaTone({ value: -3 })).toBe('bad')
    expect(deltaTone({ value: 20, good: 'down' })).toBe('bad')
    expect(deltaTone({ value: -20, good: 'down' })).toBe('good')
    expect(deltaTone({ value: 0, good: 'down' })).toBe('flat')
  })

  it('delta có dấu (+ / −) trong chữ, không chỉ dựa vào màu / mũi tên', () => {
    const up = renderToStaticMarkup(h(StatCard, { label: 'X', value: 3, delta: { value: 8.2 } }))
    expect(up).toContain('+8,2%')
    expect(up).toContain('text-success')
    const late = renderToStaticMarkup(h(StatCard, { label: 'X', value: 3, delta: { value: 20, good: 'down' } }))
    expect(late).toContain('text-destructive')
  })
})

describe('Progress', () => {
  it('giữ trong 0–100 %, giá trị lạ → 0', () => {
    expect(progressRatio(50)).toBe(0.5)
    expect(progressRatio(150)).toBe(1)
    expect(progressRatio(-5)).toBe(0)
    expect(progressRatio(Number.NaN)).toBe(0)
    expect(progressRatio(3, 0)).toBe(0)
    expect(progressRatio(3, 4)).toBe(0.75)
  })

  it('progressbar có tên + aria-valuenow; phần đầy co bằng transform, màu theo trạng thái', () => {
    const html = renderToStaticMarkup(h(Progress, { value: 65, label: 'Tiến độ', tone: 'done' }))
    expect(html).toContain('role="progressbar"')
    expect(html).toContain('aria-label="Tiến độ"')
    expect(html).toContain('aria-valuenow="65"')
    expect(html).toContain('transform:scaleX(0.65)')
    expect(html).toContain('bg-status-done')
    expect(renderToStaticMarkup(h(Progress, { value: 1, label: 'x' }))).toContain('bg-primary')
  })
})

describe('Badge, StatusDot, Card', () => {
  it('Badge: nền --surface-2 mặc định, đậm = màu nhấn', () => {
    expect(renderToStaticMarkup(h(Badge, null, 'Free'))).toContain('bg-surface-2')
    expect(renderToStaticMarkup(h(Badge, { variant: 'strong' as const }, 'Pro'))).toContain('bg-primary')
  })

  it('Badge cảnh báo / thành công / lỗi: nền + chữ lấy đúng biến theme', () => {
    for (const tone of ['warning', 'success', 'destructive'] as const) {
      const html = renderToStaticMarkup(h(Badge, { variant: tone }, 'x'))
      expect(html).toContain(`bg-${tone}/15`)
      expect(html).toContain(`text-${tone}`)
    }
  })

  it('Badge accent / muted: đúng lớp token (accent = màu nhấn nhạt, muted = nền surface-2 + chữ mờ)', () => {
    const cls = (variant: 'accent' | 'muted') => renderToStaticMarkup(h(Badge, { variant }, 'x')).match(/class="([^"]*)"/)?.[1].split(' ') ?? []
    expect(cls('accent')).toEqual(expect.arrayContaining(['bg-primary/10', 'text-primary']))
    expect(cls('muted')).toEqual(expect.arrayContaining(['bg-surface-2', 'text-muted-foreground']))
    // Kiểm thử ngược: không lẫn lớp của nhãn mặc định / màu khác (gõ sai tên lớp → test đỏ).
    expect(cls('muted')).not.toContain('text-foreground')
    expect(cls('muted')).not.toContain('bg-muted')
    expect(cls('accent')).not.toContain('bg-primary')
    expect(cls('accent')).not.toContain('bg-surface-2')
  })

  it('Callout: mặc định cảnh báo, icon + nội dung, className ghi đè cỡ chữ', () => {
    const html = renderToStaticMarkup(h(Callout, { icon: h('svg'), className: 'text-sm', children: 'Chưa kiểm' }))
    expect(html).toContain('border-warning/40')
    expect(html).toContain('bg-warning/10')
    expect(html).toContain('text-sm')
    expect(html).not.toContain('text-xs')
    expect(html).toContain('<svg></svg><div class="min-w-0 flex-1">Chưa kiểm</div>')
    expect(renderToStaticMarkup(h(Callout, { tone: 'destructive', children: 'x' }))).toContain('border-destructive/40')
  })

  it('màu của Badge / Callout có trong theme (thiếu biến → Tailwind không sinh lớp, màu thành trong suốt)', () => {
    const css = readFileSync(join(__dirname, '../../../styles.css'), 'utf8')
    for (const tone of ['warning', 'success', 'destructive']) {
      expect(css).toContain(`--color-${tone}: var(--${tone});`)
      expect(css.match(new RegExp(`\\n\\s*--${tone}:`, 'g'))?.length).toBe(2) // sáng + tối
    }
    // accent / muted: --primary (đổi theo màu nhấn), --surface-2 và --muted-foreground (sáng + tối).
    for (const token of ['primary', 'surface-2', 'muted-foreground']) expect(css).toContain(`--color-${token}: var(--${token});`)
  })

  it('StatusDot: chấm màu biến theme của trạng thái + chữ', () => {
    const html = renderToStaticMarkup(h(StatusDot, { status: 'in_progress', children: 'Đang làm' }))
    expect(html).toContain('bg-status-progress')
    expect(html).toContain('Đang làm')
  })

  it('Card có onClick → role button, Tab tới được; không có → thẻ tĩnh', () => {
    const click = renderToStaticMarkup(h(Card, { onClick: () => {} }, 'x'))
    expect(click).toContain('role="button"')
    expect(click).toContain('tabindex="0"')
    expect(click).toContain('motion-ok:hover:-translate-y-0.5')
    const still = renderToStaticMarkup(h(Card, null, 'x'))
    expect(still).not.toContain('role=')
    expect(still).not.toContain('tabindex')
  })
})

describe('Góp ý review #61', () => {
  it('1. Button asChild + disabled → phần tử con bị khoá (aria-disabled, ra khỏi Tab)', () => {
    const html = renderToStaticMarkup(h(Button, { asChild: true, disabled: true }, h('a', { href: '#x' }, 'Mở')))
    expect(html).toContain('aria-disabled="true"')
    expect(html).toContain('data-disabled=""')
    expect(html).toContain('tabindex="-1"')
  })

  it('2. IconButton khoá / đang tải: aria-disabled thay disabled → vẫn nhận chuột nên tooltip hiện', () => {
    for (const props of [{ disabled: true }, { loading: true }]) {
      const html = renderToStaticMarkup(h(IconButton, { label: 'Xoá', icon: h('svg'), ...props }))
      expect(html).toContain('aria-disabled="true"')
      expect(html).not.toContain('disabled=""')
    }
    // Button thường vẫn khoá bằng thuộc tính disabled như cũ.
    expect(renderToStaticMarkup(h(Button, { disabled: true }, 'Lưu'))).toContain('disabled=""')
  })
})
