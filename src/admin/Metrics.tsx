import { useCallback, useEffect, useState } from 'react'
import { addDays, dateLabel, jstDate } from '../home/homeModel'
import type { Club } from './adminApi'
import { addIntervention, loadInterventions, loadOpenMetrics, loadRetentionCohorts, removeIntervention } from './adminApi'
import {
  cohortCell, deltaLabel, effectDelta, HYPOTHESES, hypothesisLabel, interventionProblem, metricsErrorMessage, NOTE_MAX,
  openOnlyPct, pooled, TARGET_DAYS_PER_WEEK, TARGET_WEEK4_PCT, TITLE_MAX, weekLabel,
} from './metricsModel'
import type { Cohort, Hypothesis, Intervention, OpenWeek } from './metricsModel'

type Scope = 'club' | 'all'

type ViewProps = {
  clubName: string
  clubs: ReadonlyArray<Club>
  scope: Scope
  cohorts: Cohort[]
  opens: OpenWeek[]
  interventions: Intervention[]
  today: string
  busy: boolean
  error: string | null
  notice: string | null
  onScope: (s: Scope) => void
  onAdd: (allClubs: boolean, date: string, hypothesis: Hypothesis | null, title: string, note: string) => void
  onRemove: (id: string) => void
}

function CohortCell({ n, students }: { n: number | null; students: number }) {
  const c = cohortCell(n, students)
  return (
    <td>
      <span className={c.sub ? 'num metric-num' : 'muted'}>{c.text}</span>
      {c.sub && <span className="metric-sub">{c.sub}</span>}
    </td>
  )
}

export function MetricsView({ clubName, clubs, scope, cohorts, opens, interventions, today, busy, error, notice, onScope, onAdd, onRemove }: ViewProps) {
  const [date, setDate] = useState(today)
  const [hypothesis, setHypothesis] = useState<Hypothesis | null>(1)
  const [title, setTitle] = useState('')
  const [note, setNote] = useState('')
  const [allClubs, setAllClubs] = useState(false)
  const [confirmId, setConfirmId] = useState<string | null>(null)
  const w4 = pooled(cohorts, 'week4')
  const problem = title === '' && note === '' ? null : interventionProblem(date, title, note, today)
  const canAdd = !busy && title.trim() !== '' && interventionProblem(date, title, note, today) === null
  const clubNameOf = (id: string) => clubs.find((c) => c.id === id)?.name ?? ''

  return (
    <>
      <div className="adm-title-row">
        <h1 className="adm-h1">計測<span className="adm-grade">{scope === 'all' ? '全クラブ' : clubName}</span></h1>
        <fieldset className="choices adm-choices">
          <legend className="adm-sr">集計の範囲</legend>
          <label className="choice">
            <input type="radio" name="mt-scope" checked={scope === 'club'} onChange={() => onScope('club')} />
            <span className="choice-face">このクラブ</span>
          </label>
          <label className="choice">
            <input type="radio" name="mt-scope" checked={scope === 'all'} onChange={() => onScope('all')} />
            <span className="choice-face">全クラブ</span>
          </label>
        </fieldset>
      </div>
      <p className="muted">
        継続は「登録した週から数えて、その週に1日以上学習した生徒の割合」です。学習はタスク完了・教科タグ・タイマーのどれか1件で数え、開いただけの日は数えません。
        生徒は承認済みと退会した生徒で、承認待ちは数えません。週は月曜〜日曜です。
      </p>

      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p className="adm-notice" role="status">{notice}</p>}

      <section className="adm-section" aria-labelledby="mt-ret">
        <h2 id="mt-ret">登録週ごとの継続</h2>
        <p className="metric-lead">
          4週目の継続 <span className="num metric-big">{w4.pct === null ? '—' : `${w4.pct}%`}</span>
          <span className="metric-sub">{w4.students > 0 ? `4週目まで終わった${w4.students}人` : '4週目まで終わった生徒はまだいません'}・目安 {TARGET_WEEK4_PCT}%［仮］</span>
        </p>
        {cohorts.length === 0 ? (
          <p className="muted">直近12週に登録した生徒はいません。</p>
        ) : (
          <div className="alert-table-wrap">
            <table className="alert-table metric-table">
              <thead>
                <tr><th scope="col">登録週</th><th scope="col">生徒</th><th scope="col">1週目</th><th scope="col">2週目</th><th scope="col">4週目</th><th scope="col">8週目</th></tr>
              </thead>
              <tbody>
                {cohorts.map((c) => (
                  <tr key={c.cohortWeek}>
                    <th scope="row">{weekLabel(c.cohortWeek)}</th>
                    <td><span className="num metric-num">{c.students}</span><span className="metric-sub">人</span></td>
                    <CohortCell n={c.week1} students={c.students} />
                    <CohortCell n={c.week2} students={c.students} />
                    <CohortCell n={c.week4} students={c.students} />
                    <CohortCell n={c.week8} students={c.students} />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="adm-section" aria-labelledby="mt-open">
        <h2 id="mt-open">開いた日と学習した日</h2>
        <p className="muted">生徒1人が1日に開けば1と数えます。「開いただけ」は、開いた日に学習の記録がなかった日です。「最初の記録まで」は、その日に初めて開いてから最初の記録までの時間の中央値です。今週は途中までの数字です。</p>
        <div className="alert-table-wrap">
          <table className="alert-table metric-table">
            <thead>
              <tr><th scope="col">週</th><th scope="col">開いた生徒</th><th scope="col">開いた日</th><th scope="col">学習した日</th><th scope="col">開いただけ</th><th scope="col">最初の記録まで</th></tr>
            </thead>
            <tbody>
              {opens.map((w) => {
                const p = openOnlyPct(w)
                return (
                  <tr key={w.weekStart}>
                    <th scope="row">{weekLabel(w.weekStart)}</th>
                    <td><span className="num metric-num">{w.studentsOpened}</span><span className="metric-sub">人</span></td>
                    <td><span className="num metric-num">{w.openDays}</span></td>
                    <td><span className="num metric-num">{w.studyDays}</span></td>
                    <td><span className="num metric-num">{w.openOnlyDays}</span>{p !== null && <span className="metric-sub">{p}%</span>}</td>
                    <td>{w.medianMinutesToRecord === null ? <span className="muted">—</span> : <><span className="num metric-num">{w.medianMinutesToRecord}</span><span className="metric-sub">分</span></>}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="adm-section" aria-labelledby="mt-int">
        <h2 id="mt-int">施策の記録と前後</h2>
        <p className="muted">
          施策を入れた日を記録すると、その前14日と後14日の「生徒1人あたりの週の学習日数」を並べます（後は7日たってから出します。目安は週{TARGET_DAYS_PER_WEEK}日［仮］）。生徒が少ないため、くらべるのは前後だけです。
        </p>
        <div className="adm-inline-form">
          <div className="field">
            <label htmlFor="mt-date">入れた日</label>
            <input id="mt-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div className="field metric-select">
            <label htmlFor="mt-hyp">確かめる仮説</label>
            <select id="mt-hyp" value={hypothesis ?? ''} onChange={(e) => setHypothesis(e.target.value === '' ? null : (Number(e.target.value) as Hypothesis))}>
              {HYPOTHESES.map((h) => (
                <option key={h.key} value={h.key}>{hypothesisLabel(h.key)}</option>
              ))}
              <option value="">その他</option>
            </select>
          </div>
        </div>
        <div className="adm-inline-form">
          <div className="field">
            <label htmlFor="mt-title">施策の名前（{TITLE_MAX}文字まで）</label>
            <input id="mt-title" type="text" value={title} placeholder="例：今日の1問の配信を始めた" onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="mt-note">メモ（任意・{NOTE_MAX}文字まで）</label>
            <input id="mt-note" type="text" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
        </div>
        <div className="adm-inline-form">
          <label className="metric-check">
            <input type="checkbox" checked={allClubs} onChange={(e) => setAllClubs(e.target.checked)} />
            全クラブに記録する（外すと「{clubName}」だけ）
          </label>
          <button type="button" className="btn btn-primary" disabled={!canAdd} onClick={() => {
            onAdd(allClubs, date, hypothesis, title, note)
            setTitle('')
            setNote('')
          }}>
            記録する
          </button>
        </div>
        {problem && <p className="error" role="alert">{problem}</p>}

        {interventions.length === 0 ? (
          <p className="muted">記録した施策はありません。</p>
        ) : (
          <ul className="ev-list">
            {interventions.map((i) => {
              const d = effectDelta(i)
              return (
                <li key={i.id} className="ev-row">
                  <div className="metric-int">
                    <div className="ev-main">
                      <span className="ev-date">{dateLabel(i.startedOn)}</span>
                      <span className="metric-kind">{hypothesisLabel(i.hypothesis)}</span>
                      <span>{i.title}</span>
                      {scope === 'all' && <span className="ev-note">{clubNameOf(i.clubId)}</span>}
                    </div>
                    {i.note && <p className="ev-note metric-note">{i.note}</p>}
                    <p className="metric-effect">
                      前 <span className="num metric-num">{i.beforeDaysPerWeek ?? '—'}</span><span className="metric-sub">日/週・{i.beforeStudents}人</span>
                      {i.startedOn > today ? (
                        <span className="metric-sub">これから入れる施策です</span>
                      ) : i.afterDaysPerWeek === null && i.afterStudents === null ? (
                        <span className="metric-sub">後は {dateLabel(addDays(i.startedOn, 7))} から出ます</span>
                      ) : (
                        <>
                          <span className="metric-after">後</span> <span className="num metric-num">{i.afterDaysPerWeek ?? '—'}</span><span className="metric-sub">日/週・{i.afterStudents ?? 0}人・{i.afterDays}日分</span>
                          {d !== null && <span className="metric-delta">{deltaLabel(d)}</span>}
                        </>
                      )}
                    </p>
                  </div>
                  {confirmId === i.id ? (
                    <div className="adm-actions-row">
                      <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => { setConfirmId(null); onRemove(i.id) }}>削除する</button>
                      <button type="button" className="btn btn-quiet" onClick={() => setConfirmId(null)}>やめる</button>
                    </div>
                  ) : (
                    <button type="button" className="btn btn-quiet" onClick={() => setConfirmId(i.id)} aria-label={`${dateLabel(i.startedOn)}の「${i.title}」を削除`}>
                      削除
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </>
  )
}

export default function Metrics({ club, clubs }: { club: Club; clubs: ReadonlyArray<Club> }) {
  const [scope, setScope] = useState<Scope>('club')
  const [cohorts, setCohorts] = useState<Cohort[]>([])
  const [opens, setOpens] = useState<OpenWeek[]>([])
  const [interventions, setInterventions] = useState<Intervention[]>([])
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const today = jstDate(Date.now())
  const target = scope === 'all' ? null : club.id

  const reload = useCallback(async () => {
    const [c, o, i] = await Promise.all([loadRetentionCohorts(target), loadOpenMetrics(target), loadInterventions(target)])
    setCohorts(c)
    setOpens(o)
    setInterventions(i)
    setLoaded(true)
  }, [target])

  useEffect(() => {
    setLoaded(false)
    setError(null)
    reload().catch((e) => {
      console.error(e)
      setError(metricsErrorMessage(e))
    })
  }, [reload])

  async function run(action: () => Promise<string>) {
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const done = await action()
      await reload()
      setNotice(done)
    } catch (e) {
      console.error(e)
      setError(metricsErrorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  if (!loaded && !error) return <p className="lead">読み込み中です…</p>
  return (
    <MetricsView
      clubName={club.name}
      clubs={clubs}
      scope={scope}
      cohorts={cohorts}
      opens={opens}
      interventions={interventions}
      today={today}
      busy={busy}
      error={error}
      notice={notice}
      onScope={setScope}
      onAdd={(all, d, h, t, n) =>
        void run(async () => {
          const count = await addIntervention(all ? null : [club.id], d, h, t, n)
          return count > 1 ? `${count}クラブに施策を記録しました。` : '施策を記録しました。'
        })
      }
      onRemove={(id) => void run(async () => { await removeIntervention(id); return '施策を削除しました。' })}
    />
  )
}
