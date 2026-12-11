import { api } from './api'
import { supabase } from './supabase'
import { answerTeamDataRequest } from './teamDataResponder'
import { useAuth } from '@renderer/stores/auth'
import { useTeam } from '@renderer/stores/team'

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
    }).then((response) => api.teamData.respond(response))
  })
}
