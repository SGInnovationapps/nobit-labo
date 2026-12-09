// 学習教室の講師の画面（11 課題・18 課題の進捗）と、生徒の 15 課題の詳細を、ダミーのデータで出す
// npx vite → /harness/classroom.html#assignments ・ #progress ・ #detail ・ #admins
import { createRoot } from 'react-dom/client'
import '../src/styles.css'
import '../src/admin/admin.css'
import { AssignmentsView } from '../src/admin/Assignments'
import { AssignmentProgressView } from '../src/admin/AssignmentProgress'
import { ClubAdminsView } from '../src/admin/ClubAdmins'
import type { Assignment, AssignmentBoard, BoardCell } from '../src/admin/assignmentModel'
import { TaskDetailSheet } from '../src/home/TaskDetailSheet'

const today = '2026-12-08'
const noop = () => undefined
const at = (hhmm: string) => new Date(`${today}T${hhmm}:00+09:00`).toISOString()
const students = 'ABCDEFGHIJ'.split('').map((c, i) => ({ id: `s${c}`, name: `生徒${c}`, grade: 7 + (i % 3) }))
const task = (o: Partial<Assignment> & { id: string; title: string }): Assignment => ({
  subject: '数学', note: null, taskType: 'report', recurrence: 'none', startsOn: '2026-12-05', dueOn: today, estimatedMinutes: null,
  targetGrades: null, recipientIds: [], createdByRole: 'teacher', createdByName: '［講師名］', archivedAt: null, ...o,
})
const tasks: Assignment[] = [
  task({ id: 't1', title: '連立方程式 p.12', targetGrades: [8], dueOn: '2026-12-08' }),
  task({ id: 't2', title: 'Unit 5 単語チェック', subject: '英語', dueOn: '2026-12-08' }),
  task({ id: 't3', title: '植物のつくり ノート', subject: '理科', dueOn: '2026-12-11', targetGrades: [7] }),
  task({ id: 't4', title: '毎日の単語', subject: '英語', recurrence: 'daily', dueOn: null }),
  task({ id: 't5', title: '三大改革 年表', subject: '社会', dueOn: '2026-12-04' }),
  task({ id: 't6', title: '計算ドリル 1ページ', recurrence: 'weekdays', dueOn: null, recipientIds: ['sA', 'sC', 'sH'] }),
  task({ id: 't7', title: '期末の範囲表', subject: '国語', startsOn: '2026-12-10', dueOn: '2026-12-12' }),
]
const times = ['20:22', '18:10', '21:10', '19:37', '15:47', '18:22', '15:13', '20:03', '17:53', '16:31']
const cells: BoardCell[] = []
tasks.slice(0, 6).forEach((t, ti) => students.forEach((s, si) => {
  if ((si + ti) % 3 === 0) return
  cells.push({ taskId: t.id, studentId: s.id, userTaskId: `${t.id}-${s.id}`, taskDate: today, completedAt: at(times[(si + ti) % times.length]), seenAt: (si + ti) % 2 === 0 ? at('22:00') : null })
}))
const board: AssignmentBoard = { today, tasks, students, cells }

function Frame({ children, tab }: { children: React.ReactNode; tab: string }) {
  return (
    <div className="adm-shell">
      <header className="adm-header"><div className="brand">NOBIT! 管理</div><div className="adm-user"><span>［講師名］（講師）</span><button className="btn btn-quiet adm-logout">ログアウト</button></div></header>
      <div className="adm-body">
        <nav className="adm-nav"><button className="adm-tab">生徒一覧</button><button className="adm-tab" aria-current={tab === 'a' ? 'page' : undefined}>課題</button><button className="adm-tab" aria-current={tab === 'p' ? 'page' : undefined}>課題の進捗</button></nav>
        <main className="adm-main">{children}</main>
      </div>
    </div>
  )
}

const views: Record<string, React.ReactNode> = {
  assignments: (
    <Frame tab="a">
      <AssignmentsView clubName="［教室名］" word="教室" board={board} today={today} busy={false} busyId={null} error={null} notice={null}
        canEnd={(a) => a.createdByRole === 'teacher'} onCreate={async () => true} onEnd={noop} onOpenProgress={noop} />
    </Frame>
  ),
  progress: (
    <Frame tab="p">
      <AssignmentProgressView clubName="［教室名］（教室）" board={board} today={today} grade={null} busy={false} error={null} notice={null} onGrade={noop} onSeen={noop} />
    </Frame>
  ),
  admins: (
    <Frame tab="c">
      <ClubAdminsView clubName="［教室名］" isClassroom busy={false} error={null} notice={null} onAdd={noop} onRemove={noop}
        admins={[{ userId: 'u1', email: 'admin@example.com', displayName: '［管理者名］', memberRole: 'club_admin' }, { userId: 'u1', email: 'admin@example.com', displayName: '［管理者名］', memberRole: 'teacher' }, { userId: 'u2', email: 'teacher@example.com', displayName: '［講師名］', memberRole: 'teacher' }]} />
    </Frame>
  ),
  detail: (
    <div className="app">
      <TaskDetailSheet busy={false} timerDisabled={false} onComplete={noop} onTimer={noop} onClose={noop}
        task={{ id: 'u1', title: '連立方程式 プリント p.12', subject: '数学', estimatedMinutes: 20, isFree: false, completedAt: null, rewardCoins: 10, assignedBy: '［講師名］', dueOn: today,
          note: '大問2までできたら完了。わからない所は印をつけて、次の授業で一緒に見よう。\n代入法と加減法、どちらでもOK。式をそろえてから解くと、まちがいが減るよ。\n時間がない日は、大問1だけでも記録しておこう。' }} />
    </div>
  ),
}

const root = createRoot(document.getElementById('root')!)
const render = () => root.render(views[location.hash.slice(1)] ?? views.assignments)
window.addEventListener('hashchange', render)
render()
