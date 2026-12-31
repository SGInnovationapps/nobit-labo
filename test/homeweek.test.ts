// 仕様書 v2.0 12-4：ホームの主役の数字「今週 ○／○日」と、今週の課題
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dueShort } from '../src/home/homeModel.ts'
import {
  newWeekNote, parseNewWeek, parseWeek, rewardSourceLabel, weekAssignmentsProgress, weekGoalNote, weekHeadline,
} from '../src/home/weekModel.ts'

const raw = {
  week_start: '2026-10-26', today: '2026-10-28', target_days: 4, next_target_days: 4,
  study_dates: ['2026-10-26', '2026-10-27'], goal_achieved: false, reward_available: false, reward_week: null,
  reward_used: false, assignments: { total: 3, done: 1, achieved: false },
  subject_quest: { best_subject: '英語', best_days: 2, achieved: false, achieved_subject: null, coins: 0 },
}
const w = (over: Record<string, unknown> = {}) => parseWeek({ ...raw, ...over })!

test('weekHeadline：今週の学習日数と目標。届いたら達成を文字でも', () => {
  assert.deepEqual(weekHeadline(w()), { days: 2, target: 4, achieved: false })
  assert.deepEqual(weekHeadline(w({ study_dates: ['2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29'] })), { days: 4, target: 4, achieved: true })
  assert.equal(weekHeadline(w({ goal_achieved: true })).achieved, true)
})

test('parseWeek：今週の課題の数を読む。なければ0件', () => {
  assert.deepEqual(w().assignments, { total: 3, done: 1, achieved: false })
  assert.deepEqual(w({ assignments: undefined }).assignments, { total: 0, done: 0, achieved: false })
})

test('weekAssignmentsProgress：今週の課題がなければ出さない。達成したら全部', () => {
  assert.equal(weekAssignmentsProgress(w({ assignments: { total: 0, done: 0, achieved: false } })), null)
  assert.deepEqual(weekAssignmentsProgress(w()), { done: 1, total: 3, achieved: false })
  // 達成のあとに課題が届いても、達成のまま
  assert.deepEqual(weekAssignmentsProgress(w({ assignments: { total: 4, done: 3, achieved: true } })), { done: 4, total: 4, achieved: true })
})

test('ごほうびの出どころと、目標の下の一文', () => {
  const asg = w({ reward_available: true, reward_week: '2026-10-26', assignments: { total: 3, done: 3, achieved: true } })
  assert.equal(rewardSourceLabel(asg), '今週の課題　1回')
  assert.equal(weekGoalNote(asg), '今週の課題を全部終えた。ごほうびのガチャを1回引けます。')
  assert.equal(weekGoalNote({ ...asg, rewardAvailable: false }), '今週の課題を全部終えました。ごほうびは今週1回です。')
  assert.equal(rewardSourceLabel(w({ goal_achieved: true, reward_available: true, reward_week: '2026-10-26' })), '週の目標　1回')
  assert.equal(rewardSourceLabel(w({ reward_available: true, reward_week: '2026-10-19' })), '先週の分　1回')
})

test('newWeekNote：ごほうびが出たときだけ「ガチャ1回」', () => {
  assert.equal(newWeekNote(parseNewWeek({ assignments: { total: 3, reward: true } })), '今週の課題を全部終えた　ごほうびのガチャ1回')
  assert.equal(newWeekNote(parseNewWeek({ assignments: { total: 3, reward: false } })), '今週の課題を全部終えた')
  assert.equal(newWeekNote(parseNewWeek({ goal: { target_days: 4, days: 4, reward: false } })), '週の目標を達成')
  assert.equal(newWeekNote(parseNewWeek({ goal: { target_days: 4, days: 4 } })), '週の目標を達成　ごほうびのガチャ1回')
})

test('dueShort：今日・明日は言葉で、その先は日付と曜日', () => {
  assert.equal(dueShort(null, '2026-12-22'), null)
  assert.equal(dueShort('2026-12-22', '2026-12-22'), '今日まで')
  assert.equal(dueShort('2026-12-23', '2026-12-22'), '明日まで')
  assert.equal(dueShort('2026-12-24', '2026-12-22'), '12/24（木）まで')
  assert.equal(dueShort('2027-01-04', '2026-12-31'), '1/4（月）まで')
})
