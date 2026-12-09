import { useCallback, useEffect, useState } from 'react'
import { jstDate } from '../home/homeModel'
import { createAssignment, endAssignment, loadAssignmentBoard } from './adminApi'
import type { Club } from './adminApi'
import { orgWord } from './adminApi'
import {
  assignmentStatus, columnCount, DAILY_TASK_COINS_CAP, dueLabel, emptyAssignment, gradeLabel, groupAssignments, NOTE_MAX, recipientsLabel,
  TEACHER_TASK_COINS, typeLabel, validateAssignment,
} from './assignmentModel'
import type { Assignment, AssignmentBoard, AssignmentDraft, AssignmentErrors, Audience } from './assignmentModel'
import { RECURRENCES, STATUS_LABEL, SUBJECTS, TASK_GRADES } from './taskModel'
import type { TaskStatus } from './taskModel'

// 画面11（学習教室の講師）：課題の一覧と、課題を出すフォーム。仕様書 v1.9 11-2
// 種類は当面「完了報告」だけ（4択クイズは後の段階）

type ViewProps = {
  clubName: string
  word: string
  board: AssignmentBoard
  today: string
  busy: boolean
  busyId: string | null
  error: string | null
  notice: string | null
  /** 出した課題を終えられるか（講師は自分たちの課題だけ。運営はすべて） */
  canEnd: (a: Assignment) => boolean
  /** 出せたら true（フォームを空に戻す） */
  onCreate: (d: AssignmentDraft) => Promise<boolean>
  onEnd: (a: Assignment) => void
  onOpenProgress?: () => void
}

const TABS: TaskStatus[] = ['active', 'scheduled', 'ended']

export function AssignmentsView(p: ViewProps) {
  const [tab, setTab] = useState<TaskStatus>('active')
  const [confirmingId, setConfirmingId] = useState<string | null>(null)
  const groups = groupAssignments(p.board.tasks, p.today)
  const list = groups[tab]

  return (
    <>
      <div className="adm-title-row">
        <div>
          <p className="adm-sub">{p.clubName}</p>
          <h1 className="adm-h1">課題</h1>
        </div>
        <div className="seg" role="group" aria-label="課題の状態">
          {TABS.map((t) => (
            <button key={t} type="button" className="seg-btn" aria-pressed={tab === t} onClick={() => setTab(t)}>
              {STATUS_LABEL[t]} <span className="num">{groups[t].length}</span>
            </button>
          ))}
        </div>
      </div>

      {p.notice && <p className="adm-notice" role="status">{p.notice}</p>}
      {p.error && <p className="error" role="alert">{p.error}</p>}

      <div className="asg-layout">
        <section className="asg-panel" aria-label={`${STATUS_LABEL[tab]}の課題`}>
          {list.length === 0 ? (
            <p className="muted">{STATUS_LABEL[tab]}の課題はありません。</p>
          ) : (
            <table className="asg-list">
              <thead>
                <tr>
                  <th scope="col">課題</th>
                  <th scope="col">出す相手</th>
                  <th scope="col">期限・くり返し</th>
                  <th scope="col">{tab === 'active' ? '今日の完了' : '完了'}</th>
                  <th scope="col"><span className="sr-only">操作</span></th>
                </tr>
              </thead>
              <tbody>
                {list.map((a) => {
                  const c = columnCount(a, p.board.students, p.board.cells, p.today)
                  const confirming = confirmingId === a.id
                  return (
                    <tr key={a.id}>
                      <td>
                        <p className="adm-sub">{a.subject}・{typeLabel(a)}{a.createdByRole === 'operator' ? '・運営の配信' : ''}</p>
                        <p className="adm-name">{a.title}</p>
                      </td>
                      <td>{recipientsLabel(a, p.word)}</td>
                      <td>
                        <span className="num">{a.dueOn ? dueLabel({ dueOn: a.dueOn, recurrence: 'none' }) : '—'}</span>
                        {" "}<br />
                        <span className="adm-sub">{RECURRENCES.find((r) => r.value === a.recurrence)?.label ?? 'なし'}</span>
                      </td>
                      <td><span className="num adm-strong">{c.done}</span><span className="num">/{c.total}</span></td>
                      <td className="asg-actions">
                        {assignmentStatus(a, p.today) !== 'ended' && p.canEnd(a) && (
                          confirming ? (
                            <>
                              <p className="adm-confirm">配信をやめます。まだ完了していない今日の分も消えます。完了の記録は残ります。</p>
                              <button type="button" className="btn btn-secondary" disabled={p.busyId === a.id} onClick={() => { setConfirmingId(null); p.onEnd(a) }}>終える</button>
                              <button type="button" className="btn btn-quiet" onClick={() => setConfirmingId(null)}>やめる</button>
                            </>
                          ) : (
                            <button type="button" className="btn btn-quiet" disabled={p.busyId === a.id} onClick={() => setConfirmingId(a.id)}>終える</button>
                          )
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
          {p.onOpenProgress && tab === 'active' && list.length > 0 && (
            <button type="button" className="btn btn-quiet asg-more" onClick={p.onOpenProgress}>生徒ごとの進捗を見る</button>
          )}
        </section>

        <AssignmentForm today={p.today} busy={p.busy} word={p.word} students={p.board.students} onSubmit={p.onCreate} />
      </div>
    </>
  )
}

type FormProps = {
  today: string
  busy: boolean
  word: string
  students: AssignmentBoard['students']
  onSubmit: (d: AssignmentDraft) => Promise<boolean>
}

const AUDIENCES: ReadonlyArray<{ value: Audience; label: (word: string) => string }> = [
  { value: 'all', label: (w) => `${w}の全員` },
  { value: 'grade', label: () => '学年' },
  { value: 'pick', label: () => '生徒を選ぶ' },
]

export function AssignmentForm({ today, busy, word, students, onSubmit }: FormProps) {
  const [d, setD] = useState<AssignmentDraft>(() => emptyAssignment(today))
  const [shown, setShown] = useState<AssignmentErrors>({})
  const [picking, setPicking] = useState(false)
  const set = <K extends keyof AssignmentDraft>(k: K, v: AssignmentDraft[K]) => setD((x) => ({ ...x, [k]: v }))
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])
  const noteLen = [...d.note].length
  const picked = students.filter((s) => d.studentIds.includes(s.id))
  const unpicked = students.filter((s) => !d.studentIds.includes(s.id))

  return (
    <form
      className="asg-panel adm-form asg-form"
      aria-labelledby="asg-create-h"
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        const errors = validateAssignment(d, today)
        setShown(errors)
        if (Object.keys(errors).length > 0) return
        void onSubmit(d).then((ok) => {
          if (!ok) return
          setD(emptyAssignment(today))
          setPicking(false)
        })
      }}
    >
      <h2 id="asg-create-h">課題を出す</h2>

      <fieldset className="seg seg-wide">
        <legend>種類</legend>
        <button type="button" className="seg-btn" aria-pressed="true">完了報告</button>
        <button type="button" className="seg-btn" disabled title="後の段階で使えるようになります">4択クイズ（準備中）</button>
      </fieldset>

      <div className="asg-grid-2">
        <div className="field">
          <label htmlFor="a-subject">教科</label>
          <select id="a-subject" value={d.subject} onChange={(e) => set('subject', e.target.value)}>
            {SUBJECTS.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="a-title">タイトル</label>
          <input id="a-title" type="text" maxLength={60} value={d.title} placeholder="例：連立方程式 プリント p.13" onChange={(e) => set('title', e.target.value)} aria-invalid={!!shown.title} />
          {shown.title && <p className="error">{shown.title}</p>}
        </div>
      </div>

      <div className="field">
        <label htmlFor="a-note">メモ</label>
        <textarea id="a-note" rows={4} value={d.note} placeholder="例：大問3まで。途中式も書いておこう。" onChange={(e) => set('note', e.target.value)} aria-invalid={!!shown.note} />
        <p className="adm-hint muted asg-count"><span className="num">{noteLen}</span> / <span className="num">{NOTE_MAX.toLocaleString('ja-JP')}</span>字　ホームでは1行目だけ出ます</p>
        {shown.note && <p className="error">{shown.note}</p>}
      </div>

      <fieldset className="seg seg-wide">
        <legend>出す相手</legend>
        {AUDIENCES.map((a) => (
          <button key={a.value} type="button" className="seg-btn" aria-pressed={d.audience === a.value} onClick={() => set('audience', a.value)}>
            {a.label(word)}
          </button>
        ))}
      </fieldset>
      {d.audience === 'grade' && (
        <div className="asg-chips" role="group" aria-label="学年">
          {TASK_GRADES.map((g) => (
            <label key={g.value} className="choice">
              <input type="checkbox" checked={d.grades.includes(g.value)} onChange={() => set('grades', toggle(d.grades, g.value))} />
              <span className="choice-face">{g.label}</span>
            </label>
          ))}
        </div>
      )}
      {d.audience === 'pick' && (
        <div className="asg-chips">
          {picked.map((s) => (
            <button key={s.id} type="button" className="asg-chip" aria-label={`${s.name ?? '生徒'}を外す`} onClick={() => set('studentIds', d.studentIds.filter((x) => x !== s.id))}>
              {s.name ?? '（表示名なし）'} ×
            </button>
          ))}
          <button type="button" className="asg-chip asg-chip-add" aria-expanded={picking} onClick={() => setPicking(!picking)}>＋ 生徒を足す</button>
          {picking && (
            <ul className="asg-pick">
              {unpicked.length === 0 && <li className="muted">選べる生徒はいません</li>}
              {unpicked.map((s) => (
                <li key={s.id}>
                  <button type="button" className="btn btn-quiet" onClick={() => set('studentIds', [...d.studentIds, s.id])}>
                    {s.name ?? '（表示名なし）'} <span className="adm-sub">{gradeLabel(s.grade)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {shown.audience && <p className="error">{shown.audience}</p>}

      <div className="asg-grid-3">
        <div className="field">
          <label htmlFor="a-due">期限</label>
          <input id="a-due" type="date" min={today} value={d.dueOn} onChange={(e) => set('dueOn', e.target.value)} aria-invalid={!!shown.dueOn} />
        </div>
        <div className="field">
          <label htmlFor="a-rec">くり返し</label>
          <select id="a-rec" value={d.recurrence} onChange={(e) => set('recurrence', e.target.value as AssignmentDraft['recurrence'])}>
            {RECURRENCES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="a-min">見込み時間（分）</label>
          <input id="a-min" type="text" inputMode="numeric" value={d.minutes} placeholder="例：20" onChange={(e) => set('minutes', e.target.value)} aria-invalid={!!shown.minutes} />
        </div>
      </div>
      {shown.dueOn && <p className="error">{shown.dueOn}</p>}
      {shown.minutes && <p className="error">{shown.minutes}</p>}

      <div className="asg-submit">
        <p className="muted adm-hint">
          ごほうび <span className="num">{TEACHER_TASK_COINS}</span> コイン（配信の報酬は1日 <span className="num">{DAILY_TASK_COINS_CAP}</span> コインまで）。
          生徒は、アプリのホームを開いたときに今日の分を受け取ります。
        </p>
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? '出しています…' : '課題を出す'}</button>
      </div>
    </form>
  )
}

const LOAD_FAIL = '読み込めませんでした。通信を確認して、もう一度お試しください。'

export default function AssignmentsPage({ club, isOperator, onOpenProgress }: { club: Club; isOperator: boolean; onOpenProgress?: () => void }) {
  const [board, setBoard] = useState<AssignmentBoard | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const today = board?.today || jstDate(Date.now())

  const load = useCallback(async () => {
    try {
      setBoard(await loadAssignmentBoard(club.id))
      setError(null)
    } catch (e) {
      console.error(e)
      setError(LOAD_FAIL)
    }
  }, [club.id])

  useEffect(() => {
    void load()
  }, [load])

  async function onCreate(d: AssignmentDraft): Promise<boolean> {
    setBusy(true)
    setNotice(null)
    setError(null)
    try {
      await createAssignment(club.id, d, today)
      setNotice(`「${d.title.trim()}」を出しました。`)
      await load()
      return true
    } catch (e) {
      console.error(e)
      setError('課題を出せませんでした。入力と通信を確認して、もう一度お試しください。')
      return false
    } finally {
      setBusy(false)
    }
  }

  async function onEnd(a: Assignment) {
    setBusyId(a.id)
    setNotice(null)
    setError(null)
    try {
      await endAssignment(a.id)
      setNotice(`「${a.title}」の配信を終えました。`)
      await load()
    } catch (e) {
      console.error(e)
      setError('終えられませんでした。通信を確認して、もう一度お試しください。')
    } finally {
      setBusyId(null)
    }
  }

  if (!board) {
    return error ? (
      <div className="adm-stack">
        <p className="error" role="alert">{error}</p>
        <button type="button" className="btn btn-secondary" onClick={() => void load()}>もう一度読み込む</button>
      </div>
    ) : <p className="muted" role="status">読み込み中…</p>
  }

  return (
    <AssignmentsView
      clubName={club.name}
      word={orgWord(club)}
      board={board}
      today={today}
      busy={busy}
      busyId={busyId}
      error={error}
      notice={notice}
      canEnd={(a) => isOperator || a.createdByRole === 'teacher'}
      onCreate={onCreate}
      onEnd={(a) => void onEnd(a)}
      onOpenProgress={onOpenProgress}
    />
  )
}
