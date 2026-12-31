// 学習教室の講師の課題（画面11 課題・画面18 課題の進捗）の表示・入力ロジック。画面にも通信にも依存しない純粋な関数。
// 仕様書 v1.9 11-2。課題は配信タスク（tasks の kind = assigned）を広げたもので、状態の決め方は taskModel と同じ。

import { addDays, noteFirstLine } from '../home/homeModel.ts'
import { taskStatus, TASK_GRADES } from './taskModel.ts'
import type { AdminTask, Recurrence, TaskStatus } from './taskModel.ts'

export const NOTE_MAX = 1000
export const TITLE_MAX = 60
/** 講師の課題の報酬（確定 2026-12-08）と、配信タスクの報酬の1日の上限 */
export const TEACHER_TASK_COINS = 10
export const DAILY_TASK_COINS_CAP = 30

export type Assignment = {
  id: string
  title: string
  subject: string
  note: string | null
  taskType: 'report' | 'quiz'
  recurrence: Recurrence
  startsOn: string
  dueOn: string | null
  estimatedMinutes: number | null
  targetGrades: number[] | null
  /** 生徒を選んで出したときの相手。空は「全員」か「学年」 */
  recipientIds: string[]
  createdByRole: 'operator' | 'teacher' | null
  createdByName: string | null
  archivedAt: string | null
  /** クイズの問題数（選んだ問題の数か、おまかせの問題数）。完了報告は null */
  quizCount: number | null
  /** おまかせのクイズの単元（null はすべての単元か、問題を選んだクイズ） */
  quizCategory: string | null
  /** おまかせのクイズか（生徒が始めるときに問題を選ぶ）。false は問題を選んだクイズか完了報告 */
  quizAuto: boolean
  /** 範囲指定のクイズの単元（複数）。null は前の段階の課題か、すべての単元 */
  quizCategories: string[] | null
  /** 範囲指定のクイズの出し方 */
  quizOrder: QuizOrder | null
  /** 合格ライン（％）。null はなし */
  quizPassRate: number | null
  /** 添えた教材（仕様書 v2.0 12-2）。null はなし */
  materialId: string | null
  materialTitle: string | null
  /** くり返し配信のひな形（仕様書 v2.0 12-3）：出す曜日（1=月〜7=日）と、期限は出した日から何日後か。ひな形でなければ null */
  repeatWeekdays: number[] | null
  repeatDueDays: number | null
  /** くり返し配信で作った課題なら、そのひな形 */
  repeatParentId: string | null
}

export type BoardStudent = { id: string; name: string | null; grade: number | null }

export type BoardCell = {
  taskId: string
  studentId: string
  userTaskId: string
  taskDate: string
  completedAt: string | null
  seenAt: string | null
  /** クイズの正解数と問題数（解き終えた最後の1回）。完了報告は null */
  quizCorrect: number | null
  quizTotal: number | null
  /** 添えた教材を開いた時刻と、最後に見たページ（開いていなければ null） */
  materialOpenedAt: string | null
  materialLastPage: number | null
}

export type AssignmentBoard = {
  today: string
  tasks: Assignment[]
  students: BoardStudent[]
  cells: BoardCell[]
}

const str = (v: unknown): string | null => (typeof v === 'string' ? v : null)
const num = (v: unknown): number | null => (typeof v === 'number' ? v : null)

/** assignment_board() の答えを画面の型にする */
export function parseBoard(raw: unknown): AssignmentBoard {
  const r = (raw ?? {}) as Record<string, unknown>
  const arr = (v: unknown): Array<Record<string, unknown>> => (Array.isArray(v) ? (v as Array<Record<string, unknown>>) : [])
  return {
    today: str(r.today) ?? '',
    tasks: arr(r.tasks).map((t) => ({
      id: String(t.id),
      title: String(t.title ?? ''),
      subject: String(t.subject ?? ''),
      note: str(t.note),
      taskType: t.task_type === 'quiz' ? 'quiz' : 'report',
      recurrence: (str(t.recurrence) ?? 'none') as Recurrence,
      startsOn: String(t.starts_on ?? ''),
      dueOn: str(t.due_on),
      estimatedMinutes: num(t.estimated_minutes),
      targetGrades: Array.isArray(t.target_grades) ? (t.target_grades as number[]) : null,
      recipientIds: Array.isArray(t.recipient_ids) ? (t.recipient_ids as string[]) : [],
      createdByRole: t.created_by_role === 'teacher' ? 'teacher' : t.created_by_role === 'operator' ? 'operator' : null,
      createdByName: str(t.created_by_name),
      archivedAt: str(t.archived_at),
      quizCount: num(t.quiz_count),
      quizCategory: str(t.quiz_category),
      quizAuto: t.quiz_auto === true,
      quizCategories: Array.isArray(t.quiz_categories) ? (t.quiz_categories as unknown[]).map(String) : null,
      quizOrder: t.quiz_order === 'random' ? 'random' : t.quiz_order === 'missed_first' ? 'missed_first' : null,
      quizPassRate: num(t.quiz_pass_rate),
      materialId: str(t.material_id),
      materialTitle: str(t.material_title),
      repeatWeekdays: Array.isArray(t.repeat_weekdays) ? (t.repeat_weekdays as unknown[]).map(Number) : null,
      repeatDueDays: num(t.repeat_due_days),
      repeatParentId: str(t.repeat_parent_id),
    })),
    students: arr(r.students).map((s) => ({ id: String(s.id), name: str(s.name), grade: num(s.grade) })),
    cells: arr(r.cells).map((c) => ({
      taskId: String(c.task_id),
      studentId: String(c.student_id),
      userTaskId: String(c.user_task_id),
      taskDate: String(c.task_date ?? ''),
      completedAt: str(c.completed_at),
      seenAt: str(c.seen_at),
      quizCorrect: num(c.quiz_correct),
      quizTotal: num(c.quiz_total),
      materialOpenedAt: str(c.material_opened_at),
      materialLastPage: num(c.material_last_page),
    })),
  }
}

function asTask(a: Assignment): AdminTask {
  return {
    id: a.id, clubId: '', title: a.title, subject: a.subject, startsOn: a.startsOn, dueOn: a.dueOn,
    recurrence: a.recurrence, estimatedMinutes: a.estimatedMinutes, archivedAt: a.archivedAt, targetGrades: a.targetGrades,
  }
}

export function assignmentStatus(a: Assignment, today: string): TaskStatus {
  // くり返し配信のひな形は、終える日（due_on）がなければ終えるまで配信中
  if (isRepeatTemplate(a)) return taskStatus({ ...asTask(a), recurrence: 'weekly' }, today)
  return taskStatus(asTask(a), today)
}

export function groupAssignments(list: ReadonlyArray<Assignment>, today: string): Record<TaskStatus, Assignment[]> {
  const out: Record<TaskStatus, Assignment[]> = { active: [], scheduled: [], ended: [] }
  for (const a of list) out[assignmentStatus(a, today)].push(a)
  return out
}

/** その生徒に出している課題か（DB の sync_today_tasks と同じ規則：生徒を選んだら選んだ生徒、学年なら学年、なければ全員） */
export function isTarget(a: Assignment, s: BoardStudent): boolean {
  if (a.recipientIds.length > 0) return a.recipientIds.includes(s.id)
  if (a.targetGrades && a.targetGrades.length > 0) return s.grade !== null && a.targetGrades.includes(s.grade)
  return true
}

export function gradeLabel(grade: number | null): string {
  return TASK_GRADES.find((g) => g.value === grade)?.label ?? ''
}

/** 出す相手の表示：「教室の全員」「中2 全員」「生徒 3 人」 */
export function recipientsLabel(a: Pick<Assignment, 'recipientIds' | 'targetGrades'>, orgWord = '教室'): string {
  if (a.recipientIds.length > 0) return `生徒 ${a.recipientIds.length} 人`
  if (a.targetGrades && a.targetGrades.length > 0) return `${a.targetGrades.map(gradeLabel).join('・')} 全員`
  return `${orgWord}の全員`
}

const md = (date: string) => {
  const [, m, d] = date.split('-').map(Number)
  return `${m}/${String(d).padStart(2, '0')}`
}

/** 曜日（ISO 1=月〜7=日） */
export const WEEKDAYS: ReadonlyArray<{ value: number; label: string }> = [
  { value: 1, label: '月' }, { value: 2, label: '火' }, { value: 3, label: '水' }, { value: 4, label: '木' },
  { value: 5, label: '金' }, { value: 6, label: '土' }, { value: 7, label: '日' },
]

/** くり返し配信のひな形か */
export function isRepeatTemplate(a: Pick<Assignment, 'repeatWeekdays'>): boolean {
  return Array.isArray(a.repeatWeekdays) && a.repeatWeekdays.length > 0
}

/** 「毎週 月・木」 */
export function weekdaysLabel(days: ReadonlyArray<number>): string {
  const names = WEEKDAYS.filter((w) => days.includes(w.value)).map((w) => w.label)
  return names.length === 7 ? '毎日' : `毎週 ${names.join('・')}`
}

/** 期限の日数の表示：「その日のうち」「6日後」 */
export function dueDaysLabel(n: number): string {
  return n === 0 ? 'その日のうち' : `${n}日後`
}

/** ひな形の一覧の表示：「毎週 月・木に出す（期限は6日後）」 */
export function repeatLabel(a: Pick<Assignment, 'repeatWeekdays' | 'repeatDueDays'>): string | null {
  if (!a.repeatWeekdays || a.repeatWeekdays.length === 0) return null
  return `${weekdaysLabel(a.repeatWeekdays)}に出す（期限は${dueDaysLabel(a.repeatDueDays ?? 0)}）`
}

/** 列の見出しの「期限 12/08」「期限 毎日」 */
export function dueLabel(a: Pick<Assignment, 'dueOn' | 'recurrence'>): string {
  if (a.recurrence === 'daily') return '毎日'
  if (a.recurrence === 'weekdays') return '平日'
  if (a.recurrence === 'weekly') return '毎週'
  return a.dueOn ? md(a.dueOn) : 'なし'
}

/** 課題の種類の表示：「完了報告」「4択クイズ 10問」「4択クイズ 範囲 5問」「4択クイズ 範囲 10問 合格8割」 */
export function typeLabel(a: Pick<Assignment, 'taskType'> & Partial<Pick<Assignment, 'quizCount' | 'quizAuto' | 'quizPassRate'>>): string {
  if (a.taskType !== 'quiz') return '完了報告'
  const pass = a.quizPassRate ? ` 合格${a.quizPassRate / 10}割` : ''
  if (a.quizCount == null) return `4択クイズ${pass}`
  return `4択クイズ${a.quizAuto ? ' 範囲' : ''} ${a.quizCount}問${pass}`
}

/** 範囲指定のクイズの単元の表示：「一次関数・確率」。3つを超えたら「一次関数・確率 ほか2」。なければ null */
export function quizScopeLabel(a: Pick<Assignment, 'quizAuto' | 'quizCategory'> & Partial<Pick<Assignment, 'quizCategories'>>): string | null {
  if (!a.quizAuto) return null
  const cats = a.quizCategories ?? (a.quizCategory ? [a.quizCategory] : [])
  if (cats.length === 0) return 'すべての単元'
  if (cats.length <= 3) return cats.join('・')
  return `${cats.slice(0, 2).join('・')} ほか${cats.length - 2}`
}

/** メモの1行目（ホームと同じ規則） */
export { noteFirstLine }

/** 教材を開いた（未完了のマスに小さく出す）。lastPage は最後に見たページ */
export type OpenedMark = { lastPage: number | null }

export type CellView =
  | { kind: 'notTarget' }
  | { kind: 'todo'; opened: OpenedMark | null }
  | { kind: 'overdue'; opened: OpenedMark | null }
  | { kind: 'done'; userTaskId: string; completedAt: string; seen: boolean; score: { correct: number; total: number } | null }

/**
 * マスの中身。完了時刻、未完了は空白、期限を過ぎた未完了は「期限切れ」、出していない生徒は「—」。
 * くり返す課題は、その日（今日）の分を見る
 */
export function cellView(a: Assignment, s: BoardStudent, cells: ReadonlyArray<BoardCell>, today: string): CellView {
  if (!isTarget(a, s)) return { kind: 'notTarget' }
  const c = cells.find((x) => x.taskId === a.id && x.studentId === s.id)
  if (c && c.completedAt) {
    const score = a.taskType === 'quiz' && c.quizCorrect !== null && c.quizTotal !== null ? { correct: c.quizCorrect, total: c.quizTotal } : null
    return { kind: 'done', userTaskId: c.userTaskId, completedAt: c.completedAt, seen: c.seenAt !== null, score }
  }
  const opened = a.materialId !== null && c?.materialOpenedAt ? { lastPage: c.materialLastPage } : null
  if (a.recurrence === 'none' && a.dueOn !== null && a.dueOn < today) return { kind: 'overdue', opened }
  return { kind: 'todo', opened }
}

/** マスの「開いた」の文字（「開いた p.3」） */
export function openedLabel(o: OpenedMark): string {
  return o.lastPage === null ? '開いた' : `開いた p.${o.lastPage}`
}

/**
 * 教材を添えた課題の列の「開いた 8・うち完了 6」（仕様書 v2.0 12-7：教材を開いた人のうち終わった人の割合）。
 * 教材がない課題は null
 */
export function materialCount(a: Assignment, students: ReadonlyArray<BoardStudent>, cells: ReadonlyArray<BoardCell>): { opened: number; done: number } | null {
  if (a.materialId === null) return null
  let opened = 0
  let done = 0
  for (const s of students) {
    if (!isTarget(a, s)) continue
    const c = cells.find((x) => x.taskId === a.id && x.studentId === s.id)
    if (!c?.materialOpenedAt) continue
    opened += 1
    if (c.completedAt) done += 1
  }
  return { opened, done }
}

/** 列の見出しの「完了 9/12」：出している生徒のうち、完了した人数 */
export function columnCount(a: Assignment, students: ReadonlyArray<BoardStudent>, cells: ReadonlyArray<BoardCell>, today: string): { done: number; total: number } {
  let done = 0
  let total = 0
  for (const s of students) {
    const v = cellView(a, s, cells, today)
    if (v.kind === 'notTarget') continue
    total += 1
    if (v.kind === 'done') done += 1
  }
  return { done, total }
}

/** 学年で絞る（null は全員） */
export function filterByGrade(students: ReadonlyArray<BoardStudent>, grade: number | null): BoardStudent[] {
  return grade === null ? [...students] : students.filter((s) => s.grade === grade)
}

/** いる生徒の学年（絞り込みのボタン用、小さい順） */
export function gradesPresent(students: ReadonlyArray<BoardStudent>): number[] {
  return [...new Set(students.flatMap((s) => (s.grade === null ? [] : [s.grade])))].sort((a, b) => a - b)
}

/** まとめて「見たよ」を付ける対象：表に出ている完了のうち、まだ付けていないもの */
export function unseenDone(tasks: ReadonlyArray<Assignment>, students: ReadonlyArray<BoardStudent>, cells: ReadonlyArray<BoardCell>, today: string): string[] {
  const out: string[] = []
  for (const a of tasks) {
    for (const s of students) {
      const v = cellView(a, s, cells, today)
      if (v.kind === 'done' && !v.seen) out.push(v.userTaskId)
    }
  }
  return out
}

/** 期限を過ぎた課題を進捗の表に残す日数（「期限切れ」を見せる間） */
export const OVERDUE_DAYS = 7

/** 進捗の表に出す課題：配信中の課題と、期限を過ぎて OVERDUE_DAYS 日以内の課題（終えた課題は出さない。並びは DB のまま） */
export function progressTasks(list: ReadonlyArray<Assignment>, today: string): Assignment[] {
  const from = addDays(today, -OVERDUE_DAYS)
  return list.filter((a) => {
    // くり返し配信のひな形は生徒に届かない（出した週ごとの課題が列になる）
    if (isRepeatTemplate(a)) return false
    const st = assignmentStatus(a, today)
    if (st === 'active') return true
    return st === 'ended' && !a.archivedAt && a.dueOn !== null && a.dueOn >= from
  })
}

export function timeLabel(iso: string): string {
  const d = new Date(new Date(iso).getTime() + 9 * 3600 * 1000)
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`
}

// ---- 課題を出すフォーム ----

export type Audience = 'all' | 'grade' | 'pick'

/** クイズの問題の出し方：選んだ問題（並びつき）か、範囲指定（単元と問題数。生徒が始めるときに選ぶ） */
export type QuizSource = 'pick' | 'auto'

/** 範囲指定のクイズの出し方（仕様書 v2.0 12-1）：まちがえた問題を先に（初期値）／ランダム */
export type QuizOrder = 'missed_first' | 'random'
export const QUIZ_ORDERS: ReadonlyArray<{ value: QuizOrder; label: string }> = [
  { value: 'missed_first', label: 'まちがえた問題を先に' },
  { value: 'random', label: 'ランダム' },
]

/** 合格ライン（0 はなし）。届かなければ何度でもやり直せる */
export const PASS_RATES: ReadonlyArray<{ value: 0 | 60 | 80; label: string }> = [
  { value: 0, label: 'なし' },
  { value: 60, label: '6割' },
  { value: 80, label: '8割' },
]

/** 範囲指定の問題数の選択肢 */
export const QUIZ_TOTALS = [5, 10, 20] as const

/** 保存した範囲（quiz_ranges） */
export type QuizRange = { id: string; name: string; subject: string; categories: string[] }
export const RANGE_NAME_MAX = 40

export function parseRanges(raw: unknown): QuizRange[] {
  if (!Array.isArray(raw)) return []
  return (raw as Array<Record<string, unknown>>).map((r) => ({
    id: String(r.id),
    name: String(r.name ?? ''),
    subject: String(r.subject ?? ''),
    categories: Array.isArray(r.categories) ? (r.categories as unknown[]).map(String) : [],
  }))
}

/** 範囲を選んだとき：単元を範囲のものにし、範囲の id を覚える */
export function applyRange(d: AssignmentDraft, r: QuizRange): AssignmentDraft {
  return { ...d, subject: r.subject, quizRangeId: r.id, quizCategories: [...r.categories] }
}

/** 単元を付け外しする。範囲から変えたら、範囲の id は外す（出した課題には単元の写しが残る） */
export function toggleCategory(d: AssignmentDraft, category: string): AssignmentDraft {
  const has = d.quizCategories.includes(category)
  return { ...d, quizRangeId: null, quizCategories: has ? d.quizCategories.filter((c) => c !== category) : [...d.quizCategories, category] }
}

/** 選んだ問題（フォームに出す分） */
export type PickedQuestion = { id: string; body: string; source: 'bank' | 'club' }

/** クイズの問題数の上限（仕様書 v1.9 11-2：1〜30問） */
export const QUIZ_MAX = 30
export const QUIZ_AUTO_DEFAULT = 10

export type AssignmentDraft = {
  title: string
  subject: string
  note: string
  audience: Audience
  grades: number[]
  studentIds: string[]
  dueOn: string
  recurrence: Recurrence
  minutes: string
  taskType: 'report' | 'quiz'
  quizSource: QuizSource
  /** 選んだ問題（並びのまま）。問題の画面（19）で選ぶ */
  questions: PickedQuestion[]
  /** 範囲指定の単元（空はすべての単元）と問題数 */
  quizCategories: string[]
  quizTotal: string
  /** 範囲から選んだときの範囲の id（単元を変えたら null） */
  quizRangeId: string | null
  quizOrder: QuizOrder
  /** 合格ライン（0 はなし） */
  quizPassRate: 0 | 60 | 80
  /** 添える教材（空はなし） */
  materialId: string
  /** 配信（仕様書 v2.0 12-3）：今日から／配信日を決める（予約）／毎週くり返し出す */
  delivery: Delivery
  /** 配信日（予約）・くり返しを始める日 */
  startsOn: string
  repeatWeekdays: number[]
  /** 期限は出した日から何日後か（0〜13） */
  repeatDueDays: number
  /** くり返しを終える日（空は終えるまで） */
  repeatUntil: string
}

export type Delivery = 'now' | 'later' | 'repeat'
export const DELIVERIES: ReadonlyArray<{ value: Delivery; label: string }> = [
  { value: 'now', label: '今日から' },
  { value: 'later', label: '配信日を決める' },
  { value: 'repeat', label: '毎週くり返し出す' },
]
/** くり返し配信の期限の選択肢（出した日から） */
export const REPEAT_DUE_DAYS: ReadonlyArray<number> = [0, 1, 2, 3, 4, 5, 6, 7, 13]

export function emptyAssignment(today: string): AssignmentDraft {
  return {
    title: '', subject: '数学', note: '', audience: 'all', grades: [], studentIds: [], dueOn: today, recurrence: 'none', minutes: '',
    taskType: 'report', quizSource: 'auto', questions: [], quizCategories: [], quizTotal: String(QUIZ_AUTO_DEFAULT),
    quizRangeId: null, quizOrder: 'missed_first', quizPassRate: 0, materialId: '',
    delivery: 'now', startsOn: today, repeatWeekdays: [], repeatDueDays: 6, repeatUntil: '',
  }
}

/** 問題の画面から「この問題で課題を作る」「おまかせで10問」を押したときの、フォームの初期値 */
export type QuizPrefill =
  | { source: 'pick'; subject: string; questions: PickedQuestion[] }
  | { source: 'auto'; subject: string; category: string; total: number }

export function draftFromPrefill(today: string, p: QuizPrefill): AssignmentDraft {
  const d = emptyAssignment(today)
  if (p.source === 'pick') return { ...d, taskType: 'quiz', subject: p.subject, quizSource: 'pick', questions: p.questions.slice(0, QUIZ_MAX) }
  return { ...d, taskType: 'quiz', subject: p.subject, quizSource: 'auto', quizCategories: p.category === '' ? [] : [p.category], quizTotal: String(p.total) }
}

export type AssignmentErrors = Partial<Record<'title' | 'note' | 'audience' | 'dueOn' | 'minutes' | 'quiz' | 'startsOn' | 'repeat', string>>

export function validateAssignment(d: AssignmentDraft, today: string): AssignmentErrors {
  const e: AssignmentErrors = {}
  const title = d.title.trim()
  if (title === '') e.title = 'タイトルを入れてください'
  else if ([...title].length > TITLE_MAX) e.title = `タイトルは${TITLE_MAX}字までです`
  if ([...d.note].length > NOTE_MAX) e.note = `メモは${NOTE_MAX.toLocaleString('ja-JP')}字までです`
  if (d.audience === 'grade' && d.grades.length === 0) e.audience = '学年を選んでください'
  if (d.audience === 'pick' && d.studentIds.length === 0) e.audience = '生徒を選んでください'
  if (d.delivery === 'repeat') {
    if (d.repeatWeekdays.length === 0) e.repeat = '出す曜日を選んでください'
    if (d.startsOn === '' || d.startsOn < today) e.startsOn = '始める日は今日以降にしてください'
    else if (d.repeatUntil !== '' && d.repeatUntil < d.startsOn) e.repeat = '終える日は始める日より後にしてください'
  } else {
    const starts = d.delivery === 'later' ? d.startsOn : today
    if (d.delivery === 'later' && (d.startsOn === '' || d.startsOn <= today)) e.startsOn = '配信日は明日以降にしてください（今日なら「今日から」）'
    if (d.dueOn !== '' && d.dueOn < starts) e.dueOn = d.delivery === 'later' ? '期限は配信日以降にしてください' : '期限は今日以降にしてください'
    if (d.recurrence === 'none' && d.dueOn === '') e.dueOn = 'くり返さない課題には期限を入れてください'
  }
  if (d.minutes.trim() !== '') {
    const m = Number(d.minutes.trim())
    if (!Number.isInteger(m) || m < 1 || m > 600) e.minutes = '見込み時間は1〜600分の整数で入れてください'
  }
  if (d.taskType === 'quiz') {
    if (d.quizSource === 'pick') {
      if (d.questions.length === 0) e.quiz = '問題を1問以上選んでください（「問題」の画面で選べます）'
      else if (d.questions.length > QUIZ_MAX) e.quiz = `問題は${QUIZ_MAX}問までです`
    } else {
      const n = Number(d.quizTotal.trim())
      if (!Number.isInteger(n) || n < 1 || n > QUIZ_MAX) e.quiz = `問題数は1〜${QUIZ_MAX}の整数で入れてください`
    }
  }
  return e
}

/** create_assignment() に渡す値 */
export function assignmentParams(clubId: string, d: AssignmentDraft, today: string) {
  const minutes = d.minutes.trim() === '' ? null : Number(d.minutes.trim())
  return {
    p_club_id: clubId,
    p_title: d.title.trim(),
    p_subject: d.subject,
    p_note: d.note.trim() === '' ? null : d.note.trim(),
    p_starts_on: d.delivery === 'now' ? today : d.startsOn,
    p_due_on: d.delivery === 'repeat' || d.dueOn === '' ? null : d.dueOn,
    p_recurrence: d.delivery === 'repeat' ? 'none' : d.recurrence,
    p_estimated_minutes: minutes,
    p_target_grades: d.audience === 'grade' ? [...d.grades].sort((a, b) => a - b) : null,
    p_student_ids: d.audience === 'pick' ? d.studentIds : null,
    // 教材を添えないときは送らない（教材の段階の DB を反映する前でも、課題は出せるように）
    ...(d.materialId === '' ? {} : { p_material_id: d.materialId }),
    // くり返し配信のときだけ送る（予約・くり返しの段階の DB を反映する前でも、ふつうの課題は出せるように）
    ...(d.delivery === 'repeat'
      ? { p_repeat_weekdays: [...d.repeatWeekdays].sort((a, b) => a - b), p_repeat_due_days: d.repeatDueDays, p_repeat_until: d.repeatUntil === '' ? null : d.repeatUntil }
      : {}),
    // 完了報告では、クイズの引数を送らない（クイズの段階の DB を反映する前でも、完了報告は出せるように）
    ...(d.taskType === 'quiz'
      ? d.quizSource === 'pick'
        ? { p_task_type: 'quiz', p_question_ids: d.questions.map((q) => q.id), p_quiz_pass_rate: d.quizPassRate === 0 ? null : d.quizPassRate }
        : {
            p_task_type: 'quiz',
            p_quiz_total: Number(d.quizTotal.trim()),
            // 範囲から選んだままなら範囲の id を、単元を変えたら単元を送る（DB が範囲の単元を写す）
            ...(d.quizRangeId
              ? { p_quiz_range_id: d.quizRangeId }
              : { p_quiz_categories: d.quizCategories.length === 0 ? null : d.quizCategories }),
            p_quiz_order: d.quizOrder,
            p_quiz_pass_rate: d.quizPassRate === 0 ? null : d.quizPassRate,
          }
      : {}),
  }
}

// ---- クイズの結果（講師・運営） ----

export type QuizResultQuestion = {
  id: string
  position: number | null
  body: string
  answer: string
  category: string
  source: 'bank' | 'club'
  answered: number
  correct: number
}

export type QuizResultStudent = { id: string; name: string | null; correct: number; total: number; finishedAt: string | null; missed: string[] }

export type QuizResult = {
  taskId: string
  title: string
  subject: string
  date: string | null
  finished: number
  questions: QuizResultQuestion[]
  students: QuizResultStudent[]
}

export function parseQuizResult(raw: unknown): QuizResult {
  const r = (raw ?? {}) as Record<string, unknown>
  const arr = (v: unknown): Array<Record<string, unknown>> => (Array.isArray(v) ? (v as Array<Record<string, unknown>>) : [])
  return {
    taskId: String(r.task_id ?? ''),
    title: String(r.title ?? ''),
    subject: String(r.subject ?? ''),
    date: str(r.date),
    finished: num(r.finished) ?? 0,
    questions: arr(r.questions).map((q) => ({
      id: String(q.id), position: num(q.position), body: String(q.body ?? ''), answer: String(q.answer ?? ''),
      category: String(q.category ?? ''), source: q.source === 'club' ? 'club' : 'bank',
      answered: num(q.answered) ?? 0, correct: num(q.correct) ?? 0,
    })),
    students: arr(r.students).map((s) => ({
      id: String(s.id), name: str(s.name), correct: num(s.correct) ?? 0, total: num(s.total) ?? 0,
      finishedAt: str(s.finished_at), missed: Array.isArray(s.missed) ? (s.missed as unknown[]).map(String) : [],
    })),
  }
}

/** 正解率の低い問題から並べる（伸ばしどころが上）。答えた人がいない問題は最後 */
export function hardestFirst(qs: ReadonlyArray<QuizResultQuestion>): QuizResultQuestion[] {
  const rate = (q: QuizResultQuestion) => (q.answered === 0 ? 2 : q.correct / q.answered)
  return [...qs].sort((a, b) => rate(a) - rate(b) || (a.position ?? 99) - (b.position ?? 99))
}

/** 「問題 3」など、生徒のまちがえた問題を番号で示す（選んだクイズは並びの番号、おまかせは問題文の頭） */
export function missedLabel(id: string, qs: ReadonlyArray<QuizResultQuestion>): string {
  const q = qs.find((x) => x.id === id)
  if (!q) return '（問題）'
  if (q.position !== null) return `問${q.position}`
  const head = [...q.body.replace(/<\/?u>/gi, '')].slice(0, 12).join('')
  return head.length < [...q.body].length ? `${head}…` : head
}
