import liff from '@line/liff'
import { supabase } from '../lib/supabase'

// 課題に添えた PDF 教材（仕様書 v2.0 12-2）。開くたびに、短い間だけ有効なリンクを作る

const BUCKET = 'materials'
/** 表示用のリンクの有効時間（秒）。ファイルは開いたときに一度に読む */
const VIEW_SECONDS = 300

export type OpenedMaterial = {
  materialId: string
  title: string
  path: string
  allowDownload: boolean
  /** 前回最後に見たページ（はじめては null） */
  lastPage: number | null
  url: string
}

/** 開いた記録を残して、表示用のリンクを作る。開いただけでは学習の記録にならない */
export async function openMaterial(userTaskId: string): Promise<OpenedMaterial> {
  const { data, error } = await supabase.rpc('open_material', { p_user_task_id: userTaskId })
  if (error) throw error
  const r = data as { material_id: string; title: string; path: string; allow_download: boolean; last_page: number | null }
  const signed = await supabase.storage.from(BUCKET).createSignedUrl(r.path, VIEW_SECONDS)
  if (signed.error) throw signed.error
  return {
    materialId: r.material_id,
    title: r.title,
    path: r.path,
    allowDownload: r.allow_download === true,
    lastPage: typeof r.last_page === 'number' ? r.last_page : null,
    url: signed.data.signedUrl,
  }
}

/** 最後に見たページを残す（講師の進捗表に出る）。失敗しても読むことは続ける */
export async function noteMaterialPage(userTaskId: string, page: number, pageCount: number): Promise<void> {
  const { error } = await supabase.rpc('note_material_page', { p_user_task_id: userTaskId, p_page: page, p_page_count: pageCount })
  if (error) console.error(error)
}

/** ダウンロード・印刷が許可された教材を、端末のブラウザで開く（保存・印刷はそちらで） */
export async function openMaterialFile(path: string, title: string): Promise<void> {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 60, { download: `${title}.pdf` })
  if (error) throw error
  // LINE の中では、端末のブラウザで開く（LINE の中のブラウザは保存・印刷ができないことがある）
  let inLine = false
  try {
    inLine = liff.isInClient()
  } catch {
    inLine = false
  }
  if (inLine) liff.openWindow({ url: data.signedUrl, external: true })
  else window.open(data.signedUrl, '_blank', 'noopener')
}
