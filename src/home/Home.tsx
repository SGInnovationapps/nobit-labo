import { useCallback, useEffect, useRef, useState } from 'react'
import { CompletionSheet } from './CompletionSheet'
import { Drill } from './Drill'
import { QuizTask } from './QuizTask'
import type { DrillRecorded } from './drillApi'
import { IconChevron, IconNext, IconStar, IconTimer } from './HomeIcons'
import { SubjectGrid } from './SubjectGrid'
import { Coin } from './Coin'
import { NobitSay } from './NobitSay'
import { WeekChart } from './WeekChart'
import { TabBar } from './TabBar'
import type { Tab } from './TabBar'
import { FocusDoneSheet } from './FocusDoneSheet'
import { Nobit } from './Nobit'
import { FocusPanel } from './FocusPanel'
import { QuestPanel } from './QuestPanel'
import { TagPanel } from './TagPanel'
import { TicketPanel } from './TicketPanel'
import { TimerPanel } from './TimerPanel'
import { TimerSheet } from './TimerSheet'
import { TaskDetailSheet } from './TaskDetailSheet'
import { MaterialViewer } from './MaterialViewer'
import { WeekGoalPanel } from './WeekGoalPanel'
import { newWeekNote, targetChangedNote, weekHeadline } from './weekModel'
import {
  cancelStudyTimer, completeTask, markResumeSeen, loadHome, pauseFocusSession, recordStudyTag, resumeFocusSession,
  setStudyContent, setWeeklyTarget, startFocusSession, startStudyTimer, stopStudyTimer, applyRestTicket,
} from './homeApi'
import type { CompleteResult, HomeData, StudyResult } from './homeApi'
import type { HomeTask } from './homeModel'
import type { OpenedMaterial } from './materialApi'
import {
  addDays, BAND_NOTE, buildWeek, dueShort, homeStateOf, isNewSupport, nextMilestone, questsOf, RECORD_PREVIEW, recordsOpenFor, shortFirst, stateCheer, homeNobit, subjectGridCopy, tasksLeftLabel, ticketErrorMessage,
  todayRecords, coinNote, gainedCoins, dateLabel, focusNote, questNote, shouldShowSheet, sheetLabel, sortTasks, timeLabel, visibleRecords,
  hasTaskDetail, noteFirstLine,
} from './homeModel'

type Props = {
  clubId: string; clubName: string | null; displayName: string | null
  /** 生徒の学年（7 = 中1 … 12 = 高3）。ドリルの出題の範囲の初期値に使う */
  grade?: number | null
  onTab?: (tab: Tab) => void; onGacha?: () => void
  /** 週の目標のごほうびのガチャ（コレクションで開く） */
  onRewardGacha?: () => void
}

/** 全面のシート（02）に出す内容。入口（タスク・教科・タイマー）を問わず同じ */
export type SheetInfo = {
  label: string
  title: string
  completedAt: string
  currentDays: number
  completedToday: number
  firstOfDay: boolean
  /** 今回の記録で新しく得たバッジの名前 */
  badges: string[]
  /** 今回の記録でもらったコイン（学習した日・課題・クエストなどの合計） */
  coins?: number
}

/** 教科ボタンを押したあとの任意の操作（内容を足す・この教科でタイマー） */
export type TagPanelState = { subject: string; recordId: string; recordedAt: string; hasContent: boolean }

const SAVE_FAIL = '保存できませんでした。通信を確認して、もう一度お試しください。'

/** 01 ホーム・今日のクエスト（v1.7：状態ごとの面、その下に「教科を記録する」「タスクを見る」、今日の記録、この7日間。残りは下に） */
export function Home({ clubId, clubName, displayName, grade, onTab, onGacha, onRewardGacha }: Props) {
  const [data, setData] = useState<HomeData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState<string | null>(null)
  const [done, setDone] = useState<SheetInfo | null>(null)
  const [tagPanel, setTagPanel] = useState<TagPanelState | null>(null)
  const [panelBusy, setPanelBusy] = useState(false)
  const [panelError, setPanelError] = useState<string | null>(null)
  const [tagPending, setTagPending] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  /** いま記録したもの（教科名・課題の名前・タイマーの教科）。ノビットの吹き出しで伝える */
  const [justRecorded, setJustRecorded] = useState<string | null>(null)
  const [focusOpen, setFocusOpen] = useState(false)
  const [focusDone, setFocusDone] = useState<{ subject: string; minutes: number; coins: number; currentDays: number; badges: string[] } | null>(null)
  // 再開の状態：途切れたあとの最初の起動で出し、見たことを記録する。記録するまでは画面を保つ（閉じる操作はない）
  const [resumeActive, setResumeActive] = useState(false)
  const resumeMarked = useRef(false)
  const [timerBusy, setTimerBusy] = useState(false)
  const [timerError, setTimerError] = useState<string | null>(null)
  const [ticketBusy, setTicketBusy] = useState(false)
  const [ticketError, setTicketError] = useState<string | null>(null)
  const [weekBusy, setWeekBusy] = useState(false)
  const [weekError, setWeekError] = useState<string | null>(null)
  const [weekNotice, setWeekNotice] = useState<string | null>(null)
  const [drillOpen, setDrillOpen] = useState(false)
  // ドリルのタスクから始めたとき。解き終えると、そのタスクが完了になる
  const [drillTask, setDrillTask] = useState<DrillTaskRef | null>(null)
  // ドリルで記録になったときの全面のシート（02）。結果の画面を見たあとに出す
  const [drillSheet, setDrillSheet] = useState<SheetInfo | null>(null)

  const load = useCallback(async () => {
    try {
      setData(await loadHome(clubId))
      setError(null)
    } catch (e) {
      console.error(e)
      setError('読み込めませんでした。通信を確認して、もう一度お試しください。')
    }
  }, [clubId])

  useEffect(() => {
    void load()
    // 別の画面から戻ったとき、運営が配信したタスクを受け取り直す
    const onVisible = () => document.visibilityState === 'visible' && void load()
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [load])

  async function onUseTicket(which: 'today' | 'yesterday') {
    if (!data) return
    setTicketBusy(true)
    setTicketError(null)
    try {
      await applyRestTicket(which === 'today' ? data.today : addDays(data.today, -1))
      setResumeActive(false)
      await load()
    } catch (e) {
      console.error(e)
      setTicketError(ticketErrorMessage(e))
      await load()
    } finally {
      setTicketBusy(false)
    }
  }

  useEffect(() => {
    if (data?.resume && !resumeMarked.current) {
      resumeMarked.current = true
      setResumeActive(true)
      void markResumeSeen()
    }
    // 記録が付いたら、再開の状態は終わる
    if (data && (data.activity.find((a) => a.date === data.today)?.count ?? 0) > 0) setResumeActive(false)
  }, [data])

  const noticeOf = (r: StudyResult) =>
    [`記録しました`, coinNote(r.coinsGranted), questNote(r.newQuests), newWeekNote(r.newWeek)].filter((x) => x !== '').join('　')
  /** クエスト・週の目標の達成だけを伝える一文（なければ空） */
  const achievedNote = (r: StudyResult | CompleteResult) =>
    [questNote(r.newQuests), newWeekNote(r.newWeek)].filter((x) => x !== '').join('　')

  async function onSetTarget(days: number) {
    setWeekBusy(true)
    setWeekError(null)
    setWeekNotice(null)
    try {
      const r = await setWeeklyTarget(days)
      setWeekNotice(targetChangedNote(r.targetDays, r.appliesFrom))
      await load()
    } catch (e) {
      console.error(e)
      setWeekError(SAVE_FAIL)
    } finally {
      setWeekBusy(false)
    }
  }

  async function onComplete(id: string, title: string) {
    setPending(id)
    setNotice(null)
    try {
      const r = await completeTask(id)
      await load()
      if (!r.alreadyCompleted) setJustRecorded(title)
      if (!r.alreadyCompleted && achievedNote(r)) setNotice(achievedNote(r))
      if (!r.alreadyCompleted && shouldShowSheet(r)) {
        setDone({ label: sheetLabel(r), title, completedAt: r.completedAt, currentDays: r.currentDays, completedToday: r.completedToday, firstOfDay: r.firstOfDay, badges: r.newBadges.map((b) => b.name), coins: gainedCoins(r) })
      }
    } catch (e) {
      console.error(e)
      setError('記録できませんでした。通信を確認して、もう一度お試しください。')
    } finally {
      setPending(null)
    }
  }

  async function onTag(subject: string) {
    setNotice(null)
    setPanelError(null)
    // すでに記録した教科は、新しく記録せず、操作の欄だけ開く（同じ教科は1日1回）
    const existing = data?.tags.find((t) => t.subject === subject)
    if (existing) {
      setTagPanel({ subject, recordId: existing.id, recordedAt: existing.recordedAt, hasContent: false })
      return
    }
    setTagPending(subject)
    try {
      const r = await recordStudyTag(subject)
      await load()
      if (!r.alreadyRecorded) setJustRecorded(subject)
      if (achievedNote(r)) setNotice(achievedNote(r))
      if (r.recordId && r.recordedAt) setTagPanel({ subject, recordId: r.recordId, recordedAt: r.recordedAt, hasContent: false })
      if (shouldShowSheet(r) && r.recordedAt) {
        setDone({ label: sheetLabel(r), title: `${subject}を記録`, completedAt: r.recordedAt, currentDays: r.currentDays, completedToday: r.completedToday, firstOfDay: r.firstOfDay, badges: r.newBadges.map((b) => b.name), coins: gainedCoins(r) })
      }
    } catch (e) {
      console.error(e)
      setError(SAVE_FAIL)
    } finally {
      setTagPending(null)
    }
  }

  /** ドリルを解き終えて記録になった。画面02 は、結果の画面を閉じたあとに出す */
  function onDrillRecorded(r: DrillRecorded) {
    void load()
    setDrillSheet(
      shouldShowSheet(r)
        ? {
            label: sheetLabel(r), title: drillTask?.quizTitle ?? 'ドリルを記録', completedAt: r.recordedAt ?? new Date().toISOString(),
            currentDays: r.currentDays, completedToday: r.completedToday, firstOfDay: r.firstOfDay,
            badges: r.newBadges.map((b) => b.name),
          }
        : null,
    )
  }

  function onCloseDrill() {
    setDrillOpen(false)
    setDrillTask(null)
    if (drillSheet) {
      setDone(drillSheet)
      setDrillSheet(null)
    }
    void load()
  }

  async function onSaveContent(content: string | null) {
    if (!tagPanel) return
    setPanelBusy(true)
    setPanelError(null)
    try {
      await setStudyContent(tagPanel.recordId, content)
      setTagPanel({ ...tagPanel, hasContent: content !== null })
      setNotice(content ? '内容を保存しました' : '内容を消しました')
    } catch (e) {
      console.error(e)
      setPanelError(SAVE_FAIL)
    } finally {
      setPanelBusy(false)
    }
  }

  /** タスクの行の「タイマー」と、教科の「この教科でタイマー」。どちらも、すぐ始める */
  async function onQuickTimer(subject: string, content: string | null, userTaskId: string | null) {
    setTimerBusy(true)
    setTimerError(null)
    setNotice(null)
    try {
      await startStudyTimer(subject, content, userTaskId)
      setTagPanel(null)
      await load()
    } catch (e) {
      console.error(e)
      const m = e instanceof Error ? e.message : ''
      setTimerError(m.includes('timer_already_running') ? 'すでにタイマーが動いています。' : SAVE_FAIL)
    } finally {
      setTimerBusy(false)
    }
  }

  /** 集中モードを始める（教科・内容・長さを選ぶ） */
  async function onStartFocus(subject: string, content: string | null, minutes: number) {
    setTimerBusy(true)
    setTimerError(null)
    try {
      await startFocusSession(subject, content, minutes)
      await load()
      setFocusOpen(false)
    } catch (e) {
      console.error(e)
      const m = e instanceof Error ? e.message : ''
      setTimerError(m.includes('timer_already_running') ? 'すでにタイマーが動いています。' : SAVE_FAIL)
    } finally {
      setTimerBusy(false)
    }
  }

  async function onStopTimer(minutes: number | null) {
    setTimerBusy(true)
    setTimerError(null)
    setNotice(null)
    try {
      const subject = data?.timer?.subject ?? ''
      const wasFocus = data?.timer?.focusTargetSeconds != null
      const focusMinutes = Math.round((data?.timer?.focusTargetSeconds ?? 900) / 60)
      const r = await stopStudyTimer(minutes)
      await load()
      if (subject) setJustRecorded(subject)
      if (r.focusAchieved) setFocusDone({ subject, minutes: focusMinutes, coins: r.coinsGranted + r.focusBonus, currentDays: r.currentDays, badges: r.newBadges.map((b) => b.name) })
      else if (shouldShowSheet(r)) {
        setDone({ label: sheetLabel(r), title: `${subject}のタイマー`, completedAt: new Date().toISOString(), currentDays: r.currentDays, completedToday: r.completedToday, firstOfDay: r.firstOfDay, badges: r.newBadges.map((b) => b.name), coins: gainedCoins(r) })
      }
      setNotice([wasFocus ? focusNote(r) : noticeOf(r), wasFocus ? achievedNote(r) : '']
        .filter((x) => x !== '').join('　'))
    } catch (e) {
      console.error(e)
      setTimerError(SAVE_FAIL)
    } finally {
      setTimerBusy(false)
    }
  }

  async function onPauseResume(pause: boolean) {
    setTimerBusy(true)
    setTimerError(null)
    try {
      if (pause) await pauseFocusSession()
      else await resumeFocusSession()
      await load()
    } catch (e) {
      console.error(e)
      setTimerError(SAVE_FAIL)
    } finally {
      setTimerBusy(false)
    }
  }

  async function onCancelTimer() {
    setTimerBusy(true)
    setTimerError(null)
    try {
      await cancelStudyTimer()
      await load()
    } catch (e) {
      console.error(e)
      setTimerError(SAVE_FAIL)
    } finally {
      setTimerBusy(false)
    }
  }

  if (!data) {
    return (
      <div className="home">
        {error ? (
          <>
            <p className="error" role="alert">{error}</p>
            <button type="button" className="btn btn-secondary" onClick={() => void load()}>もう一度読み込む</button>
          </>
        ) : (
          <p className="muted" role="status">読み込み中…</p>
        )}
      </div>
    )
  }

  return (
    <HomeView
      resume={resumeActive}
      data={data}
      clubName={clubName}
      displayName={displayName}
      error={error}
      pending={pending}
      done={done}
      tagPending={tagPending}
      tagPanel={tagPanel}
      panelBusy={panelBusy}
      panelError={panelError}
      notice={notice}
      justRecorded={justRecorded}
      onTab={onTab}
      focusDone={focusDone}
      onCloseFocusDone={() => setFocusDone(null)}
      focusOpen={focusOpen}
      timerBusy={timerBusy}
      timerError={timerError}
      ticketBusy={ticketBusy}
      ticketError={ticketError}
      onUseTicket={(w) => void onUseTicket(w)}
      weekBusy={weekBusy}
      weekError={weekError}
      weekNotice={weekNotice}
      onSetTarget={(n) => void onSetTarget(n)}
      onRewardGacha={onRewardGacha ? () => { setDone(null); onRewardGacha() } : undefined}
      grade={grade}
      drillOpen={drillOpen}
      drillTask={drillTask}
      onOpenDrill={() => { setDrillTask(null); setDrillOpen(true) }}
      onDrillTask={(t) => { setDrillTask(t); setDrillOpen(true) }}
      onDrillRecorded={onDrillRecorded}
      onCloseDrill={onCloseDrill}
      onComplete={(id, title) => void onComplete(id, title)}
      onCloseDone={() => setDone(null)}
      onGacha={() => { setDone(null); onGacha?.() }}
      onTag={(sub) => void onTag(sub)}
      onSaveContent={(c) => void onSaveContent(c)}
      onCloseTagPanel={() => setTagPanel(null)}
      onTaskTimer={(t) => void onQuickTimer(t.subject, t.title, t.id)}
      onTagTimer={(sub) => void onQuickTimer(sub, null, null)}
      onStartTimer={(sub, c) => void onQuickTimer(sub, c, null)}
      onOpenFocus={() => { setTimerError(null); setFocusOpen(true) }}
      onPauseFocus={() => void onPauseResume(true)}
      onResumeFocus={() => void onPauseResume(false)}
      onCloseFocus={() => setFocusOpen(false)}
      onStartFocus={(sub, c, m) => void onStartFocus(sub, c, m)}
      onStopTimer={(m) => void onStopTimer(m)}
      onCancelTimer={() => void onCancelTimer()}
    />
  )
}

/** ドリルのタスク・クイズの課題から開いたときの行（quizTitle があればクイズの課題） */
export type DrillTaskRef = { id: string; subject: string; quizTitle?: string }

export type HomeViewProps = {
  data: HomeData
  clubName: string | null
  displayName: string | null
  error: string | null
  pending: string | null
  done: SheetInfo | null
  tagPending: string | null
  tagPanel: TagPanelState | null
  panelBusy: boolean
  panelError: string | null
  notice: string | null
  /** いま記録したもの（ノビットの吹き出しに出す） */
  justRecorded?: string | null
  onTab?: (tab: Tab) => void
  focusDone: { subject: string; minutes: number; coins: number; currentDays: number; badges: string[] } | null
  onCloseFocusDone: () => void
  focusOpen: boolean
  timerBusy: boolean
  timerError: string | null
  ticketBusy?: boolean
  ticketError?: string | null
  onUseTicket?: (which: 'today' | 'yesterday') => void
  weekBusy?: boolean
  weekError?: string | null
  weekNotice?: string | null
  onSetTarget?: (days: number) => void
  onRewardGacha?: () => void
  /** 生徒の学年（ドリルの出題の範囲の初期値） */
  grade?: number | null
  drillOpen?: boolean
  /** ドリルのタスクから開いたとき */
  drillTask?: DrillTaskRef | null
  onOpenDrill?: () => void
  onDrillTask?: (task: DrillTaskRef) => void
  onDrillRecorded?: (r: DrillRecorded) => void
  onCloseDrill?: () => void
  /** 連続記録が途切れたあとの最初の起動（ホームの再開の状態） */
  resume?: boolean
  onComplete: (id: string, title: string) => void
  onCloseDone: () => void
  onGacha: () => void
  onTag: (subject: string) => void
  onSaveContent: (content: string | null) => void
  onCloseTagPanel: () => void
  onTaskTimer: (task: { id: string; subject: string; title: string }) => void
  onTagTimer: (subject: string) => void
  /** 教科のシートの「タイマーで記録する」から、教科と内容を選んで始める */
  onStartTimer?: (subject: string, content: string | null) => void
  onOpenFocus: () => void
  onPauseFocus: () => void
  onResumeFocus: () => void
  onCloseFocus: () => void
  onStartFocus: (subject: string, content: string | null, minutes: number) => void
  onStopTimer: (minutes: number | null) => void
  onCancelTimer: () => void
  /** 画面の確認用：教材のビューアーを、通信せずにこの PDF で開く */
  materialPreview?: OpenedMaterial
}

const RECORDS_OPEN_KEY = 'nobit.home.recordsOpen'

function readRecordsOpen(today: string): boolean {
  try {
    return recordsOpenFor(localStorage.getItem(RECORDS_OPEN_KEY), today)
  } catch {
    return false
  }
}

function writeRecordsOpen(today: string, open: boolean) {
  try {
    if (open) localStorage.setItem(RECORDS_OPEN_KEY, today)
    else localStorage.removeItem(RECORDS_OPEN_KEY)
  } catch {
    // 保存できなくても、開閉そのものは画面の中で続ける
  }
}

export function HomeView(p: HomeViewProps) {
  const { data, clubName, displayName, error, pending, done } = p
  const tasks = sortTasks(data.tasks)
  const week = buildWeek(data.activity, data.today, data.restDates)
  const timerRunning = data.timer !== null
  const todayCount = data.activity.find((a) => a.date === data.today)?.count ?? 0
  const state = homeStateOf({ todayCount, studyDaysTotal: data.studyDaysTotal, tasks, resume: p.resume ?? false })
  const cheer = stateCheer(state, todayCount)
  const records = todayRecords({ tasks, tags: data.tags, timers: data.timerRecords })
  const milestone = nextMilestone(data.streak.current)
  const newSupport = data.support && isNewSupport(data.support.createdAt, data.today)
  const supportText = data.support ? (data.support.kind === 'seen' ? '見たよ' : data.support.body) : ''
  const supportFrom = data.support ? `${data.support.authorName ?? 'クラブの管理者'}さんから` : ''

  const [timerPick, setTimerPick] = useState(false)
  // 15 課題の詳細（講師の課題・メモのある配信タスク）
  const [detailId, setDetailId] = useState<string | null>(null)
  const detailTask = detailId ? (tasks.find((t) => t.id === detailId) ?? null) : null
  // 課題に添えた教材のビューアー（仕様書 v2.0 12-2）
  const [materialId, setMaterialId] = useState<string | null>(null)
  const materialTask = materialId ? (tasks.find((t) => t.id === materialId) ?? null) : null
  // コインが増えたら、右上で「🪙+N」がふわっと上がって消える（どの記録で増えても同じ）
  const [coinPop, setCoinPop] = useState<{ amount: number; key: number } | null>(null)
  const prevCoins = useRef<number | null>(null)
  useEffect(() => {
    const prev = prevCoins.current
    prevCoins.current = data.coins
    if (prev === null || data.coins <= prev) return
    setCoinPop({ amount: data.coins - prev, key: Date.now() })
    const t = setTimeout(() => setCoinPop(null), 2200)
    return () => clearTimeout(t)
  }, [data.coins])
  const [recordsOpen, setRecordsOpen] = useState(() => readRecordsOpen(data.today))
  const shownRecords = visibleRecords(records, recordsOpen)
  const toggleRecords = () => {
    const next = !recordsOpen
    setRecordsOpen(next)
    writeRecordsOpen(data.today, next)
  }

  if (p.drillOpen && p.drillTask?.quizTitle) {
    return (
      <QuizTask
        userTask={{ id: p.drillTask.id, subject: p.drillTask.subject, title: p.drillTask.quizTitle }}
        onRecorded={(r) => p.onDrillRecorded?.(r)}
        onClose={() => p.onCloseDrill?.()}
      />
    )
  }

  if (materialTask?.material) {
    const t = materialTask
    // 読み終えたら、ビューアーの下から完了（クイズはクイズを解く）。完了した課題では出さない
    const action = t.completedAt
      ? null
      : t.quiz
        ? (p.onDrillTask ? { label: 'クイズを解く', onClick: () => { setMaterialId(null); p.onDrillTask?.({ id: t.id, subject: t.subject, quizTitle: t.title }) } } : null)
        : { label: pending === t.id ? '記録中…' : '読み終えたら完了', disabled: pending !== null, onClick: () => { setMaterialId(null); p.onComplete(t.id, t.title) } }
    return <MaterialViewer userTaskId={t.id} action={action} onClose={() => setMaterialId(null)} preview={p.materialPreview} />
  }

  if (p.drillOpen) {
    return (
      <Drill
        grade={p.grade}
        userTask={p.drillTask ?? null}
        onRecorded={(r) => p.onDrillRecorded?.(r)}
        onClose={() => p.onCloseDrill?.()}
      />
    )
  }

  const cheerLine = cheer && <p className="cheer"><span className="cheer-name">ノビット</span>{cheer}</p>
  const nobit = homeNobit(state, todayCount, p.justRecorded ?? null)

  const taskRows = (list: ReadonlyArray<HomeTask>) => (
    <ul className="tasks">
      {list.map((t) => (
        <li key={t.id} className={t.completedAt ? 'task is-done' : 'task'}>
          <div className="task-body">
            <span className="task-subject">
              {t.subject}
              {t.assignedBy && <>　{t.assignedBy}</>}
              {t.material && <>　教材つき</>}
              {t.drill && <>　ドリル{t.drill.category ? `　${t.drill.category}` : ''}</>}
              {t.estimatedMinutes != null && <>　<span className="nowrap">見込み<span className="num">{t.estimatedMinutes}</span>分</span></>}
              {!t.isFree && (t.rewardCoins ?? 0) > 0 && <Coin amount={t.rewardCoins ?? 0} className="task-coin" />}
            </span>
            {hasTaskDetail(t) ? (
              <button type="button" className="task-title task-open" onClick={() => setDetailId(t.id)}>
                {t.title}
                {noteFirstLine(t.note) && <span className="task-note">{noteFirstLine(t.note)}</span>}
              </button>
            ) : (
              <span className="task-title">{t.title}</span>
            )}
            {!t.completedAt && dueShort(t.dueOn, data.today) && <span className="task-due">期限　{dueShort(t.dueOn, data.today)}</span>}
          </div>
          {t.completedAt ? (
            <span className="task-time num">{timeLabel(t.completedAt)}</span>
          ) : (
            <div className="task-actions">
              {t.quiz ? (
                <button type="button" className="task-btn" disabled={pending !== null || !p.onDrillTask} onClick={() => p.onDrillTask?.({ id: t.id, subject: t.subject, quizTitle: t.title })}>
                  クイズ<span className="num task-btn-num">{t.quiz.total}</span>問
                </button>
              ) : t.drill ? (
                <button type="button" className="task-btn" disabled={pending !== null || !p.onDrillTask} onClick={() => p.onDrillTask?.({ id: t.id, subject: t.drill!.subject })}>
                  ドリル<span className="num task-btn-num">{t.drill.total}</span>問
                </button>
              ) : (
                <>
                  <button type="button" className="task-btn task-btn-sub" disabled={pending !== null || timerRunning || p.timerBusy} onClick={() => p.onTaskTimer({ id: t.id, subject: t.subject, title: t.title })}>
                    タイマー
                  </button>
                  <button type="button" className="task-btn" disabled={pending !== null} onClick={() => p.onComplete(t.id, t.title)}>
                    {pending === t.id ? '記録中…' : '完了'}
                  </button>
                </>
              )}
            </div>
          )}
        </li>
      ))}
    </ul>
  )

  // 教室からの課題：ホームにそのまま並べる（シートに隠さない）。並べるのは、まだ完了していないものだけ。
  // 完了したものは「今日の記録」に時刻で残る。残りがない日は出さない
  const left = tasksLeftLabel(tasks)
  const openTasks = tasks.filter((t) => !t.completedAt)
  const taskSection = (title: string, list: ReadonlyArray<HomeTask>, side?: string) => list.length > 0 && (
    <section className="section" aria-labelledby="today-h">
      <div className="today-head">
        <h2 id="today-h">{title}</h2>
        <span className="rec-count">{side ?? (left && <>残り <span className="num">{left.left}</span> 件</>)}</span>
      </div>
      {taskRows(list)}
    </section>
  )
  const grid = subjectGridCopy(state)

  // ホームの主役の数字「今週 ○／○日」（仕様書 v2.0 12-4）。連続日数はその横に小さく
  const headline = data.week ? weekHeadline(data.week) : null
  const weekNumber = headline && (
    <p className="week-hero" aria-label={`今週の学習 ${headline.days}日、目標 ${headline.target}日${headline.achieved ? '、達成' : ''}`}>
      <span className="week-hero-label" aria-hidden="true">今週</span>
      <span className="num week-hero-days" aria-hidden="true">{headline.days}</span>
      <span className="week-hero-of" aria-hidden="true">／<span className="num">{headline.target}</span>日</span>
      {headline.achieved && <span className="week-hero-state" aria-hidden="true">達成</span>}
    </p>
  )
  const streakSmall = <p className="week-hero-streak">連続 <span className="num">{data.streak.current}</span> 日</p>
  // 未完了の課題がある日は、最上段に「今週の課題」（再開の日は、短いものから1つだけを下に出す）
  const assignmentsOnTop = state !== 'resume' && openTasks.length > 0

  const recordList = (
    <section className="section" aria-labelledby="rec-h">
      <div className="today-head">
        <h2 id="rec-h">今日の記録</h2>
        <span className="rec-count"><span className="num">{records.length}</span> 件</span>
      </div>
      <ul className="rec-list" id="rec-list">
        {shownRecords.shown.map((r) => (
          <li key={r.key} className="rec-row">
            <span className="rec-time num">{timeLabel(r.at)}</span>
            <span className="rec-name">
              {r.name}{r.minutes !== null && <span className="rec-min"> <span className="num">{r.minutes}</span>分</span>}
              {r.seenBy && <span className="rec-seen">{r.seenBy}が見た</span>}
            </span>
            <span className="rec-kind">{r.kind}</span>
          </li>
        ))}
      </ul>
      {records.length > RECORD_PREVIEW && (
        <button type="button" className="rec-toggle" aria-expanded={recordsOpen} aria-controls="rec-list" onClick={toggleRecords}>
          {recordsOpen ? 'たたむ' : `ほか${shownRecords.hidden}件を表示`}
          <span className={recordsOpen ? 'rec-chevron is-open' : 'rec-chevron'}><IconChevron /></span>
        </button>
      )}
    </section>
  )

  const gachaLine = todayCount > 0 && !data.gachaDrawnToday && p.onGacha && (
    <button type="button" className={state === 'done' ? 'gacha-row is-filled' : 'gacha-row'} onClick={p.onGacha}>
      <span>{state === 'done' ? '今日のガチャを引く' : '今日のガチャを引ける'}</span>
      <small>無料 1回</small>
      <IconNext />
    </button>
  )

  return (
    <div className="home">
      <header className="home-head">
        <p className="muted home-sub">{dateLabel(data.today)}　{clubName ?? ''}{displayName ? `　${displayName}` : ''}{data.look?.title && <span className="home-title">{data.look.title}</span>}</p>
        <div className="home-head-side">
          {!headline && (state === 'notyet' || state === 'recording') && (
            <p className="home-streak">連続 <span className="num">{data.streak.current}</span> 日</p>
          )}
          <p className="home-wallet">
            <Coin amount={data.coins} />
            {coinPop && <span key={coinPop.key} className="coin-pop" aria-hidden="true"><Coin amount={coinPop.amount} plus look="text" /></span>}
          </p>
        </div>
      </header>

      {headline && (state === 'notyet' || state === 'recording') && (
        <div className="week-hero-row">
          {weekNumber}
          {streakSmall}
        </div>
      )}

      {assignmentsOnTop && taskSection('今週の課題', openTasks)}

      {state === 'resume' ? (
        <section className="face face-art" aria-label="おかえり">
          <div className="face-text">
            <h1 className="face-title">おかえり。</h1>
            <p className="face-lead">また、ここから<br />始めよう。</p>
            <p className="face-note">これまでのがんばりは、<br />ちゃんと残ってる。</p>
          </div>
          <Nobit mood="wave" className="face-nobit" />
        </section>
      ) : state === 'done' ? (
        <section className="face face-art" aria-label="今日のタスク">
          <div className="face-text">
            <p className="face-label">すべて完了</p>
            <h1 className="face-title is-small">今日のタスクは<br />完了！</h1>
            {cheerLine}
            {headline ? (
              <div className="week-hero-row is-face">
                {weekNumber}
                {streakSmall}
              </div>
            ) : (
              <p className="face-streak">連続 <span className="num">{data.streak.current}</span><span className="face-streak-unit">日</span></p>
            )}
          </div>
          <Nobit mood="celebrate" className="face-nobit" />
        </section>
      ) : nobit ? (
        <NobitSay mood={nobit.mood} lines={nobit.lines} background={data.look?.background ?? null} hop={nobit.mood === 'happy' && p.justRecorded != null} />
      ) : (
        cheerLine
      )}

      {newSupport && state !== 'resume' && (
        <p className="support-line"><span className="support-from">{supportFrom}</span>{supportText}</p>
      )}

      {error && <p className="error" role="alert">{error}</p>}

      {data.timer && data.timer.focusTargetSeconds != null ? (
        <FocusPanel
          timer={{ ...data.timer, focusTargetSeconds: data.timer.focusTargetSeconds }}
          busy={p.timerBusy}
          error={p.timerError}
          onPause={p.onPauseFocus}
          onResume={p.onResumeFocus}
          onStop={() => p.onStopTimer(null)}
          onCancel={p.onCancelTimer}
        />
      ) : data.timer ? (
        <TimerPanel timer={data.timer} busy={p.timerBusy} error={p.timerError} onStop={p.onStopTimer} onCancel={p.onCancelTimer} />
      ) : (
        p.timerError && <p className="error" role="alert">{p.timerError}</p>
      )}


      <SubjectGrid
        title={grid.title}
        sub={nobit ? undefined : grid.sub}
        tags={data.tags}
        pending={p.tagPending}
        timerDisabled={timerRunning || p.timerBusy || !p.onStartTimer}
        onPick={p.onTag}
        onTimer={() => setTimerPick(true)}
      />

      {p.tagPanel && (
        <TagPanel
          subject={p.tagPanel.subject}
          recordedAt={p.tagPanel.recordedAt}
          hasContent={p.tagPanel.hasContent}
          busy={p.panelBusy || p.timerBusy || timerRunning}
          error={p.panelError}
          onSaveContent={p.onSaveContent}
          onTimer={() => p.onTagTimer(p.tagPanel!.subject)}
          onClose={p.onCloseTagPanel}
        />
      )}
      {p.notice && <p className="record-notice" role="status">{p.notice}</p>}

      {state === 'resume' && taskSection('まずは短いものから', shortFirst(openTasks, 1), '見込み時間の短い順')}

      {state === 'resume' && (
        <>
          <dl className="resume-stats">
            <div>
              <dt>最長記録</dt>
              <dd><span className="num">{data.streak.longest}</span><span className="resume-unit">日</span></dd>
            </div>
            <div>
              <dt>これまでの学習</dt>
              <dd><span className="num">{data.studyDaysTotal}</span><span className="resume-unit">日</span></dd>
            </div>
          </dl>
          {data.tickets && data.tickets.balance > 0 && data.tickets.canProtectYesterday && (
            <TicketPanel info={data.tickets} busy={p.ticketBusy ?? false} error={p.ticketError ?? null} onUse={(w) => p.onUseTicket?.(w)} />
          )}
        </>
      )}

      {(state === 'recording' || state === 'done') && recordList}
      {gachaLine}

      <WeekChart
        cells={week}
        note={state === 'first' ? '記録すると、ここに毎日の棒が伸びていく。' : state === 'resume' ? BAND_NOTE : undefined}
      />

      <section className="section below" aria-label="続けるために">
        {milestone && (
          <div className="next-goal">
            <span className="next-goal-mark"><IconStar /></span>
            <div className="next-goal-main">
              <p className="next-title-text">連続{milestone.target}日</p>
              <div className="next-bar" role="progressbar" aria-valuemin={0} aria-valuemax={milestone.target} aria-valuenow={data.streak.current} aria-label="次の節目までの進み">
                <i style={{ width: `${Math.round(milestone.ratio * 100)}%` }} />
              </div>
            </div>
            <span className="next-goal-left">あと<span className="num">{milestone.remaining}</span>日</span>
          </div>
        )}
        <QuestPanel quests={questsOf({ tasks, tags: data.tags, timerSeconds: data.timerSeconds, timerSubjects: data.timerSubjects })} />
      </section>

      {data.week && (
        <WeekGoalPanel
          info={data.week}
          busy={p.weekBusy ?? false}
          error={p.weekError ?? null}
          notice={p.weekNotice ?? null}
          onSetTarget={(n) => p.onSetTarget?.(n)}
          onReward={p.onRewardGacha}
        />
      )}


      {data.tickets && state !== 'resume' && (
        <TicketPanel info={data.tickets} busy={p.ticketBusy ?? false} error={p.ticketError ?? null} onUse={(w) => p.onUseTicket?.(w)} />
      )}

      {p.onOpenDrill && (
        <button type="button" className="focus-entry drill-entry" onClick={p.onOpenDrill}>
          <span className="focus-entry-label">ドリル（四択）</span>
          <span className="focus-entry-note"><span className="num">10</span>問で記録になる</span>
        </button>
      )}

      {!timerRunning && (
        <button type="button" className="focus-entry" onClick={p.onOpenFocus}>
          <IconTimer />
          <span className="focus-entry-label">集中モード</span>
          <span className="focus-entry-note"><span className="num">15</span>・<span className="num">25</span>・<span className="num">50</span>分</span>
        </button>
      )}

      {data.support && (
        <section className="section" aria-label="クラブ管理者の応援">
          <p className="support-line"><span className="support-from">{supportFrom}</span>{supportText}</p>
        </section>
      )}

      <TabBar current="ホーム" onSelect={p.onTab} />

      {detailTask && !done && (
        <TaskDetailSheet
          task={detailTask}
          busy={pending !== null}
          timerDisabled={timerRunning || !!p.timerBusy}
          onComplete={() => { setDetailId(null); p.onComplete(detailTask.id, detailTask.title) }}
          onTimer={() => { setDetailId(null); p.onTaskTimer({ id: detailTask.id, subject: detailTask.subject, title: detailTask.title }) }}
          onQuiz={p.onDrillTask ? () => { setDetailId(null); p.onDrillTask?.({ id: detailTask.id, subject: detailTask.subject, quizTitle: detailTask.title }) } : undefined}
          onMaterial={() => { setDetailId(null); setMaterialId(detailTask.id) }}
          onClose={() => setDetailId(null)}
        />
      )}

      {timerPick && !data.timer && p.onStartTimer && (
        <TimerSheet busy={p.timerBusy} error={p.timerError} onStart={(s, c) => { setTimerPick(false); p.onStartTimer?.(s, c) }} onClose={() => setTimerPick(false)} />
      )}

      {done && (
        <CompletionSheet
          label={done.label}
          title={done.title}
          completedAt={done.completedAt}
          currentDays={done.currentDays}
          coins={done.coins}
          completedToday={done.completedToday}
          badges={done.badges}
          onGacha={done.firstOfDay ? p.onGacha : undefined}
          onClose={p.onCloseDone}
        />
      )}
      {p.focusDone && (
        <FocusDoneSheet subject={p.focusDone.subject} minutes={p.focusDone.minutes} coins={p.focusDone.coins} currentDays={p.focusDone.currentDays} badges={p.focusDone.badges} onClose={p.onCloseFocusDone} />
      )}
      {p.focusOpen && !data.timer && <TimerSheet focus busy={p.timerBusy} error={p.timerError} onStart={(s, c, m) => p.onStartFocus(s, c, m ?? 15)} onClose={p.onCloseFocus} />}
    </div>
  )
}
