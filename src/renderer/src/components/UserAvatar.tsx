import { Avatar } from '@renderer/components/ui/avatar'

type Person = { display_name: string; avatar_url: string | null } | null | undefined

/** Avatar thành viên: ảnh GitHub nếu có, không thì chữ cái đầu (dùng `Avatar` của bộ giao diện chung). */
export function UserAvatar({ user, className }: { user: Person; className?: string }) {
  return <Avatar name={user?.display_name ?? ''} src={user?.avatar_url} className={className} />
}
