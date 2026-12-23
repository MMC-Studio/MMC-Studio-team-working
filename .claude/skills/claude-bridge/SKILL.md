---
name: claude-bridge
description: Quy ước gọi Claude từ app (ClaudeCliProvider / AnthropicApiProvider) — spawn Claude Code CLI headless, parse stream-json, resume session, chèn system prompt (tên trợ lý, tính cách, memory). Dùng khi viết hoặc sửa bất kỳ code nào gọi AI.
metadata:
  last_verified: 2026-12-23
  review_every_days: 14
  depends_on:
    - file:src/main/ai/claudeCli.ts
    - file:src/main/ai/ClaudeCliProvider.ts
    - file:src/main/ai/streamJsonParser.ts
    - file:src/main/ai/systemPrompt.ts
    - file:src/main/ai/skills.ts
    - file:src/main/ai/AnthropicApiProvider.ts
    - file:src/main/ai/__fixtures__
    - file:src/main/services/chatService.ts
    - file:src/main/services/attachments.ts
    - file:src/main/code/approvals.ts
    - file:resources/permission-mcp.cjs
    - cmd:claude
    - npm:@anthropic-ai/sdk
---

# Claude bridge

Code: `src/main/ai/` (provider, parser, args, system prompt, skills) và `src/main/services/chatService.ts` (điều phối, lưu DB, emit IPC).

## Interface chung
```ts
interface AIProvider {
  readonly id: string;
  readonly stateful: boolean; // false → ChatService gửi kèm history
  isAvailable(): Promise<{ ok: boolean; reason?: string }>;
  chat(req: ChatRequest, signal: AbortSignal): AsyncIterable<ChatEvent>;
}
type ChatEvent =
  | { type: 'session'; sessionId: string }
  | { type: 'compact' }   // chỉ trong main: CLI vừa tóm tắt session → lượt sau gửi lại ngữ cảnh
  | { type: 'text'; delta: string }
  | { type: 'tool'; name: string; input: unknown; auto?: boolean }
  | { type: 'done'; usage?: ChatUsage }
  | { type: 'error'; message: string }
  | { type: 'final'; … } | { type: 'reactions'; … };  // chỉ main → renderer
```
Nguồn sự thật: `src/shared/ai.ts`.
Renderer chỉ thấy `ChatEvent` qua IPC `chat:event` — không bao giờ thấy chi tiết CLI. `session` không gửi ra renderer. Dừng phản hồi = `error` với message `aborted`.

## ClaudeCliProvider (mặc định)
- Args dựng bằng hàm thuần `buildCliArgs()` (`claudeCli.ts`):
  `claude -p --output-format stream-json --verbose --include-partial-messages --restricted --strict-mcp-config --tools <list> (--system-prompt-file | --append-system-prompt-file) <file> [--allowedTools <list>] [--mcp-config <file> [--permission-prompt-tool <tool>]] [--add-dir <dir>…] [--resume <id>] [--no-session-persistence] [--model haiku] [--max-turns <n>]`
- **Prompt đi qua stdin**, system prompt ghi ra file tạm → args chỉ chứa cờ cố định, UUID, tên tool, đường dẫn. Không bao giờ ghép chuỗi người dùng vào dòng lệnh.
- `--restricted`: bỏ qua settings/hook/project của người dùng, **tắt auto-memory của CLI** (trí nhớ do app quản lý qua bước duyệt). `--strict-mcp-config`: không nạp MCP của người dùng; chỉ server app đưa qua `--mcp-config` (`twperm`, `mmc`, connector).
- **Không dùng `--bare`** (bắt buộc API key, không dùng được subscription). Không dùng `--dangerously-skip-permissions`.
- Chế độ thường thay system prompt (`--system-prompt-file`); chế độ Code giữ prompt mặc định của Claude Code (`--append-system-prompt-file`).
- Windows: tìm bằng `where.exe claude`, ưu tiên `.exe`; shim `.cmd` chạy qua `cmd.exe /d /s /c` với `buildCmdLine()` (từ chối ký tự đặc biệt). Abort dùng `taskkill /T /F` để dừng cả cây tiến trình.
- Parser `StreamJsonParser` (fixture thật trong `src/main/ai/__fixtures__/`): `system/init` → session; `stream_event` text_delta → text; `assistant` tool_use → tool (text của assistant chỉ dùng khi message đó không có delta); `result` → done/error (`errors[]`). Bỏ qua thinking, `rate_limit_event`, message subagent (`parent_tool_use_id` ≠ null), dòng hỏng.
- CLI còn chạy một lúc sau `result`: `ChatService` chỉ phát done/error **sau khi tiến trình thoát** và đã nhả khóa hội thoại.
- Session mất (`No conversation found`) → xóa `cli_session_id`, thử lại 1 lần kèm tối đa 30 tin gần nhất (`HISTORY_LIMIT`).
- `--resume` giữ system prompt của lượt tạo session và bỏ qua `--system-prompt-file` mới (kiểm chứng CLI 2.1.329):
  phần nào của system prompt có thể đổi giữa cuộc thì phải đưa vào tin nhắn của lượt (stdin) hoặc mở session mới
  (vd phần dự án: khoá `cli_session_prompt_key` + `sessionStale()`), vì app vẫn gửi prompt mới nhưng Claude thật không thấy.
- Test phần prompt bằng trợ lý giả thì bật chế độ session như CLI (`MMC_FAKE_CLI_SESSIONS=1`: lượt resume dùng prompt
  lúc tạo session), vì FakeChat mặc định đọc prompt mới mỗi lượt nên test vẫn xanh dù Claude thật không nhận (lỗi ở #30).
- `cwd`: thường = `<userData>/workspace` (`%APPDATA%/Team Working/workspace`, giữ tên thư mục cũ); chế độ Code = thư mục dự án người dùng chọn.
- Quyền tool: chat thường → `--tools ""`. Code chỉ đọc → `Read,Grep,Glob`. Cho sửa file chỉ khi người dùng bật rõ ràng.
- `isAvailable`/`checkClaudeCli`: `claude --version` + `claude auth status` (JSON; chỉ giữ `loggedIn`, `subscriptionType`). Không đọc, sao chép hay truyền đi file credential của Claude Code.
- Kiểm tra lại format khi nâng cấp CLI: chạy thử, cập nhật fixture (xóa đường dẫn/thông tin cá nhân).

## System prompt
`buildSystemPrompt()` (hàm thuần, có test) ghép theo thứ tự, giới hạn `DEFAULT_MAX_CHARS`:
1. Danh tính: `Bạn là {assistantName}. Tính cách: {persona}. Trả lời bằng {language}.`
2. Hồ sơ người dùng (tên, vai trò, mục tiêu).
3. Memory liên quan (tối đa 30, mới trước; thiếu chỗ thì bỏ cái cuối).
4. Chế độ + nội dung skill của chế độ (`assistant-skills/<skill>/SKILL.md`, bỏ frontmatter — app tự chèn vì `--restricted` không nạp skill) + ngữ cảnh thêm.
Khi vượt giới hạn: cắt ngữ cảnh thêm → cắt skill → bỏ bớt memory.

## File đính kèm
- Renderer **không bao giờ gửi đường dẫn**: main mở hộp thoại (`chat:pickAttachments`), kiểm tra loại/kích thước (≤10 MB; ảnh, PDF, file chữ/code), copy vào `workspace/attachments/<uuid>.<ext>`, trả ID. `chat:send` chỉ nhận ID (`AttachmentStore.take`).
- CLI: liệt kê đường dẫn trong prompt (stdin) và bật tool `Read` cho lượt đó (file nằm trong cwd nên `--restricted` vẫn cho đọc).
- API: ảnh → `image` base64, PDF → `document` base64, file chữ → `text`.

## Chế độ Code (`runOptions()` trong chatService.ts)
- Chưa chọn thư mục → như chat thường. Chọn thư mục → `cwd` = thư mục dự án, tool `Read,Grep,Glob` (tự duyệt). Không cấp Bash/PowerShell: lệnh shell chạy ngoài bước duyệt diff, nên có thể sửa file hay chạy bất cứ gì mà người dùng không thấy.
- Bật "được sửa file" (người dùng xác nhận) → thêm `Edit,Write` nhưng không đưa vào `--allowedTools` (tool đã nằm trong đó được CLI tự duyệt, bỏ qua bước hiện diff); CLI hỏi quyền qua `--permission-prompt-tool mcp__twperm__approve` + `--mcp-config <file tạm>`.
- MCP server: `resources/permission-mcp.cjs` (chạy bằng `process.execPath` + `ELECTRON_RUN_AS_NODE=1`). Nhận `{tool_name, input, tool_use_id}`, trả `{"behavior":"allow","updatedInput":input}` hoặc `{"behavior":"deny","message":"..."}` (phiên bản đã kiểm chứng: xem mục cuối).
- Script gọi về `CodeApprovals` (HTTP 127.0.0.1, port ngẫu nhiên, token 24 byte) → app hiện diff (`describeChange`) → người dùng Đồng ý/Từ chối. Tự từ chối: file ngoài thư mục dự án, tool khác Edit/Write, quyền sửa đang tắt, sai token, hết 10 phút.
- Dừng phản hồi / kết thúc lượt / tắt quyền → hủy mọi yêu cầu duyệt đang chờ.

## Tác vụ nền (trích memory)
`completeText()` + `ephemeral: true` (CLI: `--no-session-persistence`) — không tạo session rác. Kết quả chỉ là **đề xuất** vào `memory_suggestions`; người dùng duyệt ở trang Trí nhớ.

## AnthropicApiProvider (dự phòng)
- `@anthropic-ai/sdk` `client.beta.messages.stream(...)`, model `ANTHROPIC_MODEL` trong `AnthropicApiProvider.ts` (lấy ID từ skill `claude-api`, không đoán), `output_config.effort`, `fallbacks: 'default'` + beta server-side fallback (tự chạy lại trên model dự phòng khi bị từ chối vì an toàn), `signal` để hủy.
- Không có session → `ChatService` gửi kèm 30 tin gần nhất (`provider.stateful === false`).
- Key người dùng tự nhập, lưu mã hóa bằng `safeStorage` (`SecretStore`), không bao giờ trả về renderer. Lỗi map sang mã: `invalid_api_key`, `rate_limit`, `network_error`, `refusal`…

## Giá trị dễ lỗi thời: kiểm tra lại khi nâng cấp CLI/SDK/model
Nguồn sự thật là code; bảng này để health-check so khớp và biết cần kiểm chứng lại gì.
| Giá trị | Hiện tại | Ở đâu | Kiểm chứng gần nhất |
|---|---|---|---|
| Claude Code CLI | 2.1.357 | máy dev | 2026-12-23 |
| `--system-prompt-file`, `--append-system-prompt-file` | cờ **ẩn** khỏi `claude --help` nhưng vẫn chạy | `claudeCli.ts` | 2026-12-23, chạy thật với `-p --restricted --tools ""` (CLI 2.1.357) |
| Format stream-json | fixture trong `src/main/ai/__fixtures__/` | `streamJsonParser.ts` | 2026-12-23, chạy thật: khớp fixture, `system/status` bị bỏ qua |
| Phản hồi permission-prompt-tool `{behavior, updatedInput}` | như trên | `permission-mcp.cjs` | CLI 2.1.312 |
| `--resume` giữ system prompt của lượt tạo session (bỏ qua file mới) | CLI 2.1.329 | `chatService.ts` `sessionStale()` | 2026-11-20, chạy thật 4 lượt Haiku |
| Model API | `claude-opus-5-5` | `ANTHROPIC_MODEL` | chưa gọi thật (giá trị đọc từ code 2026-11-05) |
| Beta fallback | `server-side-fallback-2026-07-01`, `effort: 'medium'` | `AnthropicApiProvider.ts` | chưa gọi thật (giá trị đọc từ code 2026-11-05) |
