import { useCallback, useEffect, useState } from 'react'
import { jstDate } from '../home/homeModel'
import { createReviewQuiz, loadAssignmentBoard, loadQuizResult, markAssignmentsSeen, orgWord } from './adminApi'
import type { Club } from './adminApi'
import {
  cellView, columnCount, dueLabel, filterByGrade, gradeLabel, gradesPresent, hardestFirst, materialCount, missedLabel, openedLabel, progressTasks, timeLabel, unseenDone,
} from './assignmentModel'
import type { Assignment, AssignmentBoard, QuizResult } from './assignmentModel'
import { plainBody, SOURCE_LABEL } from './questionModel'

// 画面18（学習教室の講師）：生徒×課題の表。マスは完了時刻、クイズは正解数（8/10）、未完了は空白、
// 期限を過ぎた未完了は「期限切れ」、出していない生徒は「—」。完了に「見たよ」を1タップで付ける。
// クイズの列の見出しから、問題ごとの正解数と生徒ごとのまちがえた問題を開く。仕様書 v1.9 11-2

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
  /** 開いているクイズの結果（なければ null） */
  quiz?: { task: Assignment; result: QuizResult | null; error: string | null } | null
  onOpenQuiz?: (a: Assignment) => void
  onCloseQuiz?: () => void
  onReview?: (studentId: string) => Promise<boolean>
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
                  const mc = materialCount(a, students, p.board.cells)
                  return (
                    <th scope="col" key={a.id}>
                      <span className="adm-sub">{a.subject}・期限 <span className="num">{dueLabel(a)}</span></span>
                      <span className="asg-th-title">{a.title}{a.taskType === 'quiz' && '（クイズ）'}</span>
                      <span className="asg-th-count">完了 <span className="num">{c.done}/{c.total}</span></span>
                      {a.materialTitle && mc && (
                        <span className="asg-th-material">
                          教材：{a.materialTitle}<br />開いた <span className="num">{mc.opened}</span>・うち完了 <span className="num">{mc.done}</span>
                        </span>
                      )}
                      {a.taskType === 'quiz' && p.onOpenQuiz && (
                        <button type="button" className="asg-quiz-open" aria-pressed={p.quiz?.task.id === a.id} onClick={() => p.onOpenQuiz?.(a)}>
                          問題ごとの結果
                        </button>
                      )}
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
                    if (v.kind === 'overdue') return <td key={a.id}><span className="asg-overdue">期限切れ</span>{v.opened && <span className="asg-opened">{openedLabel(v.opened)}</span>}</td>
                    if (v.kind === 'todo') return <td key={a.id}>{v.opened ? <span className="asg-opened">{openedLabel(v.opened)}</span> : <span className="sr-only">まだ</span>}</td>
                    return (
                      <td key={a.id}>
                        {v.score ? (
                          <span className="num asg-score" title={`${timeLabel(v.completedAt)} 完了`}>{v.score.correct}/{v.score.total}</span>
                        ) : (
                          <span className="num asg-time">{timeLabel(v.completedAt)}</span>
                        )}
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

      {p.quiz && <QuizResultPanel quiz={p.quiz} onClose={() => p.onCloseQuiz?.()} onReview={p.onReview} />}

      <p className="asg-legend adm-sub">
        <span><span className="num asg-time">17:05</span> 完了した時刻</span>
        <span><span className="num asg-score">8/10</span> クイズの正解数（全問に答えたら完了。合格ラインがある課題は届いたら完了）</span>
        <span>空白　まだ</span>
        <span><span className="asg-opened asg-opened-inline">開いた p.3</span> 教材を開いた（最後に見たページ）。開いただけでは完了になりません</span>
        <span><span className="asg-overdue">期限切れ</span> 期限を過ぎて未完了</span>
        <span>—　出していない</span>
        <span>見た　「見たよ」を付けた（生徒のホームに「［講師名］が見た」と出ます）</span>
      </p>
    </>
  )
}

type ReviewState = { busyId: string | null; done: string[]; error: string | null }

function QuizResultPanel({ quiz, onClose, onReview }: {
  quiz: NonNullable<ViewProps['quiz']>
  onClose: () => void
  /** まちがえた問題だけで、その生徒に復習クイズを出す */
  onReview?: (studentId: string) => Promise<boolean>
}) {
  const [review, setReview] = useState<ReviewState>({ busyId: null, done: [], error: null })
  const r = quiz.result
  const qs = r ? hardestFirst(r.questions) : []
  return (
    <section className="asg-panel qz-result" aria-labelledby="qz-result-h">
      <div className="adm-title-row">
        <div>
          <p className="adm-sub">{quiz.task.subject}・4択クイズ{r?.date ? `・${r.date.slice(5).replace('-', '/')} の分` : ''}</p>
          <h2 id="qz-result-h">{quiz.task.title}　問題ごとの結果</h2>
        </div>
        <button type="button" className="btn btn-quiet" onClick={onClose}>閉じる</button>
      </div>
      {quiz.error && <p className="error" role="alert">{quiz.error}</p>}
      {!r && !quiz.error && <p className="muted" role="status">読み込み中…</p>}
      {r && r.finished === 0 && <p className="muted">まだ解き終えた生徒はいません。</p>}
      {r && r.finished > 0 && (
        <div className="qz-result-grid">
          <table className="asg-list">
            <caption className="adm-sub">正解した人の少ない問題から（解き終えた <span className="num">{r.finished}</span> 人）</caption>
            <thead>
              <tr><th scope="col">問題</th><th scope="col">正解</th><th scope="col">正解した人</th></tr>
            </thead>
            <tbody>
              {qs.map((q) => (
                <tr key={q.id}>
                  <td>
                    <p className="qz-body">{q.position !== null && <span className="num">問{q.position}　</span>}{plainBody(q.body)}</p>
                    <p className="adm-sub">{q.category}・{SOURCE_LABEL[q.source]}</p>
                  </td>
                  <td>{q.answer}</td>
                  <td><span className="num adm-strong">{q.correct}</span><span className="num">/{q.answered}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
          <table className="asg-list">
            <caption className="adm-sub">生徒ごとのまちがえた問題</caption>
            <thead>
              <tr><th scope="col">生徒</th><th scope="col">正解数</th><th scope="col">まちがえた問題</th>{onReview && <th scope="col"><span className="sr-only">復習</span></th>}</tr>
            </thead>
            <tbody>
              {r.students.map((s) => (
                <tr key={s.id}>
                  <th scope="row">{s.name ?? '（表示名なし）'}</th>
                  <td><span className="num adm-strong">{s.correct}</span><span className="num">/{s.total}</span></td>
                  <td>{s.missed.length === 0 ? '全問正解' : s.missed.map((id) => missedLabel(id, r.questions)).join('、')}</td>
                  {onReview && (
                    <td className="asg-actions">
                      {s.missed.length > 0 && (review.done.includes(s.id)
                        ? <span className="adm-sub">出しました</span>
                        : (
                          <button type="button" className="btn btn-quiet" aria-label={`${s.name ?? '生徒'}に、まちがえた問題で復習クイズを出す`} disabled={review.busyId !== null} onClick={() => {
                            setReview((x) => ({ ...x, busyId: s.id, error: null }))
                            void onReview(s.id).then((ok) => setReview((x) => ({
                              busyId: null,
                              done: ok ? [...x.done, s.id] : x.done,
                              error: ok ? null : '復習クイズを出せませんでした。通信を確認して、もう一度お試しください。',
                            })))
                          }}>
                            {review.busyId === s.id ? '出しています…' : '復習を出す'}
                          </button>
                        ))}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {review.error && <p className="error" role="alert">{review.error}</p>}
          {onReview && <p className="adm-hint muted">「復習を出す」は、その生徒にだけ、まちがえた問題で新しいクイズを出します（期限は7日後）。</p>}
        </div>
      )}
    </section>
  )
}

export default function AssignmentProgressPage({ club }: { club: Club }) {
  const [board, setBoard] = useState<AssignmentBoard | null>(null)
  const [grade, setGrade] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [quiz, setQuiz] = useState<ViewProps['quiz']>(null)

  async function openQuiz(a: Assignment) {
    if (quiz?.task.id === a.id) {
      setQuiz(null)
      return
    }
    setQuiz({ task: a, result: null, error: null })
    try {
      const result = await loadQuizResult(a.id)
      setQuiz((q) => (q?.task.id === a.id ? { task: a, result, error: null } : q))
    } catch (e) {
      console.error(e)
      setQuiz((q) => (q?.task.id === a.id ? { task: a, result: null, error: '結果を読み込めませんでした。通信を確認して、もう一度お試しください。' } : q))
    }
  }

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

  async function onReview(a: Assignment, studentId: string): Promise<boolean> {
    try {
      await createReviewQuiz(a.id, studentId)
      setNotice(`「${a.title} 復習」を出しました。生徒の課題の一覧に入ります。`)
      await load()
      return true
    } catch (e) {
      console.error(e)
      return false
    }
  }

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
      quiz={quiz}
      onOpenQuiz={(a) => void openQuiz(a)}
      onCloseQuiz={() => setQuiz(null)}
      onReview={quiz ? (studentId) => onReview(quiz.task, studentId) : undefined}
    />
  )
}
