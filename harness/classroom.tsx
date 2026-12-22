// 学習教室の講師の画面（11 課題・18 課題の進捗）と、生徒の 15 課題の詳細を、ダミーのデータで出す
// npx vite → /harness/classroom.html#assignments ・ #progress ・ #detail ・ #admins
// 4択クイズ（D）：#assignments_quiz ・ #progress_quiz ・ #questions ・ #detail_quiz ・ #quiz_play ・ #quiz_result
// 範囲指定クイズ（v2.0 12-1）：#assignments_range ・ #progress_review ・ #quiz_retry ・ #quiz_passed
// 予約・くり返し配信（v2.0 12-3）：#assignments で「毎週くり返し出す」を押す（一覧にひな形「週の計算ドリル」）
// PDF 教材（v2.0 12-2）：#materials ・ #assignments_material ・ #progress_material ・ #detail_material ・ #material_view
//   （#material_view は harness/sample-material.pdf を開く。リポジトリには入れないので、画面の確認のときに置く）
import { createRoot } from 'react-dom/client'
import '../src/styles.css'
import '../src/admin/admin.css'
import { AssignmentsView } from '../src/admin/Assignments'
import { AssignmentProgressView } from '../src/admin/AssignmentProgress'
import { ClubAdminsView } from '../src/admin/ClubAdmins'
import type { Assignment, AssignmentBoard, BoardCell } from '../src/admin/assignmentModel'
import { TaskDetailSheet } from '../src/home/TaskDetailSheet'
import { QuestionsView } from '../src/admin/Questions'
import type { QuizResult } from '../src/admin/assignmentModel'
import type { QuizQuestion } from '../src/admin/questionModel'
import { emptyQuestion } from '../src/admin/questionModel'
import { DrillPlay } from '../src/home/DrillPlay'
import { QuizResultView } from '../src/home/QuizTask'
import { MaterialsView } from '../src/admin/Materials'
import { emptyMaterialDraft } from '../src/admin/materialModel'
import type { Material } from '../src/admin/materialModel'
import { MaterialViewer } from '../src/home/MaterialViewer'

const today = '2026-12-08'
const noop = () => undefined
const at = (hhmm: string) => new Date(`${today}T${hhmm}:00+09:00`).toISOString()
const students = 'ABCDEFGHIJ'.split('').map((c, i) => ({ id: `s${c}`, name: `生徒${c}`, grade: 7 + (i % 3) }))
const task = (o: Partial<Assignment> & { id: string; title: string }): Assignment => ({
  subject: '数学', note: null, taskType: 'report', recurrence: 'none', startsOn: '2026-12-05', dueOn: today, estimatedMinutes: null,
  targetGrades: null, recipientIds: [], createdByRole: 'teacher', createdByName: '［講師名］', archivedAt: null,
  quizCount: null, quizCategory: null, quizAuto: false, quizCategories: null, quizOrder: null, quizPassRate: null, materialId: null, materialTitle: null, repeatWeekdays: null, repeatDueDays: null, repeatParentId: null, ...o,
})
const tasks: Assignment[] = [
  task({ id: 't1', title: '連立方程式 p.12', targetGrades: [7, 8], dueOn: '2026-12-08', materialId: 'm1', materialTitle: '連立方程式のまとめ' }),
  task({ id: 't2', title: 'Unit 5 単語チェック', subject: '英語', dueOn: '2026-12-08', taskType: 'quiz', quizCount: 10 }),
  task({ id: 't3', title: '植物のつくり ノート', subject: '理科', dueOn: '2026-12-11', targetGrades: [7] }),
  task({ id: 't4', title: '毎日の単語', subject: '英語', recurrence: 'daily', dueOn: null, taskType: 'quiz', quizCount: 5, quizAuto: true, quizCategory: 'Unit 5 単語' }),
  task({ id: 't8', title: '期末の範囲 理科', subject: '理科', dueOn: '2026-12-11', taskType: 'quiz', quizCount: 10, quizAuto: true, quizCategories: ['化学変化', '電流', '天気'], quizOrder: 'missed_first', quizPassRate: 80 }),
  task({ id: 't5', title: '三大改革 年表', subject: '社会', dueOn: '2026-12-04' }),
  task({ id: 't6', title: '計算ドリル 1ページ', recurrence: 'weekdays', dueOn: null, recipientIds: ['sA', 'sC', 'sH'] }),
  task({ id: 't7', title: '期末の範囲表', subject: '国語', startsOn: '2026-12-10', dueOn: '2026-12-12' }),
  task({ id: 't9', title: '週の計算ドリル', startsOn: '2026-12-01', dueOn: null, repeatWeekdays: [1, 4], repeatDueDays: 6 }),
  task({ id: 't10', title: '週の計算ドリル 12/07', startsOn: '2026-12-07', dueOn: '2026-12-13', repeatParentId: 't9' }),
]
const times = ['20:22', '18:10', '21:10', '19:37', '15:47', '18:22', '15:13', '20:03', '17:53', '16:31']
const cells: BoardCell[] = []
tasks.slice(0, 6).forEach((t, ti) => students.forEach((s, si) => {
  if ((si + ti) % 3 === 0) return
  const total = t.taskType === 'quiz' ? t.quizCount : null
  cells.push({ taskId: t.id, studentId: s.id, userTaskId: `${t.id}-${s.id}`, taskDate: today, completedAt: at(times[(si + ti) % times.length]), seenAt: (si + ti) % 2 === 0 ? at('22:00') : null,
    quizCorrect: total === null ? null : Math.max(0, total - ((si * 3 + ti) % 5)), quizTotal: total,
    materialOpenedAt: t.materialId ? at('17:00') : null, materialLastPage: t.materialId ? 4 : null })
}))
// 教材を開いたが、まだ完了していない生徒
cells.push({ taskId: 't1', studentId: 'sA', userTaskId: 't1-sA', taskDate: today, completedAt: null, seenAt: null, quizCorrect: null, quizTotal: null, materialOpenedAt: at('16:40'), materialLastPage: 2 })
const materials: Material[] = [
  { id: 'm1', clubId: 'c1', title: '連立方程式のまとめ', subject: '数学', storagePath: 'c1/m1.pdf', fileSize: 1258291, allowDownload: false, createdAt: '2026-12-21T09:00:00Z' },
  { id: 'm2', clubId: 'c1', title: 'Unit 5 本文と和訳', subject: '英語', storagePath: 'c1/m2.pdf', fileSize: 348160, allowDownload: true, createdAt: '2026-12-18T09:00:00Z' },
  { id: 'm3', clubId: 'c1', title: '期末の範囲表', subject: null, storagePath: 'c1/m3.pdf', fileSize: 96256, allowDownload: false, createdAt: '2026-12-15T09:00:00Z' },
  { id: 'm4', clubId: null, title: 'ラボプリ 中2 数学 第3回', subject: '数学', storagePath: 'common/m4.pdf', fileSize: 2097152, allowDownload: true, createdAt: '2026-12-10T09:00:00Z' },
]
const samplePdf = { materialId: 'm1', title: '連立方程式のまとめ', path: 'c1/m1.pdf', allowDownload: true, lastPage: 2, url: '/harness/sample-material.pdf' }
const board: AssignmentBoard = { today, tasks, students, cells }

function Frame({ children, tab }: { children: React.ReactNode; tab: string }) {
  return (
    <div className="adm-shell">
      <header className="adm-header"><div className="brand">NOBIT! 管理</div><div className="adm-user"><span>［講師名］（講師）</span><button className="btn btn-quiet adm-logout">ログアウト</button></div></header>
      <div className="adm-body">
        <nav className="adm-nav"><button className="adm-tab">生徒一覧</button><button className="adm-tab" aria-current={tab === 'a' ? 'page' : undefined}>課題</button><button className="adm-tab" aria-current={tab === 'p' ? 'page' : undefined}>課題の進捗</button><button className="adm-tab" aria-current={tab === 'q' ? 'page' : undefined}>問題</button><button className="adm-tab" aria-current={tab === 'm' ? 'page' : undefined}>教材</button></nav>
        <main className="adm-main">{children}</main>
      </div>
    </div>
  )
}

const bank: QuizQuestion[] = [
  { id: 'q1', subject: '英語', grade: 1, category: 'Unit 5 単語', body: '「図書館」を英語で言うと？', answer: 'library', distractors: ['museum', 'station', 'hospital'], explanation: null, source: 'bank', used: true },
  { id: 'q2', subject: '英語', grade: 1, category: 'Unit 5 単語', body: '「（時間を）過ごす」に合う語は？', answer: 'spend', distractors: ['spent', 'spends', 'send'], explanation: null, source: 'bank', used: true },
  { id: 'c_1', subject: '英語', grade: null, category: 'Unit 5 単語', body: 'I ___ to the park yesterday.', answer: 'went', distractors: ['go', 'goes', 'going'], explanation: 'yesterday があるので過去形。', source: 'club', used: true },
  { id: 'q3', subject: '英語', grade: 1, category: 'Unit 5 単語', body: '「ふつうは」を表す副詞は？', answer: 'usually', distractors: ['always', 'never', 'often'], explanation: null, source: 'bank', used: false },
  { id: 'c_2', subject: '英語', grade: null, category: 'Unit 5 単語', body: '「経験」を英語で言うと？', answer: 'experience', distractors: ['experiment', 'expert', 'expense'], explanation: null, source: 'club', used: false },
]
const picked = bank.slice(0, 3).map((q) => ({ id: q.id, body: q.body, source: q.source }))
const quizResult: QuizResult = {
  taskId: 't2', title: 'Unit 5 単語チェック', subject: '英語', date: null, finished: 8,
  questions: bank.slice(0, 5).map((q, i) => ({ id: q.id, position: i + 1, body: q.body, answer: q.answer, category: q.category, source: q.source, answered: 8, correct: [7, 3, 5, 8, 6][i] })),
  students: students.slice(0, 8).map((s, i) => ({ id: s.id, name: s.name, correct: 5 - (i % 3), total: 5, finishedAt: at('20:00'), missed: ['q2', 'c_1', 'c_2'].slice(0, i % 3) })),
}
const quizTaskHome = { id: 'u2', title: 'Unit 5 単語チェック', subject: '英語', estimatedMinutes: 10, isFree: false, completedAt: null, rewardCoins: 10, assignedBy: '［講師名］', dueOn: today,
  quiz: { total: 10 }, note: '教科書 p.62〜63 の単語。まちがえた問題は、ノートに3回書いておこう。' }

const scienceCats = [
  { category: '化学変化', bank: 64, club: 0 }, { category: '電流', bank: 58, club: 4 }, { category: '天気', bank: 41, club: 0 },
  { category: '生物の体', bank: 52, club: 0 }, { category: '地層', bank: 33, club: 0 },
]
const missedScience = [
  { question: '鉄と硫黄を混ぜて加熱すると、できる物質は？', answer: '硫化鉄', explanation: '鉄と硫黄が結びつく化学変化。' },
  { question: '電流の単位は？', answer: 'A（アンペア）', explanation: null },
]

const views: Record<string, React.ReactNode> = {
  materials: (
    <Frame tab="m">
      <MaterialsView word="教室" isOperator={false} materials={materials} loading={false} busy={false} busyId={null} error={null} notice={null}
        draft={{ ...emptyMaterialDraft(), title: '一次関数のまとめ', subject: '数学' }} file={null} errors={{ rights: '確認にチェックを入れてください' }}
        onDraft={noop} onFile={noop} onUpload={noop} onPreview={noop} onToggleDownload={noop} onArchive={noop} />
    </Frame>
  ),
  assignments_material: (
    <Frame tab="a">
      <AssignmentsView clubName="［教室名］" word="教室" board={board} today={today} busy={false} busyId={null} error={null} notice={null}
        canEnd={(a) => a.createdByRole === 'teacher'} onCreate={async () => true} onEnd={noop} onOpenProgress={noop}
        materials={materials} onOpenMaterials={noop} />
    </Frame>
  ),
  progress_material: (
    <Frame tab="p">
      <AssignmentProgressView clubName="［教室名］（教室）" board={board} today={today} grade={null} busy={false} error={null} notice={null} onGrade={noop} onSeen={noop} />
    </Frame>
  ),
  detail_material: (
    <div className="app">
      <TaskDetailSheet busy={false} timerDisabled={false} onComplete={noop} onTimer={noop} onClose={noop} onMaterial={noop}
        task={{ id: 'u1', title: '連立方程式 まとめを読む', subject: '数学', estimatedMinutes: 15, isFree: false, completedAt: null, rewardCoins: 10, assignedBy: '［講師名］', dueOn: today,
          note: 'まとめを読んでから、例題1と2を解いてみよう。', material: { title: '連立方程式のまとめ', allowDownload: false, opened: true } }} />
    </div>
  ),
  material_view: (
    <MaterialViewer userTaskId="u1" preview={samplePdf} onClose={noop} action={{ label: '読み終えたら完了', onClick: noop }} />
  ),
  assignments_range: (
    <Frame tab="a">
      <AssignmentsView clubName="［教室名］" word="教室" board={board} today={today} busy={false} busyId={null} error={null} notice={null}
        canEnd={(a) => a.createdByRole === 'teacher'} onCreate={async () => true} onEnd={noop} onOpenProgress={noop}
        prefill={{ source: 'auto', subject: '理科', category: '化学変化', total: 10 }}
        ranges={[{ id: 'r1', name: '2学期期末 理科', subject: '理科', categories: ['化学変化', '電流', '天気'] }]}
        onSaveRange={async () => null}
        loadCategories={async () => scienceCats} />
    </Frame>
  ),
  progress_review: (
    <Frame tab="p">
      <AssignmentProgressView clubName="［教室名］（教室）" board={board} today={today} grade={null} busy={false} error={null} notice={null} onGrade={noop} onSeen={noop}
        quiz={{ task: tasks[1], result: quizResult, error: null }} onOpenQuiz={noop} onCloseQuiz={noop} onReview={async () => true} />
    </Frame>
  ),
  quiz_retry: (
    <div className="app">
      <QuizResultView subject="理科" title="期末の範囲 理科" onClose={noop} onRetry={noop}
        summary={{ sessionId: 's', subject: '理科', mode: 'quiz', category: null, total: 10, answered: 10, correct: 6, finished: true, passRate: 80, previousCorrect: 4, missed: missedScience }}
        recorded={{ recorded: true, via: 'tag', coinsGranted: 1, currentDays: 4, completedToday: 0, firstOfDay: true, milestone: false, newBadges: [], recordedAt: at('19:10') }} />
    </div>
  ),
  quiz_passed: (
    <div className="app">
      <QuizResultView subject="理科" title="期末の範囲 理科" onClose={noop}
        summary={{ sessionId: 's', subject: '理科', mode: 'quiz', category: null, total: 10, answered: 10, correct: 9, finished: true, passRate: 80, previousCorrect: 6, missed: missedScience.slice(0, 1) }}
        recorded={{ recorded: true, via: 'task', coinsGranted: 10, currentDays: 4, completedToday: 1, firstOfDay: false, milestone: false, newBadges: [], recordedAt: at('19:40') }} />
    </div>
  ),
  assignments_quiz: (
    <Frame tab="a">
      <AssignmentsView clubName="［教室名］" word="教室" board={board} today={today} busy={false} busyId={null} error={null} notice={null}
        canEnd={(a) => a.createdByRole === 'teacher'} onCreate={async () => true} onEnd={noop} onOpenProgress={noop}
        prefill={{ source: 'pick', subject: '英語', questions: picked }} onOpenQuestions={noop} />
    </Frame>
  ),
  assignments_auto: (
    <Frame tab="a">
      <AssignmentsView clubName="［教室名］" word="教室" board={board} today={today} busy={false} busyId={null} error={null} notice={null}
        canEnd={(a) => a.createdByRole === 'teacher'} onCreate={async () => true} onEnd={noop}
        prefill={{ source: 'auto', subject: '英語', category: 'Unit 5 単語', total: 10 }}
        loadCategories={async () => [{ category: 'Unit 5 単語', bank: 22, club: 2 }, { category: 'Unit 6 文法', bank: 18, club: 0 }]} />
    </Frame>
  ),
  progress_quiz: (
    <Frame tab="p">
      <AssignmentProgressView clubName="［教室名］（教室）" board={board} today={today} grade={null} busy={false} error={null} notice={null} onGrade={noop} onSeen={noop}
        quiz={{ task: tasks[1], result: quizResult, error: null }} onOpenQuiz={noop} onCloseQuiz={noop} />
    </Frame>
  ),
  questions: (
    <Frame tab="q">
      <QuestionsView word="教室" subject="英語" category="Unit 5 単語" source="all" search="" clubCount={24}
        categories={[{ category: 'Unit 5 単語', bank: 22, club: 2 }]} questions={bank} picked={picked} loading={false} busy={false} error={null} notice={null}
        draft={{ ...emptyQuestion('英語', 'Unit 5 単語'), body: 'I ___ to the park yesterday.', choices: ['go', 'went', 'goes', 'going'], correct: 1, explanation: 'yesterday があるので過去形。' }}
        draftErrors={{}} onSubject={noop} onCategory={noop} onSource={noop} onSearch={noop} onPick={noop} onMakeQuiz={noop} onDraft={noop} onSave={noop} onEdit={noop} onArchive={noop} />
    </Frame>
  ),
  detail_quiz: (
    <div className="app">
      <TaskDetailSheet busy={false} timerDisabled={false} onComplete={noop} onTimer={noop} onQuiz={noop} onClose={noop} task={quizTaskHome} />
    </div>
  ),
  quiz_play: (
    <div className="app">
      <DrillPlay subject="英語" mode="quiz" category="Unit 5 単語チェック" total={10} answered={3} correctCount={2}
        question={{ id: 'c_1', subject: '英語', grade: 0, category: 'Unit 5 単語', body: 'I ___ to the park yesterday.', imageUrl: null, choices: ['goes', 'went', 'going', 'go'] }}
        verdict={{ correct: false, answer: 'went', explanation: 'yesterday があるので過去形。', answered: 4, total: 10, correctCount: 2, finished: false, result: null }}
        busy={false} error={null} onAnswer={noop} onNext={noop} onQuit={noop} quitLabel="あとで続ける" />
    </div>
  ),
  quiz_result: (
    <div className="app">
      <QuizResultView subject="英語" title="Unit 5 単語チェック" onClose={noop}
        summary={{ sessionId: 's', subject: '英語', mode: 'quiz', category: null, total: 10, answered: 10, correct: 8, finished: true, passRate: null, previousCorrect: null,
          missed: [{ question: 'I ___ to the park yesterday.', answer: 'went', explanation: 'yesterday があるので過去形。' }, { question: '「（時間を）過ごす」に合う語は？', answer: 'spend', explanation: null }] }}
        recorded={{ recorded: true, via: 'task', coinsGranted: 11, currentDays: 4, completedToday: 2, firstOfDay: false, milestone: false, newBadges: [], recordedAt: at('19:10') }} />
    </div>
  ),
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
