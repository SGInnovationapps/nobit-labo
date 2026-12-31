// 実行：node --experimental-strip-types --test test/assignments.test.ts
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  assignmentParams, cellView, columnCount, dueLabel, emptyAssignment, filterByGrade, gradesPresent, groupAssignments, isTarget, noteFirstLine,
  parseBoard, progressTasks, recipientsLabel, timeLabel, unseenDone, validateAssignment,
} from '../src/admin/assignmentModel.ts'
import type { Assignment, BoardCell, BoardStudent } from '../src/admin/assignmentModel.ts'
import { hasTaskDetail, todayRecords } from '../src/home/homeModel.ts'
import { latestScopeFor } from '../src/lib/consentScope.ts'
import { CONSENT_TEXT } from '../src/consentText.ts'

const today = '2026-12-08'
const a = (o: Partial<Assignment>): Assignment => ({
  id: 'a1', title: '連立方程式 p.12', subject: '数学', note: null, taskType: 'report', recurrence: 'none', startsOn: '2026-12-07',
  dueOn: '2026-12-09', estimatedMinutes: null, targetGrades: null, recipientIds: [], createdByRole: 'teacher', createdByName: '［講師名］', archivedAt: null,
  quizCount: null, quizCategory: null, quizAuto: false, quizCategories: null, quizOrder: null, quizPassRate: null, materialId: null, materialTitle: null, repeatWeekdays: null, repeatDueDays: null, repeatParentId: null, ...o,
})
const s1: BoardStudent = { id: 's1', name: '生徒A', grade: 7 }
const s2: BoardStudent = { id: 's2', name: '生徒B', grade: 8 }
const s3: BoardStudent = { id: 's3', name: '生徒C', grade: 8 }
const cell = (o: Partial<BoardCell>): BoardCell => ({ taskId: 'a1', studentId: 's1', userTaskId: 'u1', taskDate: today, completedAt: null, seenAt: null, quizCorrect: null, quizTotal: null, materialOpenedAt: null, materialLastPage: null, ...o })

test('出す相手：全員・学年・生徒を選ぶ（DB と同じ規則）', () => {
  assert.equal(isTarget(a({}), s1), true)
  assert.equal(isTarget(a({ targetGrades: [8] }), s1), false)
  assert.equal(isTarget(a({ targetGrades: [8] }), s2), true)
  assert.equal(isTarget(a({ recipientIds: ['s1'] }), s2), false)
  assert.equal(recipientsLabel(a({})), '教室の全員')
  assert.equal(recipientsLabel(a({ targetGrades: [8] })), '中2 全員')
  assert.equal(recipientsLabel(a({ recipientIds: ['s1', 's2', 's3'] })), '生徒 3 人')
})

test('マス：完了時刻・空白・期限切れ・出していない', () => {
  const cells = [cell({ completedAt: '2026-12-08T11:22:00Z', userTaskId: 'u1' }), cell({ studentId: 's2', userTaskId: 'u2' })]
  assert.deepEqual(cellView(a({}), s1, cells, today), { kind: 'done', userTaskId: 'u1', completedAt: '2026-12-08T11:22:00Z', seen: false, score: null })
  assert.deepEqual(cellView(a({}), s2, cells, today), { kind: 'todo', opened: null })
  assert.deepEqual(cellView(a({ dueOn: '2026-12-07' }), s2, cells, today), { kind: 'overdue', opened: null })
  assert.deepEqual(cellView(a({ dueOn: '2026-12-07', recurrence: 'daily' }), s2, cells, today), { kind: 'todo', opened: null })
  assert.deepEqual(cellView(a({ recipientIds: ['s1'] }), s2, cells, today), { kind: 'notTarget' })
  assert.deepEqual(columnCount(a({}), [s1, s2, s3], cells, today), { done: 1, total: 3 })
  assert.deepEqual(columnCount(a({ targetGrades: [8] }), [s1, s2, s3], cells, today), { done: 0, total: 2 })
  assert.equal(timeLabel('2026-12-08T11:22:00Z'), '20:22')
})

test('まとめて「見たよ」：表に出ている、まだ付けていない完了だけ', () => {
  const cells = [
    cell({ completedAt: '2026-12-08T11:22:00Z', userTaskId: 'u1' }),
    cell({ studentId: 's2', userTaskId: 'u2', completedAt: '2026-12-08T09:00:00Z', seenAt: '2026-12-08T10:00:00Z' }),
    cell({ studentId: 's3', userTaskId: 'u3', completedAt: '2026-12-08T09:00:00Z' }),
  ]
  assert.deepEqual(unseenDone([a({})], [s1, s2, s3], cells, today), ['u1', 'u3'])
  assert.deepEqual(unseenDone([a({})], filterByGrade([s1, s2, s3], 7), cells, today), ['u1'])
  assert.deepEqual(gradesPresent([s2, s1, s3]), [7, 8])
})

test('状態の振り分けと、進捗の表に出す課題', () => {
  const g = groupAssignments([a({}), a({ id: 'a2', startsOn: '2026-12-10', dueOn: '2026-12-12' }), a({ id: 'a3', archivedAt: '2026-12-08T00:00:00Z' })], today)
  assert.deepEqual([g.active.length, g.scheduled.length, g.ended.length], [1, 1, 1])
  const list = progressTasks([a({}), a({ id: 'old', dueOn: '2026-11-20' }), a({ id: 'late', dueOn: '2026-12-04' }), a({ id: 'gone', archivedAt: '2026-12-08T00:00:00Z' })], today)
  assert.deepEqual(list.map((x) => x.id), ['a1', 'late'])
  assert.equal(dueLabel(a({ dueOn: '2026-12-08' })), '12/08')
  assert.equal(dueLabel(a({ recurrence: 'daily' })), '毎日')
})

test('課題を出すフォームの検査と、渡す値', () => {
  const d = emptyAssignment(today)
  assert.equal(validateAssignment(d, today).title, 'タイトルを入れてください')
  const ok = { ...d, title: ' 連立方程式 p.13 ', note: '大問3まで。\n途中式も', minutes: '20' }
  assert.deepEqual(validateAssignment(ok, today), {})
  assert.ok(validateAssignment({ ...ok, note: 'あ'.repeat(1001) }, today).note)
  assert.ok(validateAssignment({ ...ok, audience: 'pick' }, today).audience)
  assert.ok(validateAssignment({ ...ok, audience: 'grade' }, today).audience)
  assert.ok(validateAssignment({ ...ok, dueOn: '' }, today).dueOn)
  assert.deepEqual(validateAssignment({ ...ok, dueOn: '', recurrence: 'daily' }, today), {})
  assert.ok(validateAssignment({ ...ok, minutes: '0' }, today).minutes)
  const p = assignmentParams('c1', { ...ok, audience: 'grade', grades: [9, 7], studentIds: ['x'] }, today)
  assert.equal(p.p_title, '連立方程式 p.13')
  assert.deepEqual(p.p_target_grades, [7, 9])
  assert.equal(p.p_student_ids, null)
  assert.equal(p.p_estimated_minutes, 20)
  assert.equal(assignmentParams('c1', { ...ok, audience: 'pick', studentIds: ['s1'] }, today).p_target_grades, null)
})

test('assignment_board の答えを読む', () => {
  const b = parseBoard({
    today,
    tasks: [{ id: 't1', title: 'x', subject: '英語', note: null, task_type: 'report', recurrence: 'none', starts_on: today, due_on: null, estimated_minutes: 20, target_grades: null, recipient_ids: ['s1'], created_by_role: 'teacher', created_by_name: '［講師名］', archived_at: null }],
    students: [{ id: 's1', name: '生徒A', grade: 7 }],
    cells: [{ task_id: 't1', student_id: 's1', user_task_id: 'u1', task_date: today, completed_at: null, seen_at: null }],
  })
  assert.equal(b.tasks[0].recipientIds[0], 's1')
  assert.equal(b.tasks[0].estimatedMinutes, 20)
  assert.equal(b.cells[0].userTaskId, 'u1')
  assert.deepEqual(parseBoard(null).tasks, [])
})

test('生徒のホーム：メモの1行目・詳細を開けるか・「見た」', () => {
  assert.equal(noteFirstLine('\n  大問2まで。\n途中式も'), '大問2まで。')
  assert.equal(noteFirstLine(null), null)
  const base = { id: 'u1', title: 'x', subject: '数学', estimatedMinutes: null, isFree: false, completedAt: null }
  assert.equal(hasTaskDetail({ ...base, assignedBy: '［講師名］' }), true)
  assert.equal(hasTaskDetail({ ...base }), false)
  assert.equal(hasTaskDetail({ ...base, isFree: true, note: 'x' }), false)
  const rec = todayRecords({ tasks: [{ ...base, completedAt: '2026-12-08T08:05:00Z', seenBy: '［講師名］' }], tags: [], timers: [] })
  assert.equal(rec[0].seenBy, '［講師名］')
})

test('保護者同意の版は組織の種類ごと', () => {
  const rows = [{ version: 3, org_type: 'club' }, { version: 4, org_type: 'classroom' }, { version: 2 }]
  assert.equal(latestScopeFor(rows, 'club')?.version, 3)
  assert.equal(latestScopeFor(rows, 'classroom')?.version, 4)
  assert.equal(latestScopeFor(rows, null)?.version, 3)
  assert.equal(latestScopeFor([{ version: 3 }], 'club')?.version, 3) // org_type の列がない DB
  assert.ok(CONSENT_TEXT[4].some((s) => s.heading.includes('講師')))
})
