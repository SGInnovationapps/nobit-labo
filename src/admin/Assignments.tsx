import { useCallback, useEffect, useState } from 'react'
import { jstDate } from '../home/homeModel'
import { createAssignment, endAssignment, loadAssignmentBoard, loadMaterials, loadQuizCategories, loadQuizRanges, orgWord, saveQuizRange } from './adminApi'
import type { Club } from './adminApi'
import {
  applyRange, assignmentStatus, columnCount, DAILY_TASK_COINS_CAP, DELIVERIES, dueDaysLabel, isRepeatTemplate, REPEAT_DUE_DAYS, repeatLabel, weekdaysLabel, WEEKDAYS, draftFromPrefill, dueLabel, emptyAssignment, gradeLabel, groupAssignments, NOTE_MAX,
  PASS_RATES, QUIZ_MAX, QUIZ_ORDERS, QUIZ_TOTALS, quizScopeLabel, RANGE_NAME_MAX, recipientsLabel, TEACHER_TASK_COINS, toggleCategory, typeLabel,
  validateAssignment,
} from './assignmentModel'
import type { Assignment, AssignmentBoard, AssignmentDraft, AssignmentErrors, Audience, QuizPrefill, QuizRange, QuizSource } from './assignmentModel'
import { materialOptions } from './materialModel'
import type { Material } from './materialModel'
import { plainBody, SOURCE_LABEL } from './questionModel'
import type { QuizCategory } from './questionModel'
import { RECURRENCES, STATUS_LABEL, SUBJECTS, TASK_GRADES } from './taskModel'
import type { TaskStatus } from './taskModel'

// 画面11（学習教室の講師）：課題の一覧と、課題を出すフォーム。仕様書 v1.9 11-2
// 種類は「完了報告」と「4択クイズ」。クイズの問題は、範囲を指定する（単元・問題数・出し方。仕様書 v2.0 12-1）か、問題の画面（19）で選ぶ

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
  /** 問題の画面（19）から持ってきた、クイズの初期値 */
  prefill?: QuizPrefill | null
  /** 問題の画面を開く（クイズの問題を選ぶ） */
  onOpenQuestions?: () => void
  /** 範囲指定の単元の一覧を読む */
  loadCategories?: (subject: string) => Promise<QuizCategory[]>
  /** 保存した範囲 */
  ranges?: QuizRange[]
  /** 範囲を保存する。保存できたら、その範囲を返す */
  onSaveRange?: (name: string, subject: string, categories: string[]) => Promise<QuizRange | null>
  /** 添えられる教材（仕様書 v2.0 12-2） */
  materials?: Material[]
  /** 教材の画面（20）を開く */
  onOpenMaterials?: () => void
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
                        {isRepeatTemplate(a) && <p className="adm-sub asg-repeat">くり返しの元：{repeatLabel(a)}</p>}
                        <p className="adm-sub">{a.subject}・{typeLabel(a)}{quizScopeLabel(a) ? `（${quizScopeLabel(a)}）` : ''}{a.createdByRole === 'operator' ? '・運営の配信' : ''}</p>
                        <p className="adm-name">{a.title}</p>
                        {a.materialTitle && <p className="adm-sub">教材：{a.materialTitle}</p>}
                      </td>
                      <td>{recipientsLabel(a, p.word)}</td>
                      {isRepeatTemplate(a) ? (
                        <td>
                          {weekdaysLabel(a.repeatWeekdays ?? [])}<br />
                          <span className="adm-sub">期限 {dueDaysLabel(a.repeatDueDays ?? 0)}・{a.dueOn ? <>終える日 <span className="num">{dueLabel({ dueOn: a.dueOn, recurrence: 'none' })}</span></> : '終えるまで'}</span>
                        </td>
                      ) : (
                        <td>
                          <span className="num">{a.dueOn ? dueLabel({ dueOn: a.dueOn, recurrence: 'none' }) : '—'}</span>
                          {" "}<br />
                          <span className="adm-sub">{tab === 'scheduled' ? <>配信日 <span className="num">{dueLabel({ dueOn: a.startsOn, recurrence: 'none' })}</span></> : (RECURRENCES.find((r) => r.value === a.recurrence)?.label ?? 'なし')}</span>
                        </td>
                      )}
                      <td>{isRepeatTemplate(a) ? <span className="adm-sub" title="出した日ごとの課題で数えます">—</span> : <><span className="num adm-strong">{c.done}</span><span className="num">/{c.total}</span></>}</td>
                      <td className="asg-actions">
                        {assignmentStatus(a, p.today) !== 'ended' && p.canEnd(a) && (
                          confirming ? (
                            <>
                              <p className="adm-confirm">{isRepeatTemplate(a)
                                ? 'これから先の分を出すのをやめます。もう出した課題はそのまま残ります。'
                                : '配信をやめます。まだ完了していない今日の分も消えます。完了の記録は残ります。'}</p>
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

        <AssignmentForm
          key={p.prefill ? JSON.stringify(p.prefill) : 'blank'}
          today={p.today} busy={p.busy} word={p.word} students={p.board.students} onSubmit={p.onCreate}
          prefill={p.prefill ?? null} onOpenQuestions={p.onOpenQuestions} loadCategories={p.loadCategories}
          ranges={p.ranges ?? []} onSaveRange={p.onSaveRange}
          materials={p.materials ?? []} onOpenMaterials={p.onOpenMaterials}
        />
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
  prefill?: QuizPrefill | null
  onOpenQuestions?: () => void
  loadCategories?: (subject: string) => Promise<QuizCategory[]>
  ranges?: QuizRange[]
  onSaveRange?: (name: string, subject: string, categories: string[]) => Promise<QuizRange | null>
  materials?: Material[]
  onOpenMaterials?: () => void
}

const QUIZ_SOURCES: ReadonlyArray<{ value: QuizSource; label: string }> = [
  { value: 'auto', label: '範囲を指定' },
  { value: 'pick', label: '問題を選ぶ' },
]

const AUDIENCES: ReadonlyArray<{ value: Audience; label: (word: string) => string }> = [
  { value: 'all', label: (w) => `${w}の全員` },
  { value: 'grade', label: () => '学年' },
  { value: 'pick', label: () => '生徒を選ぶ' },
]

export function AssignmentForm({ today, busy, word, students, onSubmit, prefill, onOpenQuestions, loadCategories, ranges = [], onSaveRange, materials = [], onOpenMaterials }: FormProps) {
  const [d, setD] = useState<AssignmentDraft>(() => (prefill ? draftFromPrefill(today, prefill) : emptyAssignment(today)))
  const [categories, setCategories] = useState<QuizCategory[] | null>(null)
  const wantsCategories = d.taskType === 'quiz' && d.quizSource === 'auto'
  useEffect(() => {
    if (!wantsCategories || !loadCategories) return
    let alive = true
    loadCategories(d.subject).then((c) => { if (alive) setCategories(c) }, (e) => { console.error(e); if (alive) setCategories([]) })
    return () => { alive = false }
  }, [wantsCategories, d.subject, loadCategories])
  const [shown, setShown] = useState<AssignmentErrors>({})
  const [picking, setPicking] = useState(false)
  const [rangeName, setRangeName] = useState('')
  const [rangeMsg, setRangeMsg] = useState<string | null>(null)
  const [savingRange, setSavingRange] = useState(false)
  const subjectRanges = ranges.filter((r) => r.subject === d.subject)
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
        <button type="button" className="seg-btn" aria-pressed={d.taskType === 'report'} onClick={() => set('taskType', 'report')}>完了報告</button>
        <button type="button" className="seg-btn" aria-pressed={d.taskType === 'quiz'} onClick={() => set('taskType', 'quiz')}>4択クイズ</button>
      </fieldset>

      <div className="asg-grid-2">
        <div className="field">
          <label htmlFor="a-subject">教科</label>
          <select id="a-subject" value={d.subject} onChange={(e) => {
            const subject = e.target.value
            // クイズの問題は1つの教科から。教科を変えたら、選んだ問題と単元は外す
            setD((x) => x.subject === subject ? x : ({ ...x, subject, questions: [], quizCategories: [], quizRangeId: null }))
          }}>
            {SUBJECTS.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="a-title">タイトル</label>
          <input id="a-title" type="text" maxLength={60} value={d.title} placeholder="例：連立方程式 プリント p.13" onChange={(e) => set('title', e.target.value)} aria-invalid={!!shown.title} />
          {shown.title && <p className="error">{shown.title}</p>}
        </div>
      </div>

      {d.taskType === 'quiz' && (
        <div className="asg-quiz">
          <fieldset className="seg seg-wide">
            <legend>問題</legend>
            {QUIZ_SOURCES.map((q) => (
              <button key={q.value} type="button" className="seg-btn" aria-pressed={d.quizSource === q.value} onClick={() => set('quizSource', q.value)}>{q.label}</button>
            ))}
          </fieldset>
          {d.quizSource === 'pick' ? (
            <>
              <p className="asg-quiz-count">
                選んだ問題 <span className="num adm-strong">{d.questions.length}</span> 問
                <span className="adm-sub">（1〜{QUIZ_MAX}問。この順に出ます）</span>
              </p>
              {d.questions.length > 0 && (
                <ol className="asg-quiz-list">
                  {d.questions.map((q, i) => (
                    <li key={q.id}>
                      <span className="num asg-quiz-n">問{i + 1}</span>
                      <span className="asg-quiz-body">{plainBody(q.body)}</span>
                      <span className="adm-sub">{SOURCE_LABEL[q.source]}</span>
                      <button type="button" className="btn btn-quiet" aria-label={`「${plainBody(q.body)}」を外す`} onClick={() => set('questions', d.questions.filter((x) => x.id !== q.id))}>外す</button>
                    </li>
                  ))}
                </ol>
              )}
              {onOpenQuestions && (
                <button type="button" className="btn btn-secondary adm-inline" onClick={onOpenQuestions}>
                  {d.questions.length === 0 ? '「問題」の画面で選ぶ' : '「問題」の画面で選び直す'}
                </button>
              )}
            </>
          ) : (
            <div className="asg-range">
              {subjectRanges.length > 0 && (
                <div className="field">
                  <label htmlFor="a-qrange">保存した範囲</label>
                  <select id="a-qrange" value={d.quizRangeId ?? ''} onChange={(e) => {
                    const r = subjectRanges.find((x) => x.id === e.target.value)
                    setD((x) => (r ? applyRange(x, r) : { ...x, quizRangeId: null }))
                  }}>
                    <option value="">使わない（単元を選ぶ）</option>
                    {subjectRanges.map((r) => <option key={r.id} value={r.id}>{r.name}（{r.categories.length}単元）</option>)}
                  </select>
                </div>
              )}
              <fieldset className="asg-cats">
                <legend>単元 <span className="adm-sub">{d.quizCategories.length === 0 ? 'すべての単元' : `${d.quizCategories.length}単元を選択中`}</span></legend>
                {categories === null && <p className="muted adm-hint">単元を読み込み中…</p>}
                {categories !== null && categories.length === 0 && <p className="muted adm-hint">この教科には問題がまだありません。</p>}
                <div className="asg-chips">
                  {d.quizCategories.filter((c) => !(categories ?? []).some((x) => x.category === c)).map((c) => (
                    <label key={c} className="choice">
                      <input type="checkbox" checked onChange={() => setD((x) => toggleCategory(x, c))} />
                      <span className="choice-face">{c}</span>
                    </label>
                  ))}
                  {(categories ?? []).map((c) => (
                    <label key={c.category} className="choice">
                      <input type="checkbox" checked={d.quizCategories.includes(c.category)} onChange={() => setD((x) => toggleCategory(x, c.category))} />
                      <span className="choice-face">{c.category}<span className="asg-cat-n"><span className="num">{c.bank + c.club}</span>問</span></span>
                    </label>
                  ))}
                </div>
              </fieldset>
              {onSaveRange && d.quizCategories.length > 0 && !d.quizRangeId && (
                <div className="field asg-range-save">
                  <label htmlFor="a-qrname" className="sr-only">範囲の名前</label>
                  <input id="a-qrname" type="text" maxLength={RANGE_NAME_MAX} value={rangeName} placeholder="例：2学期期末 理科" onChange={(e) => setRangeName(e.target.value)} />
                  <button type="button" className="btn btn-secondary" disabled={savingRange || rangeName.trim() === ''} onClick={() => {
                    setSavingRange(true)
                    setRangeMsg(null)
                    void onSaveRange(rangeName.trim(), d.subject, d.quizCategories).then((r) => {
                      if (r) {
                        setD((x) => applyRange(x, r))
                        setRangeName('')
                        setRangeMsg(`「${r.name}」として保存しました。次からは「保存した範囲」で選べます。`)
                      } else {
                        setRangeMsg('保存できませんでした。同じ名前の範囲がないか確かめてください。')
                      }
                    }).finally(() => setSavingRange(false))
                  }}>この範囲を保存</button>
                </div>
              )}
              {rangeMsg && <p className="adm-hint" role="status">{rangeMsg}</p>}
              <div className="field">
                <span className="label" aria-hidden="true">問題数</span>
                <fieldset className="seg">
                  <legend>問題数</legend>
                  {QUIZ_TOTALS.map((n) => (
                    <button key={n} type="button" className="seg-btn" aria-pressed={d.quizTotal === String(n)} onClick={() => set('quizTotal', String(n))}>
                      <span className="num">{n}</span>問
                    </button>
                  ))}
                </fieldset>
              </div>
              <div className="field">
                <span className="label" aria-hidden="true">出し方</span>
                <fieldset className="seg">
                  <legend>出し方</legend>
                  {QUIZ_ORDERS.map((o) => (
                    <button key={o.value} type="button" className="seg-btn" aria-pressed={d.quizOrder === o.value} onClick={() => set('quizOrder', o.value)}>{o.label}</button>
                  ))}
                </fieldset>
              </div>
              <p className="adm-hint muted">
                生徒が始めるときに、選んだ単元の共通の問題と{word}の問題から出します。くり返す課題では、毎回ちがう問題が出ます。単元を選ばないときは、共通の問題は生徒の学年までです。
              </p>
            </div>
          )}
          <div className="field">
            <span className="label" aria-hidden="true">合格ライン</span>
            <fieldset className="seg">
              <legend>合格ライン</legend>
              {PASS_RATES.map((r) => (
                <button key={r.value} type="button" className="seg-btn" aria-pressed={d.quizPassRate === r.value} onClick={() => set('quizPassRate', r.value)}>{r.label}</button>
              ))}
            </fieldset>
          </div>
          {shown.quiz && <p className="error">{shown.quiz}</p>}
        </div>
      )}

      <div className="field">
        <label htmlFor="a-note">メモ</label>
        <textarea id="a-note" rows={4} value={d.note} placeholder="例：大問3まで。途中式も書いておこう。" onChange={(e) => set('note', e.target.value)} aria-invalid={!!shown.note} />
        <p className="adm-hint muted asg-count"><span className="num">{noteLen}</span> / <span className="num">{NOTE_MAX.toLocaleString('ja-JP')}</span>字　ホームでは1行目だけ出ます</p>
        {shown.note && <p className="error">{shown.note}</p>}
      </div>

      <div className="field">
        <label htmlFor="a-material">教材（PDF）</label>
        <select id="a-material" value={d.materialId} onChange={(e) => set('materialId', e.target.value)}>
          <option value="">添えない</option>
          {materialOptions(materials).map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
        </select>
        <p className="adm-hint muted">
          生徒は課題の詳細から開けます。開いただけでは完了になりません。
          {onOpenMaterials && <> <button type="button" className="btn btn-quiet adm-inline" onClick={onOpenMaterials}>教材を登録する</button></>}
        </p>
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

      <div className="field">
        <span className="label" aria-hidden="true">配信</span>
        <fieldset className="seg seg-wide">
          <legend>配信</legend>
          {DELIVERIES.map((x) => (
            <button key={x.value} type="button" className="seg-btn" aria-pressed={d.delivery === x.value} onClick={() => set('delivery', x.value)}>{x.label}</button>
          ))}
        </fieldset>
      </div>
      {d.delivery === 'repeat' ? (
        <>
          <div className="asg-chips" role="group" aria-label="出す曜日">
            {WEEKDAYS.map((w) => (
              <label key={w.value} className="choice">
                <input type="checkbox" checked={d.repeatWeekdays.includes(w.value)} onChange={() => set('repeatWeekdays', toggle(d.repeatWeekdays, w.value))} />
                <span className="choice-face">{w.label}</span>
              </label>
            ))}
          </div>
          <div className="asg-grid-3">
            <div className="field">
              <label htmlFor="a-rdue">期限（出した日から）</label>
              <select id="a-rdue" value={d.repeatDueDays} onChange={(e) => set('repeatDueDays', Number(e.target.value))}>
                {REPEAT_DUE_DAYS.map((n) => <option key={n} value={n}>{dueDaysLabel(n)}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="a-rstart">始める日</label>
              <input id="a-rstart" type="date" min={today} value={d.startsOn} onChange={(e) => set('startsOn', e.target.value)} aria-invalid={!!shown.startsOn} />
            </div>
            <div className="field">
              <label htmlFor="a-runtil">終える日（任意）</label>
              <input id="a-runtil" type="date" min={d.startsOn || today} value={d.repeatUntil} onChange={(e) => set('repeatUntil', e.target.value)} />
            </div>
          </div>
          <p className="adm-hint muted">選んだ曜日の 0:00 に、その日の課題が1つずつ届きます（題名に「1/12」のように出した日が付きます）。進捗はその課題ごとに見られます。</p>
          {shown.repeat && <p className="error">{shown.repeat}</p>}
          {shown.startsOn && <p className="error">{shown.startsOn}</p>}
        </>
      ) : (
        <>
          <div className={d.delivery === 'later' ? 'asg-grid-3' : 'asg-grid-3 asg-grid-two'}>
            {d.delivery === 'later' && (
              <div className="field">
                <label htmlFor="a-start">配信日</label>
                <input id="a-start" type="date" min={today} value={d.startsOn} onChange={(e) => set('startsOn', e.target.value)} aria-invalid={!!shown.startsOn} />
              </div>
            )}
            <div className="field">
              <label htmlFor="a-due">期限</label>
              <input id="a-due" type="date" min={d.delivery === 'later' ? (d.startsOn || today) : today} value={d.dueOn} onChange={(e) => set('dueOn', e.target.value)} aria-invalid={!!shown.dueOn} />
            </div>
            <div className="field">
              <label htmlFor="a-rec">くり返し</label>
              <select id="a-rec" value={d.recurrence} onChange={(e) => set('recurrence', e.target.value as AssignmentDraft['recurrence'])}>
                {RECURRENCES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
              </select>
            </div>
          </div>
          {d.delivery === 'later' && <p className="adm-hint muted">配信日の 0:00 に届きます。それまでは「予定」に並び、生徒には見えません。</p>}
          {shown.startsOn && <p className="error">{shown.startsOn}</p>}
          {shown.dueOn && <p className="error">{shown.dueOn}</p>}
        </>
      )}
      <div className="field asg-minutes">
        <label htmlFor="a-min">見込み時間（分）</label>
        <input id="a-min" type="text" inputMode="numeric" value={d.minutes} placeholder="例：20" onChange={(e) => set('minutes', e.target.value)} aria-invalid={!!shown.minutes} />
      </div>
      {shown.minutes && <p className="error">{shown.minutes}</p>}

      <div className="asg-submit">
        <p className="muted adm-hint">
          ごほうび <span className="num">{TEACHER_TASK_COINS}</span> コイン（配信の報酬は1日 <span className="num">{DAILY_TASK_COINS_CAP}</span> コインまで）。
          生徒は、アプリのホームを開いたときに今日の分を受け取ります。
          {d.taskType === 'quiz' && (d.quizPassRate === 0
            ? ' クイズは全問に答えたら完了です（正解数は問いません）。'
            : ` クイズは正解が${d.quizPassRate / 10}割に届いたら完了です。届かなくても学習の記録は残り、何度でもやり直せます。`)}
          {d.taskType === 'quiz' && ' 正解は生徒の端末に送らず、サーバーで採点します。'}
        </p>
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? '出しています…' : '課題を出す'}</button>
      </div>
    </form>
  )
}

const LOAD_FAIL = '読み込めませんでした。通信を確認して、もう一度お試しください。'

type PageProps = {
  club: Club
  isOperator: boolean
  onOpenProgress?: () => void
  prefill?: QuizPrefill | null
  onOpenQuestions?: () => void
  /** 課題を出したら、問題の画面から持ってきた初期値を捨てる */
  onCreated?: () => void
  onOpenMaterials?: () => void
}

export default function AssignmentsPage({ club, isOperator, onOpenProgress, prefill, onOpenQuestions, onCreated, onOpenMaterials }: PageProps) {
  const [board, setBoard] = useState<AssignmentBoard | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const today = board?.today || jstDate(Date.now())
  const loadCats = useCallback((subject: string) => loadQuizCategories(club.id, subject), [club.id])
  const [ranges, setRanges] = useState<QuizRange[]>([])
  const loadRanges = useCallback(async () => {
    try {
      setRanges(await loadQuizRanges(club.id))
    } catch (e) {
      // 範囲がなくても課題は出せる（範囲の段階の DB を反映する前など）
      console.error(e)
      setRanges([])
    }
  }, [club.id])
  useEffect(() => {
    void loadRanges()
  }, [loadRanges])
  const [materials, setMaterials] = useState<Material[]>([])
  useEffect(() => {
    let alive = true
    // 教材がなくても課題は出せる（教材の段階の DB を反映する前など）
    loadMaterials(club.id).then((m) => { if (alive) setMaterials(m) }, (e) => { console.error(e); if (alive) setMaterials([]) })
    return () => { alive = false }
  }, [club.id])

  async function onSaveRange(name: string, subject: string, categories: string[]): Promise<QuizRange | null> {
    try {
      const id = await saveQuizRange(club.id, { name, subject, categories })
      await loadRanges()
      return { id, name, subject, categories }
    } catch (e) {
      console.error(e)
      return null
    }
  }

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
      onCreated?.()
      await load()
      return true
    } catch (e) {
      console.error(e)
      const m = e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : ''
      setError(m.includes('no_questions')
        ? 'この教科・範囲には出せる問題がありません。単元を変えるか、「問題」の画面で問題を作ってください。'
        : m.includes('invalid_repeat') || m.includes('invalid_starts_on')
          ? '配信日・くり返しの設定を確かめてください（始める日は今日以降、終える日は始める日より後）。'
          : m.includes('invalid_material')
          ? '選んだ教材を使えませんでした。教材の画面で、しまっていないかを確かめてください。'
          : m.includes('invalid_quiz')
          ? '選んだ問題を使えませんでした。教科がそろっているか、使わないことにした問題がないかを確かめてください。'
          : '課題を出せませんでした。入力と通信を確認して、もう一度お試しください。')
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
      prefill={prefill}
      onOpenQuestions={onOpenQuestions}
      loadCategories={loadCats}
      ranges={ranges}
      onSaveRange={onSaveRange}
      materials={materials}
      onOpenMaterials={onOpenMaterials}
    />
  )
}
