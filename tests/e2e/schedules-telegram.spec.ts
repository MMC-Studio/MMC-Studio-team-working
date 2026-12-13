import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import type { TeamWorkingApi } from '../../src/shared/types'
import { goTo, waitForStartup } from './helpers'

declare global {
  interface Window {
    api: TeamWorkingApi
  }
}

// C1.2 — lịch hẹn chọn từng chat Telegram được đọc. Telegram giả (MMC_FAKE_TELEGRAM: 1001 "Nhóm Dự án Game",
// 1002 "Lan Nguyễn", 1003 ngân hàng, 777000 hệ thống) + trợ lý giả gọi tool qua "FAKE_TOOL:<tên> <json>" và in kết quả.
// Chạy được khi KHÔNG có Claude CLI.
test.describe.configure({ mode: 'serial' })

const ROOT = join(__dirname, '..', '..')
const FAST = { timeout: 1_000 }
const RUN = { timeout: 15_000 }
let app: ElectronApplication
let page: Page
let userData: string

test.beforeAll(async () => {
  userData = mkdtempSync(join(tmpdir(), 'mmc-schedules-tg-e2e-'))
  app = await electron.launch({
    args: [ROOT],
    env: { ...process.env, TEAM_WORKING_USER_DATA: userData, MMC_FAKE_CHAT: '1', MMC_FAKE_CLOCK: '1', MMC_FAKE_TELEGRAM: '1' }
  })
  page = await app.firstWindow()
  await waitForStartup(page)
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1280, 820))
  // Lịch hẹn bật; Telegram đăng nhập, cho phép đọc 1001 + 1002.
  await page.evaluate(async () => {
    await window.api.schedules.setFeature({ enabled: true, acknowledged: true, trayOnClose: false })
    await window.api.telegram.setCredentials({ apiId: 123, apiHash: '0123456789abcdef0123456789abcdef' })
    await window.api.telegram.setEnabled(true)
    await window.api.telegram.sendCode('+84 912 345 678')
    await window.api.telegram.signIn('12345')
    await window.api.telegram.setLists({ mode: 'allowlist', allow: ['1001', '1002'], block: [] })
  })
})

test.afterAll(async () => {
  await app?.close()
  rmSync(userData, { recursive: true, force: true })
})

const box = () => page.getByRole('textbox', { name: /Nhắn cho/ })
const row = (name: string) => page.locator(`[data-testid="schedule-row"][data-name="${name}"]`)
const chat = (id: string) => page.getByTestId(`schedule-telegram-chat-${id}`)

async function openSchedules(): Promise<void> {
  await goTo(page, '#/', box())
  await page.getByTestId('nav-scheduled').click()
  await expect(page.getByTestId('schedules-page')).toBeVisible(FAST)
}

async function openDetail(name: string): Promise<void> {
  await openSchedules()
  await row(name).click()
  await expect(page.getByTestId('schedule-name')).toHaveText(name, FAST)
}

/** Chạy ngay từ trang chi tiết, mở cuộc của lần chạy mới nhất → tin trả lời của trợ lý giả. */
async function runNow(): Promise<ReturnType<Page['getByTestId']>> {
  const before = await page.getByTestId('schedule-run').count()
  await page.getByTestId('schedule-run-now-button').click()
  await expect(page.getByTestId('schedule-run')).toHaveCount(before + 1, RUN)
  await expect(page.getByTestId('schedule-run').first()).toHaveAttribute('data-status', 'done', RUN)
  await page.getByTestId('schedule-run').first().getByTestId('schedule-run-open').click()
  return page.getByTestId('message-assistant').last()
}

async function shot(name: string): Promise<void> {
  for (const accent of ['blue', 'violet'])
    for (const dark of [false, true]) {
      await page.evaluate(
        ([a, d]) => {
          document.documentElement.dataset.accent = a as string
          document.documentElement.classList.toggle('dark', d as boolean)
        },
        [accent, dark]
      )
      // Nút có transition màu: chờ chuyển xong rồi mới chụp (không thì ảnh bắt màu giữa chừng).
      await page.waitForTimeout(400)
      await page.screenshot({ path: `test-results/c1.2-${name}-${accent}-${dark ? 'dark' : 'light'}.png` })
    }
  await page.evaluate(() => {
    document.documentElement.dataset.accent = 'blue'
    document.documentElement.classList.remove('dark')
  })
}

test('form: bật Telegram → danh sách chat (chỉ chat được phép, chat khoá không tick được); chưa chọn → chặn Lưu', async () => {
  await openSchedules()
  await page.getByTestId('schedule-new').click()
  const editor = page.getByTestId('schedule-editor')
  await editor.getByLabel('Tên lịch').fill('Tóm tắt nhóm')
  await editor.getByLabel('Lời nhắn gửi trợ lý mỗi lần chạy').fill('FAKE_TOOL:telegram_chats {}')
  await expect(page.getByTestId('schedule-telegram')).toBeVisible()
  await page.getByTestId('schedule-save').scrollIntoViewIfNeeded()
  await shot('form-telegram-off')
  await page.getByTestId('schedule-telegram').check()
  await expect(chat('1001')).toBeEnabled(FAST)
  await expect(chat('1002')).toBeEnabled()
  await expect(chat('777000')).toBeDisabled()
  await expect(chat('1003')).toHaveCount(0)
  await expect(page.getByTestId('schedule-save')).toBeDisabled()
  await expect(page.getByTestId('schedule-telegram-chats-required')).toBeVisible()
  await page.getByTestId('schedule-save').scrollIntoViewIfNeeded()
  await shot('form-telegram-none')
  await chat('1001').check()
  await chat('1002').check()
  await expect(page.getByTestId('schedule-save')).toBeEnabled(FAST)
  await expect(page.getByTestId('schedule-telegram-chats-required')).toHaveCount(0)
  await page.getByTestId('schedule-save').scrollIntoViewIfNeeded()
  await shot('form-telegram-two')
  await chat('1002').uncheck()
})

test('tạo lịch chọn 1 chat → hộp xác nhận nêu đúng chat đó → "Chạy ngay": nhật ký chỉ có chat đã chọn', async () => {
  await page.getByTestId('schedule-save').click()
  const list = page.getByTestId('schedule-grant-list')
  await expect(list).toBeVisible(FAST)
  await expect(page.getByTestId('grant-telegramChat-1001')).toHaveText('Đọc tin nhắn Telegram trong chat "Nhóm Dự án Game"')
  await expect(list).not.toContainText('Lan Nguyễn')
  await shot('confirm')
  await page.getByTestId('schedule-grant-allow').click()
  await expect(row('Tóm tắt nhóm')).toBeVisible(FAST)
  const saved = await page.evaluate(async () => (await window.api.schedules.list()).find((s) => s.name === 'Tóm tắt nhóm')?.grants)
  expect(saved).toMatchObject({ telegram: true, telegramChats: ['1001'] })

  await openDetail('Tóm tắt nhóm')
  await expect(page.getByTestId('schedule-grant-telegram-1001')).toContainText('Nhóm Dự án Game')
  await shot('detail-new')
  const reply = await runNow()
  await expect(reply).toContainText('KẾT QUẢ TOOL', RUN)
  await expect(reply).toContainText('id=1001')
  await expect(reply).not.toContainText('1002')
  await expect(reply).not.toContainText('Lan Nguyễn')
  // Không đếm chat ngoài lịch vào số "bị ẩn".
  await expect(reply).not.toContainText('bị ẩn')
})

test('lần chạy đọc chat ngoài danh sách (kể cả chat đang được phép) → lỗi rõ ràng; trò chuyện thường không bị ảnh hưởng', async () => {
  await openDetail('Tóm tắt nhóm')
  await page.getByTestId('schedule-menu').click()
  await page.getByTestId('schedule-edit').click()
  await page.getByTestId('schedule-editor').getByLabel('Lời nhắn gửi trợ lý mỗi lần chạy').fill('FAKE_TOOL:telegram_read {"chat":"1002"}')
  await page.getByTestId('schedule-save').click()
  await expect(page.getByTestId('schedule-editor')).toHaveCount(0, FAST)
  const reply = await runNow()
  await expect(reply).toContainText('LỖI TOOL: Lịch hẹn này không được đọc chat đó', RUN)
  await expect(reply).not.toContainText('Lan')
  // Sau lần chạy, giới hạn được gỡ: chat tiếp trong cùng cuộc (người dùng ngồi máy) đọc được 1002.
  await box().fill('FAKE_TOOL:telegram_read {"chat":"1002"}')
  await box().press('Enter')
  await expect(page.getByTestId('message-assistant').last()).toContainText('KẾT QUẢ TOOL: Chat: Lan Nguyễn', RUN)
})

test('chat bị gỡ khỏi danh sách cho phép sau khi tạo lịch → chip "Không còn được phép" (tự cập nhật), lần chạy không đọc được', async () => {
  await openDetail('Tóm tắt nhóm')
  await expect(page.getByTestId('schedule-grant-telegram-revoked-1001')).toHaveCount(0)
  await page.evaluate(() => window.api.telegram.setLists({ mode: 'allowlist', allow: ['1002'], block: [] }))
  await expect(page.getByTestId('schedule-grant-telegram-revoked-1001')).toHaveText('Không còn được phép', FAST)
  await shot('detail-revoked')
  await page.getByTestId('schedule-menu').click()
  await page.getByTestId('schedule-edit').click()
  await expect(page.getByTestId('schedule-telegram-chat-revoked-1001')).toBeVisible(FAST)
  await page.getByTestId('schedule-save').scrollIntoViewIfNeeded()
  await shot('form-revoked')
  // Chat có sẵn trong lịch bị gỡ quyền: vẫn lưu được khi chỉ sửa lời nhắn.
  await page.getByTestId('schedule-editor').getByLabel('Lời nhắn gửi trợ lý mỗi lần chạy').fill('FAKE_TOOL:telegram_read {"chat":"1001"}')
  await page.getByTestId('schedule-save').click()
  await expect(page.getByTestId('schedule-editor')).toHaveCount(0, FAST)
  const reply = await runNow()
  await expect(reply).toContainText('LỖI TOOL', RUN)
  await expect(reply).not.toContainText('Build mới')
  await page.evaluate(() => window.api.telegram.setLists({ mode: 'allowlist', allow: ['1001', '1002'], block: [] }))
})

test('lịch cũ (trước C1.2): "Mọi chat được phép" + nút chọn chat; chạy như cũ (mọi chat được phép); chọn chat → không hỏi', async () => {
  await openSchedules()
  await page.getByTestId('schedule-new').click()
  const editor = page.getByTestId('schedule-editor')
  await editor.getByLabel('Tên lịch').fill('Lịch cũ')
  await editor.getByLabel('Lời nhắn gửi trợ lý mỗi lần chạy').fill('FAKE_TOOL:telegram_chats {}')
  await page.getByTestId('schedule-telegram').check()
  await chat('1001').check()
  await page.getByTestId('schedule-save').click()
  await page.getByTestId('schedule-grant-allow').click()
  await expect(row('Lịch cũ')).toBeVisible(FAST)
  await page.evaluate(async () => {
    const s = (await window.api.schedules.list()).find((x) => x.name === 'Lịch cũ')!
    await window.api.schedules.test.legacyTelegram(s.id)
  })
  await openDetail('Lịch cũ')
  await expect(page.getByTestId('schedule-grant-telegram-all')).toContainText('Mọi chat được phép', FAST)
  await shot('detail-legacy')
  const reply = await runNow()
  await expect(reply).toContainText('id=1001', RUN)
  await expect(reply).toContainText('id=1002')

  await openDetail('Lịch cũ')
  await page.getByTestId('schedule-telegram-pick-specific').click()
  await expect(page.getByTestId('schedule-telegram-all')).toBeVisible(FAST)
  await page.getByTestId('schedule-telegram-pick-specific').last().click()
  await expect(page.getByTestId('schedule-save')).toBeDisabled(FAST)
  await chat('1002').check()
  await page.getByTestId('schedule-save').click()
  // Từ "mọi chat" sang danh sách cụ thể là BỚT quyền → lưu thẳng, không hỏi.
  await expect(page.getByTestId('schedule-grant-confirm')).toHaveCount(0)
  await expect(page.getByTestId('schedule-grant-telegram-1002')).toContainText('Lan Nguyễn', FAST)
})
