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
}

export type BoardStudent = { id: string; name: string | null; grade: number | null }

export type BoardCell = {
  taskId: string
  studentId: string
  userTaskId: string
  taskDate: string
  completedAt: string | null
  seenAt: string | null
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
    })),
    students: arr(r.students).map((s) => ({ id: String(s.id), name: str(s.name), grade: num(s.grade) })),
    cells: arr(r.cells).map((c) => ({
      taskId: String(c.task_id),
      studentId: String(c.student_id),
      userTaskId: String(c.user_task_id),
      taskDate: String(c.task_date ?? ''),
      completedAt: str(c.completed_at),
      seenAt: str(c.seen_at),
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

/** 列の見出しの「期限 12/08」「期限 毎日」 */
export function dueLabel(a: Pick<Assignment, 'dueOn' | 'recurrence'>): string {
  if (a.recurrence === 'daily') return '毎日'
  if (a.recurrence === 'weekdays') return '平日'
  if (a.recurrence === 'weekly') return '毎週'
  return a.dueOn ? md(a.dueOn) : 'なし'
}

/** 課題の種類の表示 */
export function typeLabel(a: Pick<Assignment, 'taskType'>): string {
  return a.taskType === 'quiz' ? '4択クイズ' : '完了報告'
}

/** メモの1行目（ホームと同じ規則） */
export { noteFirstLine }

export type CellView =
  | { kind: 'notTarget' }
  | { kind: 'todo' }
  | { kind: 'overdue' }
  | { kind: 'done'; userTaskId: string; completedAt: string; seen: boolean }

/**
 * マスの中身。完了時刻、未完了は空白、期限を過ぎた未完了は「期限切れ」、出していない生徒は「—」。
 * くり返す課題は、その日（今日）の分を見る
 */
export function cellView(a: Assignment, s: BoardStudent, cells: ReadonlyArray<BoardCell>, today: string): CellView {
  if (!isTarget(a, s)) return { kind: 'notTarget' }
  const c = cells.find((x) => x.taskId === a.id && x.studentId === s.id)
  if (c && c.completedAt) return { kind: 'done', userTaskId: c.userTaskId, completedAt: c.completedAt, seen: c.seenAt !== null }
  if (a.recurrence === 'none' && a.dueOn !== null && a.dueOn < today) return { kind: 'overdue' }
  return { kind: 'todo' }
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
}

export function emptyAssignment(today: string): AssignmentDraft {
  return { title: '', subject: '数学', note: '', audience: 'all', grades: [], studentIds: [], dueOn: today, recurrence: 'none', minutes: '' }
}

export type AssignmentErrors = Partial<Record<'title' | 'note' | 'audience' | 'dueOn' | 'minutes', string>>

export function validateAssignment(d: AssignmentDraft, today: string): AssignmentErrors {
  const e: AssignmentErrors = {}
  const title = d.title.trim()
  if (title === '') e.title = 'タイトルを入れてください'
  else if ([...title].length > TITLE_MAX) e.title = `タイトルは${TITLE_MAX}字までです`
  if ([...d.note].length > NOTE_MAX) e.note = `メモは${NOTE_MAX.toLocaleString('ja-JP')}字までです`
  if (d.audience === 'grade' && d.grades.length === 0) e.audience = '学年を選んでください'
  if (d.audience === 'pick' && d.studentIds.length === 0) e.audience = '生徒を選んでください'
  if (d.dueOn !== '' && d.dueOn < today) e.dueOn = '期限は今日以降にしてください'
  if (d.recurrence === 'none' && d.dueOn === '') e.dueOn = 'くり返さない課題には期限を入れてください'
  if (d.minutes.trim() !== '') {
    const m = Number(d.minutes.trim())
    if (!Number.isInteger(m) || m < 1 || m > 600) e.minutes = '見込み時間は1〜600分の整数で入れてください'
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
    p_starts_on: today,
    p_due_on: d.dueOn === '' ? null : d.dueOn,
    p_recurrence: d.recurrence,
    p_estimated_minutes: minutes,
    p_target_grades: d.audience === 'grade' ? [...d.grades].sort((a, b) => a - b) : null,
    p_student_ids: d.audience === 'pick' ? d.studentIds : null,
  }
}
