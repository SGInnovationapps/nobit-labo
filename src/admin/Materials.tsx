import { useCallback, useEffect, useState } from 'react'
import { archiveMaterial, loadMaterials, materialPreviewUrl, orgWord, updateMaterial, uploadMaterial } from './adminApi'
import type { Club } from './adminApi'
import { emptyMaterialDraft, MATERIAL_TITLE_MAX, materialErrorMessage, sizeLabel, titleFromFileName, validateMaterial } from './materialModel'
import type { Material, MaterialDraft, MaterialErrors } from './materialModel'
import { SUBJECTS } from './taskModel'

// 画面20（学習教室の講師・運営）：教材の棚。PDF を登録して、課題（11）に添える。仕様書 v2.0 12-2
// 教室の教材はその教室だけ、運営の教材は全組織で使える。ダウンロード・印刷は教材ごとに許可（初期値は不可）

type ViewProps = {
  word: string
  isOperator: boolean
  materials: Material[]
  loading: boolean
  busy: boolean
  busyId: string | null
  error: string | null
  notice: string | null
  draft: MaterialDraft
  file: File | null
  errors: MaterialErrors
  onDraft: (d: MaterialDraft) => void
  onFile: (f: File | null) => void
  onUpload: () => void
  onPreview: (m: Material) => void
  onToggleDownload: (m: Material) => void
  onArchive: (m: Material) => void
}

export function MaterialsView(p: ViewProps) {
  const [confirmingId, setConfirmingId] = useState<string | null>(null)
  const d = p.draft
  const canManage = (m: Material) => p.isOperator || m.clubId !== null
  const own = p.materials.filter((m) => m.clubId !== null)
  const common = p.materials.filter((m) => m.clubId === null)

  const rows = (list: Material[]) => list.map((m) => (
    <tr key={m.id}>
      <td>
        <p className="adm-name">{m.title}</p>
        <p className="adm-sub">{m.subject ?? '教科なし'}・<span className="num">{sizeLabel(m.fileSize)}</span></p>
      </td>
      <td>
        {canManage(m) ? (
          <label className="mat-toggle">
            <input type="checkbox" checked={m.allowDownload} disabled={p.busyId === m.id} onChange={() => p.onToggleDownload(m)} />
            <span>{m.allowDownload ? '許可' : '不可'}</span>
          </label>
        ) : (
          <span>{m.allowDownload ? '許可' : '不可'}</span>
        )}
      </td>
      <td className="num">{m.createdAt.slice(0, 10).replaceAll('-', '/')}</td>
      <td className="asg-actions">
        {confirmingId === m.id ? (
          <>
            <p className="adm-confirm">新しい課題に添えられなくなります。すでに添えた課題からは、そのまま開けます。</p>
            <button type="button" className="btn btn-secondary" disabled={p.busyId === m.id} onClick={() => { setConfirmingId(null); p.onArchive(m) }}>しまう</button>
            <button type="button" className="btn btn-quiet" onClick={() => setConfirmingId(null)}>やめる</button>
          </>
        ) : (
          <>
            <button type="button" className="btn btn-quiet" onClick={() => p.onPreview(m)} aria-label={`「${m.title}」を見る`}>見る</button>
            {canManage(m) && (
              <button type="button" className="btn btn-quiet" disabled={p.busyId === m.id} onClick={() => setConfirmingId(m.id)} aria-label={`「${m.title}」をしまう`}>しまう</button>
            )}
          </>
        )}
      </td>
    </tr>
  ))

  const table = (list: Material[], label: string) => (
    <table className="asg-list mat-list" aria-label={label}>
      <thead>
        <tr>
          <th scope="col">教材</th>
          <th scope="col">ダウンロード・印刷</th>
          <th scope="col">登録日</th>
          <th scope="col"><span className="sr-only">操作</span></th>
        </tr>
      </thead>
      <tbody>{rows(list)}</tbody>
    </table>
  )

  return (
    <>
      <div className="adm-title-row">
        <div>
          <p className="adm-sub">課題に添える PDF</p>
          <h1 className="adm-h1">教材</h1>
        </div>
      </div>

      {p.notice && <p className="adm-notice" role="status">{p.notice}</p>}
      {p.error && <p className="error" role="alert">{p.error}</p>}

      <div className="asg-layout">
        <section className="asg-panel" aria-label="登録した教材">
          {p.loading ? (
            <p className="muted" role="status">読み込み中…</p>
          ) : (
            <>
              <h2 className="mat-h">{p.word}の教材 <span className="num">{own.length}</span></h2>
              {own.length === 0 ? <p className="muted">まだありません。右のフォームから登録できます。</p> : table(own, `${p.word}の教材`)}
              {common.length > 0 && (
                <>
                  <h2 className="mat-h">運営の教材 <span className="num">{common.length}</span></h2>
                  <p className="adm-sub">どの{p.word}でも課題に添えられます。</p>
                  {table(common, '運営の教材')}
                </>
              )}
            </>
          )}
        </section>

        <form className="asg-panel adm-form asg-form" aria-labelledby="mat-create-h" noValidate onSubmit={(e) => { e.preventDefault(); p.onUpload() }}>
          <h2 id="mat-create-h">教材を登録する</h2>
          <div className="field">
            <label htmlFor="mat-file">PDF ファイル（10MB まで）</label>
            <input id="mat-file" type="file" accept="application/pdf,.pdf" onChange={(e) => p.onFile(e.target.files?.[0] ?? null)} aria-invalid={!!p.errors.file} />
            {p.file && !p.errors.file && <p className="adm-hint muted">{p.file.name}・<span className="num">{sizeLabel(p.file.size)}</span></p>}
            {p.errors.file && <p className="error">{p.errors.file}</p>}
          </div>
          <div className="asg-grid-2">
            <div className="field">
              <label htmlFor="mat-title">名前</label>
              <input id="mat-title" type="text" maxLength={MATERIAL_TITLE_MAX} value={d.title} placeholder="例：一次関数のまとめ" onChange={(e) => p.onDraft({ ...d, title: e.target.value })} aria-invalid={!!p.errors.title} />
              {p.errors.title && <p className="error">{p.errors.title}</p>}
            </div>
            <div className="field">
              <label htmlFor="mat-subject">教科</label>
              <select id="mat-subject" value={d.subject} onChange={(e) => p.onDraft({ ...d, subject: e.target.value })}>
                <option value="">指定しない</option>
                {SUBJECTS.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          </div>
          <label className="mat-check">
            <input type="checkbox" checked={d.allowDownload} onChange={(e) => p.onDraft({ ...d, allowDownload: e.target.checked })} />
            <span>生徒のダウンロード・印刷を許可する<span className="adm-sub mat-check-sub">許可しないときは、アプリの中で見るだけになります（あとから変えられます）</span></span>
          </label>
          {p.isOperator && (
            <label className="mat-check">
              <input type="checkbox" checked={d.common} onChange={(e) => p.onDraft({ ...d, common: e.target.checked })} />
              <span>運営の教材にする<span className="adm-sub mat-check-sub">すべてのクラブ・教室で課題に添えられます</span></span>
            </label>
          )}
          <label className="mat-check mat-rights">
            <input type="checkbox" checked={d.rightsConfirmed} onChange={(e) => p.onDraft({ ...d, rightsConfirmed: e.target.checked })} aria-invalid={!!p.errors.rights} />
            <span>
              自作の教材か、生徒への配信の許諾がある教材です
              <span className="adm-sub mat-check-sub">市販の問題集や参考書をスキャンして配ることは、学習教室では原則としてできません（著作権法35条は営利の教室には当てはまりません）。</span>
            </span>
          </label>
          {p.errors.rights && <p className="error">{p.errors.rights}</p>}
          <div className="asg-submit">
            <p className="muted adm-hint">ファイルは非公開の場所に置き、生徒が開くたびに短い間だけ使えるリンクを作ります。開いた時刻とページは「課題の進捗」に出ます。</p>
            <button type="submit" className="btn btn-primary" disabled={p.busy}>{p.busy ? '登録しています…' : '登録する'}</button>
          </div>
        </form>
      </div>
    </>
  )
}

const LOAD_FAIL = '読み込めませんでした。通信を確認して、もう一度お試しください。'

export default function MaterialsPage({ club, isOperator }: { club: Club; isOperator: boolean }) {
  const [materials, setMaterials] = useState<Material[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [draft, setDraft] = useState<MaterialDraft>(emptyMaterialDraft)
  const [file, setFile] = useState<File | null>(null)
  const [errors, setErrors] = useState<MaterialErrors>({})
  // 登録したら、ファイルの欄を空に戻す
  const [formKey, setFormKey] = useState(0)

  const load = useCallback(async () => {
    try {
      setMaterials(await loadMaterials(club.id))
      setError(null)
    } catch (e) {
      console.error(e)
      setError(LOAD_FAIL)
    } finally {
      setLoading(false)
    }
  }, [club.id])

  useEffect(() => {
    void load()
  }, [load])

  function onFile(f: File | null) {
    setFile(f)
    setErrors((e) => ({ ...e, file: undefined }))
    // 名前が空なら、ファイル名を初期値にする
    if (f && draft.title.trim() === '') setDraft((d) => ({ ...d, title: titleFromFileName(f.name) }))
  }

  async function onUpload() {
    const e = validateMaterial(draft, file)
    setErrors(e)
    if (Object.keys(e).length > 0 || !file) return
    setBusy(true)
    setNotice(null)
    setError(null)
    try {
      await uploadMaterial(draft.common && isOperator ? null : club.id, draft, file)
      setNotice(`「${draft.title.trim()}」を登録しました。「課題」のフォームで添えられます。`)
      setDraft(emptyMaterialDraft())
      setFile(null)
      setFormKey((k) => k + 1)
      await load()
    } catch (err) {
      console.error(err)
      setError(materialErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function onToggleDownload(m: Material) {
    setBusyId(m.id)
    setNotice(null)
    setError(null)
    try {
      await updateMaterial({ id: m.id, title: m.title, subject: m.subject, allowDownload: !m.allowDownload })
      setNotice(`「${m.title}」のダウンロード・印刷を${m.allowDownload ? '不可' : '許可'}にしました。`)
      await load()
    } catch (err) {
      console.error(err)
      setError(materialErrorMessage(err))
    } finally {
      setBusyId(null)
    }
  }

  async function onArchive(m: Material) {
    setBusyId(m.id)
    setNotice(null)
    setError(null)
    try {
      await archiveMaterial(m.id)
      setNotice(`「${m.title}」をしまいました。`)
      await load()
    } catch (err) {
      console.error(err)
      setError(materialErrorMessage(err))
    } finally {
      setBusyId(null)
    }
  }

  async function onPreview(m: Material) {
    // ポップアップを止められないよう、先に窓を開けてからリンクを入れる
    const w = window.open('', '_blank')
    try {
      const url = await materialPreviewUrl(m.storagePath)
      if (w) w.location.href = url
      else window.location.href = url
    } catch (err) {
      console.error(err)
      w?.close()
      setError('教材を開けませんでした。通信を確認して、もう一度お試しください。')
    }
  }

  return (
    <MaterialsView
      key={formKey}
      word={orgWord(club)}
      isOperator={isOperator}
      materials={materials}
      loading={loading}
      busy={busy}
      busyId={busyId}
      error={error}
      notice={notice}
      draft={draft}
      file={file}
      errors={errors}
      onDraft={setDraft}
      onFile={onFile}
      onUpload={() => void onUpload()}
      onPreview={(m) => void onPreview(m)}
      onToggleDownload={(m) => void onToggleDownload(m)}
      onArchive={(m) => void onArchive(m)}
    />
  )
}
