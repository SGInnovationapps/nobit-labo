// 実行：node --experimental-strip-types --test test/quizRange.test.ts
// 仕様書 v2.0 12-1：範囲指定クイズ（範囲の選択・単元の付け外し・送る値・単元の表示・生徒の結果の一言）
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyRange, assignmentParams, emptyAssignment, parseBoard, parseRanges, quizScopeLabel, toggleCategory } from '../src/admin/assignmentModel.ts'
import { passCount, quizPassed, quizProgressNote, quizRetryNote } from '../src/home/drillModel.ts'

const today = '2026-12-22'
const range = { id: 'r1', name: '2学期期末 理科', subject: '理科', categories: ['化学変化', '電流'] }

test('課題のフォームの初期値：範囲を指定・10問・まちがえた問題を先に・合格ラインなし', () => {
  const d = emptyAssignment(today)
  assert.equal(d.quizSource, 'auto')
  assert.equal(d.quizTotal, '10')
  assert.equal(d.quizOrder, 'missed_first')
  assert.equal(d.quizPassRate, 0)
  assert.deepEqual(d.quizCategories, [])
})

test('範囲を選ぶと教科と単元が入り、単元を変えると範囲の id は外れる', () => {
  const d = applyRange({ ...emptyAssignment(today), taskType: 'quiz' }, range)
  assert.equal(d.subject, '理科')
  assert.equal(d.quizRangeId, 'r1')
  assert.deepEqual(d.quizCategories, ['化学変化', '電流'])
  const changed = toggleCategory(d, '電流')
  assert.equal(changed.quizRangeId, null)
  assert.deepEqual(changed.quizCategories, ['化学変化'])
  assert.deepEqual(toggleCategory(changed, '天気').quizCategories, ['化学変化', '天気'])
})

test('送る値：範囲のままなら範囲の id、変えたら単元。合格ラインなしは null', () => {
  const base = { ...emptyAssignment(today), title: '期末', taskType: 'quiz' as const }
  const fromRange = assignmentParams('c', applyRange(base, range), today)
  assert.equal(fromRange.p_quiz_range_id, 'r1')
  assert.equal('p_quiz_categories' in fromRange, false)
  assert.equal(fromRange.p_quiz_order, 'missed_first')
  assert.equal(fromRange.p_quiz_pass_rate, null)
  const cats = assignmentParams('c', { ...base, subject: '理科', quizCategories: ['電流'], quizOrder: 'random', quizPassRate: 80 }, today)
  assert.deepEqual(cats.p_quiz_categories, ['電流'])
  assert.equal(cats.p_quiz_order, 'random')
  assert.equal(cats.p_quiz_pass_rate, 80)
  assert.equal(assignmentParams('c', base, today).p_quiz_categories, null)
  // 問題を選んだクイズにも合格ラインは付けられるが、出し方は送らない
  const pick = assignmentParams('c', { ...base, quizSource: 'pick', questions: [{ id: 'q1', body: 'x', source: 'bank' }], quizPassRate: 60 }, today)
  assert.equal(pick.p_quiz_pass_rate, 60)
  assert.equal('p_quiz_order' in pick, false)
})

test('保存した範囲を読む', () => {
  assert.deepEqual(parseRanges([{ id: 'r1', name: 'x', subject: '理科', categories: ['a', 'b'] }]), [{ id: 'r1', name: 'x', subject: '理科', categories: ['a', 'b'] }])
  assert.deepEqual(parseRanges(null), [])
})

test('課題の一覧の単元の表示', () => {
  const b = parseBoard({ today, students: [], cells: [], tasks: [
    { id: 't1', task_type: 'quiz', quiz_auto: true, quiz_categories: ['化学変化', '電流'], quiz_order: 'missed_first', quiz_pass_rate: 80 },
    { id: 't2', task_type: 'quiz', quiz_auto: true, quiz_category: 'Unit 5' },
    { id: 't3', task_type: 'quiz', quiz_auto: true },
    { id: 't4', task_type: 'quiz', quiz_auto: true, quiz_categories: ['a', 'b', 'c', 'd', 'e'] },
    { id: 't5', task_type: 'quiz', quiz_auto: false },
  ] })
  assert.equal(b.tasks[0].quizPassRate, 80)
  assert.equal(b.tasks[0].quizOrder, 'missed_first')
  assert.deepEqual(b.tasks.map(quizScopeLabel), ['化学変化・電流', 'Unit 5', 'すべての単元', 'a・b ほか3', null])
})

test('生徒の結果：前回より増えたら伝え、減ったときは何も言わない', () => {
  assert.equal(quizProgressNote(8, 6), '前回より＋2問')
  assert.equal(quizProgressNote(7, 7), '前回と同じ 7問')
  assert.equal(quizProgressNote(5, 7), null)
  assert.equal(quizProgressNote(5, null), null)
})

test('生徒の結果：合格ラインまでの残りと、やり直せること', () => {
  assert.equal(passCount(10, 80), 8)
  assert.equal(passCount(3, 80), 3)
  assert.equal(quizPassed(8, 10, 80), true)
  assert.equal(quizPassed(7, 10, 80), false)
  assert.equal(quizPassed(0, 10, null), true)
  assert.equal(quizRetryNote(8, 10, 80), null)
  assert.equal(quizRetryNote(3, 10, null), null)
  const note = quizRetryNote(6, 10, 80) ?? ''
  assert.match(note, /8問（8割）/)
  assert.match(note, /あと 2問/)
  assert.match(note, /学習の記録は残りました/)
})
