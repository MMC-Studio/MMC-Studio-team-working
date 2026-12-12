import type { TeamDataRequestMessage } from '@shared/teamData'
import { api } from './api'
import { supabase } from './supabase'
import { answerTeamDataRequest } from './teamDataResponder'
import { useAuth } from '@renderer/stores/auth'
import { useTeam } from '@renderer/stores/team'

/**
 * Main từ chối gói trả lời (vd `invalid_input` khi gói sai khuôn) → gửi lại một gói lỗi tối giản cùng `id` / `uid`,
 * để main kết thúc yêu cầu NGAY thay vì trợ lý chờ 10 giây ra `timeout`. Gói này cũng hỏng (vd cửa sổ đang đóng)
 * → bỏ qua, main vẫn tự ra `timeout`. Không ghi nội dung kết quả hay lỗi vào đâu (có thể chứa tên task / người).
 */
function reportRejected(message: TeamDataRequestMessage): Promise<void> {
  return api.teamData
    .respond({ id: message.id, uid: message.uid, result: { ok: false, error: 'invalid_response' } })
    .catch(() => undefined)
}

/**
 * Đăng ký responder của cầu dữ liệu team (B0.1c) — gọi MỘT lần lúc app khởi động (`teamFeature.setup`).
 * Mỗi yêu cầu đọc phiên / team hiện tại ngay lúc trả lời, nên đổi tài khoản / team không cần đăng ký lại.
 */
export function startTeamDataResponder(): () => void {
  return api.teamData.onRequest((message) => {
    void answerTeamDataRequest(message, {
      getClient: () => supabase,
      getUid: () => useAuth.getState().session?.user.id ?? null,
      getTeamId: () => useTeam.getState().currentTeamId
    })
      .then((response) => api.teamData.respond(response))
      .catch(() => reportRejected(message))
  })
}
