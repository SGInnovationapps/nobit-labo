import { buildBand, shortFirst } from '../src/home/homeModel'
import { parseWeek } from '../src/home/weekModel'
import { createRoot } from 'react-dom/client'
import '../src/styles.css'
import { HomeView } from '../src/home/Home'
import type { HomeData } from '../src/home/homeApi'

const today = '2026-10-09'
const act = [1,2,3,5,6,7,8,12,13,14,15,16,17,20,21,22,24,25,26,27,28].map((n, i) => ({ date: `2026-09-${String(n+1).padStart(2,'0')}`, count: (i % 4) + 1 }))
const mk = (tasks: HomeData['tasks'], extra: Partial<HomeData> = {}): HomeData => ({
  today, tasks, streak: { current: 12, longest: 21 }, activity: [...act, { date: '2026-10-07', count: 2 }, { date: '2026-10-08', count: 3 }, { date: '2026-10-09', count: tasks.filter(t => t.completedAt).length }], restDates: ['2026-10-05', '2026-10-06'], allowFreeTasks: false, tags: [], support: null, coins: 240, timer: null, timerSeconds: 600, timerSubjects: ['数学'], timerRecords: [], studyDaysTotal: 42, gachaDrawnToday: false, tickets: { balance: 1, nextGrantOn: '2026-10-12', canProtectToday: false, canProtectYesterday: false }, ...extra,
})
const T = (id: string, subject: string, title: string, completedAt: string | null, isFree = false) => ({ id, subject, title, estimatedMinutes: null, isFree, completedAt })
const base = {
  clubName: '［クラブ名］', displayName: '表示名', error: null, pending: null, done: null, tagPending: null, tagPanel: null, panelBusy: false, panelError: null, notice: null,
  focusOpen: false, focusDone: null, timerBusy: false, timerError: null,
  onCloseFocusDone() {}, onComplete() {}, onCloseDone() {}, onGacha() {}, onTag() {}, onSaveContent() {}, onCloseTagPanel() {}, onTaskTimer() {}, onTagTimer() {},
  onStartTimer() {}, onOpenFocus() {}, onPauseFocus() {}, onResumeFocus() {}, onCloseFocus() {}, onStartFocus() {}, onStopTimer() {}, onCancelTimer() {},
}
const partial = mk([T('a','英語','英単語 Unit 3 の確認テスト', null), T('b','数学','方程式の文章題 5問', '2026-10-09T08:05:00Z'), T('c','国語','漢字ドリル p.12', null, true)])
const none = mk([T('a','英語','英単語 Unit 3 の確認テスト', null), T('b','数学','方程式の文章題 5問', null)], { streak: { current: 0, longest: 21 }, activity: [] })
const all = mk([T('b','数学','方程式の文章題 5問', '2026-10-09T08:05:00Z'), T('a','英語','英単語 Unit 3 の確認テスト', '2026-10-09T09:40:00Z')])
const empty = mk([])
const first = { label: '今日の最初の記録', title: '方程式の文章題 5問', completedAt: '2026-10-09T08:05:00Z', currentDays: 12, completedToday: 1, firstOfDay: true }
const tagged = [{ id: 'g1', subject: '数学', recordedAt: '2026-10-09T08:05:00Z' }]
const rec = mk([T('a','英語','英単語 Unit 3 の確認テスト', null), T('b','数学','方程式の文章題 5問', '2026-10-09T08:05:00Z')], { tags: [{ id: 'g1', subject: '理科', recordedAt: '2026-10-09T09:10:00Z' }], timerRecords: [{ id: 'm1', subject: '国語', content: '漢字ドリル', endedAt: '2026-10-09T10:30:00Z', seconds: 1500, taskLinked: false }], streak: { current: 4, longest: 21 }, activity: [...act, { date: '2026-10-09', count: 3 }] })
const rec4 = { ...rec, tags: [{ id: 'g1', subject: '理科', recordedAt: '2026-10-09T09:10:00Z' }, { id: 'g2', subject: '社会', recordedAt: '2026-10-09T05:32:00Z' }], activity: [...act, { date: '2026-10-09', count: 4 }] }
const allDone = mk([T('b','数学','方程式の文章題 5問', '2026-10-09T08:05:00Z'), T('a','英語','英単語 Unit 3 の確認テスト', '2026-10-09T09:40:00Z')], { gachaDrawnToday: true })
// 仕様書 v2.0 12-4：今週の目標と今週の課題（2026-10-05 月 〜 10-11 日）
const wk = (over: Record<string, unknown> = {}) => parseWeek({
  week_start: '2026-10-05', today, target_days: 4, next_target_days: 4, study_dates: ['2026-10-07', '2026-10-08'],
  goal_achieved: false, reward_available: false, reward_week: null, reward_used: false,
  assignments: { total: 3, done: 1, achieved: false },
  subject_quest: { best_subject: '数学', best_days: 2, achieved: false, achieved_subject: null, coins: 0 }, ...over,
})
const TA = (id: string, subject: string, title: string, dueOn: string, minutes: number | null) => ({ ...T(id, subject, title, null), assignedBy: '［講師名］', dueOn, estimatedMinutes: minutes, rewardCoins: 10 })
const screens: Record<string, React.ReactNode> = {
  w_notyet: <HomeView {...base} data={{ ...none, streak: { current: 2, longest: 21 }, activity: act, week: wk(),
    tasks: [TA('a', '英語', '英単語 Unit 3 の確認テスト', '2026-10-09', 10), TA('b', '数学', '計算ドリル 10/7', '2026-10-13', 15)] }} />,
  w_recording: <HomeView {...base} data={{ ...rec, week: wk({ study_dates: ['2026-10-07', '2026-10-08', '2026-10-09'] }),
    tasks: [TA('a', '英語', '英単語 Unit 3 の確認テスト', '2026-10-10', 10), T('b','数学','方程式の文章題 5問', '2026-10-09T08:05:00Z')] }} onGacha={() => undefined} />,
  w_noasg: <HomeView {...base} data={{ ...rec, tasks: [], week: wk({ study_dates: ['2026-10-07', '2026-10-08', '2026-10-09'], assignments: { total: 0, done: 0, achieved: false } }) }} />,
  look: <HomeView {...base} data={{ ...none, streak: { current: 2, longest: 21 }, activity: act, week: wk(), look: { background: 'bg_spring_road', title: '着地ぴたり' } }} />,
  w_done: <HomeView {...base} onRewardGacha={() => undefined} data={{ ...allDone, week: wk({ study_dates: ['2026-10-06', '2026-10-07', '2026-10-08', '2026-10-09'], goal_achieved: true, reward_available: true, reward_week: '2026-10-05', assignments: { total: 3, done: 3, achieved: true } }) }} />,
  w_asg_reward: <HomeView {...base} onRewardGacha={() => undefined} data={{ ...allDone, week: wk({ reward_available: true, reward_week: '2026-10-05', assignments: { total: 3, done: 3, achieved: true } }) }} />,
  s_first: <HomeView {...base} data={mk([T('a','英語','英単語 Unit 3 の確認テスト', null)], { streak: { current: 0, longest: 0 }, activity: [], studyDaysTotal: 0, tickets: null })} />,
  s_notyet: <HomeView {...base} data={{ ...none, streak: { current: 4, longest: 21 }, activity: act }} />,
  s_notyet_support: <HomeView {...base} data={{ ...none, streak: { current: 4, longest: 21 }, activity: act, support: { body: '今週もがんばっているね。', createdAt: '2026-10-09T01:00:00Z', kind: 'comment' as const, authorName: '［管理者名］' } }} />,
  s_recording: <HomeView {...base} data={rec} onGacha={() => undefined} />,
  s_recording4: <HomeView {...base} data={rec4} onGacha={() => undefined} />,
  s_done: <HomeView {...base} data={allDone} />,
  s_done_gacha: <HomeView {...base} data={{ ...allDone, gachaDrawnToday: false }} onGacha={() => undefined} />,
  s_resume: <HomeView {...base} resume data={{ ...none, streak: { current: 0, longest: 21 }, activity: act, studyDaysTotal: 38, tasks: [T('a','英語','英単語 Unit 3 の確認テスト', null), T('d','理科','電流と電圧 要点まとめ', null), T('e','国語','漢字ドリル p.12', null), T('f','社会','年号の暗記', null)].map((t, i) => ({ ...t, estimatedMinutes: [10, 5, 15, null][i] })), tickets: { balance: 1, nextGrantOn: '2026-10-12', canProtectToday: false, canProtectYesterday: true } }} />,
  s_resume_empty: <HomeView {...base} resume data={{ ...empty, streak: { current: 0, longest: 3 }, activity: [], studyDaysTotal: 3, tickets: null }} />,
  ticket_use: <HomeView {...base} data={{ ...partial, tickets: { balance: 2, nextGrantOn: '2026-10-12', canProtectToday: true, canProtectYesterday: true } }} />,
  ticket_zero: <HomeView {...base} data={{ ...partial, tickets: { balance: 0, nextGrantOn: '2026-10-12', canProtectToday: false, canProtectYesterday: false } }} />,
  quest_done: <HomeView {...base} data={{ ...all, timerSeconds: 1000, timerSubjects: ['理科'] }} />,
  partial: <HomeView {...base} data={partial} />,
  none: <HomeView {...base} data={none} />,
  support: <HomeView {...base} data={{ ...partial, support: { body: '今週も続けているね。数学の文章題、がんばっていました。', createdAt: '2026-10-08T09:00:00Z', kind: 'comment' as const, authorName: '［管理者名］' } }} />,
  all: <HomeView {...base} data={all} />,
  empty: <HomeView {...base} data={empty} />,
  sheet: <HomeView {...base} data={partial} done={first} />,
  sheet_milestone: <HomeView {...base} data={partial} done={{ ...first, label: '連続記録 7日', firstOfDay: false, completedToday: 3 }} />,
  tagged: <HomeView {...base} data={{ ...none, tags: tagged }} tagPanel={{ subject: '数学', recordId: 'g1', recordedAt: '2026-10-09T08:05:00Z', hasContent: false }} notice="内容を保存しました" />,
  empty_tagged: <HomeView {...base} data={{ ...empty, tags: tagged }} />,
  timerRunning: <HomeView {...base} data={{ ...partial, timer: { id: 't', subject: '英語', content: '英語 配信', startedAt: new Date(Date.now() - 754000).toISOString(), focusTargetSeconds: null, pausedAt: null, pausedSeconds: 0 } }} />,
  focusSheet: <HomeView {...base} data={partial} focusOpen />,
  focusRunning: <HomeView {...base} data={{ ...partial, timer: { id: 'f', subject: '数学', content: '二次関数', startedAt: new Date(Date.now() - 6 * 60000 - 20000).toISOString(), focusTargetSeconds: 900, pausedAt: null, pausedSeconds: 0 } }} />,
  focusDone: <HomeView {...base} data={partial} focusDone={{ subject: '数学', coins: 6, currentDays: 12 }} />,
  focusPaused: <HomeView {...base} data={{ ...partial, timer: { id: 'f', subject: '数学', content: null, startedAt: new Date(Date.now() - 9 * 60000).toISOString(), focusTargetSeconds: 900, pausedAt: new Date(Date.now() - 60000).toISOString(), pausedSeconds: 60 } }} />,
}
createRoot(document.getElementById('root')!).render(<div className="shell">{screens[location.hash.slice(1)]}</div>)
