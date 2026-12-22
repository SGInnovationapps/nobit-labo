import { useCallback, useEffect, useRef, useState } from 'react'
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { noteMaterialPage, openMaterial, openMaterialFile } from './materialApi'
import type { OpenedMaterial } from './materialApi'
import { clampPage, pageAt, pageLabel, renderScale, viewerErrorMessage, zoomIn, zoomOut, ZOOMS } from './materialViewModel'
import type { Zoom } from './materialViewModel'

type Props = {
  /** ホームの課題の行（user_tasks の id） */
  userTaskId: string
  /** 読み終えたあとの操作（完了・クイズを解く）。完了した課題では出さない */
  action?: { label: string; onClick: () => void; disabled?: boolean } | null
  onClose: () => void
  /** 画面の確認用：通信せずに、この PDF を開く */
  preview?: OpenedMaterial
}

type Phase =
  | { at: 'loading' }
  | { at: 'error'; message: string }
  | { at: 'ready'; material: OpenedMaterial; doc: PDFDocumentProxy; ratio: number }

/** pdf.js は教材を開いたときだけ読む（ホームを軽く保つ） */
async function loadPdf(url: string): Promise<PDFDocumentLoadingTask> {
  const [pdfjs, worker] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
  ])
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  return pdfjs.getDocument({
    url,
    // 日本語のフォントを埋め込んでいない PDF のための対応表など（vite.config.ts で /pdfjs/ に置く）
    cMapUrl: '/pdfjs/cmaps/',
    standardFontDataUrl: '/pdfjs/standard_fonts/',
    wasmUrl: '/pdfjs/wasm/',
    iccUrl: '/pdfjs/iccs/',
    // リンクは短い間だけ有効なので、最初に一度で読む
    disableRange: true,
    disableStream: true,
    enableXfa: false,
  })
}

/**
 * 課題に添えた PDF 教材を、アプリの中で読む（仕様書 v2.0 12-2）。LINE の中でも PWA でも同じ見た目にするため pdf.js で描く。
 * 前回のページから開き、見たページを講師の進捗表に残す。開いただけでは学習の記録にならない（完了は下のボタンから）
 */
export function MaterialViewer({ userTaskId, action, onClose, preview }: Props) {
  const [phase, setPhase] = useState<Phase>({ at: 'loading' })
  const [page, setPage] = useState(1)
  const [zoom, setZoom] = useState<Zoom>(1)
  const [width, setWidth] = useState(0)
  const [downloadError, setDownloadError] = useState<string | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const pageEls = useRef<Array<HTMLDivElement | null>>([])
  const saved = useRef<number | null>(null)
  const restored = useRef(false)

  // 開く
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let alive = true
    let loading: PDFDocumentLoadingTask | null = null
    void (async () => {
      try {
        const material = preview ?? (await openMaterial(userTaskId))
        loading = await loadPdf(material.url)
        const doc = await loading.promise
        const first = await doc.getPage(1)
        const vp = first.getViewport({ scale: 1 })
        if (!alive) return
        saved.current = material.lastPage
        setPage(clampPage(material.lastPage, doc.numPages))
        setPhase({ at: 'ready', material, doc, ratio: vp.height / vp.width })
      } catch (e) {
        console.error(e)
        if (alive) setPhase({ at: 'error', message: viewerErrorMessage(e) })
      }
    })()
    return () => {
      alive = false
      void loading?.destroy()
    }
  }, [userTaskId, preview, attempt])

  // 画面の幅（ページの幅の基準）
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    const measure = () => setWidth(Math.min(el.clientWidth - 24, 900))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [phase.at])

  const pageCount = phase.at === 'ready' ? phase.doc.numPages : null

  // 前回のページへ（最初の1回だけ）
  useEffect(() => {
    if (phase.at !== 'ready' || width === 0 || restored.current) return
    restored.current = true
    const target = pageEls.current[page - 1]
    if (target && scroller.current && page > 1) scroller.current.scrollTop = target.offsetTop - 8
  }, [phase.at, width, page])

  // 今見ているページを数える
  const onScroll = useCallback(() => {
    const el = scroller.current
    if (!el || pageCount === null) return
    const tops = pageEls.current.slice(0, pageCount).map((p) => p?.offsetTop ?? Number.POSITIVE_INFINITY)
    setPage(pageAt(tops, el.scrollTop + el.clientHeight / 2))
  }, [pageCount])

  // 見たページを残す（止まって2秒たったら。同じページは送らない）
  useEffect(() => {
    if (pageCount === null || preview) return
    if (saved.current === page) return
    const t = setTimeout(() => {
      saved.current = page
      void noteMaterialPage(userTaskId, page, pageCount)
    }, 2000)
    return () => clearTimeout(t)
  }, [page, pageCount, userTaskId, preview])

  const close = () => {
    if (pageCount !== null && !preview && saved.current !== page) void noteMaterialPage(userTaskId, page, pageCount)
    onClose()
  }

  const download = async () => {
    if (phase.at !== 'ready') return
    setDownloadError(null)
    try {
      await openMaterialFile(phase.material.path, phase.material.title)
    } catch (e) {
      console.error(e)
      setDownloadError('開けませんでした。通信を確認して、もう一度お試しください。')
    }
  }

  const title = phase.at === 'ready' ? phase.material.title : '教材'
  const pageWidth = Math.round(width * zoom)

  return (
    <div className="mv" role="dialog" aria-modal="true" aria-labelledby="mv-title">
      <header className="mv-head">
        <button type="button" className="pick-close" onClick={close}>‹ 戻る</button>
        <h2 id="mv-title" className="mv-title">{title}</h2>
        <span className="mv-page num" aria-live="polite">{pageLabel(page, pageCount)}</span>
      </header>

      <div className="mv-scroll" ref={scroller} onScroll={onScroll}
        onContextMenu={phase.at === 'ready' && !phase.material.allowDownload ? (e) => e.preventDefault() : undefined}>
        {phase.at === 'loading' && <p className="mv-status" role="status">教材を開いています…</p>}
        {phase.at === 'error' && (
          <div className="mv-status">
            <p role="alert">{phase.message}</p>
            <button type="button" className="btn btn-secondary" onClick={() => { setPhase({ at: 'loading' }); setAttempt((n) => n + 1) }}>もう一度開く</button>
          </div>
        )}
        {phase.at === 'ready' && width > 0 && (
          <div className="mv-pages" style={{ width: pageWidth }}>
            {Array.from({ length: phase.doc.numPages }, (_, i) => (
              <PdfPage key={i} doc={phase.doc} index={i + 1} width={pageWidth} ratio={phase.ratio} root={scroller}
                setRef={(el) => { pageEls.current[i] = el }} />
            ))}
          </div>
        )}
      </div>

      <footer className="mv-foot">
        <div className="mv-zoom" role="group" aria-label="表示の大きさ">
          <button type="button" className="mv-zoom-btn" disabled={zoom === ZOOMS[0]} onClick={() => setZoom(zoomOut(zoom))}>小さく</button>
          <button type="button" className="mv-zoom-btn" disabled={zoom === ZOOMS[ZOOMS.length - 1]} onClick={() => setZoom(zoomIn(zoom))}>大きく</button>
        </div>
        {phase.at === 'ready' && phase.material.allowDownload && (
          <button type="button" className="mv-zoom-btn" onClick={() => void download()}>ダウンロード・印刷</button>
        )}
        {action && (
          <button type="button" className="btn btn-primary mv-action" disabled={action.disabled} onClick={action.onClick}>{action.label}</button>
        )}
        {downloadError && <p className="error mv-foot-error" role="alert">{downloadError}</p>}
      </footer>
    </div>
  )
}

type PageProps = {
  doc: PDFDocumentProxy
  index: number
  width: number
  /** 1ページ目の縦横比（描くまでの仮の高さ） */
  ratio: number
  root: React.RefObject<HTMLDivElement | null>
  setRef: (el: HTMLDivElement | null) => void
}

/** 1ページ。画面に近づいたら描き、幅が変わったら描き直す */
function PdfPage({ doc, index, width, ratio, root, setRef }: PageProps) {
  const box = useRef<HTMLDivElement | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [near, setNear] = useState(index <= 2)
  const [height, setHeight] = useState(Math.round(width * ratio))

  useEffect(() => {
    const el = box.current
    if (!el || near) return
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) setNear(true)
    }, { root: root.current, rootMargin: '800px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [near, root])

  useEffect(() => {
    if (!near || width === 0) return
    let alive = true
    let task: RenderTask | null = null
    void (async () => {
      try {
        const p = await doc.getPage(index)
        const base = p.getViewport({ scale: 1 })
        const cssScale = width / base.width
        const cssHeight = Math.round(base.height * cssScale)
        const px = renderScale(width, cssHeight, window.devicePixelRatio || 1)
        const viewport = p.getViewport({ scale: cssScale * px })
        const c = canvas.current
        if (!alive || !c) return
        setHeight(cssHeight)
        c.width = Math.floor(viewport.width)
        c.height = Math.floor(viewport.height)
        task = p.render({ canvas: c, viewport })
        await task.promise
      } catch (e) {
        if (alive && !(e instanceof Error && e.name === 'RenderingCancelledException')) console.error(e)
      }
    })()
    return () => {
      alive = false
      task?.cancel()
    }
  }, [doc, index, width, near])

  return (
    <div className="mv-page-box" ref={(el) => { box.current = el; setRef(el) }} style={{ height }} aria-label={`${index}ページ`}>
      <canvas ref={canvas} className="mv-canvas" style={{ width, height }} />
    </div>
  )
}
