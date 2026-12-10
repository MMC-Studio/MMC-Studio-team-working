import type { AccountScope } from '../memory/accountScope'
import { TeamDataBridge } from '../team/bridge'
import type { BootEnv } from './context'

/** Mảng team (Dev B): cầu dữ liệu team cho trợ lý — main hỏi renderer, không giữ key hay phiên Supabase. */
export function createTeamData(env: BootEnv, accountScope: Pick<AccountScope, 'current'>): TeamDataBridge {
  return new TeamDataBridge({
    getWindow: env.getWindow,
    getAccount: () => accountScope.current,
    log: env.log
  })
}
