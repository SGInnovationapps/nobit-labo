// 実行：node --experimental-strip-types --test test/quiz.test.ts
// 仕様書 v1.9 11章 D：4択クイズの課題（課題のフォーム・進捗の正解数・問題ごとの結果・問題の画面・生徒の表示）
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  assignmentParams, cellView, draftFromPrefill, emptyAssignment, hardestFirst, missedLabel, parseBoard, parseQuizResult, QUIZ_MAX, typeLabel,
  validateAssignment,
} from '../src/admin/assignmentModel.ts'
import type { Assignment, BoardCell } from '../src/admin/assignmentModel.ts'
import { emptyQuestion, questionParams, togglePick, validateQuestion } from '../src/admin/questionModel.ts'
import { modeLabel, quizRecordedNote } from '../src/home/drillModel.ts'

const today = '2026-12-09'
const a = (o: Partial<Assignment>): Assignment => ({
  id: 'a1', title: 'Unit 5 単語チェック', subject: '英語', note: null, taskType: 'quiz', recurrence: 'none', startsOn: today,
  dueOn: today, estimatedMinutes: null, targetGrades: null, recipientIds: [], createdByRole: 'teacher', createdByName: '［講師名］', archivedAt: null,
  quizCount: 10, quizCategory: null, quizAuto: false, quizCategories: null, quizOrder: null, quizPassRate: null, materialId: null, materialTitle: null, repeatWeekdays: null, repeatDueDays: null, repeatParentId: null, ...o,
})
const cell = (o: Partial<BoardCell>): BoardCell => ({
  taskId: 'a1', studentId: 's1', userTaskId: 'u1', taskDate: today, completedAt: null, seenAt: null, quizCorrect: null, quizTotal: null, ...o,
})
const s1 = { id: 's1', name: '生徒A', grade: 7 }

test('種類の表示：完了報告・4択クイズ 10問・範囲', () => {
  assert.equal(typeLabel(a({ taskType: 'report', quizCount: null })), '完了報告')
  assert.equal(typeLabel(a({})), '4択クイズ 10問')
  assert.equal(typeLabel(a({ quizAuto: true, quizCount: 5 })), '4択クイズ 範囲 5問')
  assert.equal(typeLabel(a({ quizAuto: true, quizCount: 10, quizPassRate: 80 })), '4択クイズ 範囲 10問 合格8割')
})

test('進捗の表：クイズのマスは正解数（8/10）', () => {
  const done = cell({ completedAt: '2026-12-09T10:00:00Z', quizCorrect: 8, quizTotal: 10 })
  assert.deepEqual(cellView(a({}), s1, [done], today), { kind: 'done', userTaskId: 'u1', completedAt: '2026-12-09T10:00:00Z', seen: false, score: { correct: 8, total: 10 } })
  // 完了報告は時刻のまま
  const v = cellView(a({ taskType: 'report' }), s1, [done], today)
  assert.equal(v.kind === 'done' && v.score, null)
})

test('assignment_board の答え：クイズの列を読む', () => {
  const b = parseBoard({
    today, students: [], tasks: [{ id: 't1', title: 'x', subject: '英語', task_type: 'quiz', quiz_count: 5, quiz_category: 'Unit 5', quiz_auto: true }],
    cells: [{ task_id: 't1', student_id: 's1', user_task_id: 'u1', completed_at: 'z', quiz_correct: 3, quiz_total: 5 }],
  })
  assert.equal(b.tasks[0].quizCount, 5)
  assert.equal(b.tasks[0].quizAuto, true)
  assert.equal(b.tasks[0].quizCategory, 'Unit 5')
  assert.equal(b.cells[0].quizCorrect, 3)
})

test('課題のフォーム：クイズの問題の入れ方と、送る値', () => {
  const d = { ...emptyAssignment(today), title: '単語', subject: '英語', taskType: 'quiz' as const, quizSource: 'pick' as const }
  assert.match(validateAssignment(d, today).quiz ?? '', /1問以上/)
  const picked = { ...d, questions: [{ id: 'q1', body: 'x', source: 'bank' as const }, { id: 'c_1', body: 'y', source: 'club' as const }] }
  assert.equal(validateAssignment(picked, today).quiz, undefined)
  const pp = assignmentParams('c', picked, today)
  assert.equal(pp.p_task_type, 'quiz')
  assert.deepEqual(pp.p_question_ids, ['q1', 'c_1'])
  const auto = { ...d, quizSource: 'auto' as const, quizCategories: ['Unit 5'], quizTotal: '31' }
  assert.match(validateAssignment(auto, today).quiz ?? '', /1〜30/)
  const ap = assignmentParams('c', { ...auto, quizTotal: '5' }, today)
  assert.equal(ap.p_quiz_total, 5)
  assert.deepEqual(ap.p_quiz_categories, ['Unit 5'])
  assert.equal('p_question_ids' in ap, false)
  // 完了報告では、クイズの引数を送らない（DB を反映する前でも出せるように）
  const rp = assignmentParams('c', { ...emptyAssignment(today), title: 'x' }, today)
  assert.equal('p_task_type' in rp, false)
})

test('問題の画面からの初期値', () => {
  const pick = draftFromPrefill(today, { source: 'pick', subject: '英語', questions: [{ id: 'q1', body: 'x', source: 'bank' }] })
  assert.equal(pick.taskType, 'quiz')
  assert.equal(pick.subject, '英語')
  assert.equal(pick.questions.length, 1)
  const auto = draftFromPrefill(today, { source: 'auto', subject: '理科', category: '', total: 10 })
  assert.equal(auto.quizSource, 'auto')
  assert.equal(auto.quizTotal, '10')
})

test('問題を選ぶ：選んだ順を保ち、30問まで', () => {
  let list = togglePick([], { id: 'b', body: 'B', source: 'bank' })
  list = togglePick(list, { id: 'a', body: 'A', source: 'club' })
  assert.deepEqual(list.map((x) => x.id), ['b', 'a'])
  assert.deepEqual(togglePick(list, { id: 'b', body: 'B', source: 'bank' }).map((x) => x.id), ['a'])
  const full = Array.from({ length: QUIZ_MAX }, (_, i) => ({ id: `q${i}`, body: '', source: 'bank' as const }))
  assert.equal(togglePick(full, { id: 'z', body: '', source: 'bank' }).length, QUIZ_MAX)
})

test('教室の問題を作る：選択肢4つ・正解を先頭にして送る', () => {
  const d = { ...emptyQuestion('英語', 'Unit 5 単語'), body: 'I ___ to the park yesterday.', choices: ['go', 'went', 'goes', 'going'] as [string, string, string, string], correct: 1 as const }
  assert.deepEqual(validateQuestion(d), {})
  const p = questionParams('c', d)
  assert.equal(p.p_answer, 'went')
  assert.deepEqual(p.p_distractors, ['go', 'goes', 'going'])
  assert.match(validateQuestion({ ...d, choices: ['go', 'go', 'goes', 'going'] }).choices ?? '', /同じ/)
  assert.match(validateQuestion({ ...d, choices: ['go', '', 'goes', 'going'] }).choices ?? '', /4つ/)
  assert.match(validateQuestion({ ...d, category: ' ' }).category ?? '', /単元/)
})

test('クイズの結果：正解した人の少ない問題から、まちがえた問題は番号で', () => {
  const r = parseQuizResult({
    task_id: 't', title: 'x', subject: '英語', finished: 2,
    questions: [
      { id: 'q1', position: 1, body: 'A', answer: 'a', category: 'u', source: 'bank', answered: 2, correct: 2 },
      { id: 'q2', position: 2, body: 'B', answer: 'b', category: 'u', source: 'club', answered: 2, correct: 0 },
    ],
    students: [{ id: 's1', name: '生徒A', correct: 1, total: 2, missed: ['q2'] }],
  })
  assert.deepEqual(hardestFirst(r.questions).map((q) => q.id), ['q2', 'q1'])
  assert.equal(missedLabel('q2', r.questions), '問2')
  assert.equal(r.questions[1].source, 'club')
  const auto = parseQuizResult({ questions: [{ id: 'q9', position: null, body: '<u>北アメリカ</u>大陸の西部を南北に連なる山脈', answered: 1, correct: 0 }] })
  assert.equal(missedLabel('q9', auto.questions), '北アメリカ大陸の西部を南…')
})

test('生徒の画面：クイズの見出しと、完了の一文', () => {
  assert.equal(modeLabel('quiz', 'Unit 5 単語チェック'), 'Unit 5 単語チェック')
  assert.equal(quizRecordedNote(true, 11), '課題を完了しました　🪙+11')
  assert.match(quizRecordedNote(false, 0), /記録できませんでした/)
})
