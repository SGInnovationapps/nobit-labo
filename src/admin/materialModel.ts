// 教材の棚（画面20 教材）の表示・入力ロジック。画面にも通信にも依存しない純粋な関数。仕様書 v2.0 12-2

/** 1ファイルの上限（確定 2026-12-22：PDF だけ・10MB） */
export const MATERIAL_MAX_BYTES = 10 * 1024 * 1024
export const MATERIAL_TITLE_MAX = 60

export type Material = {
  id: string
  /** null は運営の教材（全組織で使える） */
  clubId: string | null
  title: string
  subject: string | null
  storagePath: string
  fileSize: number | null
  allowDownload: boolean
  createdAt: string
}

const str = (v: unknown): string | null => (typeof v === 'string' ? v : null)

export function parseMaterials(rows: unknown): Material[] {
  if (!Array.isArray(rows)) return []
  return (rows as Array<Record<string, unknown>>).map((r) => ({
    id: String(r.id),
    clubId: str(r.club_id),
    title: String(r.title ?? ''),
    subject: str(r.subject),
    storagePath: String(r.storage_path ?? ''),
    fileSize: typeof r.file_size === 'number' ? r.file_size : null,
    allowDownload: r.allow_download === true,
    createdAt: String(r.created_at ?? ''),
  }))
}

/** 「1.2 MB」「340 KB」 */
export function sizeLabel(bytes: number | null): string {
  if (bytes === null) return '—'
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

/** ファイル名から教材の名前の初期値（拡張子を除き、60字まで） */
export function titleFromFileName(name: string): string {
  return [...name.replace(/\.pdf$/i, '').replace(/[_]+/g, ' ').trim()].slice(0, MATERIAL_TITLE_MAX).join('')
}

/** 選んだファイルの確かめ。問題がなければ null */
export function fileError(file: { name: string; type: string; size: number } | null): string | null {
  if (!file) return 'PDF ファイルを選んでください'
  const isPdf = file.type === 'application/pdf' || (file.type === '' && /\.pdf$/i.test(file.name))
  if (!isPdf) return 'PDF ファイルだけ登録できます'
  if (file.size === 0) return 'ファイルが空です'
  if (file.size > MATERIAL_MAX_BYTES) return `10MB までです（このファイルは ${sizeLabel(file.size)}）`
  return null
}

export type MaterialDraft = {
  title: string
  subject: string
  allowDownload: boolean
  rightsConfirmed: boolean
  /** 運営だけ：全組織で使える教材にする */
  common: boolean
}

export function emptyMaterialDraft(): MaterialDraft {
  return { title: '', subject: '', allowDownload: false, rightsConfirmed: false, common: false }
}

export type MaterialErrors = Partial<Record<'file' | 'title' | 'rights', string>>

export function validateMaterial(d: MaterialDraft, file: { name: string; type: string; size: number } | null): MaterialErrors {
  const e: MaterialErrors = {}
  const fe = fileError(file)
  if (fe) e.file = fe
  const title = d.title.trim()
  if (title === '') e.title = '名前を入れてください'
  else if ([...title].length > MATERIAL_TITLE_MAX) e.title = `名前は${MATERIAL_TITLE_MAX}字までです`
  if (!d.rightsConfirmed) e.rights = '確認にチェックを入れてください'
  return e
}

/** 課題のフォームの「教材」の選択肢：この教室の教材を先に、運営の教材をあとに */
export function materialOptions(list: ReadonlyArray<Material>): Array<{ id: string; label: string }> {
  const own = list.filter((m) => m.clubId !== null)
  const common = list.filter((m) => m.clubId === null)
  return [
    ...own.map((m) => ({ id: m.id, label: m.title })),
    ...common.map((m) => ({ id: m.id, label: `${m.title}（運営の教材）` })),
  ]
}

const MESSAGES: Record<string, string> = {
  rights_not_confirmed: '著作権の確認にチェックを入れてください。',
  invalid_material: '名前か教科を確かめてください。',
  forbidden: 'この教材を変える権限がありません。',
  material_not_found: '教材が見つかりません。画面を読み直してください。',
  file_missing: 'ファイルを上げられませんでした。もう一度お試しください。',
  file_too_large: '10MB までです。',
}

/** 教材の登録・変更の失敗を、画面の文にする */
export function materialErrorMessage(e: unknown): string {
  const text = e instanceof Error ? e.message : typeof e === 'object' && e !== null && 'message' in e ? String((e as { message: unknown }).message) : ''
  for (const [key, message] of Object.entries(MESSAGES)) if (text.includes(key)) return message
  if (/exceeded|too large|413|maximum allowed size/i.test(text)) return '10MB までです。'
  if (/mime|content type/i.test(text)) return 'PDF ファイルだけ登録できます。'
  return '保存できませんでした。通信を確認して、もう一度お試しください。'
}
