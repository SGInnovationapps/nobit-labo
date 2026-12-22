import { Coin } from './Coin'
import type { HomeTask } from './homeModel'

type Props = {
  task: HomeTask
  busy: boolean
  timerDisabled: boolean
  onComplete: () => void
  onTimer: () => void
  /** クイズの課題を始める（続きから） */
  onQuiz?: () => void
  /** 添えた教材を開く（仕様書 v2.0 12-2） */
  onMaterial?: () => void
  onClose: () => void
}

function dueText(date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  const w = '日月火水木金土'[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]
  return `${m}月${d}日（${w}）まで`
}

/**
 * 15 課題の詳細（仕様書 v1.9 11-2）：出した人・期限・見込み・ごほうびと、メモの全文。
 * 完了報告はホームの行と同じく1回押すだけ。クイズの課題は、全問に答えたら完了（正解数は問わない）
 */
export function TaskDetailSheet({ task, busy, timerDisabled, onComplete, onTimer, onQuiz, onMaterial, onClose }: Props) {
  return (
    <div className="sheet-backdrop">
      <div className="sheet sheet-form task-detail" role="dialog" aria-modal="true" aria-labelledby="task-detail-title">
        <button type="button" className="task-detail-back" onClick={onClose}>‹ ホーム</button>
        <p className="task-detail-kind">{task.subject}・{task.quiz ? '4択クイズ' : task.assignedBy ? '課題' : 'タスク'}</p>
        <h2 id="task-detail-title" className="sheet-title task-detail-title">{task.title}</h2>
        <dl className="task-detail-meta">
          {task.assignedBy && <div><dt>出した人</dt><dd>{task.assignedBy}</dd></div>}
          {task.dueOn && <div><dt>期限</dt><dd>{dueText(task.dueOn)}</dd></div>}
          {task.quiz && <div><dt>問題</dt><dd><span className="num">{task.quiz.total}</span> 問</dd></div>}
          {task.estimatedMinutes != null && <div><dt>見込み</dt><dd><span className="num">{task.estimatedMinutes}</span> 分</dd></div>}
          {(task.rewardCoins ?? 0) > 0 && <div><dt>ごほうび</dt><dd><Coin amount={task.rewardCoins ?? 0} /></dd></div>}
        </dl>

        {task.note && (
          <section className="task-detail-note" aria-labelledby="task-note-h">
            <h3 id="task-note-h">{task.assignedBy ? `${task.assignedBy}からのメモ` : 'メモ'}</h3>
            {task.note.split('\n').map((line, i) => (line.trim() === '' ? null : <p key={i}>{line}</p>))}
          </section>
        )}

        {task.material && onMaterial && (
          <section className="task-detail-material" aria-labelledby="task-material-h">
            <h3 id="task-material-h">教材</h3>
            <button type="button" className="task-material-open" onClick={onMaterial}>
              <span className="task-material-title">{task.material.title}</span>
              <span className="task-material-note">{task.material.opened ? '続きから読む' : 'PDF を開く'}</span>
            </button>
          </section>
        )}

        {task.completedAt ? (
          <p className="sheet-note">
            完了しました{task.seenBy ? `。${task.seenBy}が見た` : ''}
          </p>
        ) : task.quiz ? (
          <>
            <button type="button" className="btn btn-primary" disabled={busy || !onQuiz} onClick={onQuiz}>クイズを解く</button>
            <p className="sheet-note">全問に答えたら完了です。途中で閉じても、続きから解けます。</p>
          </>
        ) : (
          <>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={onComplete}>{busy ? '記録中…' : '完了'}</button>
            <button type="button" className="btn btn-secondary" disabled={busy || timerDisabled} onClick={onTimer}>タイマーで測ってから完了</button>
            <p className="sheet-note">完了すると、今日の記録に時刻で残ります。</p>
          </>
        )}
      </div>
    </div>
  )
}
