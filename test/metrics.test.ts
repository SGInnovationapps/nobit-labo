import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cohortCell, deltaLabel, effectDelta, hypothesisLabel, interventionProblem, metricsErrorMessage, openOnlyPct, pct, pooled, weekLabel } from '../src/admin/metricsModel.ts'
import type { Cohort, Intervention } from '../src/admin/metricsModel.ts'

const co = (cohortWeek: string, students: number, week1: number | null, week4: number | null): Cohort =>
  ({ cohortWeek, students, week1, week2: week1, week4, week8: null })

test('pct: 分母0と値なしは null', () => {
  assert.equal(pct(3, 4), 75)
  assert.equal(pct(0, 0), null)
  assert.equal(pct(null, 4), null)
})

test('cohortCell: 終わっていない週は「集計中」、割合と人数を出す', () => {
  assert.deepEqual(cohortCell(null, 4), { text: '集計中', sub: null })
  assert.deepEqual(cohortCell(2, 4), { text: '50%', sub: '2/4人' })
})

test('pooled: 4週目が終わった登録週だけを合わせる', () => {
  const r = pooled([co('2026-10-05', 4, 3, 2), co('2026-10-12', 6, 4, 4), co('2026-11-30', 5, 1, null)], 'week4')
  assert.deepEqual(r, { pct: 60, students: 10 })
  assert.deepEqual(pooled([co('2026-11-30', 5, 1, null)], 'week4'), { pct: null, students: 0 })
})

test('weekLabel: 月をまたぐ週', () => {
  assert.equal(weekLabel('2026-12-07'), '12月7日〜13日')
  assert.equal(weekLabel('2026-11-30'), '11月30日〜12月6日')
})

test('openOnlyPct', () => {
  assert.equal(openOnlyPct({ weekStart: '2026-12-07', studentsOpened: 2, openDays: 4, studyDays: 3, openOnlyDays: 1, medianMinutesToRecord: 2 }), 25)
  assert.equal(openOnlyPct({ weekStart: '2026-12-07', studentsOpened: 0, openDays: 0, studyDays: 0, openOnlyDays: 0, medianMinutesToRecord: null }), null)
})

test('effectDelta・deltaLabel・hypothesisLabel', () => {
  const base: Intervention = { id: 'a', clubId: 'c', startedOn: '2026-11-01', hypothesis: 3, title: '今日の1問', note: null,
    beforeStudents: 4, beforeDaysPerWeek: 1.2, afterStudents: 4, afterDaysPerWeek: 1.9, afterDays: 14 }
  assert.equal(effectDelta(base), 0.7)
  assert.equal(effectDelta({ ...base, afterDaysPerWeek: null }), null)
  assert.equal(deltaLabel(0.7), '+0.7日')
  assert.equal(deltaLabel(-0.5), '-0.5日')
  assert.equal(deltaLabel(0), '±0日')
  assert.equal(hypothesisLabel(3), '仮説3 今日やること')
  assert.equal(hypothesisLabel(null), 'その他')
})

test('interventionProblem: 日付・名前・メモ', () => {
  const today = '2026-12-09'
  assert.equal(interventionProblem('2026-12-09', '今日の1問', '', today), null)
  assert.equal(interventionProblem('', '今日の1問', '', today), '入れた日を入力してください')
  assert.equal(interventionProblem('2027-03-01', '今日の1問', '', today), '記録できるのは60日先までです')
  assert.equal(interventionProblem('2025-12-01', '今日の1問', '', today), '記録できるのは1年前までです')
  assert.equal(interventionProblem('2026-12-09', '  ', '', today), '施策の名前を入力してください')
  assert.ok(interventionProblem('2026-12-09', 'あ'.repeat(41), '', today))
  assert.ok(interventionProblem('2026-12-09', 'x', 'あ'.repeat(201), today))
  assert.ok(metricsErrorMessage(new Error('forbidden')).includes('運営'))
})
