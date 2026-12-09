// 画面19 問題（学習教室の講師）：クイズの課題に使う問題を探す・選ぶ・作る。画面にも通信にも依存しない純粋な関数。
// 仕様書 v1.9 11-2。共通の問題バンク（ラボドリ由来）と、教室で作った問題（questions.owner_club_id）を使う

import { QUIZ_MAX } from './assignmentModel.ts'
import type { PickedQuestion } from './assignmentModel.ts'

export type QuestionSource = 'bank' | 'club'

export type QuizQuestion = {
  id: string
  subject: string
  grade: number | null
  category: string
  body: string
  answer: string
  distractors: string[]
  explanation: string | null
  source: QuestionSource
  /** 生徒が答えたことがあるか（答えたことのある教室の問題は直さない） */
  used: boolean
}

export type QuizCategory = { category: string; bank: number; club: number }

const str = (v: unknown): string | null => (typeof v === 'string' ? v : null)

export function parseQuestions(raw: unknown): QuizQuestion[] {
  const rows = Array.isArray(raw) ? (raw as Array<Record<string, unknown>>) : []
  return rows.map((r) => ({
    id: String(r.id),
    subject: String(r.subject ?? ''),
    grade: typeof r.grade === 'number' ? r.grade : null,
    category: String(r.category ?? ''),
    body: String(r.body ?? ''),
    answer: String(r.answer ?? ''),
    distractors: Array.isArray(r.distractors) ? (r.distractors as unknown[]).map(String) : [],
    explanation: str(r.explanation),
    source: r.source === 'club' ? 'club' : 'bank',
    used: r.used === true,
  }))
}

export function parseCategories(raw: unknown): QuizCategory[] {
  const rows = Array.isArray(raw) ? (raw as Array<Record<string, unknown>>) : []
  return rows.map((r) => ({ category: String(r.category), bank: Number(r.bank ?? 0), club: Number(r.club ?? 0) }))
}

export const SOURCE_LABEL: Record<QuestionSource, string> = { bank: '共通', club: '教室' }

/** 選ぶ・外す。選んだ順を保ち、上限を超えては選ばない */
export function togglePick(list: ReadonlyArray<PickedQuestion>, q: Pick<QuizQuestion, 'id' | 'body' | 'source'>): PickedQuestion[] {
  if (list.some((x) => x.id === q.id)) return list.filter((x) => x.id !== q.id)
  if (list.length >= QUIZ_MAX) return [...list]
  return [...list, { id: q.id, body: q.body, source: q.source }]
}

// ---- 教室の問題を作るフォーム ----

export const BODY_MAX = 400
export const CHOICE_MAX = 120
export const EXPLANATION_MAX = 400
export const CATEGORY_MAX = 60

export type QuestionDraft = {
  /** 直すときの id（null は新しく作る） */
  id: string | null
  subject: string
  category: string
  body: string
  /** 選択肢4つ。correct が正解の位置 */
  choices: [string, string, string, string]
  correct: 0 | 1 | 2 | 3
  explanation: string
}

export function emptyQuestion(subject: string, category = ''): QuestionDraft {
  return { id: null, subject, category, body: '', choices: ['', '', '', ''], correct: 0, explanation: '' }
}

export function draftFromQuestion(q: QuizQuestion): QuestionDraft {
  const choices = [q.answer, ...q.distractors.slice(0, 3)] as [string, string, string, string]
  return { id: q.id, subject: q.subject, category: q.category, body: q.body, choices, correct: 0, explanation: q.explanation ?? '' }
}

export type QuestionErrors = Partial<Record<'category' | 'body' | 'choices' | 'explanation', string>>

const len = (s: string) => [...s].length

export function validateQuestion(d: QuestionDraft): QuestionErrors {
  const e: QuestionErrors = {}
  const cat = d.category.trim()
  if (cat === '') e.category = '単元を入れてください'
  else if (len(cat) > CATEGORY_MAX) e.category = `単元は${CATEGORY_MAX}字までです`
  const body = d.body.trim()
  if (body === '') e.body = '問題文を入れてください'
  else if (len(body) > BODY_MAX) e.body = `問題文は${BODY_MAX}字までです`
  const cs = d.choices.map((c) => c.trim())
  if (cs.some((c) => c === '')) e.choices = '選択肢を4つとも入れてください'
  else if (new Set(cs).size !== 4) e.choices = '同じ選択肢が2つあります'
  else if (cs.some((c) => len(c) > CHOICE_MAX)) e.choices = `選択肢は${CHOICE_MAX}字までです`
  if (len(d.explanation.trim()) > EXPLANATION_MAX) e.explanation = `解説は${EXPLANATION_MAX}字までです`
  return e
}

/** save_club_question() に渡す値（正解を先頭に、ほかを誤答に） */
export function questionParams(clubId: string, d: QuestionDraft) {
  const cs = d.choices.map((c) => c.trim())
  return {
    p_club_id: clubId,
    p_id: d.id,
    p_subject: d.subject,
    p_category: d.category.trim(),
    p_body: d.body.trim(),
    p_answer: cs[d.correct],
    p_distractors: cs.filter((_, i) => i !== d.correct),
    p_explanation: d.explanation.trim() === '' ? null : d.explanation.trim(),
  }
}

/** 文字で探す（画面の中で絞る。DB でも同じ条件で探す） */
export function matchesSearch(q: Pick<QuizQuestion, 'body' | 'answer'>, search: string): boolean {
  const s = search.trim()
  return s === '' || q.body.includes(s) || q.answer.includes(s)
}

/** 問題の文の、下線の印（<u>…</u>）を外した見出し */
export function plainBody(body: string): string {
  return body.replace(/<\/?u>/gi, '')
}

/** DB から返る値の言い換え */
export function questionErrorMessage(e: unknown): string {
  const m = e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : ''
  if (m.includes('question_in_use')) return '生徒が答えたことのある問題は直せません。新しい問題として作ってください。'
  if (m.includes('invalid_choices')) return '選択肢を4つ、ちがう言葉で入れてください。'
  if (m.includes('forbidden')) return 'この操作はできません。'
  return '保存できませんでした。入力と通信を確認して、もう一度お試しください。'
}
