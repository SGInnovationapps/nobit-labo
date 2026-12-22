// 教材のビューアー（仕様書 v2.0 12-2）の表示ロジック。画面にも通信にも依存しない純粋な関数。

/** 拡大の段階（画面の幅に合わせたときを 1 とする） */
export const ZOOMS = [1, 1.5, 2] as const
export type Zoom = (typeof ZOOMS)[number]

export function zoomIn(z: Zoom): Zoom {
  return ZOOMS[Math.min(ZOOMS.indexOf(z) + 1, ZOOMS.length - 1)]
}

export function zoomOut(z: Zoom): Zoom {
  return ZOOMS[Math.max(ZOOMS.indexOf(z) - 1, 0)]
}

/** 1〜pageCount に収める */
export function clampPage(page: number | null, pageCount: number): number {
  if (page === null || !Number.isFinite(page) || pageCount < 1) return 1
  return Math.min(Math.max(1, Math.round(page)), pageCount)
}

/**
 * 今見ているページ：画面の縦の真ん中にかかっているページ。
 * tops はページの上端の位置（並び順）、center は画面の真ん中の位置
 */
export function pageAt(tops: ReadonlyArray<number>, center: number): number {
  let page = 1
  for (let i = 0; i < tops.length; i++) {
    if (tops[i] <= center) page = i + 1
    else break
  }
  return page
}

/**
 * キャンバスの画素の倍率。細かい文字が読めるように端末の倍率（2まで）で描くが、
 * スマホのメモリを使いすぎないよう、1ページの画素数を maxPixels までにする
 */
export function renderScale(cssWidth: number, cssHeight: number, deviceRatio: number, maxPixels = 4_000_000): number {
  const ratio = Math.min(Math.max(deviceRatio, 1), 2)
  const pixels = cssWidth * cssHeight * ratio * ratio
  if (pixels <= maxPixels || pixels === 0) return ratio
  return Math.max(1, Math.sqrt(maxPixels / (cssWidth * cssHeight)))
}

/** 「3 / 8」 */
export function pageLabel(page: number, pageCount: number | null): string {
  return pageCount === null ? '' : `${page} / ${pageCount}`
}

/** 開けなかったときの文 */
export function viewerErrorMessage(e: unknown): string {
  const text = e instanceof Error ? `${e.name} ${e.message}` : typeof e === 'object' && e !== null && 'message' in e ? String((e as { message: unknown }).message) : ''
  if (text.includes('material_not_found')) return 'この教材はもう開けません。先生に伝えてください。'
  if (/InvalidPDF|Invalid PDF/i.test(text)) return 'このファイルは開けませんでした。先生に伝えてください。'
  return '教材を開けませんでした。通信を確認して、もう一度お試しください。'
}
