// 画面14：クラブ管理者の追加・解除の表示ロジック（画面にも通信にも依存しない）

/** 組織の中の役割。teacher は学習教室だけ（仕様書 v1.9 11-1） */
export type MemberRole = 'club_admin' | 'teacher'
export type ClubAdmin = { userId: string; email: string; displayName: string | null; memberRole?: MemberRole }

export function roleLabel(role: MemberRole | undefined): string {
  return role === 'teacher' ? '講師' : '管理者'
}

export const ADMIN_NAME_MAX = 20
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase()
}

/** 追加フォームの入力の問題。なければ null */
export function addProblem(emailRaw: string, nameRaw: string): string | null {
  const email = normalizeEmail(emailRaw)
  if (email === '') return 'メールアドレスを入力してください'
  if (email.length > 254 || !EMAIL.test(email)) return 'メールアドレスの形式を確認してください'
  if ([...nameRaw.trim()].length > ADMIN_NAME_MAX) return `表示名は${ADMIN_NAME_MAX}文字までです`
  return null
}

export function adminLabel(a: ClubAdmin): string {
  return a.displayName ? `${a.displayName}（${a.email}）` : a.email
}

export const ADD_DONE = '追加しました。本人が管理画面で、このメールアドレスにログインリンクを送ると入れます。'

export function adminErrorMessage(e: unknown): string {
  const text = e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : ''
  const table: Record<string, string> = {
    invalid_email: 'メールアドレスの形式を確認してください。',
    invalid_name: `表示名は${ADMIN_NAME_MAX}文字までです。`,
    not_allowed: 'このメールアドレスは、生徒または運営として登録されているため、クラブ管理者にできません。',
    already_admin: 'このメールアドレスは、すでにこの組織で同じ役割です。',
    other_club: 'このメールアドレスは、ほかのクラブ・教室に所属しています（1人が同時に所属できる組織は1つです）。先にそのクラブから解除してください。',
    not_found: '解除する管理者が見つかりませんでした。画面を開き直してください。',
    forbidden: 'クラブ管理者を変えられるのは運営だけです。',
    teacher_needs_classroom: '講師は学習教室にだけ置けます。',
  }
  for (const [k, v] of Object.entries(table)) if (text.includes(k)) return v
  return '保存できませんでした。通信を確認して、もう一度お試しください。'
}
