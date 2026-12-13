import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeAll, describe, expect, it } from 'vitest'
import { initI18n } from '@renderer/i18n'
import { FeedbackBadges } from '../../feedback/components/FeedbackBadges'
import { PriorityLabel, StatusBadge } from '../components/common'

// B0.2: trang mảng B chỉ dùng màu theme (đổi theo sáng / tối và màu nhấn). Màu Tailwind viết cứng không đổi theo.
const HARD_CODED =
  /(text|bg|border|ring)-(red|green|orange|amber|yellow|blue|emerald|sky|violet|purple|rose|teal|lime)-[0-9]+/
const B_FEATURES = ['work', 'feedback', 'today', 'team', 'dashboard']

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return name === '__tests__' ? [] : files(path)
    return /\.tsx?$/.test(name) ? [path] : []
  })
}

beforeAll(() => {
  initI18n([])
})

describe('B0.2 — màu theme ở trang mảng B', () => {
  it('không còn màu Tailwind viết cứng', () => {
    const hits = B_FEATURES.flatMap((f) => files(join(__dirname, '../..', f)))
      .flatMap((file) =>
        readFileSync(file, 'utf8')
          .split('\n')
          .map((line, i) => [file, i + 1, line] as const)
      )
      .filter(([, , line]) => HARD_CODED.test(line))
      .map(([file, n]) => `${file}:${n}`)
    expect(hits).toEqual([])
  })

  it('nhãn trạng thái task là Badge có chấm StatusDot, giữ chữ trạng thái', () => {
    const html = renderToStaticMarkup(h(StatusBadge, { status: 'review' }))
    expect(html).toContain('data-slot="badge"')
    expect(html).toContain('data-status="review"')
    expect(html).toContain('bg-status-review')
  })

  it('ưu tiên cao dùng text-warning', () => {
    expect(renderToStaticMarkup(h(PriorityLabel, { priority: 'high' }))).toContain('text-warning')
  })

  it('nhãn góp ý dùng biến thể Badge theo loại và trạng thái', () => {
    const html = renderToStaticMarkup(
      h(FeedbackBadges, {
        feedback: { category: 'improve', visibility: 'public', status: 'resolved', kind: 'person' }
      })
    )
    expect(html).toContain('bg-warning/15')
    expect(html).toContain('bg-success/15')
  })
})
