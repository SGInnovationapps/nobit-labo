import { supabase } from '../lib/supabase'
import { latestScopeFor } from '../lib/consentScope'
import type { ScopeRow } from '../lib/consentScope'
import type { ClientErrorItem } from './clientErrorsModel'
import type { ClubAdmin, MemberRole } from './clubAdminsModel'
import { generateInviteCode } from './applicants'
import type { Applicant } from './applicants'
import { addDays, jstDate } from '../home/homeModel'
import type { AlertItem, LineQuota, PushSendResult } from './alertListModel'
import type { AdminMission, ParsedDraft } from './missionAdminModel'
import type { AlertKind, AlertRule, SendMethod } from './alertsModel'
import type { ClubEvent, EventKind } from './eventsModel'
import type { Cohort, Hypothesis, Intervention, OpenWeek } from './metricsModel'
import type { FriendStatus, GapRule, StudentRow } from './studentModel'
import { DEFAULT_GAP_RULE } from './studentModel'
import { ASSIGNED_TASK_COINS, drillFields } from './taskModel'
import { assignmentParams, parseBoard, parseQuizResult, parseRanges } from './assignmentModel'
import type { AssignmentBoard, AssignmentDraft, QuizRange, QuizResult } from './assignmentModel'
import { parseCategories, parseQuestions, questionParams } from './questionModel'
import type { QuestionDraft, QuizCategory, QuizQuestion } from './questionModel'
import { parseMaterials } from './materialModel'
import type { Material, MaterialDraft } from './materialModel'
import type { AdminTask, Draft, Recurrence } from './taskModel'

export type StaffRole = 'club_admin' | 'teacher'

export type Me = {
  userId: string
  role: 'operator' | 'club_admin' | 'student'
  displayName: string | null
  /** 組織ごとの役割（管理者・講師。1つの組織で兼ねられる）。運営は空 */
  staffRoles?: Record<string, StaffRole[]>
}

/** 組織の種類（仕様書 v1.9 11-1）。club = 体操クラブ、classroom = 学習教室 */
export type OrgType = 'club' | 'classroom'

export type Club = {
  id: string
  name: string
  inviteCode: string
  allowFreeTasks: boolean
  orgType?: OrgType
}

type ClubRow = { id: string; name: string; invite_code: string; allow_free_tasks: boolean; org_type?: string | null }
// org_type は v1.9 のマイグレーションで足した列。'*' で読み、まだない DB でも画面を出す
const CLUB_COLUMNS = '*'
const toClub = (r: ClubRow): Club => ({
  id: r.id, name: r.name, inviteCode: r.invite_code, allowFreeTasks: r.allow_free_tasks, orgType: r.org_type === 'classroom' ? 'classroom' : 'club',
})

/** 画面の呼び名：体操クラブは「クラブ」、学習教室は「教室」 */
export function orgWord(club: Pick<Club, 'orgType'> | null | undefined): string {
  return club?.orgType === 'classroom' ? '教室' : 'クラブ'
}

export async function loadMe(): Promise<Me> {
  const { data: auth, error: authError } = await supabase.auth.getUser()
  if (authError || !auth.user) throw new Error('ログイン情報を確認できませんでした')
  const [userRes, memberRes] = await Promise.all([
    supabase.from('users').select('role, display_name').eq('id', auth.user.id).maybeSingle(),
    supabase.from('club_members').select('club_id, member_role').eq('user_id', auth.user.id).eq('status', 'approved').in('member_role', ['club_admin', 'teacher']),
  ])
  if (userRes.error) throw userRes.error
  if (memberRes.error) throw memberRes.error
  const staffRoles: Record<string, StaffRole[]> = {}
  for (const m of memberRes.data ?? []) (staffRoles[m.club_id as string] ??= []).push(m.member_role as StaffRole)
  // users に行がないメールアドレスは、管理画面の権限がない
  return { userId: auth.user.id, role: (userRes.data?.role as Me['role']) ?? 'student', displayName: userRes.data?.display_name ?? null, staffRoles }
}

/** RLS により、運営は全クラブ、クラブ管理者は自分のクラブだけが返る */
export async function loadClubs(): Promise<Club[]> {
  const { data, error } = await supabase.from('clubs').select(CLUB_COLUMNS).order('created_at', { ascending: true })
  if (error) throw error
  return (data as ClubRow[]).map(toClub)
}

type ApplicantRow = {
  id: string
  user_id: string
  status: 'pending' | 'approved'
  created_at: string
  reviewed_at: string | null
  users: { display_name: string | null; grade: number | null } | { display_name: string | null; grade: number | null }[] | null
}

export async function loadApplicants(clubId: string): Promise<{ applicants: Applicant[]; latestVersion: number | null }> {
  const [memberRes, consentRes, scopeRes, clubRes] = await Promise.all([
    supabase
      .from('club_members')
      .select('id, user_id, status, created_at, reviewed_at, users!club_members_user_id_fkey(display_name, grade)')
      .eq('club_id', clubId)
      .eq('member_role', 'student')
      .in('status', ['pending', 'approved'])
      .order('created_at', { ascending: false }),
    supabase.from('parental_consents').select('student_id, scope_version').eq('club_id', clubId),
    supabase.from('consent_scope_versions').select('*'),
    supabase.from('clubs').select('*').eq('id', clubId).maybeSingle(),
  ])
  if (memberRes.error) throw memberRes.error
  if (clubRes.error) throw clubRes.error
  if (consentRes.error) throw consentRes.error
  if (scopeRes.error) throw scopeRes.error

  const consents = new Map<string, number[]>()
  for (const c of consentRes.data) {
    const list = consents.get(c.student_id as string) ?? []
    list.push(c.scope_version as number)
    consents.set(c.student_id as string, list)
  }

  const applicants = (memberRes.data as unknown as ApplicantRow[]).map((r): Applicant => {
    const u = Array.isArray(r.users) ? r.users[0] : r.users
    return {
      membershipId: r.id,
      userId: r.user_id,
      displayName: u?.display_name ?? null,
      grade: u?.grade ?? null,
      status: r.status,
      createdAt: r.created_at,
      reviewedAt: r.reviewed_at,
      consentedVersions: consents.get(r.user_id) ?? [],
    }
  })
  return { applicants, latestVersion: latestScopeFor(scopeRes.data as ScopeRow[], (clubRes.data as { org_type?: string } | null)?.org_type)?.version ?? null }
}

export async function reviewMembership(membershipId: string, approve: boolean): Promise<void> {
  const { error } = await supabase.rpc('review_membership', { p_membership_id: membershipId, p_approve: approve })
  if (error) throw error
}

export type BulkResult = { done: number; failed: { id: string; reason: string }[] }

export async function reviewMemberships(ids: string[], approve: boolean): Promise<BulkResult> {
  const { data, error } = await supabase.rpc('review_memberships', { p_ids: ids, p_approve: approve })
  if (error) throw error
  return data as BulkResult
}

export function bulkResultMessage(r: BulkResult): string {
  return `${r.done}人を承認しました。${r.failed.length}人は承認できませんでした（同意や入力がまだ、または処理済み）。`
}

const REVIEW_MESSAGES: Record<string, string> = {
  consent_required: '保護者の同意がまだなので、承認できません。',
  profile_incomplete: '表示名と学年が未入力なので、承認できません。',
  not_pending: 'すでに処理されています。画面を更新します。',
  membership_not_found: 'この申し込みは見つかりませんでした。画面を更新します。',
  forbidden: 'このクラブの申し込みを処理する権限がありません。',
}

export function reviewErrorMessage(e: unknown): string {
  const text = e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : ''
  for (const [key, message] of Object.entries(REVIEW_MESSAGES)) if (text.includes(key)) return message
  return '処理できませんでした。通信を確認して、もう一度お試しください。'
}

// ---- クラブ設定（運営のみ。RLS で運営以外の書き込みは拒否される） ----

export async function createClub(name: string, orgType: OrgType = 'club'): Promise<Club> {
  const { data, error } = await supabase.from('clubs').insert(orgType === 'club' ? { name } : { name, org_type: orgType }).select(CLUB_COLUMNS).single()
  if (error) throw error
  return toClub(data as ClubRow)
}

export async function updateClub(id: string, patch: { name?: string; allowFreeTasks?: boolean }): Promise<Club> {
  const row: Record<string, unknown> = {}
  if (patch.name !== undefined) row.name = patch.name
  if (patch.allowFreeTasks !== undefined) row.allow_free_tasks = patch.allowFreeTasks
  const { data, error } = await supabase.from('clubs').update(row).eq('id', id).select(CLUB_COLUMNS).single()
  if (error) throw error
  return toClub(data as ClubRow)
}

/** 招待コードを作り直す。まれに重複したときは作り直して試す */
export async function regenerateInviteCode(id: string): Promise<Club> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data, error } = await supabase
      .from('clubs')
      .update({ invite_code: generateInviteCode() })
      .eq('id', id)
      .select(CLUB_COLUMNS)
      .single()
    if (!error) return toClub(data as ClubRow)
    if (error.code !== '23505') throw error
  }
  throw new Error('invite_code_conflict')
}

// ---- タスク管理（運営のみ。書き込みは RLS で運営だけに許可されている） ----

type TaskRow = {
  id: string
  club_id: string
  title: string
  subject: string
  starts_on: string
  due_on: string | null
  recurrence: Recurrence
  estimated_minutes: number | null
  archived_at: string | null
  target_grades: number[] | null
  reward_coins: number
  drill_subject: string | null
  drill_category: string | null
  drill_total: number | null
}

export type TaskBoard = {
  tasks: AdminTask[]
  /** タスク ID ごとの、今日の完了人数 */
  doneToday: Record<string, number>
  /** 承認済みの生徒数 */
  students: number
  /** 承認済みの生徒の学年（未入力は null）。学年の対象ごとの完了率の分母に使う */
  studentGrades: Array<number | null>
}

export async function loadTaskBoard(clubId: string, today: string): Promise<TaskBoard> {
  const [taskRes, doneRes, studentRes] = await Promise.all([
    supabase
      .from('tasks')
      .select('id, club_id, title, subject, starts_on, due_on, recurrence, estimated_minutes, archived_at, target_grades, reward_coins, drill_subject, drill_category, drill_total')
      .eq('club_id', clubId)
      .eq('kind', 'assigned')
      .order('created_at', { ascending: false }),
    supabase.from('user_tasks').select('task_id').eq('club_id', clubId).eq('is_free', false).eq('task_date', today).not('completed_at', 'is', null),
    // club_members から users へは user_id と reviewed_by の2本があるので、どちらを辿るかを名前で指定する
    supabase.from('club_members').select('user_id, users!club_members_user_id_fkey(grade)').eq('club_id', clubId).eq('member_role', 'student').eq('status', 'approved'),
  ])
  if (taskRes.error) throw taskRes.error
  if (doneRes.error) throw doneRes.error
  if (studentRes.error) throw studentRes.error

  const doneToday: Record<string, number> = {}
  for (const r of doneRes.data) doneToday[r.task_id as string] = (doneToday[r.task_id as string] ?? 0) + 1
  const tasks = (taskRes.data as TaskRow[]).map((r): AdminTask => ({
    id: r.id,
    clubId: r.club_id,
    title: r.title,
    subject: r.subject,
    startsOn: r.starts_on,
    dueOn: r.due_on,
    recurrence: r.recurrence,
    estimatedMinutes: r.estimated_minutes,
    archivedAt: r.archived_at,
    targetGrades: r.target_grades,
    rewardCoins: r.reward_coins,
    drill: r.drill_subject
      ? { subject: r.drill_subject, category: r.drill_category, total: r.drill_total ?? 10 }
      : null,
  }))
  const studentGrades = (studentRes.data as unknown as Array<{ users: { grade: number | null } | { grade: number | null }[] | null }>).map((m) => {
    const u = Array.isArray(m.users) ? m.users[0] : m.users
    return u?.grade ?? null
  })
  return { tasks, doneToday, students: studentGrades.length, studentGrades }
}

/** 配信するタスクを作る。報酬コインは Phase 2 から（それまでは 0 のまま） */
export async function createTasks(clubIds: string[], draft: Draft, userId: string): Promise<void> {
  const rows = clubIds.map((club_id) => ({
    club_id,
    kind: 'assigned',
    title: draft.title.trim(),
    subject: draft.subject,
    starts_on: draft.startsOn,
    due_on: draft.dueOn || null,
    recurrence: draft.recurrence,
    estimated_minutes: draft.minutes.trim() === '' ? null : Number(draft.minutes),
    target_grades: draft.grades.length === 0 || draft.grades.length === 6 ? null : draft.grades,
    reward_coins: draft.coins.trim() === '' ? ASSIGNED_TASK_COINS : Number(draft.coins),
    created_by: userId,
    ...(drillFields(draft) ?? { drill_subject: null, drill_category: null, drill_total: null }),
  }))
  const { error } = await supabase.from('tasks').insert(rows)
  if (error) throw error
}

export type AdminAction = {
  id: number
  actorName: string | null
  action: string
  detail: Record<string, unknown>
  note: string
  createdAt: string
}

/** 運営が生徒のコインを増減する。理由は必ず残る */
export async function adjustStudentCoins(studentId: string, amount: number, note: string): Promise<number> {
  const { data, error } = await supabase.rpc('adjust_student_coins', {
    p_student_id: studentId, p_amount: amount, p_note: note.trim(),
  })
  if (error) throw error
  return Number((data as Record<string, unknown>)?.balance ?? 0)
}

/** 1人分の操作履歴（運営だけ） */
export async function loadStudentAdminActions(studentId: string): Promise<AdminAction[]> {
  const { data, error } = await supabase.rpc('student_admin_actions', { p_student_id: studentId, p_limit: 20 })
  if (error) throw error
  return ((data as Array<Record<string, unknown>> | null) ?? []).map((r) => ({
    id: Number(r.id),
    actorName: (r.actor_name as string | null) ?? null,
    action: String(r.action),
    detail: (r.detail as Record<string, unknown>) ?? {},
    note: String(r.note ?? ''),
    createdAt: String(r.created_at),
  }))
}

export type StudentDrill = {
  answered: number
  correct: number
  percent: number
  lastAt: string | null
  /** 解き終えたドリルの回数 */
  sessions: number
  /** 途中でやめた回数 */
  abandoned: number
  subjects: Array<{ subject: string; answered: number; correct: number; percent: number }>
}

export type StudentDrillDetail = {
  subject: string
  units: Array<{ category: string; tried: number; correct: number; percent: number }>
  wrong: Array<{ id: string; category: string; grade: number; body: string; answer: string; answeredAt: string }>
}

/** 生徒ごとのドリルの成績（運営だけ） */
export async function loadStudentDrill(studentId: string): Promise<StudentDrill> {
  const { data, error } = await supabase.rpc('student_drill_overview', { p_student_id: studentId })
  if (error) throw error
  const d = (data ?? {}) as Record<string, unknown>
  const subs = Array.isArray(d.subjects) ? d.subjects : []
  return {
    answered: Number(d.answered ?? 0),
    correct: Number(d.correct ?? 0),
    percent: Number(d.percent ?? 0),
    lastAt: (d.last_at as string | null) ?? null,
    sessions: Number(d.sessions ?? 0),
    abandoned: Number(d.abandoned ?? 0),
    subjects: subs.map((x) => {
      const r = x as Record<string, unknown>
      return {
        subject: String(r.subject),
        answered: Number(r.answered ?? 0),
        correct: Number(r.correct ?? 0),
        percent: Number(r.percent ?? 0),
      }
    }),
  }
}

/** 1教科の、単元ごとの正解率とまちがえた問題（運営だけ） */
export async function loadStudentDrillDetail(studentId: string, subject: string): Promise<StudentDrillDetail> {
  const { data, error } = await supabase.rpc('student_drill_detail', { p_student_id: studentId, p_subject: subject, p_limit: 20 })
  if (error) throw error
  const d = (data ?? {}) as Record<string, unknown>
  const units = Array.isArray(d.units) ? d.units : []
  const wrong = Array.isArray(d.wrong) ? d.wrong : []
  return {
    subject: String(d.subject ?? subject),
    units: units.map((x) => {
      const r = x as Record<string, unknown>
      return {
        category: String(r.category),
        tried: Number(r.tried ?? 0),
        correct: Number(r.correct ?? 0),
        percent: Number(r.percent ?? 0),
      }
    }),
    wrong: wrong.map((x) => {
      const r = x as Record<string, unknown>
      return {
        id: String(r.id),
        category: String(r.category),
        grade: Number(r.grade ?? 1),
        body: String(r.body),
        answer: String(r.answer),
        answeredAt: String(r.answered_at),
      }
    }),
  }
}

/** ドリルのタスクで選べる単元（運営だけ） */
export async function loadDrillCategories(subject: string): Promise<Array<{ category: string; questions: number }>> {
  const { data, error } = await supabase.rpc('drill_categories', { p_subject: subject, p_grade_max: 3 })
  if (error) throw error
  const rows = (data as Array<Record<string, unknown>> | null) ?? []
  return rows.map((r) => ({ category: String(r.category), questions: Number(r.questions) }))
}

/** 取り下げる。今日以降の、まだ完了していない割り当ても取り除く（完了済みの記録は残す） */
export async function archiveTask(id: string, today: string): Promise<void> {
  const { error } = await supabase.from('tasks').update({ archived_at: new Date().toISOString() }).eq('id', id)
  if (error) throw error
  const { error: delError } = await supabase.from('user_tasks').delete().eq('task_id', id).gte('task_date', today).is('completed_at', null)
  if (delError) throw delError
}

// ---- 生徒一覧（09）・生徒の詳細（10）。読み取りは RLS で、運営は全クラブ、クラブ管理者は自クラブだけ ----

export type StudentBoard = {
  students: StudentRow[]
  /** クラブ全体の、直近14日の日別の完了数 */
  clubActivity: { date: string; count: number }[]
  /** 直近14日のうち、大会・遠征・合宿の日（記録の帯で休息日として出す） */
  restDates: string[]
  /** 画面13「記録が空いた」の設定（なければ既定） */
  gapRule: GapRule
  /** 空いた日数の計算に使う、直近90日から1週間先までの大会・遠征・合宿の日 */
  eventDates: string[]
  /** 今日、「見たよ」を送った生徒 */
  seenToday: string[]
  /** 生徒ごとの、休息チケットで休息日にした日（直近90日から1週間先まで） */
  studentRest: Record<string, string[]>
}

type MemberRow = {
  user_id: string
  users: { display_name: string | null; grade: number | null } | { display_name: string | null; grade: number | null }[] | null
}

export async function loadStudentBoard(clubId: string, today: string): Promise<StudentBoard> {
  const since = addDays(today, -13)
  const [memberRes, streakRes, activityRes, tasksRes, eventRes, ruleRes, seenRes, usesRes] = await Promise.all([
    supabase
      .from('club_members')
      .select('user_id, users!club_members_user_id_fkey(display_name, grade)')
      .eq('club_id', clubId)
      .eq('member_role', 'student')
      .eq('status', 'approved'),
    supabase.from('streak_status').select('student_id, current_days, longest_days, last_achieved_date').eq('club_id', clubId),
    supabase.from('daily_activity').select('student_id, activity_date, completed_count').eq('club_id', clubId).gte('activity_date', since).lte('activity_date', today),
    // 配信されたタスクだけ。自由登録の中身（と有無）は、クラブ管理者には見せない
    supabase.from('user_tasks').select('student_id, completed_at').eq('club_id', clubId).eq('is_free', false).eq('task_date', today),
    supabase.from('club_events').select('event_date').eq('club_id', clubId).gte('event_date', addDays(today, -90)).lte('event_date', addDays(today, 7)),
    supabase.from('alert_rules').select('enabled, threshold_days').eq('club_id', clubId).eq('kind', 'gap').maybeSingle(),
    supabase.from('support_comments').select('student_id').eq('club_id', clubId).eq('kind', 'seen').eq('seen_on', today),
    supabase.from('rest_ticket_uses').select('student_id, rest_date').eq('club_id', clubId).gte('rest_date', addDays(today, -90)).lte('rest_date', addDays(today, 7)),
  ])
  if (eventRes.error) throw eventRes.error
  if (seenRes.error) throw seenRes.error
  if (usesRes.error) throw usesRes.error
  if (memberRes.error) throw memberRes.error
  if (streakRes.error) throw streakRes.error
  if (activityRes.error) throw activityRes.error
  if (tasksRes.error) throw tasksRes.error

  // 承認待ちの生徒は、運営が見ても合計に数えない（承認までクラブの数字に入れない）
  const approvedIds = new Set((memberRes.data as unknown as MemberRow[]).map((m) => m.user_id))
  const streaks = new Map(streakRes.data.map((r) => [r.student_id as string, r]))
  const activity = new Map<string, { date: string; count: number }[]>()
  const club = new Map<string, number>()
  for (const r of activityRes.data) {
    const sid = r.student_id as string
    if (!approvedIds.has(sid)) continue
    const date = r.activity_date as string
    const count = r.completed_count as number
    activity.set(sid, [...(activity.get(sid) ?? []), { date, count }])
    club.set(date, (club.get(date) ?? 0) + count)
  }
  const assigned = new Map<string, { total: number; done: number }>()
  for (const r of tasksRes.data) {
    const sid = r.student_id as string
    const cur = assigned.get(sid) ?? { total: 0, done: 0 }
    cur.total++
    if (r.completed_at) cur.done++
    assigned.set(sid, cur)
  }

  const students = (memberRes.data as unknown as MemberRow[]).map((m): StudentRow => {
    const u = Array.isArray(m.users) ? m.users[0] : m.users
    const s = streaks.get(m.user_id)
    const a = activity.get(m.user_id) ?? []
    const t = assigned.get(m.user_id) ?? { total: 0, done: 0 }
    return {
      userId: m.user_id,
      displayName: u?.display_name ?? null,
      grade: u?.grade ?? null,
      assignedTotal: t.total,
      assignedDone: t.done,
      activityToday: a.find((x) => x.date === today)?.count ?? 0,
      currentDays: (s?.current_days as number | undefined) ?? 0,
      longestDays: (s?.longest_days as number | undefined) ?? 0,
      lastAchievedDate: (s?.last_achieved_date as string | null | undefined) ?? null,
      activity: a,
    }
  })
  return {
    students,
    clubActivity: [...club.entries()].map(([date, count]) => ({ date, count })),
    restDates: eventRes.data.map((e) => e.event_date as string).filter((d) => d >= since && d <= today),
    eventDates: eventRes.data.map((e) => e.event_date as string),
    seenToday: (seenRes.data ?? []).map((r) => r.student_id as string),
    studentRest: (usesRes.data ?? []).reduce<Record<string, string[]>>((m, r) => {
      const id = r.student_id as string
      m[id] = [...(m[id] ?? []), r.rest_date as string]
      return m
    }, {}),
    gapRule: ruleRes.data ? { enabled: ruleRes.data.enabled as boolean, thresholdDays: ruleRes.data.threshold_days as number } : DEFAULT_GAP_RULE,
  }
}

export type SupportComment = { id: string; body: string; createdAt: string; mine: boolean; kind: 'comment' | 'seen' }
export type HistoryItem = { id: string; title: string; /** 運営だけ。クラブ管理者には教科を渡さない */ subject: string | null; completedAt: string }
export type EarnedBadge = { code: string; name: string; rarity: 'normal' | 'rare' | 'super_rare'; earnedOn: string }
export type CoinRow = { id: string; amount: number; reason: string; grantedOn: string; createdAt: string }
export type StudentDetail = {
  student: StudentRow
  /** 直近12週（84日）の、学習した日 */
  studyDates: string[]
  history: HistoryItem[]
  /** 直近30日の、完了したタスクの教科（運営だけ。クラブ管理者には空） */
  subjects: string[]
  /** コインの残高と直近の台帳（運営だけ。クラブ管理者には null と空） */
  coinBalance: number | null
  coins: CoinRow[]
  /** 獲得したバッジ（運営だけ。クラブ管理者には空） */
  badges: EarnedBadge[]
  comments: SupportComment[]
  restDates: string[]
  /** 今日、「見たよ」を送ったか */
  seenToday: boolean
  /** 公式LINE の状態（運営だけ。クラブ管理者には null） */
  line: { friendStatus: FriendStatus; contactAllowed: boolean } | null
}

type HistoryRow = {
  id: string
  completed_at: string
  tasks: { title: string; subject?: string } | { title: string; subject?: string }[] | null
}

export async function loadStudentDetail(clubId: string, studentId: string, today: string, myId: string, isOperator = false): Promise<StudentDetail | null> {
  const board = await loadStudentBoard(clubId, today)
  const student = board.students.find((s) => s.userId === studentId)
  if (!student) return null

  const [activityRes, historyRes, commentRes, coinRes, balanceRes, badgeRes] = await Promise.all([
    supabase.from('daily_activity').select('activity_date').eq('student_id', studentId).gt('completed_count', 0).gte('activity_date', addDays(today, -83)).lte('activity_date', today),
    // 完了したタスク。自由登録は含めない（クラブ管理者に中身を見せない）
    supabase
      .from('user_tasks')
      .select(isOperator ? 'id, completed_at, tasks(title, subject)' : 'id, completed_at, tasks(title)')
      .eq('student_id', studentId)
      .eq('is_free', false)
      .not('completed_at', 'is', null)
      .order('completed_at', { ascending: false })
      .limit(60),
    supabase.from('support_comments').select('id, body, created_at, author_id, kind').eq('student_id', studentId).order('created_at', { ascending: false }).limit(50),
    // コインは運営だけ（クラブ管理者には読ませない。DB の RLS でも読めない）
    isOperator
      ? supabase.from('coin_transactions').select('id, amount, reason, granted_on, created_at').eq('student_id', studentId).order('created_at', { ascending: false }).limit(30)
      : Promise.resolve({ data: [] as Array<Record<string, unknown>>, error: null }),
    isOperator
      ? supabase.from('coin_balances').select('balance').eq('student_id', studentId).maybeSingle()
      : Promise.resolve({ data: null as { balance: number } | null, error: null }),
    isOperator
      ? supabase.from('user_badges').select('badge_code, earned_on, badge_defs(name, rarity)').eq('student_id', studentId).order('earned_on', { ascending: false })
      : Promise.resolve({ data: [] as Array<Record<string, unknown>>, error: null }),
  ])
  const lineRes = isOperator ? await supabase.from('line_accounts').select('friend_status, contact_allowed').eq('user_id', studentId).maybeSingle() : null
  if (lineRes?.error) throw lineRes.error
  if (badgeRes.error) throw badgeRes.error
  if (coinRes.error) throw coinRes.error
  if (balanceRes.error) throw balanceRes.error
  if (activityRes.error) throw activityRes.error
  if (historyRes.error) throw historyRes.error
  if (commentRes.error) throw commentRes.error

  const history = (historyRes.data as unknown as HistoryRow[]).flatMap((r): HistoryItem[] => {
    const t = Array.isArray(r.tasks) ? r.tasks[0] : r.tasks
    return t ? [{ id: r.id, title: t.title, subject: isOperator ? (t.subject ?? null) : null, completedAt: r.completed_at }] : []
  })
  const from = addDays(today, -29)
  return {
    student,
    studyDates: activityRes.data.map((r) => r.activity_date as string),
    history,
    subjects: isOperator ? history.filter((h) => jstDate(h.completedAt) >= from).flatMap((h) => (h.subject ? [h.subject] : [])) : [],
    coinBalance: isOperator ? ((balanceRes.data as { balance: number } | null)?.balance ?? 0) : null,
    badges: ((badgeRes.data ?? []) as Array<Record<string, unknown>>).flatMap((b): EarnedBadge[] => {
      const d = Array.isArray(b.badge_defs) ? b.badge_defs[0] : b.badge_defs
      return d ? [{ code: b.badge_code as string, name: (d as { name: string }).name, rarity: (d as { rarity: EarnedBadge['rarity'] }).rarity, earnedOn: b.earned_on as string }] : []
    }),
    coins: ((coinRes.data ?? []) as Array<Record<string, unknown>>).map((c) => ({ id: c.id as string, amount: c.amount as number, reason: c.reason as string, grantedOn: c.granted_on as string, createdAt: c.created_at as string })),
    restDates: [...board.restDates, ...(board.studentRest[studentId] ?? []).filter((d) => d <= today)],
    seenToday: board.seenToday.includes(studentId),
    line: lineRes?.data ? { friendStatus: lineRes.data.friend_status as FriendStatus, contactAllowed: lineRes.data.contact_allowed as boolean } : null,
    comments: commentRes.data.map((c) => ({ id: c.id as string, body: c.body as string, createdAt: c.created_at as string, mine: c.author_id === myId, kind: ((c.kind as string | null) ?? 'comment') as 'comment' | 'seen' })),
  }
}

export async function addSupportComment(clubId: string, studentId: string, authorId: string, body: string): Promise<void> {
  const { error } = await supabase.from('support_comments').insert({ club_id: clubId, student_id: studentId, author_id: authorId, body: body.trim() })
  if (error) throw error
}

/** 「見たよ」を送る。その日すでに送っていたら false */
export async function sendSeen(studentId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('send_seen', { p_student_id: studentId })
  if (error) throw error
  return data as boolean
}

export async function deleteSupportComment(id: string): Promise<void> {
  const { error } = await supabase.from('support_comments').delete().eq('id', id)
  if (error) throw error
}

// ---- 大会・遠征・合宿日（クラブ管理者は自クラブ、運営は全クラブ） ----

type EventRow = { id: string; event_date: string; kind: EventKind; note: string | null }

export async function loadClubEvents(clubId: string, from: string): Promise<ClubEvent[]> {
  const { data, error } = await supabase
    .from('club_events')
    .select('id, event_date, kind, note')
    .eq('club_id', clubId)
    .gte('event_date', from)
    .order('event_date', { ascending: true })
  if (error) throw error
  return (data as EventRow[]).map((r) => ({ id: r.id, date: r.event_date, kind: r.kind, note: r.note }))
}

export async function addClubEvent(clubId: string, date: string, kind: EventKind, note: string): Promise<void> {
  const { error } = await supabase.rpc('add_club_event', { p_club_id: clubId, p_date: date, p_kind: kind, p_note: note.trim() === '' ? null : note.trim() })
  if (error) throw error
}

export type RangeResult = { added: number; skipped: number }

export async function addClubEventsRange(clubId: string, from: string, to: string, kind: EventKind, note: string): Promise<RangeResult> {
  const { data, error } = await supabase.rpc('add_club_events_range', {
    p_club_id: clubId, p_from: from, p_to: to, p_kind: kind, p_note: note.trim() === '' ? null : note.trim(),
  })
  if (error) throw error
  return data as RangeResult
}

export async function removeClubEvent(id: string): Promise<void> {
  const { error } = await supabase.rpc('remove_club_event', { p_id: id })
  if (error) throw error
}

// ---- アラートの設定（運営のみ。RLS で運営以外は読めない） ----

type RuleRow = { kind: AlertKind; enabled: boolean; threshold_days: number | null; send_method: SendMethod; template: string }

export async function loadAlertRules(clubId: string): Promise<AlertRule[]> {
  const { data, error } = await supabase
    .from('alert_rules')
    .select('kind, enabled, threshold_days, send_method, template')
    .eq('club_id', clubId)
  if (error) throw error
  return (data as RuleRow[]).map((r) => ({ kind: r.kind, enabled: r.enabled, thresholdDays: r.threshold_days, sendMethod: r.send_method, template: r.template }))
}

export async function saveAlertRule(clubId: string, r: AlertRule): Promise<void> {
  const { error } = await supabase.rpc('save_alert_rule', {
    p_club_id: clubId,
    p_kind: r.kind,
    p_enabled: r.enabled,
    p_threshold_days: r.kind === 'gap' ? r.thresholdDays : null,
    p_send_method: r.sendMethod,
    p_template: r.template.trim(),
  })
  if (error) throw error
}

// ---- 対応アラート（運営のみ） ----

type AlertRow = {
  id: string; student_id: string; display_name: string | null; grade: number | null; kind: AlertKind; detail: Record<string, unknown> | null
  occurred_on: string; status: AlertItem['status']; contacted_at: string | null; resolved_at: string | null
  resumed_after_contact: boolean | null; template: string | null; completed_after_contact: number | null
  line_display_name?: string | null
  friend_status?: 'unknown' | 'friend' | 'blocked' | null
  send_method?: AlertItem['sendMethod']
  contact_allowed?: boolean | null
}

/** 定時生成の最後の実行（運営のみ）。読めなくても画面は止めない */
export async function loadAlertLastRun(): Promise<{ ranAt: string; ok: boolean } | null> {
  const { data, error } = await supabase.rpc('alert_last_run')
  if (error) return null
  const row = ((data ?? []) as { ran_at: string; ok: boolean }[])[0]
  return row ? { ranAt: row.ran_at, ok: row.ok } : null
}

/** 画面のエラーの記録（運営のみ、直近7日・新しい順・最大100件）。読めなくても画面は止めない */
export async function loadClientErrors(days = 7): Promise<ClientErrorItem[]> {
  const { data, error } = await supabase.rpc('recent_client_errors', { p_days: days })
  if (error) return []
  type Row = {
    id: number; occurred_at: string; last_at: string; repeats: number; app: ClientErrorItem['app']; kind: ClientErrorItem['kind']
    message: string; stack: string | null; path: string | null; device: string | null; app_version: string | null
    display_name: string | null; club_name: string | null
  }
  return ((data ?? []) as Row[]).map((r) => ({
    id: r.id, occurredAt: r.occurred_at, lastAt: r.last_at, repeats: r.repeats, app: r.app, kind: r.kind,
    message: r.message, stack: r.stack, path: r.path, device: r.device, appVersion: r.app_version,
    displayName: r.display_name, clubName: r.club_name,
  }))
}

/** 生成と解消を行ってから、対応待ち・連絡済み・直近7日に解消したものを読む */
export async function loadAlerts(clubId: string, now = Date.now()): Promise<AlertItem[]> {
  const { error: refreshError } = await supabase.rpc('refresh_alerts')
  if (refreshError) throw refreshError
  const since = new Date(now - 7 * 86_400_000).toISOString()
  const { data, error } = await supabase
    .from('alert_list')
    .select('id, student_id, display_name, grade, kind, detail, occurred_on, status, contacted_at, resolved_at, resumed_after_contact, template, completed_after_contact, line_display_name, friend_status, send_method, contact_allowed')
    .eq('club_id', clubId)
    .or(`status.in.(open,contacted),and(status.eq.resolved,resolved_at.gte.${since})`)
  if (error) throw error
  return (data as AlertRow[]).map((r) => ({
    id: r.id, studentId: r.student_id, displayName: r.display_name, grade: r.grade, kind: r.kind, detail: r.detail ?? {},
    occurredOn: r.occurred_on, status: r.status, contactedAt: r.contacted_at, resolvedAt: r.resolved_at,
    resumedAfterContact: r.resumed_after_contact, template: r.template, completedAfterContact: r.completed_after_contact,
    lineName: r.line_display_name ?? null,
    friendStatus: r.friend_status ?? null,
    sendMethod: r.send_method ?? null,
    contactAllowed: r.contact_allowed ?? null,
  }))
}

/** 公式LINE からの送信（運営だけ。Edge Function line-push を通す） */
async function linePushCall<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('line-push', { body })
  if (error) {
    const res = (error as { context?: Response }).context
    const reason = res && typeof res.json === 'function' ? ((await res.json().catch(() => null)) as { error?: string } | null)?.error : null
    throw new Error(reason ?? 'line_push_failed')
  }
  return data as T
}
export const loadLineQuota = () => linePushCall<LineQuota>({ action: 'quota' })
export async function sendLinePush(items: { alertIds: string[]; text: string }[]): Promise<PushSendResult[]> {
  return (await linePushCall<{ results: PushSendResult[] }>({ action: 'send', items })).results
}

export async function markAlertsContacted(ids: string[]): Promise<void> {
  const { error } = await supabase.rpc('mark_alerts_contacted', { p_ids: ids })
  if (error) throw error
}

export async function undoAlertsContacted(ids: string[]): Promise<void> {
  const { error } = await supabase.rpc('undo_alerts_contacted', { p_ids: ids })
  if (error) throw error
}

export async function dismissAlerts(ids: string[]): Promise<void> {
  const { error } = await supabase.rpc('dismiss_alerts', { p_ids: ids })
  if (error) throw error
}

export async function markAlertContacted(id: string): Promise<void> {
  const { error } = await supabase.rpc('mark_alert_contacted', { p_id: id })
  if (error) throw error
}

export async function dismissAlert(id: string): Promise<void> {
  const { error } = await supabase.rpc('dismiss_alert', { p_id: id })
  if (error) throw error
}

/** 連絡済みの履歴（直近90日、新しい順）。画面13で使う */
export async function loadAlertHistory(clubId: string, now = Date.now()): Promise<AlertItem[]> {
  const since = new Date(now - 90 * 86_400_000).toISOString()
  const { data, error } = await supabase
    .from('alert_list')
    .select('id, student_id, display_name, grade, kind, detail, occurred_on, status, contacted_at, resolved_at, resumed_after_contact, template, completed_after_contact')
    .eq('club_id', clubId)
    .not('contacted_at', 'is', null)
    .gte('contacted_at', since)
    .order('contacted_at', { ascending: false })
    .limit(500)
  if (error) throw error
  return (data as AlertRow[]).map((r) => ({
    id: r.id, studentId: r.student_id, displayName: r.display_name, grade: r.grade, kind: r.kind, detail: r.detail ?? {},
    occurredOn: r.occurred_on, status: r.status, contactedAt: r.contacted_at, resolvedAt: r.resolved_at,
    resumedAfterContact: r.resumed_after_contact, template: r.template, completedAfterContact: r.completed_after_contact,
  }))
}

// ---- クラブミッション（運営のみ） ----

type MissionRow = {
  id: string; title: string; description: string | null; metric: AdminMission['metric']; starts_on: string; ends_on: string
  club_goal: number; personal_goal: number; reward_personal_coins: number; reward_club_coins: number
  status: AdminMission['status']; participants: number; club_progress: number; personal_reached: number
  students: { student_id: string; display_name: string | null; progress: number }[]
}

export async function loadAdminMissions(clubId: string): Promise<AdminMission[]> {
  const { data, error } = await supabase.rpc('admin_missions', { p_club_id: clubId })
  if (error) throw error
  return ((data ?? []) as MissionRow[]).map((r) => ({
    id: r.id, title: r.title, description: r.description, metric: r.metric, startsOn: r.starts_on, endsOn: r.ends_on,
    clubGoal: r.club_goal, personalGoal: r.personal_goal, rewardPersonalCoins: r.reward_personal_coins, rewardClubCoins: r.reward_club_coins,
    status: r.status, participants: r.participants, clubProgress: r.club_progress, personalReached: r.personal_reached,
    students: r.students.map((x) => ({ studentId: x.student_id, displayName: x.display_name, progress: x.progress })),
  }))
}

export async function createClubMission(clubId: string, v: ParsedDraft): Promise<void> {
  const { error } = await supabase.rpc('create_club_mission', {
    p_club_id: clubId, p_title: v.title, p_description: v.description, p_metric: v.metric, p_starts_on: v.startsOn, p_ends_on: v.endsOn,
    p_club_goal: v.clubGoal, p_personal_goal: v.personalGoal, p_reward_personal: v.rewardPersonal, p_reward_club: v.rewardClub,
  })
  if (error) throw error
}

export async function cancelClubMission(id: string): Promise<void> {
  const { error } = await supabase.rpc('cancel_club_mission', { p_id: id })
  if (error) throw error
}

/** クラブ管理者の一覧・追加・解除（運営だけ。Edge Function club-admin を通す） */
async function clubAdminCall(body: Record<string, unknown>): Promise<ClubAdmin[]> {
  const { data, error } = await supabase.functions.invoke('club-admin', { body })
  if (error) {
    // 関数が返した理由（{ error: '…' }）を取り出す
    const res = (error as { context?: Response }).context
    const reason = res && typeof res.json === 'function' ? ((await res.json().catch(() => null)) as { error?: string } | null)?.error : null
    throw new Error(reason ?? 'club_admin_failed')
  }
  return (data as { admins: ClubAdmin[] }).admins
}
export const loadClubAdmins = (clubId: string) => clubAdminCall({ action: 'list', clubId })
export const addClubAdmin = (clubId: string, email: string, displayName: string, memberRole: MemberRole = 'club_admin') =>
  clubAdminCall({ action: 'add', clubId, email, displayName, memberRole })
export const removeClubAdmin = (clubId: string, userId: string, memberRole: MemberRole = 'club_admin') =>
  clubAdminCall({ action: 'remove', clubId, userId, memberRole })

// ---- 計測（運営のみ。関数の中で運営か確かめる） ----

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v))

type CohortRow = { cohort_week: string; students: number; week1: number | null; week2: number | null; week4: number | null; week8: number | null }

/** 登録週ごとの継続。clubId が null なら全クラブ */
export async function loadRetentionCohorts(clubId: string | null, weeks = 12): Promise<Cohort[]> {
  const { data, error } = await supabase.rpc('retention_cohorts', { p_club_id: clubId, p_weeks: weeks })
  if (error) throw error
  return ((data ?? []) as CohortRow[]).map((r) => ({
    cohortWeek: r.cohort_week, students: r.students, week1: r.week1, week2: r.week2, week4: r.week4, week8: r.week8,
  }))
}

type OpenRow = { week_start: string; students_opened: number; open_days: number; study_days: number; open_only_days: number; median_minutes_to_record: number | string | null }

export async function loadOpenMetrics(clubId: string | null, weeks = 8): Promise<OpenWeek[]> {
  const { data, error } = await supabase.rpc('weekly_open_metrics', { p_club_id: clubId, p_weeks: weeks })
  if (error) throw error
  return ((data ?? []) as OpenRow[]).map((r) => ({
    weekStart: r.week_start, studentsOpened: r.students_opened, openDays: r.open_days, studyDays: r.study_days,
    openOnlyDays: r.open_only_days, medianMinutesToRecord: num(r.median_minutes_to_record),
  }))
}

type EffectRow = {
  id: string; club_id: string; started_on: string; hypothesis: Hypothesis | null; title: string; note: string | null
  before_students: number; before_days_per_week: number | string | null
  after_students: number | null; after_days_per_week: number | string | null; after_days: number
}

export async function loadInterventions(clubId: string | null): Promise<Intervention[]> {
  const { data, error } = await supabase.rpc('intervention_effects', { p_club_id: clubId })
  if (error) throw error
  return ((data ?? []) as EffectRow[]).map((r) => ({
    id: r.id, clubId: r.club_id, startedOn: r.started_on, hypothesis: r.hypothesis, title: r.title, note: r.note,
    beforeStudents: r.before_students, beforeDaysPerWeek: num(r.before_days_per_week),
    afterStudents: r.after_students, afterDaysPerWeek: num(r.after_days_per_week), afterDays: r.after_days,
  }))
}

/** 施策を記録する。clubIds が null なら全クラブ。記録した行数を返す */
export async function addIntervention(clubIds: string[] | null, startedOn: string, hypothesis: Hypothesis | null, title: string, note: string): Promise<number> {
  const { data, error } = await supabase.rpc('add_metric_intervention', {
    p_club_ids: clubIds, p_started_on: startedOn, p_hypothesis: hypothesis, p_title: title.trim(), p_note: note.trim() === '' ? null : note.trim(),
  })
  if (error) throw error
  return Number(data)
}

export async function removeIntervention(id: string): Promise<void> {
  const { error } = await supabase.rpc('remove_metric_intervention', { p_id: id })
  if (error) throw error
}

// ---- 学習教室の講師の課題（仕様書 v1.9 11-2、画面11・18） ----

export async function loadAssignmentBoard(clubId: string): Promise<AssignmentBoard> {
  // くり返し配信の今日の分を先に作る（定期処理がまだでも、講師の画面に今日の分が出るように）。
  // 予約・くり返しの段階の DB を反映する前は関数がないので、失敗しても表は読む
  const sync = await supabase.rpc('sync_repeat_assignments', { p_club_id: clubId })
  if (sync.error) console.warn(sync.error)
  const { data, error } = await supabase.rpc('assignment_board', { p_club_id: clubId })
  if (error) throw error
  return parseBoard(data)
}

export async function createAssignment(clubId: string, draft: AssignmentDraft, today: string): Promise<string> {
  const { data, error } = await supabase.rpc('create_assignment', assignmentParams(clubId, draft, today))
  if (error) throw error
  return data as string
}

export async function endAssignment(taskId: string): Promise<void> {
  const { error } = await supabase.rpc('end_assignment', { p_task_id: taskId })
  if (error) throw error
}

/** 完了に「見たよ」を付ける。付いた件数を返す */
export async function markAssignmentsSeen(userTaskIds: string[]): Promise<number> {
  if (userTaskIds.length === 0) return 0
  const { data, error } = await supabase.rpc('mark_assignments_seen', { p_user_task_ids: userTaskIds })
  if (error) throw error
  return (data as number) ?? 0
}

// ---- 4択クイズの課題（仕様書 v1.9 11-2、画面19・18） ----

/** クイズの課題の結果：問題ごとの正解数と、生徒ごとのまちがえた問題（講師・運営だけ） */
export async function loadQuizResult(taskId: string, date: string | null = null): Promise<QuizResult> {
  const { data, error } = await supabase.rpc('quiz_task_result', { p_task_id: taskId, p_date: date })
  if (error) throw error
  return parseQuizResult(data)
}

// ---- 範囲指定クイズ（仕様書 v2.0 12-1） ----

/** 保存した範囲（使っているものだけ、名前の順） */
export async function loadQuizRanges(clubId: string): Promise<QuizRange[]> {
  const { data, error } = await supabase
    .from('quiz_ranges')
    .select('id, name, subject, categories')
    .eq('club_id', clubId)
    .is('archived_at', null)
    .order('name')
  if (error) throw error
  return parseRanges(data)
}

export async function saveQuizRange(clubId: string, r: { id?: string; name: string; subject: string; categories: string[] }): Promise<string> {
  const { data, error } = await supabase.rpc('save_quiz_range', {
    p_club_id: clubId, p_id: r.id ?? null, p_name: r.name, p_subject: r.subject, p_categories: r.categories,
  })
  if (error) throw error
  return data as string
}

export async function archiveQuizRange(id: string): Promise<void> {
  const { error } = await supabase.rpc('archive_quiz_range', { p_id: id })
  if (error) throw error
}

/** 復習クイズ：その生徒がまちがえた問題だけで、その生徒にだけ出す（期限は7日後）。新しい課題の id を返す */
export async function createReviewQuiz(taskId: string, studentId: string): Promise<string> {
  const { data, error } = await supabase.rpc('create_review_quiz', { p_task_id: taskId, p_student_id: studentId })
  if (error) throw error
  return data as string
}

export async function loadQuizCategories(clubId: string, subject: string): Promise<QuizCategory[]> {
  const { data, error } = await supabase.rpc('quiz_categories', { p_club_id: clubId, p_subject: subject })
  if (error) throw error
  return parseCategories(data)
}

export async function loadQuizQuestions(args: { clubId: string; subject: string; category: string | null; source: 'all' | 'bank' | 'club'; search: string }): Promise<QuizQuestion[]> {
  const { data, error } = await supabase.rpc('quiz_questions', {
    p_club_id: args.clubId, p_subject: args.subject, p_category: args.category, p_source: args.source,
    p_search: args.search.trim() === '' ? null : args.search.trim(), p_limit: 200,
  })
  if (error) throw error
  return parseQuestions(data)
}

export async function loadClubQuestionCount(clubId: string): Promise<number> {
  const { data, error } = await supabase.rpc('club_question_count', { p_club_id: clubId })
  if (error) throw error
  return Number(data ?? 0)
}

export async function saveClubQuestion(clubId: string, d: QuestionDraft): Promise<string> {
  const { data, error } = await supabase.rpc('save_club_question', questionParams(clubId, d))
  if (error) throw error
  return data as string
}

export async function archiveClubQuestion(id: string): Promise<void> {
  const { error } = await supabase.rpc('archive_club_question', { p_id: id })
  if (error) throw error
}

// ---- 教材（画面20、仕様書 v2.0 12-2）----

const MATERIAL_BUCKET = 'materials'

/** 棚に出ている教材：この教室の教材と、運営の教材（全組織で使える） */
export async function loadMaterials(clubId: string): Promise<Material[]> {
  const { data, error } = await supabase
    .from('materials')
    .select('id, club_id, title, subject, storage_path, file_size, allow_download, created_at')
    .or(`club_id.eq.${clubId},club_id.is.null`)
    .not('uploaded_at', 'is', null)
    .is('archived_at', null)
    .order('created_at', { ascending: false })
  if (error) throw error
  return parseMaterials(data)
}

/** 行を作る → Storage に上げる → 置けたことを確かめて棚に出す */
export async function uploadMaterial(clubId: string | null, d: MaterialDraft, file: File): Promise<string> {
  const { data, error } = await supabase.rpc('create_material', {
    p_club_id: clubId,
    p_title: d.title.trim(),
    p_subject: d.subject === '' ? null : d.subject,
    p_allow_download: d.allowDownload,
    p_rights_confirmed: d.rightsConfirmed,
  })
  if (error) throw error
  const made = data as { id: string; path: string }
  const up = await supabase.storage.from(MATERIAL_BUCKET).upload(made.path, file, { contentType: 'application/pdf', upsert: false })
  if (up.error) throw up.error
  const fin = await supabase.rpc('finish_material', { p_id: made.id })
  if (fin.error) throw fin.error
  return made.id
}

export async function updateMaterial(m: { id: string; title: string; subject: string | null; allowDownload: boolean }): Promise<void> {
  const { error } = await supabase.rpc('update_material', {
    p_id: m.id, p_title: m.title, p_subject: m.subject, p_allow_download: m.allowDownload,
  })
  if (error) throw error
}

export async function archiveMaterial(id: string): Promise<void> {
  const { error } = await supabase.rpc('archive_material', { p_id: id })
  if (error) throw error
}

/** 講師・運営が中身を確かめるための、短い間だけ有効なリンク */
export async function materialPreviewUrl(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from(MATERIAL_BUCKET).createSignedUrl(path, 300)
  if (error) throw error
  return data.signedUrl
}
