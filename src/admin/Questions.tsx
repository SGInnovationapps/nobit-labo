import { useCallback, useEffect, useState } from 'react'
import { archiveClubQuestion, loadClubQuestionCount, loadQuizCategories, loadQuizQuestions, orgWord, saveClubQuestion } from './adminApi'
import type { Club } from './adminApi'
import { QUIZ_AUTO_DEFAULT, QUIZ_MAX } from './assignmentModel'
import type { PickedQuestion, QuizPrefill } from './assignmentModel'
import {
  BODY_MAX, draftFromQuestion, emptyQuestion, EXPLANATION_MAX, plainBody, questionErrorMessage, SOURCE_LABEL, togglePick, validateQuestion,
} from './questionModel'
import type { QuestionDraft, QuestionErrors, QuizCategory, QuizQuestion } from './questionModel'
import { SUBJECTS } from './taskModel'

// 画面19（学習教室の講師）：クイズの課題に使う問題。共通の問題バンクと教室の問題を探して選び、
// 「この問題で課題を作る」「おまかせで10問」で課題（11）のフォームへ。右で教室の問題を作る・直す。仕様書 v1.9 11-2

export type SourceFilter = 'all' | 'bank' | 'club'

type ViewProps = {
  word: string
  subject: string
  category: string
  source: SourceFilter
  search: string
  categories: QuizCategory[]
  questions: QuizQuestion[]
  clubCount: number
  picked: PickedQuestion[]
  loading: boolean
  busy: boolean
  error: string | null
  notice: string | null
  draft: QuestionDraft
  draftErrors: QuestionErrors
  onSubject: (s: string) => void
  onCategory: (c: string) => void
  onSource: (s: SourceFilter) => void
  onSearch: (s: string) => void
  onPick: (q: QuizQuestion) => void
  onMakeQuiz: (p: QuizPrefill) => void
  onDraft: (d: QuestionDraft) => void
  onSave: () => void
  onEdit: (q: QuizQuestion) => void
  onArchive: (q: QuizQuestion) => void
}

export function QuestionsView(p: ViewProps) {
  const [confirmingId, setConfirmingId] = useState<string | null>(null)
  const d = p.draft
  const setChoice = (i: number, v: string) => {
    const choices = [...d.choices] as QuestionDraft['choices']
    choices[i] = v
    p.onDraft({ ...d, choices })
  }
  const sources: ReadonlyArray<{ value: SourceFilter; label: React.ReactNode }> = [
    { value: 'all', label: 'すべて' },
    { value: 'bank', label: '共通の問題バンク' },
    { value: 'club', label: <>{p.word}の問題 <span className="num">{p.clubCount}</span></> },
  ]

  return (
    <>
      <div className="adm-title-row">
        <div>
          <p className="adm-sub">クイズの課題に使う問題</p>
          <h1 className="adm-h1">問題</h1>
        </div>
        <div className="seg" role="group" aria-label="問題の出典">
          {sources.map((s) => (
            <button key={s.value} type="button" className="seg-btn" aria-pressed={p.source === s.value} onClick={() => p.onSource(s.value)}>{s.label}</button>
          ))}
        </div>
      </div>

      {p.notice && <p className="adm-notice" role="status">{p.notice}</p>}
      {p.error && <p className="error" role="alert">{p.error}</p>}

      <div className="asg-layout">
        <section className="asg-panel" aria-label="問題を探して選ぶ">
          <div className="qz-filters">
            <label className="sr-only" htmlFor="q-subject">教科</label>
            <select id="q-subject" value={p.subject} onChange={(e) => p.onSubject(e.target.value)}>
              {SUBJECTS.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <label className="sr-only" htmlFor="q-cat">単元</label>
            <select id="q-cat" value={p.category} onChange={(e) => p.onCategory(e.target.value)}>
              <option value="">すべての単元</option>
              {p.categories.map((c) => <option key={c.category} value={c.category}>{c.category}（{c.bank + c.club}問）</option>)}
            </select>
            <label className="sr-only" htmlFor="q-search">問題文で探す</label>
            <input id="q-search" type="search" value={p.search} placeholder="問題文で探す" onChange={(e) => p.onSearch(e.target.value)} />
          </div>

          {p.loading ? (
            <p className="muted" role="status">読み込み中…</p>
          ) : p.questions.length === 0 ? (
            <p className="muted">この条件の問題はありません。{p.source !== 'bank' && `右のフォームで${p.word}の問題を作れます。`}</p>
          ) : (
            <table className="asg-list qz-table">
              <thead>
                <tr>
                  <th scope="col">選ぶ</th>
                  <th scope="col">問題文</th>
                  <th scope="col">正解</th>
                  <th scope="col">出典</th>
                  <th scope="col"><span className="sr-only">操作</span></th>
                </tr>
              </thead>
              <tbody>
                {p.questions.map((q) => {
                  const on = p.picked.some((x) => x.id === q.id)
                  const full = !on && p.picked.length >= QUIZ_MAX
                  return (
                    <tr key={q.id}>
                      <td>
                        <input type="checkbox" className="qz-check" checked={on} disabled={full} onChange={() => p.onPick(q)}
                          aria-label={`「${plainBody(q.body)}」を選ぶ`} />
                      </td>
                      <td>
                        <p className="qz-body">{plainBody(q.body)}</p>
                        <p className="adm-sub">{q.category}</p>
                      </td>
                      <td>{q.answer}</td>
                      <td className="adm-sub">{SOURCE_LABEL[q.source]}</td>
                      <td className="asg-actions">
                        {q.source === 'club' && (
                          confirmingId === q.id ? (
                            <>
                              <p className="adm-confirm">新しい課題に選べなくなります。出した課題と答えの記録は残ります。</p>
                              <button type="button" className="btn btn-secondary" disabled={p.busy} onClick={() => { setConfirmingId(null); p.onArchive(q) }}>使わない</button>
                              <button type="button" className="btn btn-quiet" onClick={() => setConfirmingId(null)}>やめる</button>
                            </>
                          ) : (
                            <>
                              {!q.used && <button type="button" className="btn btn-quiet" disabled={p.busy} onClick={() => p.onEdit(q)}>直す</button>}
                              <button type="button" className="btn btn-quiet" disabled={p.busy} onClick={() => setConfirmingId(q.id)}>使わない</button>
                            </>
                          )
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}

          <div className="qz-footer">
            <p>
              選んだ問題 <span className="num adm-strong qz-big">{p.picked.length}</span> 問
              <span className="adm-sub">（1〜{QUIZ_MAX}問）</span>
            </p>
            <button type="button" className="btn btn-secondary adm-inline" onClick={() => p.onMakeQuiz({ source: 'auto', subject: p.subject, category: p.category, total: QUIZ_AUTO_DEFAULT })}>
              おまかせで <span className="num">{QUIZ_AUTO_DEFAULT}</span> 問
            </button>
            <button type="button" className="btn btn-primary adm-inline" disabled={p.picked.length === 0} onClick={() => p.onMakeQuiz({ source: 'pick', subject: p.subject, questions: p.picked })}>
              この問題で課題を作る
            </button>
          </div>
        </section>

        <form
          className="asg-panel adm-form asg-form"
          aria-labelledby="q-create-h"
          noValidate
          onSubmit={(e) => { e.preventDefault(); p.onSave() }}
        >
          <h2 id="q-create-h">{d.id ? `${p.word}の問題を直す` : `${p.word}の問題を作る`}</h2>
          <div className="asg-grid-2 qz-grid">
            <div className="field">
              <label htmlFor="qd-subject">教科</label>
              <select id="qd-subject" value={d.subject} onChange={(e) => p.onDraft({ ...d, subject: e.target.value })}>
                {SUBJECTS.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="qd-cat">単元</label>
              <input id="qd-cat" type="text" maxLength={60} value={d.category} placeholder="例：Unit 5 単語" onChange={(e) => p.onDraft({ ...d, category: e.target.value })} aria-invalid={!!p.draftErrors.category} />
              {p.draftErrors.category && <p className="error">{p.draftErrors.category}</p>}
            </div>
          </div>
          <div className="field">
            <label htmlFor="qd-body">問題文</label>
            <textarea id="qd-body" rows={3} maxLength={BODY_MAX} value={d.body} onChange={(e) => p.onDraft({ ...d, body: e.target.value })} aria-invalid={!!p.draftErrors.body} />
            {p.draftErrors.body && <p className="error">{p.draftErrors.body}</p>}
          </div>
          <fieldset className="qz-choices">
            <legend>選択肢（正解を1つ選ぶ）</legend>
            {d.choices.map((c, i) => (
              <div key={i} className="qz-choice">
                <input type="radio" name="qd-correct" id={`qd-correct-${i}`} checked={d.correct === i} onChange={() => p.onDraft({ ...d, correct: i as QuestionDraft['correct'] })}
                  aria-label={`選択肢${i + 1}を正解にする`} />
                <label className="sr-only" htmlFor={`qd-choice-${i}`}>選択肢{i + 1}</label>
                <input id={`qd-choice-${i}`} type="text" maxLength={120} value={c} className={d.correct === i ? 'is-correct' : undefined} onChange={(e) => setChoice(i, e.target.value)} />
                {d.correct === i && <span className="qz-correct-label">正解</span>}
              </div>
            ))}
            {p.draftErrors.choices && <p className="error">{p.draftErrors.choices}</p>}
          </fieldset>
          <div className="field">
            <label htmlFor="qd-exp">解説（任意）</label>
            <input id="qd-exp" type="text" maxLength={EXPLANATION_MAX} value={d.explanation} onChange={(e) => p.onDraft({ ...d, explanation: e.target.value })} aria-invalid={!!p.draftErrors.explanation} />
            {p.draftErrors.explanation && <p className="error">{p.draftErrors.explanation}</p>}
          </div>
          <div className="asg-submit">
            <p className="muted adm-hint">正解は生徒の端末に送らず、サーバーで採点します。選択肢の並びは、出すたびに入れかわります。</p>
            {d.id && <button type="button" className="btn btn-quiet" disabled={p.busy} onClick={() => p.onDraft(emptyQuestion(d.subject, d.category))}>直すのをやめる</button>}
            <button type="submit" className="btn btn-primary" disabled={p.busy}>{p.busy ? '保存しています…' : '保存する'}</button>
          </div>
        </form>
      </div>
    </>
  )
}

const LOAD_FAIL = '読み込めませんでした。通信を確認して、もう一度お試しください。'

export default function QuestionsPage({ club, onMakeQuiz }: { club: Club; onMakeQuiz: (p: QuizPrefill) => void }) {
  const [subject, setSubject] = useState<string>('英語')
  const [category, setCategory] = useState('')
  const [source, setSource] = useState<SourceFilter>('all')
  const [search, setSearch] = useState('')
  const [categories, setCategories] = useState<QuizCategory[]>([])
  const [questions, setQuestions] = useState<QuizQuestion[]>([])
  const [clubCount, setClubCount] = useState(0)
  const [picked, setPicked] = useState<PickedQuestion[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [draft, setDraft] = useState<QuestionDraft>(() => emptyQuestion('英語'))
  const [draftErrors, setDraftErrors] = useState<QuestionErrors>({})

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [cats, qs, n] = await Promise.all([
        loadQuizCategories(club.id, subject),
        loadQuizQuestions({ clubId: club.id, subject, category: category || null, source, search }),
        loadClubQuestionCount(club.id),
      ])
      setCategories(cats)
      setQuestions(qs)
      setClubCount(n)
      setError(null)
    } catch (e) {
      console.error(e)
      setError(LOAD_FAIL)
    } finally {
      setLoading(false)
    }
  }, [club.id, subject, category, source, search])

  useEffect(() => {
    // 文字で探すときは、打ち終わるのを少し待つ
    const t = setTimeout(() => void load(), search === '' ? 0 : 300)
    return () => clearTimeout(t)
  }, [load, search])

  async function onSave() {
    const errors = validateQuestion(draft)
    setDraftErrors(errors)
    if (Object.keys(errors).length > 0) return
    setBusy(true)
    setNotice(null)
    setError(null)
    try {
      await saveClubQuestion(club.id, draft)
      setNotice(draft.id ? '問題を直しました。' : '問題を保存しました。')
      setDraft(emptyQuestion(draft.subject, draft.category))
      if (draft.subject !== subject) setSubject(draft.subject)
      else await load()
    } catch (e) {
      console.error(e)
      setError(questionErrorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  async function onArchive(q: QuizQuestion) {
    setBusy(true)
    setNotice(null)
    setError(null)
    try {
      await archiveClubQuestion(q.id)
      setPicked((list) => list.filter((x) => x.id !== q.id))
      setNotice('問題を使わないようにしました。')
      await load()
    } catch (e) {
      console.error(e)
      setError(questionErrorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <QuestionsView
      word={orgWord(club)}
      subject={subject}
      category={category}
      source={source}
      search={search}
      categories={categories}
      questions={questions}
      clubCount={clubCount}
      picked={picked}
      loading={loading}
      busy={busy}
      error={error}
      notice={notice}
      draft={draft}
      draftErrors={draftErrors}
      // クイズの問題は1つの教科から。教科を変えたら、選んだ問題と単元は外す
      onSubject={(s) => { setSubject(s); setCategory(''); setPicked([]); if (!draft.id) setDraft({ ...draft, subject: s }) }}
      onCategory={setCategory}
      onSource={setSource}
      onSearch={setSearch}
      onPick={(q) => setPicked((list) => togglePick(list, q))}
      onMakeQuiz={onMakeQuiz}
      onDraft={setDraft}
      onSave={() => void onSave()}
      onEdit={(q) => { setDraftErrors({}); setDraft(draftFromQuestion(q)) }}
      onArchive={(q) => void onArchive(q)}
    />
  )
}
