import { addDays } from '../home/homeModel.ts'

/** 登録週ごとの継続。weekN が null の週は、まだ終わっていない */
export type Cohort = {
  cohortWeek: string
  students: number
  week1: number | null
  week2: number | null
  week4: number | null
  week8: number | null
}

/** 週ごとの開いた日と学習した日（人×日） */
export type OpenWeek = {
  weekStart: string
  studentsOpened: number
  openDays: number
  studyDays: number
  openOnlyDays: number
  medianMinutesToRecord: number | null
}

export type Hypothesis = 1 | 2 | 3 | 4 | 5

/** 仕様書 v1.9 11章の「原因の仮説」 */
export const HYPOTHESES: ReadonlyArray<{ key: Hypothesis; label: string }> = [
  { key: 1, label: '開くきっかけ' },
  { key: 2, label: '誰かが見ている実感' },
  { key: 3, label: '今日やること' },
  { key: 4, label: '報酬' },
  { key: 5, label: '開くまでの手数' },
]

export const hypothesisLabel = (h: Hypothesis | null): string =>
  h === null ? 'その他' : `仮説${h} ${HYPOTHESES.find((x) => x.key === h)?.label ?? ''}`.trim()

export type Intervention = {
  id: string
  clubId: string
  startedOn: string
  hypothesis: Hypothesis | null
  title: string
  note: string | null
  beforeStudents: number
  beforeDaysPerWeek: number | null
  afterStudents: number | null
  afterDaysPerWeek: number | null
  afterDays: number
}

/** 仕様書 v1.9 11章の目安［仮］ */
export const TARGET_WEEK4_PCT = 60
export const TARGET_DAYS_PER_WEEK = 3

/** 割合（%）。分母が0、または値がまだない（週が終わっていない）ときは null */
export function pct(n: number | null, d: number): number | null {
  if (n === null || d <= 0) return null
  return Math.round((100 * n) / d)
}

/** 登録週の列の表示。まだ終わっていない週は「集計中」、生徒がいなければ「—」 */
export function cohortCell(n: number | null, students: number): { text: string; sub: string | null } {
  if (n === null) return { text: '集計中', sub: null }
  const p = pct(n, students)
  if (p === null) return { text: '—', sub: null }
  return { text: `${p}%`, sub: `${n}/${students}人` }
}

/** 複数の登録週を合わせた N 週目の継続率（その週が終わっている登録週だけで計算する） */
export function pooled(cohorts: ReadonlyArray<Cohort>, key: 'week1' | 'week2' | 'week4' | 'week8'): { pct: number | null; students: number } {
  let n = 0
  let d = 0
  for (const c of cohorts) {
    const v = c[key]
    if (v === null) continue
    n += v
    d += c.students
  }
  return { pct: pct(n, d), students: d }
}

/** 週の表示（例：12月1日〜7日） */
export function weekLabel(weekStart: string): string {
  const [, m1, d1] = weekStart.split('-').map(Number)
  const [, m2, d2] = addDays(weekStart, 6).split('-').map(Number)
  return m1 === m2 ? `${m1}月${d1}日〜${d2}日` : `${m1}月${d1}日〜${m2}月${d2}日`
}

/** 開いただけの日の割合 */
export const openOnlyPct = (w: OpenWeek): number | null => pct(w.openOnlyDays, w.openDays)

/** 施策の前後の差（後 − 前）。どちらかがなければ null */
export function effectDelta(i: Intervention): number | null {
  if (i.beforeDaysPerWeek === null || i.afterDaysPerWeek === null) return null
  return Math.round((i.afterDaysPerWeek - i.beforeDaysPerWeek) * 10) / 10
}

export const deltaLabel = (d: number | null): string => (d === null ? '' : d > 0 ? `+${d.toFixed(1)}日` : d < 0 ? `${d.toFixed(1)}日` : '±0日')

export const TITLE_MAX = 40
export const NOTE_MAX = 200

/** 施策の入力を検証する。問題がなければ null */
export function interventionProblem(date: string, title: string, note: string, today: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return '入れた日を入力してください'
  if (date > addDays(today, 60)) return '記録できるのは60日先までです'
  if (date < addDays(today, -365)) return '記録できるのは1年前までです'
  const t = [...title.trim()].length
  if (t === 0) return '施策の名前を入力してください'
  if (t > TITLE_MAX) return `施策の名前は${TITLE_MAX}文字までです`
  if ([...note.trim()].length > NOTE_MAX) return `メモは${NOTE_MAX}文字までです`
  return null
}

export function metricsErrorMessage(e: unknown): string {
  const text = e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : ''
  const table: Record<string, string> = {
    forbidden: '計測は運営だけが見られます。',
    out_of_range: '記録できるのは1年前から60日先までです。',
    invalid_title: '施策の名前は1〜40文字で入力してください。',
    invalid_note: 'メモは200文字までです。',
    no_club: 'クラブが見つかりませんでした。',
  }
  for (const [k, v] of Object.entries(table)) if (text.includes(k)) return v
  return '読み込み・保存ができませんでした。通信を確認して、もう一度お試しください。'
}
