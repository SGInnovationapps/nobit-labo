import { supabase } from '../lib/supabase'
import type { HomeTask, NewBadge, TagRecord, TicketInfo, TimerRecord } from './homeModel'
import { addDays, jstDate, needsResume } from './homeModel'
import { parseNewWeek, parseWeek } from './weekModel'
import type { NewWeek, WeekInfo } from './weekModel'

export type HomeData = {
  today: string
  tasks: HomeTask[]
  streak: { current: number; longest: number }
  activity: { date: string; count: number }[]
  /** 連続記録が途切れたあとの再開画面（08）。出さないときは null */
  resume: { longestDays: number; badgeCount: number } | null
  /** クラブの大会・遠征・合宿日（休息日） */
  restDates: string[]
  allowFreeTasks: boolean
  /** コイン残高（台帳の合計） */
  coins: number
  /** 実行中のタイマー（なければ null） */
  timer: {
    id: string; subject: string; content: string | null; startedAt: string
    /** 集中モードのときの目標秒数。通常のタイマーは null */
    focusTargetSeconds: number | null; pausedAt: string | null; pausedSeconds: number
  } | null
  /** 今日、教科ボタンで記録したもの（同じ教科は1日1回） */
  tags: TagRecord[]
  /** クラブの管理者からの、最新の応援コメント */
  support: { body: string; createdAt: string; kind: 'comment' | 'seen'; authorName: string | null } | null
  /** 今日、終えたタイマーの合計秒数と教科（デイリークエスト用） */
  timerSeconds: number
  timerSubjects: string[]
  /** 今日、終えたタイマーの記録 */
  timerRecords: TimerRecord[]
  /** これまでに学習の記録がある日の数（0 なら「はじめて」） */
  studyDaysTotal: number
  /** 今日の無料ガチャを引いたか */
  gachaDrawnToday: boolean
  /** 休息チケット（読めなかったときは null） */
  tickets: TicketInfo | null
  /** 週の学習目標とウィークリークエスト（読めなかったときは null） */
  week: WeekInfo | null
  /** 設定中の背景（code）と称号（名前）。ホームのノビットのうしろと、名前の横に出す */
  look?: { background: string | null; title: string | null }
}

export type CompleteResult = {
  userTaskId: string
  completedAt: string
  alreadyCompleted: boolean
  completedToday: number
  currentDays: number
  longestDays: number
  /** その日の最初の記録か／連続記録の節目か（全面のシートを出すかの判断） */
  firstOfDay: boolean
  milestone: boolean
  /** 今回の記録で新しく得たバッジ（条件でもらえるもの） */
  newBadges: NewBadge[]
  coinsGranted: number
  /** 今回の記録で新しく達成したデイリークエスト */
  newQuests: NewQuest[]
  /** 今回の記録で新しく達成した、週の目標・ウィークリークエスト */
  newWeek: NewWeek
}

type TaskDetail = {
  title: string
  subject: string
  estimated_minutes: number | null
  kind: string
  reward_coins: number | null
  drill_subject: string | null
  drill_category: string | null
  drill_total: number | null
  note?: string | null
  due_on?: string | null
  task_type?: string | null
  quiz_total?: number | null
}

type AssignmentInfoRow = {
  user_task_id: string; note: string | null; assigned_by: string | null; seen_by: string | null
  task_type?: string | null; quiz_count?: number | null
  material_id?: string | null; material_title?: string | null; material_allow_download?: boolean | null; material_opened_at?: string | null
}

type TaskRow = {
  id: string
  completed_at: string | null
  tasks: TaskDetail | TaskDetail[] | null
}

/** ホームに必要なものをまとめて読む。配信タスクの展開と、アプリ起動の記録もここで行う */
export async function loadHome(clubId: string): Promise<HomeData> {
  const today = jstDate(Date.now())

  // 起動記録は学習記録とは別。失敗しても画面は出す
  void supabase.rpc('record_app_open').then(() => undefined, () => undefined)
  const sync = await supabase.rpc('sync_today_tasks')
  if (sync.error) throw sync.error

  const monthStart = `${today.slice(0, 7)}-01`
  const activityFrom = monthStart < addDays(today, -29) ? monthStart : addDays(today, -29)

  const [tasksRes, streakRes, activityRes, clubRes, supportRes, coinRes, timerRes, eventRes, badgeRes, tagRes, timerDoneRes, ticketRes, usesRes, daysRes, gachaRes, weekRes, infoRes, lookRes] = await Promise.all([
    supabase
      .from('user_tasks')
      .select('id, completed_at, tasks(*)')
      .eq('task_date', today)
      .order('created_at', { ascending: true }),
    supabase.from('streak_status').select('current_days, longest_days, last_achieved_date, resume_seen_for').maybeSingle(),
    supabase
      .from('daily_activity')
      .select('activity_date, completed_count')
      .gte('activity_date', activityFrom)
      .lte('activity_date', today),
    supabase.from('clubs').select('allow_free_tasks').eq('id', clubId).maybeSingle(),
    supabase.rpc('my_latest_support'),
    supabase.from('coin_balances').select('balance').maybeSingle(),
    supabase.from('study_records').select('id, subject, content, started_at, focus_target_seconds, paused_at, paused_seconds').is('ended_at', null).maybeSingle(),
    supabase.from('club_events').select('event_date').gte('event_date', activityFrom).lte('event_date', today),
    supabase.from('user_items').select('id', { count: 'exact', head: true }).eq('category', 'badge'),
    supabase.from('study_records').select('id, subject, started_at').eq('kind', 'tag').eq('record_date', today).order('started_at', { ascending: true }),
    supabase.from('study_records').select('id, subject, content, ended_at, duration_seconds, user_task_id').eq('kind', 'timer').eq('record_date', today),
    supabase.rpc('my_rest_tickets'),
    supabase.from('rest_ticket_uses').select('rest_date').gte('rest_date', activityFrom).lte('rest_date', today),
    supabase.from('daily_activity').select('activity_date', { count: 'exact', head: true }).gt('completed_count', 0),
    // 週の目標のごほうびで引いた分は、その日の無料ガチャに数えない
    supabase.from('gacha_draws').select('id').eq('drawn_on', today).eq('is_extra', false).is('reward_week', null).limit(1),
    supabase.rpc('my_week'),
    // 講師の課題の出した人・メモ・「見た」（v1.9。まだない DB でも、ホームは出す）
    supabase.rpc('my_assignment_info'),
    // 設定中の背景・称号。読めなくても、ホームは出す
    supabase.from('user_items').select('category, items(code, name)').eq('equipped', true).in('category', ['background', 'title']),
  ])
  if (eventRes.error) throw eventRes.error
  if (tasksRes.error) throw tasksRes.error
  if (streakRes.error) throw streakRes.error
  if (activityRes.error) throw activityRes.error
  if (coinRes.error) throw coinRes.error
  if (timerRes.error) throw timerRes.error
  if (tagRes.error) throw tagRes.error

  const info = new Map<string, AssignmentInfoRow>()
  if (!infoRes.error) for (const i of (infoRes.data ?? []) as AssignmentInfoRow[]) info.set(i.user_task_id, i)
  const tasks: HomeTask[] = ((tasksRes.data ?? []) as unknown as TaskRow[]).flatMap((r) => {
    const t = Array.isArray(r.tasks) ? r.tasks[0] : r.tasks
    if (!t) return []
    const extra = info.get(r.id)
    return [{
      id: r.id,
      title: t.title,
      subject: t.subject,
      estimatedMinutes: t.estimated_minutes,
      isFree: t.kind === 'free',
      completedAt: r.completed_at,
      rewardCoins: t.kind === 'free' ? 0 : (t.reward_coins ?? 0),
      drill: t.drill_subject
        ? { subject: t.drill_subject, category: t.drill_category, total: t.drill_total ?? 10 }
        : null,
      quiz: t.task_type === 'quiz' ? { total: extra?.quiz_count ?? t.quiz_total ?? 0 } : null,
      note: extra?.note ?? t.note ?? null,
      assignedBy: extra?.assigned_by ?? null,
      seenBy: extra?.seen_by ?? null,
      dueOn: t.due_on ?? null,
      material: extra?.material_id
        ? { title: extra.material_title ?? '教材', allowDownload: extra.material_allow_download === true, opened: !!extra.material_opened_at }
        : null,
    }]
  })

  return {
    today,
    tasks,
    streak: { current: streakRes.data?.current_days ?? 0, longest: streakRes.data?.longest_days ?? 0 },
    activity: (activityRes.data ?? []).map((a) => ({ date: a.activity_date as string, count: a.completed_count as number })),
    resume: needsResume(streakRes.data?.current_days ?? 0, (streakRes.data?.last_achieved_date as string | null) ?? null, (streakRes.data?.resume_seen_for as string | null) ?? null)
      ? { longestDays: streakRes.data?.longest_days ?? 0, badgeCount: badgeRes.count ?? 0 }
      : null,
    restDates: [...(eventRes.data ?? []).map((e) => e.event_date as string), ...(usesRes.data ?? []).map((u) => u.rest_date as string)],
    coins: coinRes.data?.balance ?? 0,
    timer: timerRes.data
      ? {
          id: timerRes.data.id as string,
          subject: timerRes.data.subject as string,
          content: (timerRes.data.content as string | null) ?? null,
          startedAt: timerRes.data.started_at as string,
          focusTargetSeconds: (timerRes.data.focus_target_seconds as number | null) ?? null,
          pausedAt: (timerRes.data.paused_at as string | null) ?? null,
          pausedSeconds: (timerRes.data.paused_seconds as number) ?? 0,
        }
      : null,
    allowFreeTasks: clubRes.data?.allow_free_tasks ?? false,
    tags: (tagRes.data ?? []).map((t) => ({ id: t.id as string, subject: t.subject as string, recordedAt: t.started_at as string })),
    timerSeconds: (timerDoneRes.data ?? []).reduce((n, r) => n + ((r.duration_seconds as number | null) ?? 0), 0),
    timerSubjects: (timerDoneRes.data ?? []).map((r) => r.subject as string),
    timerRecords: (timerDoneRes.data ?? []).flatMap((r): TimerRecord[] =>
      r.ended_at
        ? [{ id: r.id as string, subject: r.subject as string, content: (r.content as string | null) ?? null, endedAt: r.ended_at as string, seconds: (r.duration_seconds as number | null) ?? 0, taskLinked: r.user_task_id !== null }]
        : [],
    ),
    studyDaysTotal: daysRes.count ?? 0,
    gachaDrawnToday: (gachaRes.data ?? []).length > 0,
    tickets: ticketOf(ticketRes.data),
    week: weekRes.error ? null : parseWeek(weekRes.data),
    look: lookOf(lookRes.error ? [] : lookRes.data),
    support: supportRes.data?.[0]
      ? {
          body: supportRes.data[0].body as string,
          createdAt: supportRes.data[0].created_at as string,
          kind: (supportRes.data[0].kind as 'comment' | 'seen' | null) ?? 'comment',
          authorName: (supportRes.data[0].author_name as string | null) ?? null,
        }
      : null,
  }
}

function lookOf(rows: unknown): NonNullable<HomeData['look']> {
  type Item = { code: string; name: string }
  const list = (rows ?? []) as Array<{ category: string; items: Item | Item[] | null }>
  const of = (category: string): Item | null => {
    const v = list.find((r) => r.category === category)?.items ?? null
    return Array.isArray(v) ? (v[0] ?? null) : v
  }
  return { background: of('background')?.code ?? null, title: of('title')?.name ?? null }
}

function ticketOf(d: unknown): TicketInfo | null {
  if (!d || typeof d !== 'object') return null
  const r = d as Record<string, unknown>
  return {
    balance: (r.balance as number) ?? 0,
    nextGrantOn: r.next_grant_on as string,
    canProtectToday: (r.can_protect_today as boolean) ?? false,
    canProtectYesterday: (r.can_protect_yesterday as boolean) ?? false,
  }
}

/** 休息チケットを使う。which は「今日」か「昨日」 */
export async function applyRestTicket(date: string): Promise<{ balance: number; currentDays: number }> {
  const { data, error } = await supabase.rpc('use_rest_ticket', { p_date: date })
  if (error) throw error
  const d = data as Record<string, unknown>
  return { balance: d.balance as number, currentDays: d.current_days as number }
}

export async function completeTask(userTaskId: string): Promise<CompleteResult> {
  const { data, error } = await supabase.rpc('complete_task', { p_user_task_id: userTaskId })
  if (error) throw error
  const d = data as Record<string, unknown>
  return {
    userTaskId: d.user_task_id as string,
    completedAt: d.completed_at as string,
    alreadyCompleted: d.already_completed as boolean,
    completedToday: d.completed_today as number,
    currentDays: d.current_days as number,
    longestDays: d.longest_days as number,
    firstOfDay: (d.first_of_day as boolean | undefined) ?? false,
    milestone: (d.milestone as boolean | undefined) ?? false,
    newBadges: toNewBadges(d.new_badges),
    coinsGranted: (d.coins_granted as number | undefined) ?? 0,
    newQuests: toNewQuests(d.new_quests),
    newWeek: parseNewWeek(d.new_week),
  }
}

export class FreeTaskError extends Error {
  code: string
  constructor(code: string) {
    super(code)
    this.code = code
  }
}

export async function registerFreeTask(title: string, subject: string, minutes: number | null): Promise<void> {
  const { error } = await supabase.rpc('register_free_task', {
    p_title: title,
    p_subject: subject,
    p_estimated_minutes: minutes,
  })
  if (error) throw new FreeTaskError(error.message)
}

/** 今回の記録で新しく達成したクエスト（key と、付いたコイン） */
export type NewQuest = { key: string; coins: number }

function toNewQuests(v: unknown): NewQuest[] {
  if (!Array.isArray(v)) return []
  return v.map((q) => {
    const d = q as Record<string, unknown>
    return { key: String(d.key), coins: Number(d.coins ?? 0) }
  })
}

function toNewBadges(v: unknown): NewBadge[] {
  if (!Array.isArray(v)) return []
  return v.map((b) => ({ code: String((b as Record<string, unknown>).code), name: String((b as Record<string, unknown>).name), rarity: (b as Record<string, unknown>).rarity as NewBadge['rarity'] }))
}

export type StudyResult = {
  coinsGranted: number; currentDays: number; durationSeconds: number | null
  focusAchieved: boolean; focusBonus: number
  firstOfDay: boolean; milestone: boolean; newBadges: NewBadge[]; completedToday: number
  recordId: string | null; alreadyRecorded: boolean; recordedAt: string | null
  newQuests: NewQuest[]
  newWeek: NewWeek
}

function toStudyResult(d: Record<string, unknown>): StudyResult {
  return {
    coinsGranted: (d.coins_granted as number) ?? 0,
    currentDays: (d.current_days as number) ?? 0,
    durationSeconds: (d.duration_seconds as number | undefined) ?? null,
    focusAchieved: (d.focus_achieved as boolean | undefined) ?? false,
    focusBonus: (d.focus_bonus as number | undefined) ?? 0,
    firstOfDay: (d.first_of_day as boolean | undefined) ?? false,
    milestone: (d.milestone as boolean | undefined) ?? false,
    newBadges: toNewBadges(d.new_badges),
    completedToday: (d.completed_today as number | undefined) ?? 0,
    recordId: (d.record_id as string | undefined) ?? null,
    alreadyRecorded: (d.already_recorded as boolean | undefined) ?? false,
    recordedAt: (d.recorded_at as string | undefined) ?? null,
    newQuests: toNewQuests(d.new_quests),
    newWeek: parseNewWeek(d.new_week),
  }
}

/** 事後に教科をワンタップで記録する */
export async function recordStudyTag(subject: string): Promise<StudyResult> {
  const { data, error } = await supabase.rpc('record_study_tag', { p_subject: subject })
  if (error) throw error
  return toStudyResult(data as Record<string, unknown>)
}

/** 内容（任意）を書いてから、タイマーを始める */
export async function startStudyTimer(subject: string, content: string | null, userTaskId: string | null = null): Promise<void> {
  const { error } = await supabase.rpc('start_study_timer', { p_subject: subject, p_content: content, p_user_task_id: userTaskId })
  if (error) throw error
}

/** 内容を事後に書く・直す（クラブ管理者には見えない。空にすると消える） */
export async function setStudyContent(recordId: string, content: string | null): Promise<void> {
  const { error } = await supabase.rpc('set_study_content', { p_record_id: recordId, p_content: content })
  if (error) throw error
}

/** タイマーを終える。minutes は終了し忘れを直すときの学習した分数 */
export async function stopStudyTimer(minutes: number | null): Promise<StudyResult> {
  const { data, error } = await supabase.rpc('stop_study_timer', { p_minutes: minutes })
  if (error) throw error
  return toStudyResult(data as Record<string, unknown>)
}

export async function cancelStudyTimer(): Promise<void> {
  const { error } = await supabase.rpc('cancel_study_timer')
  if (error) throw error
}

/** 集中モードを始める（15・25・50 分） */
export async function startFocusSession(subject: string, content: string | null, minutes: number): Promise<void> {
  const { error } = await supabase.rpc('start_focus_session', { p_subject: subject, p_content: content, p_minutes: minutes })
  if (error) throw error
}

export async function pauseFocusSession(): Promise<void> {
  const { error } = await supabase.rpc('pause_focus_session')
  if (error) throw error
}

export async function resumeFocusSession(): Promise<void> {
  const { error } = await supabase.rpc('resume_focus_session')
  if (error) throw error
}

/** 再開画面を見たことを残す（途切れごとに 1 回）。失敗しても画面は進める */
export async function markResumeSeen(): Promise<void> {
  const { error } = await supabase.rpc('mark_resume_seen')
  if (error) console.error(error)
}

/** 週の学習目標（3〜7日）を変える。その週にまだ記録がなければ今週から、あれば来週から */
export async function setWeeklyTarget(days: number): Promise<{ targetDays: number; appliesFrom: 'this_week' | 'next_week' }> {
  const { data, error } = await supabase.rpc('set_weekly_target', { p_days: days })
  if (error) throw error
  const d = data as Record<string, unknown>
  return { targetDays: Number(d.target_days), appliesFrom: d.applies_from === 'this_week' ? 'this_week' : 'next_week' }
}
