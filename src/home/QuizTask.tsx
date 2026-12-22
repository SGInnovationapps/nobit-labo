import { useCallback, useEffect, useRef, useState } from 'react'
import { DrillPlay } from './DrillPlay'
import { Marked } from './Marked'
import { answerDrill, drillNext, loadDrillResult, startQuiz } from './drillApi'
import type { DrillQuestion, DrillRecorded, DrillSummary, DrillVerdict } from './drillApi'
import { drillErrorMessage, quizPassed, quizProgressNote, quizRecordedNote, quizRetryNote, resultCheer } from './drillModel'

type Props = {
  /** ホームの課題の行（user_tasks の id）と、出す画面の見出し */
  userTask: { id: string; subject: string; title: string }
  /** 全問に答えて課題が完了したときに、ホームを読み直す */
  onRecorded: (r: DrillRecorded) => void
  onClose: () => void
}

type Phase =
  | { at: 'loading' }
  | { at: 'play'; sessionId: string; total: number; answered: number; correctCount: number; question: DrillQuestion; verdict: DrillVerdict | null }
  | { at: 'result'; summary: DrillSummary; recorded: DrillRecorded | null }

/**
 * 講師の4択クイズの課題（仕様書 v1.9 11-2・v2.0 12-1）。出題・答え合わせはドリルと同じ画面で、問題は講師が決めた順か、
 * 範囲の中から（まちがえた問題を先に）出る。全問に答えたら課題の完了。合格ラインがある課題は、届いたら完了で、
 * 届かなかったら学習の記録だけ残して、何度でもやり直せる。途中で閉じても、次に開くと続きから
 */
export function QuizTask({ userTask, onRecorded, onClose }: Props) {
  const [phase, setPhase] = useState<Phase>({ at: 'loading' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const started = useRef(false)

  const toResult = useCallback(async (sessionId: string, recorded: DrillRecorded | null) => {
    setPhase({ at: 'result', summary: await loadDrillResult(sessionId), recorded })
  }, [])

  const begin = useCallback(async () => {
    setBusy(true)
    setError(null)
    try {
      const s = await startQuiz(userTask.id)
      if (!s.question) {
        // すべて答えてあるのに完了になっていない（通信が切れたときなど）は、結果を出す
        await toResult(s.sessionId, null)
        return
      }
      setPhase({ at: 'play', sessionId: s.sessionId, total: s.total, answered: s.answered, correctCount: s.correct, question: s.question, verdict: null })
    } catch (e) {
      console.error(e)
      setError(drillErrorMessage(e))
    } finally {
      setBusy(false)
    }
  }, [userTask.id, toResult])

  useEffect(() => {
    if (started.current) return
    started.current = true
    void begin()
  }, [begin])

  async function onAnswer(choice: string) {
    if (phase.at !== 'play') return
    setBusy(true)
    setError(null)
    try {
      const v = await answerDrill(phase.sessionId, phase.question.id, choice)
      setPhase({ ...phase, answered: v.answered, correctCount: v.correctCount, verdict: v })
      if (v.result?.recorded) onRecorded(v.result)
    } catch (e) {
      console.error(e)
      setError(drillErrorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  async function onNext() {
    if (phase.at !== 'play' || !phase.verdict) return
    setBusy(true)
    setError(null)
    try {
      const q = phase.verdict.finished ? null : await drillNext(phase.sessionId)
      if (!q) {
        await toResult(phase.sessionId, phase.verdict.result)
        return
      }
      setPhase({ ...phase, question: q, verdict: null })
    } catch (e) {
      console.error(e)
      setError(drillErrorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  if (phase.at === 'play') {
    return (
      <DrillPlay
        subject={userTask.subject}
        mode="quiz"
        category={userTask.title}
        total={phase.total}
        answered={phase.answered}
        correctCount={phase.correctCount}
        question={phase.question}
        verdict={phase.verdict}
        busy={busy}
        error={error}
        onAnswer={(c) => void onAnswer(c)}
        onNext={() => void onNext()}
        // やりかけは残る。次に課題を開くと続きから
        onQuit={onClose}
        quitLabel="あとで続ける"
      />
    )
  }

  if (phase.at === 'result') {
    return (
      <QuizResultView
        subject={userTask.subject} title={userTask.title} summary={phase.summary} recorded={phase.recorded} onClose={onClose}
        busy={busy} onRetry={() => void begin()}
      />
    )
  }

  return (
    <div className="drill">
      <header className="drill-head">
        <p className="drill-where">{userTask.subject}　<span className="drill-mode">{userTask.title}</span></p>
        <button type="button" className="pick-close" onClick={onClose}>ホームにもどる</button>
      </header>
      {error ? (
        <>
          <p className="error" role="alert">{error}</p>
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void begin()}>もう一度開く</button>
        </>
      ) : (
        <p className="muted" role="status">問題を用意しています…</p>
      )}
    </div>
  )
}

type ResultProps = {
  subject: string
  title: string
  summary: DrillSummary
  recorded: DrillRecorded | null
  onClose: () => void
  busy?: boolean
  /** 合格ラインに届かなかったときの「もう一度解く」 */
  onRetry?: () => void
}

/** クイズの結果：正解数を主役に、前回より増えたか、課題の完了（または合格ラインまでの残り）と、まちがえた問題（答えと解説）を出す */
export function QuizResultView({ subject, title, summary, recorded, onClose, busy = false, onRetry }: ResultProps) {
  const progress = quizProgressNote(summary.correct, summary.previousCorrect)
  const retry = quizRetryNote(summary.correct, summary.total, summary.passRate)
  const passed = quizPassed(summary.correct, summary.total, summary.passRate)
  return (
    <div className="drill drill-result">
      <header className="drill-head">
        <p className="drill-where">{subject}　<span className="drill-mode">{title}</span></p>
      </header>

      <section className="drill-score" aria-label="結果">
        <p className="drill-score-main">
          <span className="num drill-score-num">{summary.correct}</span>
          <span className="drill-score-unit"> / {summary.total}問 正解</span>
        </p>
        {progress && <p className="drill-score-progress">{progress}</p>}
        <p className="drill-score-cheer">{resultCheer(summary.correct, summary.total)}</p>
      </section>

      {passed
        ? <p className="drill-recorded" role="status">{quizRecordedNote(recorded?.recorded ?? true, recorded?.coinsGranted ?? 0)}</p>
        : <p className="drill-recorded" role="status">{retry}</p>}
      <p className="muted">正解数とまちがえた問題は、課題を出した講師も見ます。</p>
      {recorded?.recorded && recorded.currentDays > 0 && (
        <p className="drill-streak">連続 <span className="num">{recorded.currentDays}</span>日</p>
      )}
      {recorded && recorded.newBadges.length > 0 && (
        <p className="drill-badges">新しいバッジ　{recorded.newBadges.map((b) => b.name).join('、')}</p>
      )}

      {summary.missed.length > 0 && (
        <section className="section" aria-labelledby="quiz-missed-h">
          <div className="today-head">
            <h2 id="quiz-missed-h">まちがえた問題</h2>
            <span className="rec-count"><span className="num">{summary.missed.length}</span> 問</span>
          </div>
          <ul className="drill-missed">
            {summary.missed.map((m, i) => (
              <li key={i}>
                <p className="drill-missed-q"><Marked text={m.question} /></p>
                <p className="drill-missed-a">答え　<Marked text={m.answer} /></p>
                {m.explanation && <p className="drill-missed-note"><Marked text={m.explanation} /></p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="actions">
        {!passed && onRetry && <button type="button" className="btn btn-primary" disabled={busy} onClick={onRetry}>もう一度解く</button>}
        <button type="button" className={!passed && onRetry ? 'btn btn-secondary' : 'btn btn-primary'} onClick={onClose}>ホームにもどる</button>
      </div>
    </div>
  )
}
