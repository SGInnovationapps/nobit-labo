import { useCallback, useEffect, useState } from 'react'
import { jstDate } from '../home/homeModel'
import { loadAssignmentBoard, markAssignmentsSeen, orgWord } from './adminApi'
import type { Club } from './adminApi'
import {
  cellView, columnCount, dueLabel, filterByGrade, gradeLabel, gradesPresent, progressTasks, timeLabel, unseenDone,
} from './assignmentModel'
import type { AssignmentBoard } from './assignmentModel'

// 画面18（学習教室の講師）：生徒×課題の表。マスは完了時刻（クイズは後の段階で「8/10」）、未完了は空白、
// 期限を過ぎた未完了は「期限切れ」、出していない生徒は「—」。完了に「見たよ」を1タップで付ける。仕様書 v1.9 11-2

type ViewProps = {
  clubName: string
  board: AssignmentBoard
  today: string
  grade: number | null
  busy: boolean
  error: string | null
  notice: string | null
  onGrade: (g: number | null) => void
  onSeen: (userTaskIds: string[]) => void
}

export function AssignmentProgressView(p: ViewProps) {
  const tasks = progressTasks(p.board.tasks, p.today)
  const students = filterByGrade(p.board.students, p.grade)
  const unseen = unseenDone(tasks, students, p.board.cells, p.today)
  const grades = gradesPresent(p.board.students)

  return (
    <>
      <div className="adm-title-row asg-progress-head">
        <div>
          <p className="adm-sub">{p.clubName}・配信中の課題 <span className="num">{tasks.length}</span> 件・生徒 <span className="num">{p.board.students.length}</span> 人</p>
          <h1 className="adm-h1">課題の進捗</h1>
        </div>
        <div className="asg-progress-tools">
          {grades.length > 1 && (
            <div className="seg" role="group" aria-label="学年で絞る">
              <button type="button" className="seg-btn" aria-pressed={p.grade === null} onClick={() => p.onGrade(null)}>全員</button>
              {grades.map((g) => (
                <button key={g} type="button" className="seg-btn" aria-pressed={p.grade === g} onClick={() => p.onGrade(g)}>{gradeLabel(g)}</button>
              ))}
            </div>
          )}
          <button type="button" className="btn btn-primary adm-inline" disabled={p.busy || unseen.length === 0} onClick={() => p.onSeen(unseen)}>
            完了に「見たよ」をまとめて付ける（<span className="num">{unseen.length}</span>）
          </button>
        </div>
      </div>

      {p.notice && <p className="adm-notice" role="status">{p.notice}</p>}
      {p.error && <p className="error" role="alert">{p.error}</p>}

      {tasks.length === 0 ? (
        <p className="muted">配信中の課題はありません。「課題」から出せます。</p>
      ) : students.length === 0 ? (
        <p className="muted">承認済みの生徒がいません。</p>
      ) : (
        <div className="asg-table-wrap">
          <table className="asg-table">
            <thead>
              <tr>
                <th scope="col" className="asg-th-student">生徒</th>
                {tasks.map((a) => {
                  const c = columnCount(a, students, p.board.cells, p.today)
                  return (
                    <th scope="col" key={a.id}>
                      <span className="adm-sub">{a.subject}・期限 <span className="num">{dueLabel(a)}</span></span>
                      <span className="asg-th-title">{a.title}</span>
                      <span className="asg-th-count">完了 <span className="num">{c.done}/{c.total}</span></span>
                    </th>
                  )
                })}
              </tr>
            </thead>
            <tbody>
              {students.map((s) => (
                <tr key={s.id}>
                  <th scope="row">
                    {s.name ?? '（表示名なし）'} <span className="adm-sub">{gradeLabel(s.grade)}</span>
                  </th>
                  {tasks.map((a) => {
                    const v = cellView(a, s, p.board.cells, p.today)
                    if (v.kind === 'notTarget') return <td key={a.id} className="asg-none"><span aria-label="出していない">—</span></td>
                    if (v.kind === 'overdue') return <td key={a.id}><span className="asg-overdue">期限切れ</span></td>
                    if (v.kind === 'todo') return <td key={a.id}><span className="sr-only">まだ</span></td>
                    return (
                      <td key={a.id}>
                        <span className="num asg-time">{timeLabel(v.completedAt)}</span>
                        {v.seen ? (
                          <span className="asg-seen">見た</span>
                        ) : (
                          <button type="button" className="asg-seen-btn" disabled={p.busy} onClick={() => p.onSeen([v.userTaskId])}
                            aria-label={`${s.name ?? '生徒'}の「${a.title}」に見たよを付ける`}>
                            見たよ
                          </button>
                        )}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="asg-legend adm-sub">
        <span><span className="num asg-time">17:05</span> 完了した時刻</span>
        <span>空白　まだ</span>
        <span><span className="asg-overdue">期限切れ</span> 期限を過ぎて未完了</span>
        <span>—　出していない</span>
        <span>見た　「見たよ」を付けた（生徒のホームに「［講師名］が見た」と出ます）</span>
      </p>
    </>
  )
}

export default function AssignmentProgressPage({ club }: { club: Club }) {
  const [board, setBoard] = useState<AssignmentBoard | null>(null)
  const [grade, setGrade] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setBoard(await loadAssignmentBoard(club.id))
      setError(null)
    } catch (e) {
      console.error(e)
      setError('読み込めませんでした。通信を確認して、もう一度お試しください。')
    }
  }, [club.id])

  useEffect(() => {
    void load()
  }, [load])

  async function onSeen(ids: string[]) {
    setBusy(true)
    setNotice(null)
    setError(null)
    try {
      const n = await markAssignmentsSeen(ids)
      setNotice(`${n}件に「見たよ」を付けました。`)
      await load()
    } catch (e) {
      console.error(e)
      setError('「見たよ」を付けられませんでした。通信を確認して、もう一度お試しください。')
    } finally {
      setBusy(false)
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
    <AssignmentProgressView
      clubName={`${club.name}（${orgWord(club)}）`}
      board={board}
      today={board.today || jstDate(Date.now())}
      grade={grade}
      busy={busy}
      error={error}
      notice={notice}
      onGrade={setGrade}
      onSeen={(ids) => void onSeen(ids)}
    />
  )
}
