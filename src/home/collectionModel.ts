// コレクション（04）とガチャ（05）の表示ロジック。画面にも通信にも依存しない純粋な関数。

export type Category = 'pose' | 'title' | 'background' | 'decoration' | 'badge'
export type Rarity = 'normal' | 'rare' | 'super_rare'

export const CATEGORIES: ReadonlyArray<{ key: Category; label: string }> = [
  { key: 'pose', label: 'すがた' },
  { key: 'background', label: '背景' },
  { key: 'decoration', label: '装飾' },
  { key: 'title', label: '称号' },
  { key: 'badge', label: 'ガチャ限定バッジ' },
]

export const RARITY_LABEL: Record<Rarity, string> = { normal: 'ノーマル', rare: 'レア', super_rare: 'スーパーレア' }

/** ガチャの出る確率の表示（仕様書 5-6：ノーマル70%・レア25%・スーパーレア5%） */
export const GACHA_ODDS = '出る確率　ノーマル70%・レア25%・スーパーレア5%'

/** ガチャの演出で、カプセルと光の色をレアリティで変える（ノーマル＝ミント、レア＝紫、スーパーレア＝金の光） */
export function capsuleColor(rarity: Rarity): { top: string; glow: string } {
  if (rarity === 'super_rare') return { top: '#ffd45e', glow: 'rgba(255, 212, 94, 0.85)' }
  if (rarity === 'rare') return { top: '#9b8afb', glow: 'rgba(155, 138, 251, 0.7)' }
  return { top: '#38cda1', glow: 'rgba(56, 205, 161, 0.55)' }
}

export type ItemDef = { id: string; code: string; name: string; category: Category; rarity: Rarity; sortOrder: number }
export type OwnedItem = { itemId: string; acquiredAt: string; equipped: boolean }

export type CollectionGroup = {
  key: Category
  label: string
  total: number
  owned: OwnedView[]
  /** 未獲得のもの（名前は画面に出さない）。レアリティの低い順 */
  locked: ItemDef[]
}
export type OwnedView = { id: string; code: string; category: Category; name: string; rarity: Rarity; acquiredAt: string; equipped: boolean }

const RARITY_ORDER: Record<Rarity, number> = { super_rare: 0, rare: 1, normal: 2 }

/** カテゴリごとの所持と未獲得。所持は、レアリティの高い順、同じなら新しい順 */
export function groupCollection(items: ReadonlyArray<ItemDef>, owned: ReadonlyArray<OwnedItem>): CollectionGroup[] {
  const ownedMap = new Map(owned.map((o) => [o.itemId, o]))
  return CATEGORIES.map(({ key, label }) => {
    const defs = items.filter((i) => i.category === key)
    const mine = defs
      .filter((d) => ownedMap.has(d.id))
      .map((d) => {
        const o = ownedMap.get(d.id)!
        return { id: d.id, code: d.code, category: key, name: d.name, rarity: d.rarity, acquiredAt: o.acquiredAt, equipped: o.equipped }
      })
      .sort((a, b) => RARITY_ORDER[a.rarity] - RARITY_ORDER[b.rarity] || b.acquiredAt.localeCompare(a.acquiredAt))
    const locked = defs
      .filter((d) => !ownedMap.has(d.id))
      .sort((a, b) => RARITY_ORDER[b.rarity] - RARITY_ORDER[a.rarity] || a.sortOrder - b.sortOrder)
    return { key, label, total: defs.length, owned: mine, locked }
  })
}

/** 未獲得の数を、レアリティごとに（0 の段は出さない） */
export function lockedByRarity(locked: ReadonlyArray<ItemDef>): { rarity: Rarity; count: number }[] {
  return (['normal', 'rare', 'super_rare'] as const)
    .map((rarity) => ({ rarity, count: locked.filter((d) => d.rarity === rarity).length }))
    .filter((r) => r.count > 0)
}

/** マイカードの見た目。背景・装飾・すがたは景品の code、称号は名前。設定していなければ null */
export type CardLook = { background: string | null; decoration: string | null; pose: string | null; title: string | null }

export const EMPTY_LOOK: CardLook = { background: null, decoration: null, pose: null, title: null }

/** その景品を合わせた見た目（ためし見）。バッジは変わらない */
export function tryOn(look: CardLook, item: { category: Category; code: string; name: string }): CardLook {
  if (item.category === 'badge') return look
  return { ...look, [item.category]: item.category === 'title' ? item.name : item.code }
}

/** 設定中の景品から、マイカードの見た目を作る */
export function equippedLook(items: ReadonlyArray<ItemDef>, owned: ReadonlyArray<OwnedItem>): CardLook {
  return owned.filter((o) => o.equipped).reduce<CardLook>((look, o) => {
    const item = items.find((i) => i.id === o.itemId)
    return item ? tryOn(look, item) : look
  }, EMPTY_LOOK)
}

/** すがたの画像（public/nobit/card/、480px）。正面は全員がはじめから使える */
export const POSE_CODES: ReadonlyArray<string> = [
  'pose_wave', 'pose_smile', 'pose_surprised', 'pose_side', 'pose_back', 'pose_sleepy', 'pose_commute', 'pose_break', 'pose_laptop',
  'pose_wink', 'pose_motivated', 'pose_jump', 'pose_study', 'pose_cheer', 'pose_coin', 'pose_star', 'pose_celebrate', 'pose_gift',
]
export function poseSrc(code: string | null): string {
  return `/nobit/card/${code && POSE_CODES.includes(code) ? code.slice('pose_'.length) : 'front'}.webp`
}

export type GachaState = 'ready' | 'no_record' | 'drawn'

/** 今日引けるか。引き済み、その日の学習記録がない、引ける */
export function gachaState(recordsToday: number, drawnToday: boolean): GachaState {
  if (drawnToday) return 'drawn'
  return recordsToday > 0 ? 'ready' : 'no_record'
}

export const GACHA_NOTE: Record<GachaState, string> = {
  ready: '今日の無料ガチャが引けます。',
  no_record: '今日の学習を1件記録すると、無料ガチャが引けます。',
  drawn: '今日の無料ガチャは引きました。次は、あすの0:00からです。',
}

/** ガチャのシートで引くもの：毎日の無料か、週の目標のごほうびか */
export type GachaMode = 'free' | 'reward'

/** 週の目標のごほうびの説明。先週の分は、今週の日曜まで */
export function rewardGachaNote(rewardWeek: string | null, thisWeek: string): string {
  return rewardWeek !== null && rewardWeek < thisWeek
    ? '先週の目標を達成した分です。今週の日曜まで、1回無料で引けます。'
    : '今週の目標を達成しました。1回無料で引けます（コインは使いません）。'
}

const SET_LABEL: Record<Category, string | null> = {
  pose: 'このすがたにする', title: '称号に設定する', background: '背景に設定する', decoration: '装飾に設定する', badge: null,
}

/** 結果の画面の「設定する」ボタンの文言。バッジは設定できない */
export function setLabel(category: Category): string | null {
  return SET_LABEL[category]
}

export function categoryLabel(category: Category): string {
  return CATEGORIES.find((c) => c.key === category)?.label ?? ''
}

/** 獲得日の表示（10月10日）。JST */
export function acquiredLabel(iso: string): string {
  const t = new Date(new Date(iso).getTime() + 9 * 3_600_000).toISOString()
  return `${Number(t.slice(5, 7))}月${Number(t.slice(8, 10))}日`
}

/** 重複したときの案内 */
export function duplicateNote(coins: number): string {
  return `もう持っていたので、🪙+${coins} にかえました`
}

/** ［仮］v1.7：無料の1回のあと、コインで追加の1回（1日1回まで、学習記録がある日だけ） */
export const EXTRA_GACHA_COST = 30
export type ExtraState = 'locked' | 'ready' | 'poor' | 'drawn'

export function extraGachaState(freeDrawn: boolean, extraDrawn: boolean, coins: number): ExtraState {
  if (!freeDrawn) return 'locked'
  if (extraDrawn) return 'drawn'
  return coins >= EXTRA_GACHA_COST ? 'ready' : 'poor'
}

export const EXTRA_NOTE: Record<ExtraState, string> = {
  locked: `無料ガチャを引くと、🪙${EXTRA_GACHA_COST} でもう1回引けます（1日1回まで）。`,
  ready: `🪙${EXTRA_GACHA_COST} で、もう1回引けます（1日1回まで）。`,
  poor: `追加ガチャは🪙${EXTRA_GACHA_COST} です。コインを集めると引けます。`,
  drawn: '今日の追加ガチャは引きました。',
}

// ---- 条件でもらえるバッジ（仕様書 5-4）。ガチャの景品のバッジとは別 ----

export type BadgeCategory = 'streak' | 'subject' | 'action' | 'event'
export type BadgeRow = {
  code: string; name: string; category: BadgeCategory; rarity: Rarity
  goal: number; condition: string
  /** 獲得日（YYYY-MM-DD）。未獲得は null */
  earnedOn: string | null
  progress: number
}

export const BADGE_CATEGORY_LABEL: Record<BadgeCategory, string> = { streak: 'ストリーク', subject: '教科', action: '行動', event: 'イベント' }

/** 獲得したもの（レアリティの高い順、同じなら新しい順）と、これから（進みの大きい順） */
export function splitBadges(rows: ReadonlyArray<BadgeRow>): { earned: BadgeRow[]; upcoming: BadgeRow[] } {
  const earned = rows
    .filter((r) => r.earnedOn !== null)
    .sort((a, b) => RARITY_ORDER[a.rarity] - RARITY_ORDER[b.rarity] || (b.earnedOn ?? '').localeCompare(a.earnedOn ?? ''))
  const upcoming = rows
    .filter((r) => r.earnedOn === null)
    .sort((a, b) => b.progress / b.goal - a.progress / a.goal || a.goal - b.goal)
  return { earned, upcoming }
}

/** 未獲得の進み具合（例：集中 9 / 10回 のような「9 / 10」） */
export function badgeProgressLabel(r: Pick<BadgeRow, 'progress' | 'goal'>): string {
  return `${r.progress} / ${r.goal}`
}

/** 獲得日（YYYY-MM-DD）の表示。10月10日 */
export function earnedOnLabel(date: string): string {
  return `${Number(date.slice(5, 7))}月${Number(date.slice(8, 10))}日`
}
