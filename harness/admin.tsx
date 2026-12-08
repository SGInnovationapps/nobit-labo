import { createRoot } from 'react-dom/client'
import '../src/styles.css'
import '../src/admin/admin.css'
import { ApprovalsView } from '../src/admin/Approvals'
import { ClubSettingsView } from '../src/admin/ClubSettings'
import { ClubAdminsView } from '../src/admin/ClubAdmins'
import { TasksView } from '../src/admin/Tasks'
import type { AdminTask } from '../src/admin/taskModel'
import { StudentsView } from '../src/admin/Students'
import { StudentDetailView } from '../src/admin/StudentDetail'
import type { StudentRow } from '../src/admin/studentModel'
import { ClubEventsView } from '../src/admin/ClubEvents'
import { MetricsView } from '../src/admin/Metrics'
import { AlertSettingsView } from '../src/admin/AlertSettings'
import { ALERT_DEFS } from '../src/admin/alertsModel'
import { AlertListView } from '../src/admin/AlertList'
import { MissionAdminView } from '../src/admin/MissionAdmin'
import type { AdminMission } from '../src/admin/missionAdminModel'
import { LoginForm } from '../src/admin/LoginForm'
import type { Applicant } from '../src/admin/applicants'

const noop = () => undefined
const apps: Applicant[] = [
  { membershipId: '5', userId: 'u5', displayName: 'ジャイ子', grade: 7, status: 'pending', createdAt: '2026-10-09T01:00:00Z', reviewedAt: null, consentedVersions: [1] },
  { membershipId: '1', userId: 'u1', displayName: 'ノビ太', grade: 8, status: 'pending', createdAt: '2026-10-09T00:51:00Z', reviewedAt: null, consentedVersions: [1] },
  { membershipId: '2', userId: 'u2', displayName: 'しずか', grade: 9, status: 'pending', createdAt: '2026-10-08T10:20:00Z', reviewedAt: null, consentedVersions: [] },
  { membershipId: '3', userId: 'u3', displayName: null, grade: null, status: 'pending', createdAt: '2026-10-08T09:00:00Z', reviewedAt: null, consentedVersions: [1] },
  { membershipId: '4', userId: 'u4', displayName: 'スネ夫', grade: 10, status: 'approved', createdAt: '2026-10-01T10:20:00Z', reviewedAt: '2026-10-02T03:00:00Z', consentedVersions: [1] },
]
const club = { id: 'c1', name: '［クラブ名］', inviteCode: 'abcdef123456', allowFreeTasks: true }
function Frame({ children, tab }: { children: React.ReactNode; tab: string }) {
  return (
    <div className="adm-shell">
      <header className="adm-header"><div className="brand">NOBIT! 管理</div><div className="adm-user"><span>運営（運営）</span><button className="btn btn-quiet adm-logout">ログアウト</button></div></header>
      <div className="adm-body">
        <nav className="adm-nav"><button className="adm-tab" aria-current={tab === 's' ? 'page' : undefined}>生徒一覧</button><button className="adm-tab" aria-current={tab === 'a' ? 'page' : undefined}>所属の承認</button><button className="adm-tab" aria-current={tab === 'e' ? 'page' : undefined}>大会日程</button><button className="adm-tab" aria-current={tab === 'm' ? 'page' : undefined}>クラブミッション</button><button className="adm-tab" aria-current={tab === 't' ? 'page' : undefined}>タスク管理</button><button className="adm-tab" aria-current={tab === 'al' ? 'page' : undefined}>アラート設定</button><button className="adm-tab" aria-current={tab === 'c' ? 'page' : undefined}>クラブ設定</button><button className="adm-tab" aria-current={tab === 'mt' ? 'page' : undefined}>計測</button></nav>
        <main className="adm-main">
          <div className="field adm-club-picker"><label>クラブ</label><select><option>［クラブ名］</option></select></div>
          {children}
        </main>
      </div>
    </div>
  )
}
const T = (o: Partial<AdminTask>): AdminTask => ({ id: Math.random().toString(), clubId: 'c1', title: '', subject: '英語', startsOn: '2026-10-09', dueOn: null, recurrence: 'daily', estimatedMinutes: null, archivedAt: null, ...o })
const board = {
  students: 12,
  studentGrades: [7,7,8,8,9,9,10,10,11,11,12,12] as Array<number | null>,
  doneToday: {} as Record<string, number>,
  tasks: [
    T({ id: 'a', title: '英単語 Unit 3 の確認テスト', subject: '英語', startsOn: '2026-10-01', estimatedMinutes: 15 }),
    T({ id: 'b', title: '方程式の文章題 5問', subject: '数学', startsOn: '2026-10-05', dueOn: '2026-10-31', recurrence: 'weekdays', estimatedMinutes: 20, targetGrades: [7, 8], rewardCoins: 10 }),
    T({ id: 'c', title: '漢字ドリル p.12', subject: '国語', startsOn: '2026-10-02', recurrence: 'weekly' }),
    T({ id: 'd', title: '理科 第3回 まとめ', subject: '理科', startsOn: '2026-10-14', recurrence: 'none' }),
    T({ id: 'e', title: '社会 年表づくり', subject: '社会', startsOn: '2026-09-20', dueOn: '2026-10-03' }),
  ],
}
board.doneToday = { a: 9, b: 4, c: 0 }
const tprops = { clubName: '［クラブ名］', board, today: '2026-10-09', error: null, notice: null, busy: false, busyId: null, clubs: [{ id: 'c1', name: '［クラブ名］' }, { id: 'c2', name: '［クラブ名］B' }, { id: 'c3', name: '［クラブ名］C' }], creating: false, onOpenCreate: noop, onCloseCreate: noop, onCreate: noop, onDuplicate: noop, onArchive: noop }
const D = (n: number) => { const d = new Date(Date.UTC(2026, 9, 9) - n * 86400000); return d.toISOString().slice(0, 10) }
const act14 = (pattern: number[]) => pattern.map((c, i) => ({ date: D(13 - i), count: c })).filter((a) => a.count > 0)
const stu = (o: Partial<StudentRow>): StudentRow => ({ userId: Math.random().toString(), displayName: 'ノビ太', grade: 8, assignedTotal: 2, assignedDone: 0, activityToday: 0, currentDays: 0, longestDays: 0, lastAchievedDate: null, activity: [], ...o })
const students: StudentRow[] = [
  stu({ displayName: 'しずか', grade: 9, longestDays: 14, lastAchievedDate: D(5), activity: act14([1,2,2,3,1,0,0,0,0,0,0,0,0,0]) }),
  stu({ displayName: 'ノビ太', grade: 8, currentDays: 0, longestDays: 3, lastAchievedDate: null }),
  stu({ displayName: 'スネ夫', grade: 10, currentDays: 4, longestDays: 9, lastAchievedDate: D(1), activity: act14([0,1,1,0,2,2,3,1,0,1,2,1,1,0]) }),
  stu({ displayName: 'ジャイ子', grade: 7, assignedDone: 1, activityToday: 1, currentDays: 8, longestDays: 12, lastAchievedDate: D(0), activity: act14([1,2,1,1,2,3,1,2,2,1,1,2,3,1]) }),
  stu({ displayName: 'デキ杉', grade: 11, assignedDone: 2, activityToday: 2, currentDays: 21, longestDays: 21, lastAchievedDate: D(0), activity: act14([2,3,2,3,3,2,2,3,3,2,3,3,2,3]) }),
]
const sboard = { restDates: [] as string[], eventDates: [] as string[], gapRule: { enabled: true, thresholdDays: 3 }, seenToday: [] as string[], studentRest: {} as Record<string, string[]>, students, clubActivity: [3,5,6,8,9,7,4,8,10,9,11,12,10,9].map((c, i) => ({ date: D(13 - i), count: c })) }
const detail = {
  student: students[3],
  studyDates: Array.from({ length: 60 }, (_, i) => D(i)).filter((_, i) => i % 7 !== 4 && i % 11 !== 3),
  history: [
    { id: '1', title: '方程式の文章題 5問', subject: '数学', completedAt: '2026-10-09T08:05:00Z' },
    { id: '2', title: '英単語 Unit 3 の確認テスト', subject: '英語', completedAt: '2026-10-08T09:40:00Z' },
    { id: '3', title: '漢字ドリル p.12', subject: '国語', completedAt: '2026-10-07T10:10:00Z' },
  ],
  subjects: ['数学','数学','英語','英語','英語','国語','理科'],
  comments: [{ id: 'c1', body: '今週も続けているね。\n数学の文章題、がんばっていました。', createdAt: '2026-10-08T09:00:00Z', mine: true, kind: 'comment' as const }, { id: 'c3', body: '見たよ', createdAt: '2026-10-08T12:00:00Z', mine: true, kind: 'seen' as const }, { id: 'c2', body: '期末テスト、応援しています。', createdAt: '2026-10-01T09:00:00Z', mine: false, kind: 'comment' as const }],
  restDates: [] as string[],
  seenToday: false,
  line: { friendStatus: 'blocked' as const, contactAllowed: false },
  badges: [
    { code: 'streak_7', name: '7日連続', rarity: 'rare' as const, earnedOn: '2026-10-08' },
    { code: 'subject_math', name: '数学のはじめて', rarity: 'normal' as const, earnedOn: '2026-10-02' },
  ],
  coinBalance: 148 as number | null,
  coins: [
    { id: 'k1', amount: 10, reason: 'task_complete', grantedOn: '2026-10-09', createdAt: '2026-10-09T08:05:00Z' },
    { id: 'k2', amount: 1, reason: 'study_day', grantedOn: '2026-10-09', createdAt: '2026-10-09T08:05:00Z' },
    { id: 'k3', amount: 5, reason: 'focus_complete', grantedOn: '2026-10-08', createdAt: '2026-10-08T10:20:00Z' },
    { id: 'k4', amount: -30, reason: 'gacha_extra', grantedOn: '2026-10-07', createdAt: '2026-10-07T11:00:00Z' },
  ],
}
// クラブ管理者に渡すデータ：教科・コインを持たない
const adminDetail = { ...detail, history: detail.history.map((h) => ({ ...h, subject: null as string | null })), subjects: [] as string[], coinBalance: null, coins: [], badges: [] }
const dprops = { detail: adminDetail, today: '2026-10-09', canComment: true, busy: false, error: null, onBack: noop, onSend: noop, onDelete: noop }
const which = location.hash.slice(1)
const AM = (o: Partial<AdminMission>): AdminMission => ({ id: Math.random().toString(), title: '秋の学習チャレンジ', description: null, metric: 'records', startsOn: '2026-10-05', endsOn: '2026-10-18', clubGoal: 120, personalGoal: 10, rewardPersonalCoins: 5, rewardClubCoins: 10, status: 'active', participants: 4, clubProgress: 58, personalReached: 1, students: [{ studentId: 'a', displayName: 'ノビ太', progress: 12 }, { studentId: 'b', displayName: 'しずか', progress: 7 }, { studentId: 'c', displayName: null, progress: 0 }], ...o })
const screens: Record<string, React.ReactNode> = {
  missions: <Frame tab="m"><MissionAdminView clubName="［クラブ名］" clubId="c1" clubs={[{ id: "c1", name: "［クラブ名］" }, { id: "c2", name: "［クラブ名］B" }, { id: "c3", name: "［クラブ名］C" }]} today="2026-10-10" busy={false} error={null} notice="ミッションを作りました。" onCreate={noop} onCancel={noop} missions={[AM({}), AM({ title: '冬のスタート', status: 'upcoming', startsOn: '2026-10-26', endsOn: '2026-11-08', participants: 0, clubProgress: 0, personalReached: 0, students: [] }), AM({ title: '9月の記録チャレンジ', status: 'ended', startsOn: '2026-09-01', endsOn: '2026-09-30', clubProgress: 130, personalReached: 3 })]} /></Frame>,
  missions_empty: <Frame tab="m"><MissionAdminView clubName="［クラブ名］" today="2026-10-10" busy={false} error={null} notice={null} onCreate={noop} onCancel={noop} missions={[]} /></Frame>,
  approvals: <Frame tab="a"><ApprovalsView applicants={apps} latestVersion={1} busyId={null} error={null} onApprove={noop} onReject={noop} onBulkApprove={noop} bulkBusy={false} /></Frame>,
  clubadmins: <Frame tab="c"><ClubAdminsView clubName="［クラブ名］" admins={[{ userId: 'u1', email: 'kanri@example.com', displayName: '［管理者名］' }, { userId: 'u2', email: 'sub-admin@example.com', displayName: null }]} busy={false} error={null} notice="追加しました。本人が管理画面で、このメールアドレスにログインリンクを送ると入れます。" onAdd={noop} onRemove={noop} /></Frame>,
  clubadmins_empty: <Frame tab="c"><ClubAdminsView clubName="［クラブ名］" admins={[]} busy={false} error="このメールアドレスは、ほかのクラブに所属しています（1人が同時に所属できるクラブは1つです）。先にそのクラブから解除してください。" notice={null} onAdd={noop} onRemove={noop} /></Frame>,
  clubs: <Frame tab="c"><ClubSettingsView club={club} liffId="2001234567-AbCdEfGh" busy={false} error={null} notice="コピーしました。" onCreate={noop} onRename={noop} onSetFreeTasks={noop} onRegenerate={noop} onCopy={noop} /></Frame>,
  tasks: <Frame tab="t"><TasksView {...tprops} notice="配信しました。" /></Frame>,
  tasks_form: <Frame tab="t"><TasksView {...tprops} creating /></Frame>,
  tasks_dup: <Frame tab="t"><TasksView {...tprops} creating duplicating initialDraft={{ title: '方程式の文章題 5問', subject: '数学', startsOn: '2026-10-09', dueOn: '', recurrence: 'weekdays', minutes: '20', clubIds: ['c1'], grades: [7, 8], coins: '10' }} onDuplicate={noop} /></Frame>,
  tasks_empty: <Frame tab="t"><TasksView {...tprops} board={{ tasks: [], doneToday: {}, students: 0, studentGrades: [] }} /></Frame>,
  students: <Frame tab="s"><StudentsView board={sboard} today="2026-10-09" onOpen={noop} /></Frame>,
  students_admin: <Frame tab="s"><StudentsView board={{ ...sboard, eventDates: ['2026-10-10'], seenToday: [students[0].userId] }} today="2026-10-09" onOpen={noop} canSeen /></Frame>,
  student_detail: <Frame tab="s"><StudentDetailView {...dprops} /></Frame>,
  student_detail_op: <Frame tab="s"><StudentDetailView {...dprops} canComment={false} isOperator detail={{ ...detail, comments: [] }} /></Frame>,
  metrics: <Frame tab="mt"><MetricsView clubName="［クラブ名］" clubs={[{ id: 'c1', name: '［クラブ名］', inviteCode: 'x', allowFreeTasks: true }]} scope="club" today="2026-12-09" busy={false} error={null} notice="施策を記録しました。" onScope={noop} onAdd={noop} onRemove={noop}
    cohorts={[
      { cohortWeek: '2026-12-07', students: 3, week1: null, week2: null, week4: null, week8: null },
      { cohortWeek: '2026-11-23', students: 5, week1: 4, week2: 3, week4: null, week8: null },
      { cohortWeek: '2026-11-02', students: 6, week1: 5, week2: 4, week4: 3, week8: null },
      { cohortWeek: '2026-10-05', students: 8, week1: 7, week2: 5, week4: 4, week8: 3 },
    ]}
    opens={[
      { weekStart: '2026-12-07', studentsOpened: 9, openDays: 14, studyDays: 10, openOnlyDays: 4, medianMinutesToRecord: 1.5 },
      { weekStart: '2026-11-30', studentsOpened: 15, openDays: 52, studyDays: 41, openOnlyDays: 11, medianMinutesToRecord: 2.0 },
      { weekStart: '2026-11-23', studentsOpened: 0, openDays: 0, studyDays: 0, openOnlyDays: 0, medianMinutesToRecord: null },
    ]}
    interventions={[
      { id: 'i1', clubId: 'c1', startedOn: '2026-12-07', hypothesis: 1, title: '再開の声かけを公式LINE から送り始めた', note: null, beforeStudents: 18, beforeDaysPerWeek: 1.4, afterStudents: null, afterDaysPerWeek: null, afterDays: 2 },
      { id: 'i2', clubId: 'c1', startedOn: '2026-11-16', hypothesis: 3, title: '今日の1問の配信を始めた', note: '平日のみ、運営が配信', beforeStudents: 14, beforeDaysPerWeek: 1.2, afterStudents: 16, afterDaysPerWeek: 1.9, afterDays: 14 },
    ]} /></Frame>,
  events: <Frame tab="e"><ClubEventsView clubName="［クラブ名］" today="2026-10-09" busy={false} error={null} notice="日程を追加しました。" onAdd={noop} onAddRange={noop} onRemove={noop} events={[
    { id: 'e1', date: '2026-10-09', kind: 'camp', note: '秋合宿 2日目' },
    { id: 'e2', date: '2026-10-25', kind: 'tournament', note: '県大会' },
    { id: 'e3', date: '2026-11-15', kind: 'trip', note: null },
    { id: 'e4', date: '2026-09-20', kind: 'tournament', note: '地区大会' },
  ]} /></Frame>,
  events_empty: <Frame tab="e"><ClubEventsView clubName="［クラブ名］" today="2026-10-09" busy={false} error={null} notice={null} onAdd={noop} onAddRange={noop} onRemove={noop} events={[]} /></Frame>,
  alerts: <Frame tab="al"><AlertSettingsView clubName="［クラブ名］" busy={false} error={null} notice="「記録が空いた」の設定を保存しました。" history={[
    { id: 'h1', studentId: 's1', displayName: 'ノビ太', grade: 8, kind: 'gap', detail: {}, occurredOn: '2026-10-01', status: 'resolved', contactedAt: '2026-10-01T08:05:00Z', resolvedAt: '2026-10-02T03:00:00Z', resumedAfterContact: true, template: null, completedAfterContact: 5 },
    { id: 'h2', studentId: 's2', displayName: 'しずか', grade: 9, kind: 'gap', detail: {}, occurredOn: '2026-09-28', status: 'resolved', contactedAt: '2026-09-28T08:05:00Z', resolvedAt: null, resumedAfterContact: false, template: null, completedAfterContact: 0 },
    { id: 'h3', studentId: 's3', displayName: 'スネ夫', grade: 10, kind: 'streak_broken', detail: {}, occurredOn: '2026-10-08', status: 'contacted', contactedAt: '2026-10-08T08:05:00Z', resolvedAt: null, resumedAfterContact: null, template: null, completedAfterContact: 1 },
    { id: 'h4', studentId: 's4', displayName: 'ジャイ子', grade: 7, kind: 'not_started', detail: {}, occurredOn: '2026-10-09', status: 'resolved', contactedAt: '2026-10-09T09:00:00Z', resolvedAt: '2026-10-09T11:00:00Z', resumedAfterContact: true, template: null, completedAfterContact: 2 },
  ]} now={Date.parse('2026-10-10T00:00:00Z')} onSave={noop} rules={ALERT_DEFS.map((d, i) => ({ kind: d.kind, enabled: i !== 5, thresholdDays: d.kind === 'gap' ? 3 : null, sendMethod: 'manual' as const, template: d.defaultTemplate }))} /></Frame>,
  alertlist: <Frame tab="s"><AlertListView busy={false} error={null} notice="ノビ太さんの文面をコピーし、連絡済みに記録しました。" undoRow={null} onContacted={noop} onDismiss={noop} onUndo={noop} items={[
    { id: '1', studentId: 's1', displayName: 'ノビ太', grade: 8, kind: 'gap', detail: { missing_days: 4 }, occurredOn: '2026-10-10', status: 'open', contactedAt: null, resolvedAt: null, resumedAfterContact: null, template: '今日も、ひとつ育てよう。短いタスクからで大丈夫。', completedAfterContact: null, lineName: 'のびた', friendStatus: 'blocked' as const },
    { id: '1b', studentId: 's1', displayName: 'ノビ太', grade: 8, kind: 'task_overdue', detail: { overdue: 2 }, occurredOn: '2026-10-08', status: 'open', contactedAt: null, resolvedAt: null, resumedAfterContact: null, template: '期限が過ぎたタスクがあるよ。まずは1つから。', completedAfterContact: null, lineName: 'のびた', friendStatus: 'blocked' as const },
    { id: '2', studentId: 's2', displayName: 'しずか', grade: 9, kind: 'streak_milestone', detail: { days: 30 }, occurredOn: '2026-10-10', status: 'open', contactedAt: null, resolvedAt: null, resumedAfterContact: null, template: '7日連続記録達成！おめでとう！', completedAfterContact: null },
    { id: '3', studentId: 's3', displayName: 'スネ夫', grade: 10, kind: 'streak_broken', detail: { streak_days: 12 }, occurredOn: '2026-10-09', status: 'contacted', contactedAt: new Date(Date.now() - 5 * 60000).toISOString(), resolvedAt: null, resumedAfterContact: null, template: '今日から、また始めよう。短いタスクからで大丈夫。', completedAfterContact: 0 },
    { id: '4', studentId: 's4', displayName: 'ジャイ子', grade: 7, kind: 'gap', detail: { missing_days: 5 }, occurredOn: '2026-10-05', status: 'resolved', contactedAt: '2026-10-07T08:05:00Z', resolvedAt: '2026-10-08T03:00:00Z', resumedAfterContact: true, template: null, completedAfterContact: 3 },
  ]} /></Frame>,
  alertlist_run_ok: <Frame tab="s"><AlertListView busy={false} error={null} notice={null} onContacted={noop} onDismiss={noop} onUndo={noop} items={[]} lastRun={{ ranAt: '2026-10-10T14:05:00Z', ok: true }} now={Date.parse('2026-10-10T14:20:00Z')} /></Frame>,
  alertlist_run_stale: <Frame tab="s"><AlertListView busy={false} error={null} notice={null} onContacted={noop} onDismiss={noop} onUndo={noop} items={[]} lastRun={{ ranAt: '2026-10-10T05:05:00Z', ok: true }} now={Date.parse('2026-10-10T14:20:00Z')} /></Frame>,
  alertlist_errors: <Frame tab="s"><AlertListView busy={false} error={null} notice={null} onContacted={noop} onDismiss={noop} onUndo={noop} items={[]}
    lastRun={{ ranAt: '2026-10-14T13:05:00Z', ok: true }} now={Date.parse('2026-10-14T14:00:00Z')} clientErrors={[
      { id: 3, occurredAt: '2026-10-14T13:30:00Z', lastAt: '2026-10-14T13:41:00Z', repeats: 3, app: 'student', kind: 'handled', message: '[PGRST301] JWT expired', stack: null, path: '/', device: 'iOS 18.1 · LINE 15.2.0', appVersion: 'a1b2c3d', displayName: 'ノビ太', clubName: '［クラブ名］' },
      { id: 2, occurredAt: '2026-10-14T09:00:00Z', lastAt: '2026-10-14T09:00:00Z', repeats: 1, app: 'student', kind: 'render', message: "TypeError: Cannot read properties of undefined (reading 'today')", stack: "TypeError: Cannot read properties of undefined (reading 'today')\n    at Home (index-DvWgIRai.js:12:3456)\n    at App", path: '/', device: 'Android 14 · LINE 15.1.0', appVersion: 'a1b2c3d', displayName: 'しずか', clubName: '［クラブ名］' },
      { id: 1, occurredAt: '2026-10-12T00:00:00Z', lastAt: '2026-10-12T00:00:00Z', repeats: 1, app: 'student', kind: 'handled', message: 'LINE の ID トークンを取得できませんでした', stack: null, path: '/', device: 'Android 13 · Chrome', appVersion: '9f8e7d6', displayName: null, clubName: null },
    ]} /></Frame>,
  alertlist_noerrors: <Frame tab="s"><AlertListView busy={false} error={null} notice={null} onContacted={noop} onDismiss={noop} onUndo={noop} items={[]} clientErrors={[]} /></Frame>,
  alertlist_empty: <Frame tab="s"><AlertListView busy={false} error={null} notice={null} onContacted={noop} onDismiss={noop} onUndo={noop} items={[]} /></Frame>,
  alerts_empty: <Frame tab="al"><AlertSettingsView clubName="［クラブ名］" busy={false} error={null} notice={null} history={[]} now={0} onSave={noop} rules={[]} /></Frame>,
  login: <LoginForm />,
}
createRoot(document.getElementById('root')!).render(screens[which] ?? <p>unknown</p>)
