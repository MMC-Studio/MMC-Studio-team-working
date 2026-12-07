import { create } from 'zustand'

export type ToastTone = 'default' | 'success' | 'error'
export type ToastItem = { id: number; message: string; tone: ToastTone }

/** Thông báo tự tắt sau ~4 giây. Lỗi giữ lâu hơn (8 giây, như lỗi lưu đồng bộ) để kịp đọc. */
export const TOAST_MS = { default: 4_000, success: 4_000, error: 8_000 } as const
/** Hiện tối đa ngần này thông báo; cái cũ nhất bị đẩy ra. */
export const TOAST_MAX = 3

type ToastState = {
  items: ToastItem[]
  show(message: string, tone?: ToastTone): number
  dismiss(id: number): void
}

let nextId = 1
const timers = new Map<number, ReturnType<typeof setTimeout>>()

export const useToasts = create<ToastState>((set, get) => ({
  items: [],
  show(message, tone = 'default') {
    const id = nextId++
    const items = [...get().items, { id, message, tone }]
    for (const old of items.slice(0, Math.max(0, items.length - TOAST_MAX))) clearTimeout(timers.get(old.id))
    set({ items: items.slice(-TOAST_MAX) })
    timers.set(
      id,
      setTimeout(() => get().dismiss(id), TOAST_MS[tone])
    )
    return id
  },
  dismiss(id) {
    clearTimeout(timers.get(id))
    timers.delete(id)
    set({ items: get().items.filter((t) => t.id !== id) })
  }
}))

/** Hiện thông báo nổi góc dưới phải, vd `toast(t('saved'), 'success')`. Chữ đã qua i18next. */
export function toast(message: string, tone?: ToastTone): number {
  return useToasts.getState().show(message, tone)
}
