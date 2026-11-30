import { execFileSync } from 'node:child_process'
import { mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { goTo, waitForStartup } from './helpers'

// Ô nhập ở trang Dự án có Add folder như ô nhập chính (LESSONS 1.5): thư mục gắn theo TỪNG cuộc (không cả dự án),
// mặc định chỉ đọc, tick sửa qua hộp xác nhận, chọn nhanh thư mục đã dùng (không mang theo quyền sửa cũ), giữ trong nháp.
// Trợ lý giả có session như CLI (MMC_FAKE_CLI_SESSIONS) báo lại quyền + tool nó thấy NGAY lượt đầu. Không cần Claude CLI.
test.describe.configure({ mode: 'serial' })

const ROOT = join(__dirname, '..', '..')
const FAST = { timeout: 1_000 }
let app: ElectronApplication
let page: Page
let userData: string
let folder: string

async function launch(): Promise<void> {
  app = await electron.launch({
    args: [ROOT],
    env: {
      ...process.env,
      TEAM_WORKING_USER_DATA: userData,
      MMC_FAKE_CHAT: '1',
      MMC_FAKE_CLI_SESSIONS: '1',
      MMC_FAKE_FOLDER: folder
    }
  })
  page = await app.firstWindow()
  await waitForStartup(page)
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1280, 820))
}

test.beforeAll(async () => {
  userData = mkdtempSync(join(tmpdir(), 'mmc-project-folder-e2e-'))
  folder = mkdtempSync(join(tmpdir(), 'mmc-project-folder-dir-'))
  writeFileSync(join(folder, 'main.cs'), 'class Main {}')
  await launch()
})

test.afterAll(async () => {
  await app?.close()
  rmSync(userData, { recursive: true, force: true })
  rmSync(folder, { recursive: true, force: true })
})

const box = () => page.getByRole('textbox', { name: /Nhắn cho/ })
const projectBox = () => page.getByRole('textbox', { name: /Cuộc trò chuyện mới trong/ })
const lastReply = () => page.getByTestId('message-assistant').last()
const chip = () => page.getByTestId('project-folder')
const name = () => basename(folder)

async function openProject(): Promise<void> {
  await page.getByTestId('nav-projects').click()
  await page.getByTestId('project-card').first().click()
  await expect(projectBox()).toBeVisible(FAST)
}

/** Gửi từ ô nhập của dự án → sang trang Chat, chờ trả lời xong. */
async function sendFromProject(text: string): Promise<string> {
  await projectBox().fill(text)
  await projectBox().press('Enter')
  await expect(lastReply()).toContainText(text, { timeout: 20_000 })
  await expect(page.getByRole('button', { name: 'Gửi' })).toBeVisible({ timeout: 20_000 })
  return (await lastReply().textContent()) ?? ''
}

test('tạo dự án; chưa chọn thư mục → lượt đầu không có quyền / tool', async () => {
  await goTo(page, '#/', box())
  await page.getByTestId('nav-projects').click()
  await page.getByTestId('project-new').click()
  await page.getByLabel('Tên dự án').fill('Game Unity')
  await page.getByRole('button', { name: 'Tạo dự án' }).click()
  await expect(projectBox()).toBeVisible(FAST)
  // Chưa dùng thư mục nào → menu chỉ có "Chọn thư mục…".
  await page.getByTestId('project-folder-add').click()
  await expect(page.getByTestId('project-folder-pick')).toBeVisible(FAST)
  await expect(page.getByTestId('project-folder-used')).toHaveCount(0)
  await page.keyboard.press('Escape')
  expect(await sendFromProject('không thư mục')).toContain('quyền: không | tools: -]')
})

test('Chọn thư mục… → chip chỉ đọc → gửi: ngay lượt ĐẦU trợ lý có Read/Grep/Glob; thanh thư mục ở trang Chat đúng', async () => {
  await openProject()
  await page.getByTestId('project-folder-add').click()
  await page.getByTestId('project-folder-pick').click()
  await expect(chip()).toHaveAttribute('data-path', folder, FAST)
  await expect(chip()).toContainText(name())
  await expect(chip()).toContainText('Chỉ đọc')
  await expect(page.getByTestId('project-folder-write')).not.toBeChecked()
  expect(await sendFromProject('đọc thư mục')).toContain('quyền: đọc | tools: Read,Grep,Glob]')
  const bar = page.getByTestId('code-bar')
  await expect(bar).toContainText(folder)
  await expect(bar.getByRole('checkbox').first()).not.toBeChecked()
  // Gửi xong: lựa chọn không dính sang cuộc sau (thư mục gắn theo từng cuộc, không cả dự án).
  await openProject()
  await expect(chip()).toHaveCount(0)
})

test('chọn nhanh "đã dùng trong dự án" + tick sửa qua hộp xác nhận → lượt đầu có thêm Edit/Write', async () => {
  await openProject()
  await page.getByTestId('project-folder-add').click()
  const used = page.getByTestId('project-folder-used')
  await expect(used).toHaveCount(1, FAST)
  await expect(used).toHaveAttribute('data-path', folder)
  await used.click()
  await expect(chip()).toContainText('Chỉ đọc', FAST)
  // Tick sửa → hộp xác nhận; Huỷ → vẫn chỉ đọc.
  await page.getByTestId('project-folder-write').click()
  await expect(page.getByRole('dialog')).toContainText('Cho phép trợ lý sửa file?', FAST)
  await page.getByRole('button', { name: 'Hủy' }).click()
  await expect(page.getByTestId('project-folder-write')).not.toBeChecked()
  await page.getByTestId('project-folder-write').click()
  await page.getByTestId('code-write-confirm').click()
  await expect(page.getByTestId('project-folder-write')).toBeChecked(FAST)
  await expect(chip()).toContainText('Được sửa file')
  expect(await sendFromProject('sửa thư mục')).toContain('quyền: sửa | tools: Read,Grep,Glob,Edit,Write]')
  await expect(page.getByTestId('code-bar').getByRole('checkbox').first()).toBeChecked()
})

test('chọn nhanh KHÔNG mang theo quyền sửa của cuộc trước', async () => {
  await openProject()
  await page.getByTestId('project-folder-add').click()
  await page.getByTestId('project-folder-used').click()
  await expect(chip()).toContainText('Chỉ đọc', FAST)
  await expect(page.getByTestId('project-folder-write')).not.toBeChecked()
  await page.getByTestId('project-folder-clear').click()
  await expect(chip()).toHaveCount(0, FAST)
})

test('nháp: chữ + thư mục còn nguyên khi sang trang khác rồi quay lại', async () => {
  await openProject()
  await projectBox().fill('nháp có thư mục')
  await page.getByTestId('project-folder-add').click()
  await page.getByTestId('project-folder-pick').click()
  await expect(chip()).toBeVisible(FAST)
  await goTo(page, '#/', box())
  await openProject()
  await expect(projectBox()).toHaveValue('nháp có thư mục')
  await expect(chip()).toHaveAttribute('data-path', folder, FAST)
})

test('main từ chối đường dẫn tuỳ ý / pickId lạ — renderer không tự cấp được quyền', async () => {
  const projectId = await page.evaluate(async () => {
    const api = (window as unknown as { api: { projects: { list(): Promise<{ id: string }[]> } } }).api
    return (await api.projects.list())[0].id
  })
  const create = (folderArg: unknown) =>
    page.evaluate(
      async ({ projectId, folderArg }) => {
        const api = (window as unknown as { api: { conversations: { create(m: string, p: string, f: unknown): Promise<unknown> } } }).api
        try {
          await api.conversations.create('free', projectId, folderArg)
          return 'ok'
        } catch (err) {
          return String((err as Error).message)
        }
      },
      { projectId, folderArg }
    )
  expect(await create({ usedFolder: userData })).toContain('folder_not_used')
  expect(await create({ pickId: '00000000-0000-4000-8000-0000000000aa' })).toContain('folder_pick_expired')
  expect(await create({ path: folder })).not.toBe('ok')
})

const conversationCount = (): Promise<number> =>
  page.evaluate(async () => (await (window as unknown as { api: { conversations: { list(): Promise<unknown[]> } } }).api.conversations.list()).length)

/** Ô nhập dự án sạch → gõ `text` → chọn thư mục (hộp thoại / đã dùng) → tắt app bình thường → mở lại → trang dự án. */
async function chooseThenRestart(how: 'pick' | 'used', text: string, beforeLaunch?: () => void): Promise<void> {
  await goTo(page, '#/', box())
  await openProject()
  if (await chip().count()) await page.getByTestId('project-folder-clear').click()
  await projectBox().fill(text)
  await page.getByTestId('project-folder-add').click()
  await page.getByTestId(how === 'used' ? 'project-folder-used' : 'project-folder-pick').click()
  await expect(chip()).toHaveAttribute('data-status', 'ok', FAST)
  await app.close()
  beforeLaunch?.()
  await launch()
  await goTo(page, '#/', box())
  await openProject()
  await expect(projectBox()).toHaveValue(text)
}

/** Enter khi chip chưa dùng được → KHÔNG gửi: vẫn ở trang dự án, giữ chữ, nhắc chọn lại, không có cuộc mới. */
async function expectSendBlocked(text: string): Promise<void> {
  const before = await conversationCount()
  await projectBox().press('Enter')
  await expect(page.getByTestId('project-folder-error')).toContainText('Chưa gửi', FAST)
  await expect(projectBox()).toHaveValue(text)
  await expect(chip()).toBeVisible()
  expect(await conversationCount()).toBe(before)
}

for (const text of ['', 'có chữ']) {
  const label = text ? 'có gõ chữ' : 'không gõ chữ'

  test(`mở lại app — chọn từ "Đã dùng" (${label}) → chip còn, dùng được${text ? ', gửi bình thường' : ''}`, async () => {
    await chooseThenRestart('used', text)
    await expect(chip()).toHaveAttribute('data-path', folder, FAST)
    await expect(chip()).toHaveAttribute('data-status', 'ok', FAST)
    await expect(page.getByTestId('project-folder-status')).toHaveCount(0)
    if (text) expect(await sendFromProject(text)).toContain('quyền: đọc | tools: Read,Grep,Glob]')
  })

  test(`mở lại app — chọn bằng hộp thoại (${label}) → chip mờ "Cần chọn lại"; ${text ? 'Enter không gửi, ' : ''}Chọn lại → dùng được`, async () => {
    await chooseThenRestart('pick', text)
    await expect(chip()).toHaveAttribute('data-status', 'needs_repick', FAST)
    await expect(page.getByTestId('project-folder-status')).toHaveText('Cần chọn lại')
    await expect(page.getByTestId('project-folder-write')).toHaveCount(0)
    if (text) await expectSendBlocked(text)
    if (!text) {
      for (const theme of ['light', 'dark'] as const) {
        if ((await page.evaluate(() => document.documentElement.classList.contains('dark'))) !== (theme === 'dark')) {
          await page.getByTestId('theme-toggle').click()
        }
        // Chụp khi đổi nền xong hẳn (không chụp giữa hiệu ứng chuyển màu).
        await expect.poll(() => page.evaluate(() => document.getAnimations().length), FAST).toBe(0)
        await page.screenshot({ path: `test-results/project-folder-repick-${theme}.png` })
      }
      await page.getByTestId('theme-toggle').click()
    }
    await page.getByTestId('project-folder-repick').click()
    await expect(chip()).toHaveAttribute('data-status', 'ok', FAST)
    await expect(page.getByTestId('project-folder-status')).toHaveCount(0)
    if (text) expect(await sendFromProject(text)).toContain('quyền: đọc | tools: Read,Grep,Glob]')
  })

  test(`mở lại app — thư mục đã chọn không còn tồn tại (${label}) → chip mờ "Không còn tồn tại"${text ? ', Enter không gửi' : ''}`, async () => {
    const moved = `${folder}-tam-doi-ten`
    try {
      await chooseThenRestart('used', text, () => renameSync(folder, moved))
      await expect(chip()).toHaveAttribute('data-status', 'missing', FAST)
      await expect(page.getByTestId('project-folder-status')).toHaveText('Không còn tồn tại')
      await expect(page.getByTestId('project-folder-repick')).toBeVisible()
      if (text) await expectSendBlocked(text)
    } finally {
      renameSync(moved, folder)
    }
    await page.getByTestId('project-folder-clear').click()
    await projectBox().fill('')
  })
}

// Lỗi test tay #63: chọn thư mục, KHÔNG gửi, tắt app → mở lại: chip mất. Nguyên nhân: Chromium ghi localStorage xuống đĩa
// trễ vài giây; app bị tắt cứng (Ctrl+C ở `npm run dev`, End task) trong khoảng đó → mất lựa chọn vừa ghi.
test('chọn thư mục (không gõ chữ) rồi app bị TẮT CỨNG ngay sau đó → mở lại vẫn còn nháp', async () => {
  await goTo(page, '#/', box())
  await openProject()
  if (await chip().count()) await page.getByTestId('project-folder-clear').click()
  await projectBox().fill('')
  await page.getByTestId('project-folder-add').click()
  await page.getByTestId('project-folder-used').click()
  await expect(chip()).toBeVisible(FAST)
  await page.waitForTimeout(1_000)
  execFileSync('taskkill', ['/pid', String(app.process().pid), '/T', '/F'])
  await new Promise((r) => setTimeout(r, 3_000))
  await launch()
  await goTo(page, '#/', box())
  await openProject()
  await expect(chip()).toHaveAttribute('data-path', folder, FAST)
})

test('ảnh sáng / tối: ô nhập dự án có thư mục + menu chọn nhanh', async () => {
  await openProject()
  await expect(chip()).toBeVisible(FAST)
  for (const theme of ['light', 'dark'] as const) {
    if ((await page.evaluate(() => document.documentElement.classList.contains('dark'))) !== (theme === 'dark')) {
      await page.getByTestId('theme-toggle').click()
    }
    await page.getByTestId('project-folder-add').click()
    await expect(page.getByTestId('project-folder-used')).toBeVisible(FAST)
    // Chụp khi menu đã hiện hẳn (không chụp giữa hiệu ứng mờ dần — trông như trong suốt).
    const menu = page.getByTestId('project-folder-menu')
    await expect.poll(() => menu.evaluate((el) => getComputedStyle(el).opacity), FAST).toBe('1')
    await page.screenshot({ path: `test-results/project-folder-${theme}.png` })
    await page.keyboard.press('Escape')
  }
  await page.getByTestId('theme-toggle').click()
})
