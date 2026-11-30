import { Loader2, MessageCircleQuestion, Paperclip, Send, Square } from 'lucide-react'
import { useEffect, useRef, type ClipboardEvent, type KeyboardEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { CHAT_MODES, type ChatMode } from '@shared/ai'
import { MAX_ATTACHMENTS } from '@shared/schemas'
import { Button } from '@renderer/components/ui/button'
import { Select, Textarea } from '@renderer/components/ui/input'
import { ScreenAccessToggle } from '@renderer/features/computer/components/ScreenAccessToggle'
import { usePreferences } from '@renderer/stores/preferences'
import { extractEmojis, type MediaItem } from '@shared/expressive'
import { pasteKind, useComposeText } from '../draft'
import { newDraftKey, useDrafts } from '../drafts'
import type { Attachment } from '@shared/types'
import { ExpressPicker } from '../expressive/ExpressPicker'
import { useRecent } from '../expressive/recentStore'
import { useVoice } from '../voice/store'
import { MicButton, VoiceError } from '../voice/VoiceControls'
import type { MessageVoice } from '@shared/voice'
import { AttachmentChip } from './AttachmentChip'
import { ImageThumb } from './ImageThumb'

type Props = {
  mode: ChatMode
  onModeChange(mode: ChatMode): void
  streaming: boolean
  /** Không gửi được (vd chưa có Claude CLI). Vẫn cho soạn chữ và đính kèm sẵn. */
  disabled: boolean
  /**
   * voice: chữ do máy chép lại từ giọng nói (đánh dấu "🎤 nói").
   * Trả Promise thì nháp chỉ bị xoá khi nó ra `true` (vd trang Dự án: tạo cuộc kèm thư mục lỗi → giữ nguyên chữ đang gõ).
   */
  onSend(text: string, attachmentIds: string[], voice?: MessageVoice): void | Promise<boolean>
  /** Gửi ngay GIF / sticker đã chọn. */
  onSendMedia(media: MediaItem): void
  onStop(): void
  /** Có thẻ chờ duyệt trong cuộc này → chữ gõ vào là câu hỏi về thẻ, gửi được cả khi trợ lý đang chờ. */
  ask?: { onAsk(text: string): void; disabled: boolean }
  /** Chữ gợi ý thay cho mặc định (vd trang dự án: "Cuộc trò chuyện mới trong …"). */
  placeholder?: string
  /** Nháp của cuộc nào (id cuộc / "new" / "new:<dự án>") — chữ + đính kèm giữ theo cuộc, không mất khi đổi trang. */
  draftKey: string
  /** Nút thêm cạnh nút đính kèm (vd trang Dự án: chọn thư mục cho cuộc sắp tạo). */
  tools?: ReactNode
  /** Dòng trên ô chữ (vd thư mục đã chọn cho cuộc sắp tạo). */
  top?: ReactNode
}

const NO_FILES: Attachment[] = []
const NO_PROBLEMS: { name?: string; reason: string }[] = []

export function Composer({
  mode,
  onModeChange,
  streaming,
  disabled,
  onSend,
  onSendMedia,
  onStop,
  ask,
  placeholder,
  draftKey,
  tools,
  top
}: Props) {
  const { t } = useTranslation('chat')
  const name = usePreferences((s) => s.assistant.name)
  const text = useDrafts((s) => s.drafts[draftKey]?.text ?? '')
  // Khoá mới nhất cho các callback đăng ký một lần (giọng nói, "Soạn" từ Ctrl+K).
  const keyRef = useRef(draftKey)
  useEffect(() => {
    keyRef.current = draftKey
  }, [draftKey])
  const setText = (value: string | ((prev: string) => string)): void => {
    const key = keyRef.current
    const prev = useDrafts.getState().drafts[key]?.text ?? ''
    useDrafts.getState().setText(key, typeof value === 'function' ? value(prev) : value)
  }
  const box = useRef<HTMLTextAreaElement>(null)
  // Chế độ "điền vào ô nhập": chữ chép lời vào ô để bạn sửa; gửi đi vẫn đánh dấu là giọng nói.
  const pendingVoice = useRef<MessageVoice | null>(null)
  useEffect(
    () =>
      useVoice.subscribe((s) => {
        if (!s.draft) return
        const d = s.takeDraft()
        if (!d) return
        pendingVoice.current = d.voice
        setText((prev) => (prev.trim() ? `${prev.trim()} ${d.text}` : d.text))
        requestAnimationFrame(() => box.current?.focus())
      }),
    []
  )

  // Cửa sổ tìm kiếm → "Soạn" (Tab): chữ đang gõ thành tin nhắn mới trong ô nhập (chưa gửi).
  useEffect(() => {
    const fill = (): void => {
      const value = useComposeText.getState().takeText()
      if (value === null) return
      // "Soạn" luôn là tin nhắn cho CUỘC MỚI: ghi vào nháp "new" (lúc này cuộc đang mở có thể chưa kịp đổi sang mới).
      useDrafts.getState().setText(newDraftKey(), value)
      requestAnimationFrame(() => {
        const el = box.current
        el?.focus()
        el?.setSelectionRange(value.length, value.length)
      })
    }
    fill()
    return useComposeText.subscribe((s) => {
      if (s.text !== null) fill()
    })
  }, [])

  // Emoji chọn trong bộ chọn: tính vào Gần đây ngay (như bàn phím điện thoại) và nhớ lại để lúc gửi không tính trùng.
  const recordEmoji = useRecent((s) => s.recordEmoji)
  const picked = useRef<string[]>([])
  // Emoji chèn vào đúng vị trí con trỏ.
  const insertEmoji = (emoji: string): void => {
    recordEmoji([emoji])
    picked.current.push(emoji)
    const el = box.current
    const start = el?.selectionStart ?? text.length
    const end = el?.selectionEnd ?? text.length
    setText(text.slice(0, start) + emoji + text.slice(end))
    requestAnimationFrame(() => {
      el?.focus()
      el?.setSelectionRange(start + emoji.length, start + emoji.length)
    })
  }
  const items = useDrafts((s) => s.files[draftKey] ?? NO_FILES)
  const problems = useDrafts((s) => s.problems[draftKey] ?? NO_PROBLEMS)
  const busy = useDrafts((s) => !!s.busy[draftKey])
  const addFiles = (files: File[]): Promise<void> => useDrafts.getState().addFiles(draftKey, files)
  const addFromClipboard = (): Promise<void> => useDrafts.getState().addFromClipboard(draftKey)
  const pick = (): Promise<void> => useDrafts.getState().pick(draftKey)
  const remove = (id: string): void => useDrafts.getState().removeFile(draftKey, id)

  const canSend = !streaming && !disabled && !busy && (text.trim().length > 0 || items.length > 0)
  const canAsk = !!ask && !ask.disabled && !disabled && text.trim().length > 0

  const submit = (): void => {
    if (ask) {
      if (!canAsk) return
      ask.onAsk(text.trim())
      setText('')
      return
    }
    if (!canSend) return
    // Có file đính kèm thì gửi như tin thường (tin giọng nói chỉ gồm chữ).
    const voice = items.length === 0 ? (pendingVoice.current ?? undefined) : undefined
    pendingVoice.current = null
    // Emoji gõ thẳng (vd bảng emoji Win + .) cũng tính vào Gần đây — trừ những cái đã tính lúc chọn.
    const left = [...picked.current]
    const typed = extractEmojis(text).filter((e) => {
      const i = left.indexOf(e)
      if (i < 0) return true
      left.splice(i, 1)
      return false
    })
    picked.current = []
    recordEmoji(typed)
    const key = draftKey
    const sent = onSend(
      text.trim(),
      items.map((a) => a.id),
      voice
    )
    // Gửi xong: xoá nháp của ĐÚNG cuộc vừa gửi (cuộc "new" sẽ thành cuộc thật — nháp "new" cũng xoá).
    if (sent instanceof Promise) void sent.then((ok) => ok && useDrafts.getState().clear(key))
    else useDrafts.getState().clear(key)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      submit()
    }
  }

  // Ctrl+V: có chữ → dán chữ như cũ; có ảnh / file → đính kèm.
  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>): void => {
    const kind = pasteKind(e.clipboardData)
    if (kind === 'text') return
    e.preventDefault()
    if (kind === 'files') void addFiles(Array.from(e.clipboardData.files))
    else void addFromClipboard()
  }

  const problemText = (p: { name?: string; reason: string }): string =>
    p.reason === 'too_many'
      ? t('attach.tooMany', { max: MAX_ATTACHMENTS })
      : t('attach.rejected', {
          name: p.name ?? '',
          reason: t(`attach.reasons.${p.reason}`, { defaultValue: p.reason })
        })

  const images = items.filter((a) => a.mimeType.startsWith('image/'))
  const files = items.filter((a) => !a.mimeType.startsWith('image/'))

  return (
    <div
      className="rounded-xl border bg-card p-2 shadow-sm focus-within:ring-2 focus-within:ring-primary/30"
      data-testid="composer"
    >
      {(items.length > 0 || busy) && (
        <div className="flex flex-wrap items-end gap-2 px-1 pt-1.5" data-testid="draft-attachments">
          {images.map((a) => (
            <ImageThumb key={a.id} attachment={a} onRemove={() => remove(a.id)} />
          ))}
          {files.map((a) => (
            <AttachmentChip key={a.id} attachment={a} onRemove={() => remove(a.id)} />
          ))}
          {busy && (
            <Loader2
              className="mb-1 size-4 animate-spin text-muted-foreground"
              aria-label={t('attach.adding')}
            />
          )}
        </div>
      )}
      {problems.length > 0 && (
        <ul className="px-2 pt-1 text-xs text-destructive" data-testid="attach-problems">
          {problems.map((p, i) => (
            <li key={i}>{problemText(p)}</li>
          ))}
        </ul>
      )}
      <VoiceError />
      {top}
      <Textarea
        ref={box}
        aria-label={ask ? t('approvals.askPlaceholder') : (placeholder ?? t('placeholder', { name }))}
        className="max-h-48 min-h-14 border-0 focus-visible:ring-0"
        placeholder={ask ? t('approvals.askPlaceholder') : (placeholder ?? t('placeholder', { name }))}
        data-ask-mode={ask ? 'true' : undefined}
        value={text}
        rows={2}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
      />
      <div className="flex items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-1">
          <Select
            aria-label={t('mode.label')}
            className="h-8 w-auto text-xs"
            value={mode}
            disabled={streaming}
            onChange={(e) => onModeChange(e.target.value as ChatMode)}
          >
            {CHAT_MODES.map((m) => (
              <option key={m} value={m}>
                {t(`mode.${m}`)}
              </option>
            ))}
          </Select>
          <Button
            variant="ghost"
            size="icon-sm"
            title={t('attach.button')}
            aria-label={t('attach.button')}
            disabled={streaming || busy || items.length >= MAX_ATTACHMENTS}
            onClick={() => void pick()}
          >
            <Paperclip />
          </Button>
          {tools}
          <MicButton disabled={streaming || disabled} />
          <ExpressPicker
            disabled={streaming || disabled}
            onEmoji={insertEmoji}
            onMedia={onSendMedia}
          />
          {/* Quyền xem màn hình không phụ thuộc việc gửi tin được hay không — luôn phải tắt được. */}
          <ScreenAccessToggle />
        </div>
        {ask ? (
          <div className="flex items-center gap-2">
            {streaming && (
              <Button size="sm" variant="outline" onClick={onStop}>
                <Square />
                {t('stop')}
              </Button>
            )}
            <Button size="sm" onClick={submit} disabled={!canAsk} data-testid="composer-ask">
              <MessageCircleQuestion />
              {t('approvals.askSend')}
            </Button>
          </div>
        ) : streaming ? (
          <Button size="sm" variant="outline" onClick={onStop}>
            <Square />
            {t('stop')}
          </Button>
        ) : (
          <Button size="sm" onClick={submit} disabled={!canSend}>
            <Send />
            {t('send')}
          </Button>
        )}
      </div>
    </div>
  )
}
