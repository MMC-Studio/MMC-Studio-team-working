import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { goTo, openSettings, waitForStartup } from './helpers'

// Trợ lý đọc dữ liệu team (A1.1) — chạy được khi KHÔNG có Claude CLI: MMC_FAKE_CHAT ("FAKE_TOOL:team_data {json}" gọi
// tool như CLI thật). Không đăng nhập Supabase → cầu trả lỗi (chưa đăng nhập / đang khởi động): đủ để kiểm công tắc,
// hộp xác nhận, dòng lời gọi tool, nhật ký và việc tool biến mất khi tắt.
test.describe.configure({ mode: 'serial' })

const ROOT = join(__dirname, '..', '..')
let app: ElectronApplication
let page: Page
let userData: string

test.beforeAll(async () => {
  userData = mkdtempSync(join(tmpdir(), 'mmc-team-data-e2e-'))
  app = await electron.launch({
    args: [ROOT],
    env: { ...process.env, TEAM_WORKING_USER_DATA: userData, MMC_FAKE_CHAT: '1' }
  })
  page = await app.firstWindow()
  await waitForStartup(page)
})

test.afterAll(async () => {
  await app?.close()
  rmSync(userData, { recursive: true, force: true })
})

const box = (): ReturnType<Page['getByRole']> => page.getByRole('textbox', { name: /Nhắn cho/ })
const send = async (text: string): Promise<void> => {
  await expect(page.getByRole('button', { name: 'Gửi' })).toBeVisible({ timeout: 20_000 })
  await box().fill(text)
  await box().press('Enter')
}
const ASK = `FAKE_TOOL:team_data ${JSON.stringify({ kind: 'getOverdue' })}`
const lastReply = (): ReturnType<Page['getByTestId']> => page.getByTestId('message-assistant').last()
/** Gửi rồi chờ lượt trả lời xong hẳn (có tin mới + nút Gửi hiện lại) — trước khi kiểm "không có" (LESSONS 4.4). */
const askAndSettle = async (): Promise<void> => {
  const before = await page.getByTestId('message-assistant').count()
  await send(ASK)
  await expect(page.getByTestId('message-assistant')).toHaveCount(before + 1, { timeout: 20_000 })
  await expect(page.getByRole('button', { name: 'Gửi' })).toBeVisible({ timeout: 20_000 })
  await expect(lastReply()).not.toBeEmpty({ timeout: 20_000 })
}
const sw = (): ReturnType<Page['getByTestId']> => page.getByTestId('team-data-switch')

test('mặc định tắt: trợ lý không có tool team_data', async () => {
  await goTo(page, '#/', box())
  await askAndSettle()
  await expect(lastReply()).not.toContainText(/(KẾT QUẢ|LỖI) TOOL/)
  await expect(lastReply().getByTestId('tool-summary')).toHaveCount(0)
})

test('bật phải qua hộp xác nhận: Huỷ → vẫn tắt; Bật → công tắc bật trong 1 giây', async () => {
  await openSettings(page, 'capabilities', sw())
  await expect(sw()).not.toBeChecked()
  await sw().click()
  const dialog = page.getByRole('dialog', { name: 'Cho trợ lý đọc dữ liệu team?' })
  await expect(dialog).toBeVisible({ timeout: 1_000 })
  await expect(dialog).toContainText('gửi cho Claude')
  await dialog.getByRole('button', { name: 'Hủy' }).click()
  await expect(dialog).toHaveCount(0, { timeout: 1_000 })
  await expect(sw()).not.toBeChecked()

  await sw().click()
  await page.getByTestId('team-data-confirm').click()
  await expect(sw()).toBeChecked({ timeout: 1_000 })
  // Đã lưu ở main (không chỉ optimistic).
  await expect.poll(() => page.evaluate(() => window.api.teamDataTool.status())).toEqual({ enabled: true })
  await page.keyboard.press('Escape')
})

test('bật → lượt chat gọi team_data: dòng lời gọi tool hiện, lỗi cầu được nói lại', async () => {
  await goTo(page, '#/', box())
  await send(ASK)
  await expect(lastReply().getByTestId('tool-summary')).toContainText('đọc dữ liệu team', { timeout: 20_000 })
  // E2E không đăng nhập Supabase → cầu trả lỗi; trợ lý nhận câu lỗi + lời dặn không bịa số.
  await expect(lastReply()).toContainText('LỖI TOOL:', { timeout: 20_000 })
  await expect(lastReply()).toContainText('Không bịa số liệu')
})

test('nhật ký thao tác có dòng "Dữ liệu team", chỉ ghi loại câu hỏi', async () => {
  await openSettings(page, 'privacy', page.getByTestId('action-log-kind'))
  const row = page.locator('[data-testid="action-log-row"][data-kind="team_data"]').first()
  await expect(row).toBeVisible({ timeout: 1_000 })
  await expect(row.getByTestId('action-log-target')).toHaveText('getOverdue')
  await expect(row.getByTestId('action-log-decision')).toHaveAttribute('data-decision', 'blocked')
  await expect(row.getByTestId('action-log-reason')).not.toContainText('Lý do:')
  await page.keyboard.press('Escape')
})

test('tắt → lượt sau không còn tool', async () => {
  await openSettings(page, 'capabilities', sw())
  await sw().click()
  await expect(sw()).not.toBeChecked({ timeout: 1_000 })
  await expect(page.getByRole('dialog', { name: 'Cho trợ lý đọc dữ liệu team?' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await goTo(page, '#/', box())
  await askAndSettle()
  await expect(lastReply()).not.toContainText(/(KẾT QUẢ|LỖI) TOOL/)
  await expect(lastReply().getByTestId('tool-summary')).toHaveCount(0)
})
