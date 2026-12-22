import { useCallback, useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { loadClubs, loadMe, orgWord } from './adminApi'
import type { Club, Me } from './adminApi'
import Approvals from './Approvals'
import AssignmentProgress from './AssignmentProgress'
import Assignments from './Assignments'
import type { QuizPrefill } from './assignmentModel'
import Questions from './Questions'
import Materials from './Materials'
import AlertList from './AlertList'
import AlertSettings from './AlertSettings'
import ClubEvents from './ClubEvents'
import Metrics from './Metrics'
import MissionAdmin from './MissionAdmin'
import ClubSettings from './ClubSettings'
import { LoginForm } from './LoginForm'
import StudentDetailPage from './StudentDetail'
import Students from './Students'
import Tasks from './Tasks'
import './admin.css'

type Tab = 'students' | 'approvals' | 'events' | 'assignments' | 'progress' | 'questions' | 'materials' | 'missions' | 'alerts' | 'tasks' | 'clubs' | 'metrics'
type Ready = { me: Me; clubs: Club[] }

function useSession(): Session | null | undefined {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])
  return session
}

export default function AdminApp() {
  const session = useSession()
  if (session === undefined) return <div className="adm-center muted" role="status">読み込み中…</div>
  if (!session) return <LoginForm />
  return <Signed userId={session.user.id} />
}

function Signed({ userId }: { userId: string }) {
  const [state, setState] = useState<{ kind: 'loading' } | { kind: 'error'; message: string } | ({ kind: 'ready' } & Ready)>({ kind: 'loading' })
  const [tab, setTab] = useState<Tab>('students')
  const [studentId, setStudentId] = useState<string | null>(null)
  const [clubId, setClubId] = useState<string | null>(null)
  // 問題の画面（19）で選んだクイズの問題。課題（11）のフォームの初期値にする
  const [quizPrefill, setQuizPrefill] = useState<QuizPrefill | null>(null)

  const load = useCallback(async () => {
    try {
      const me = await loadMe()
      const clubs = me.role === 'student' ? [] : await loadClubs()
      setState({ kind: 'ready', me, clubs })
      setClubId((current) => (current && clubs.some((c) => c.id === current) ? current : (clubs[0]?.id ?? null)))
    } catch (e) {
      console.error(e)
      setState({ kind: 'error', message: '読み込めませんでした。通信を確認して、もう一度お試しください。' })
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load, userId])

  const logout = () => void supabase.auth.signOut()

  if (state.kind === 'loading') return <div className="adm-center muted" role="status">読み込み中…</div>
  if (state.kind === 'error') {
    return (
      <div className="adm-center adm-stack">
        <p className="error" role="alert">{state.message}</p>
        <button type="button" className="btn btn-secondary" onClick={() => void load()}>もう一度読み込む</button>
        <button type="button" className="btn btn-quiet" onClick={logout}>ログアウト</button>
      </div>
    )
  }

  const { me, clubs } = state
  if (me.role === 'student') {
    return (
      <div className="adm-center adm-stack">
        <h1>この画面を使う権限がありません</h1>
        <p>管理画面を使えるのは、運営とクラブ管理者です。登録を確認するときは、運営に連絡してください。</p>
        <button type="button" className="btn btn-secondary" onClick={logout}>ログアウト</button>
      </div>
    )
  }

  const isOperator = me.role === 'operator'
  const club = clubs.find((c) => c.id === clubId) ?? null
  // 組織の中の役割（仕様書 v1.9 11-1）。1つの教室で管理者と講師を兼ねられる
  const roles = (club && me.staffRoles?.[club.id]) || []
  const isAdminHere = roles.includes('club_admin')
  const isClassroom = club?.orgType === 'classroom'
  const isTeacherHere = roles.includes('teacher') && isClassroom
  // 課題を出す・進捗を見るのは、教室の講師と運営（教室の管理者はしない）
  const canAssign = isClassroom && (isOperator || isTeacherHere)
  // 所属の承認・日程は、運営と管理者（講師はしない）
  const canManage = isOperator || isAdminHere
  const allowed = (t: Tab): boolean => {
    if (t === 'students') return true
    if (t === 'approvals' || t === 'events') return canManage
    if (t === 'assignments' || t === 'progress' || t === 'questions' || t === 'materials') return canAssign
    return isOperator
  }
  const activeTab: Tab = allowed(tab) ? tab : 'students'
  const word = orgWord(club)
  const roleLabel = isOperator ? '運営' : [isAdminHere ? `${word}管理者` : null, isTeacherHere ? '講師' : null].filter(Boolean).join('・') || 'クラブ管理者'

  return (
    <div className="adm-shell">
      <header className="adm-header">
        <div className="brand">NOBIT! 管理</div>
        <div className="adm-user">
          <span>{me.displayName ?? ''}（{roleLabel}）</span>
          <button type="button" className="btn btn-quiet adm-logout" onClick={logout}>ログアウト</button>
        </div>
      </header>

      <div className="adm-body">
        <nav className="adm-nav" aria-label="メニュー">
          <button type="button" className="adm-tab" aria-current={activeTab === 'students' ? 'page' : undefined} onClick={() => { setStudentId(null); setTab('students') }}>
            生徒一覧
          </button>
          {canAssign && (
            <button type="button" className="adm-tab" aria-current={activeTab === 'assignments' ? 'page' : undefined} onClick={() => setTab('assignments')}>
              課題
            </button>
          )}
          {canAssign && (
            <button type="button" className="adm-tab" aria-current={activeTab === 'progress' ? 'page' : undefined} onClick={() => setTab('progress')}>
              課題の進捗
            </button>
          )}
          {canAssign && (
            <button type="button" className="adm-tab" aria-current={activeTab === 'questions' ? 'page' : undefined} onClick={() => setTab('questions')}>
              問題
            </button>
          )}
          {canAssign && (
            <button type="button" className="adm-tab" aria-current={activeTab === 'materials' ? 'page' : undefined} onClick={() => setTab('materials')}>
              教材
            </button>
          )}
          {canManage && (
            <button type="button" className="adm-tab" aria-current={activeTab === 'approvals' ? 'page' : undefined} onClick={() => setTab('approvals')}>
              所属の承認
            </button>
          )}
          {canManage && (
            <button type="button" className="adm-tab" aria-current={activeTab === 'events' ? 'page' : undefined} onClick={() => setTab('events')}>
              {isClassroom ? '休みの日程' : '大会日程'}
            </button>
          )}
          {isOperator && (
            <button type="button" className="adm-tab" aria-current={activeTab === 'tasks' ? 'page' : undefined} onClick={() => setTab('tasks')}>
              タスク管理
            </button>
          )}
          {isOperator && (
            <button type="button" className="adm-tab" aria-current={activeTab === 'missions' ? 'page' : undefined} onClick={() => setTab('missions')}>
              クラブミッション
            </button>
          )}
          {isOperator && (
            <button type="button" className="adm-tab" aria-current={activeTab === 'alerts' ? 'page' : undefined} onClick={() => setTab('alerts')}>
              アラート設定
            </button>
          )}
          {isOperator && (
            <button type="button" className="adm-tab" aria-current={activeTab === 'clubs' ? 'page' : undefined} onClick={() => setTab('clubs')}>
              クラブ設定
            </button>
          )}
          {isOperator && (
            <button type="button" className="adm-tab" aria-current={activeTab === 'metrics' ? 'page' : undefined} onClick={() => setTab('metrics')}>
              計測
            </button>
          )}
        </nav>

        <main className="adm-main">
          {clubs.length > 0 && (
            <div className="field adm-club-picker">
              <label htmlFor="club-picker">{isOperator ? 'クラブ・教室' : word}</label>
              <select id="club-picker" value={clubId ?? ''} onChange={(e) => { setClubId(e.target.value); setStudentId(null); setQuizPrefill(null) }}>
                {clubs.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}{isOperator && c.orgType === 'classroom' ? '（教室）' : ''}</option>
                ))}
              </select>
            </div>
          )}

          {activeTab === 'students' &&
            (club ? (
              studentId ? (
                <StudentDetailPage clubId={club.id} studentId={studentId} myId={me.userId} canComment={isAdminHere} isOperator={isOperator} onBack={() => setStudentId(null)} />
              ) : (
                <>
                  {isOperator && <AlertList key={club.id} clubId={club.id} />}
                  <Students clubId={club.id} canSeen={isAdminHere} onOpen={(st) => setStudentId(st.userId)} />
                </>
              )
            ) : (
              <p className="lead">{isOperator ? 'クラブがまだありません。「クラブ設定」から追加してください。' : '担当しているクラブがありません。運営に連絡してください。'}</p>
            ))}

          {activeTab === 'assignments' && club && (
            <Assignments key={club.id} club={club} isOperator={isOperator} onOpenProgress={() => setTab('progress')}
              prefill={quizPrefill} onOpenQuestions={() => setTab('questions')} onCreated={() => setQuizPrefill(null)}
              onOpenMaterials={() => setTab('materials')} />
          )}

          {activeTab === 'progress' && club && <AssignmentProgress key={club.id} club={club} />}

          {activeTab === 'questions' && club && (
            <Questions key={club.id} club={club} onMakeQuiz={(pf) => { setQuizPrefill(pf); setTab('assignments') }} />
          )}

          {activeTab === 'materials' && club && <Materials key={club.id} club={club} isOperator={isOperator} />}

          {activeTab === 'approvals' &&
            (club ? (
              <Approvals clubId={club.id} />
            ) : (
              <p className="lead">{isOperator ? 'クラブがまだありません。「クラブ設定」から追加してください。' : '担当しているクラブがありません。運営に連絡してください。'}</p>
            ))}

          {activeTab === 'events' &&
            (club ? <ClubEvents key={club.id} club={club} /> : <p className="lead">{isOperator ? 'クラブがまだありません。「クラブ設定」から追加してください。' : '担当しているクラブがありません。運営に連絡してください。'}</p>)}

          {activeTab === 'missions' &&
            (club ? <MissionAdmin key={club.id} club={club} clubs={clubs} /> : <p className="lead">クラブがまだありません。「クラブ設定」から追加してください。</p>)}

          {activeTab === 'alerts' &&
            (club ? <AlertSettings key={club.id} club={club} /> : <p className="lead">クラブがまだありません。「クラブ設定」から追加してください。</p>)}

          {activeTab === 'tasks' && (club ? <Tasks club={club} clubs={clubs} userId={me.userId} /> : <p className="lead">クラブがまだありません。「クラブ設定」から追加してください。</p>)}

          {activeTab === 'metrics' &&
            (club ? <Metrics key={club.id} club={club} clubs={clubs} /> : <p className="lead">クラブがまだありません。「クラブ設定」から追加してください。</p>)}

          {activeTab === 'clubs' && (
            <ClubSettings
              club={club}
              isOperator={isOperator}
              onClubSaved={(saved) => setState((s) => (s.kind === 'ready' ? { ...s, clubs: s.clubs.map((c) => (c.id === saved.id ? saved : c)) } : s))}
              onClubCreated={(created) => {
                setState((s) => (s.kind === 'ready' ? { ...s, clubs: [...s.clubs, created] } : s))
                setClubId(created.id)
              }}
            />
          )}
        </main>
      </div>
    </div>
  )
}
