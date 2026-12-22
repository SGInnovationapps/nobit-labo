// 実行：node --experimental-strip-types --test test/repeat.test.ts
// 仕様書 v2.0 12-3：予約配信とくり返し配信（課題のフォーム・一覧・進捗表）
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  assignmentParams, dueDaysLabel, emptyAssignment, groupAssignments, isRepeatTemplate, parseBoard, progressTasks, repeatLabel, validateAssignment, weekdaysLabel,
} from '../src/admin/assignmentModel.ts'
import type { Assignment, AssignmentDraft } from '../src/admin/assignmentModel.ts'

const today = '2026-12-23'
const base = (o: Partial<AssignmentDraft>): AssignmentDraft => ({ ...emptyAssignment(today), title: '計算ドリル', ...o })

test('配信の初期値は「今日から」', () => {
  const d = emptyAssignment(today)
  assert.equal(d.delivery, 'now')
  assert.equal(d.startsOn, today)
  assert.equal(d.repeatDueDays, 6)
  assert.equal(assignmentParams('k', base({}), today).p_starts_on, today)
  assert.equal('p_repeat_weekdays' in assignmentParams('k', base({}), today), false, 'くり返し配信でなければ送らない')
})

test('予約：配信日は明日以降、期限は配信日以降', () => {
  assert.equal(validateAssignment(base({ delivery: 'later', startsOn: today, dueOn: today }), today).startsOn, '配信日は明日以降にしてください（今日なら「今日から」）')
  assert.equal(validateAssignment(base({ delivery: 'later', startsOn: '2026-12-28', dueOn: '2026-12-26' }), today).dueOn, '期限は配信日以降にしてください')
  assert.deepEqual(validateAssignment(base({ delivery: 'later', startsOn: '2026-12-28', dueOn: '2026-12-30' }), today), {})
  const p = assignmentParams('k', base({ delivery: 'later', startsOn: '2026-12-28', dueOn: '2026-12-30' }), today)
  assert.equal(p.p_starts_on, '2026-12-28')
  assert.equal(p.p_due_on, '2026-12-30')
  // 「今日から」に戻したら、配信日は今日
  assert.equal(assignmentParams('k', base({ delivery: 'now', startsOn: '2026-12-28', dueOn: '2026-12-30' }), today).p_starts_on, today)
})

test('くり返し配信：曜日・始める日・終える日', () => {
  assert.equal(validateAssignment(base({ delivery: 'repeat', dueOn: '' }), today).repeat, '出す曜日を選んでください')
  assert.equal(validateAssignment(base({ delivery: 'repeat', repeatWeekdays: [1], startsOn: '2026-12-20' }), today).startsOn, '始める日は今日以降にしてください')
  assert.equal(validateAssignment(base({ delivery: 'repeat', repeatWeekdays: [1], repeatUntil: '2026-12-22' }), today).repeat, '終える日は始める日より後にしてください')
  assert.deepEqual(validateAssignment(base({ delivery: 'repeat', repeatWeekdays: [4, 1], dueOn: '' }), today), {}, '期限の日付はいらない')
  const p = assignmentParams('k', base({ delivery: 'repeat', repeatWeekdays: [4, 1], repeatDueDays: 2, repeatUntil: '2027-03-20', recurrence: 'daily', dueOn: today }), today)
  assert.deepEqual(p.p_repeat_weekdays, [1, 4])
  assert.equal(p.p_repeat_due_days, 2)
  assert.equal(p.p_repeat_until, '2027-03-20')
  assert.equal(p.p_due_on, null, '期限の日付は送らない（ひな形の期限は終える日）')
  assert.equal(p.p_recurrence, 'none', '毎日などのくり返しとは一緒にしない')
  assert.equal(assignmentParams('k', base({ delivery: 'repeat', repeatWeekdays: [1] }), today).p_repeat_until, null)
})

const a = (o: Partial<Assignment>): Assignment => ({
  id: 'a1', title: '計算ドリル', subject: '数学', note: null, taskType: 'report', recurrence: 'none', startsOn: '2026-12-21',
  dueOn: null, estimatedMinutes: null, targetGrades: null, recipientIds: [], createdByRole: 'teacher', createdByName: '［講師名］', archivedAt: null,
  quizCount: null, quizCategory: null, quizAuto: false, quizCategories: null, quizOrder: null, quizPassRate: null, materialId: null, materialTitle: null,
  repeatWeekdays: null, repeatDueDays: null, repeatParentId: null, ...o,
})

test('ひな形の表示と、進捗表から外すこと', () => {
  const tpl = a({ repeatWeekdays: [1, 4], repeatDueDays: 6 })
  const week = a({ id: 'a2', title: '計算ドリル 12/21', dueOn: '2026-12-27', repeatParentId: 'a1' })
  assert.equal(isRepeatTemplate(tpl), true)
  assert.equal(isRepeatTemplate(week), false)
  assert.equal(repeatLabel(tpl), '毎週 月・木に出す（期限は6日後）')
  assert.equal(repeatLabel(week), null)
  assert.equal(weekdaysLabel([1, 2, 3, 4, 5, 6, 7]), '毎日')
  assert.equal(dueDaysLabel(0), 'その日のうち')
  assert.deepEqual(progressTasks([tpl, week], today).map((x) => x.id), ['a2'], 'ひな形は進捗表に出さない')
  // ひな形の状態：終える日がなければ配信中、始める日が先なら予定、終える日を過ぎたら終了
  const g = groupAssignments([tpl, a({ id: 'f', repeatWeekdays: [1], repeatDueDays: 0, startsOn: '2027-01-05' }), a({ id: 'e', repeatWeekdays: [1], repeatDueDays: 0, dueOn: '2026-12-20' })], today)
  assert.deepEqual([g.active.map((x) => x.id), g.scheduled.map((x) => x.id), g.ended.map((x) => x.id)], [['a1'], ['f'], ['e']])
})

test('一覧を読む：くり返しの列（前の段階の DB でも読める）', () => {
  const b = parseBoard({ today, tasks: [{ id: 't', repeat_weekdays: [2, 5], repeat_due_days: 3 }, { id: 'w', repeat_parent_id: 't' }, { id: 'old' }], students: [], cells: [] })
  assert.deepEqual(b.tasks[0].repeatWeekdays, [2, 5])
  assert.equal(b.tasks[0].repeatDueDays, 3)
  assert.equal(b.tasks[1].repeatParentId, 't')
  assert.equal(b.tasks[2].repeatWeekdays, null)
})
