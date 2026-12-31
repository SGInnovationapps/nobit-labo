import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  acquiredLabel, duplicateNote, equippedLook, GACHA_NOTE, gachaState, groupCollection, lockedByRarity, POSE_CODES, poseSrc, setLabel, tryOn,
} from '../src/home/collectionModel.ts'
import type { ItemDef, OwnedItem } from '../src/home/collectionModel.ts'

const items: ItemDef[] = [
  { id: 't1', code: 'c_t1', name: 'はじめの一歩', category: 'title', rarity: 'normal', sortOrder: 10 },
  { id: 't2', code: 'c_t2', name: 'ひらめき上手', category: 'title', rarity: 'rare', sortOrder: 20 },
  { id: 't3', code: 'c_t3', name: 'ノビットの相棒', category: 'title', rarity: 'super_rare', sortOrder: 30 },
  { id: 'b1', code: 'c_b1', name: 'ミント色の朝', category: 'background', rarity: 'normal', sortOrder: 10 },
  { id: 'g1', code: 'c_g1', name: 'ガチャ初引き', category: 'badge', rarity: 'normal', sortOrder: 10 },
]
const owned: OwnedItem[] = [
  { itemId: 't1', acquiredAt: '2026-10-09T01:00:00Z', equipped: false },
  { itemId: 't3', acquiredAt: '2026-10-08T01:00:00Z', equipped: true },
  { itemId: 'g1', acquiredAt: '2026-10-07T01:00:00Z', equipped: false },
]

test('groupCollection: カテゴリごとの所持・未獲得、レアリティの高い順', () => {
  const g = groupCollection(items, owned)
  assert.deepEqual(g.map((x) => [x.key, x.owned.length, x.total, x.locked.length]), [
    ['pose', 0, 0, 0], ['background', 0, 1, 1], ['decoration', 0, 0, 0], ['title', 2, 3, 1], ['badge', 1, 1, 0],
  ])
  assert.deepEqual(g[3].owned.map((o) => o.id), ['t3', 't1'])
})

test('equippedLook: 設定中のものだけがカードに出る', () => {
  assert.deepEqual(equippedLook(items, owned), { background: null, decoration: null, pose: null, title: 'ノビットの相棒' })
  assert.equal(equippedLook(items, owned.map((o) => ({ ...o, equipped: false }))).title, null)
})

test('lockedByRarity: 0 の段は出さない', () => {
  assert.deepEqual(lockedByRarity(groupCollection(items, owned)[3].locked), [{ rarity: 'rare', count: 1 }])
})

test('tryOn: その種類だけを置きかえる。バッジでは変わらない', () => {
  const look = { background: 'bg_starry', decoration: null, pose: null, title: 'はじめの一歩' }
  assert.deepEqual(tryOn(look, { category: 'pose', code: 'pose_jump', name: 'ジャンプ' }), { ...look, pose: 'pose_jump' })
  assert.equal(tryOn(look, { category: 'title', code: 'title_idea', name: 'ひらめき上手' }).title, 'ひらめき上手')
  assert.deepEqual(tryOn(look, { category: 'badge', code: 'badge_collector', name: 'x' }), look)
})

test('景品の code と、画面側の絵に過不足がない', () => {
  const dir = 'supabase/migrations'
  const sql = readdirSync(dir).filter((f) => /gacha|collection_items/.test(f)).map((f) => readFileSync(`${dir}/${f}`, 'utf8')).join('\n')
  const codes = (cat: string) => [...sql.matchAll(new RegExp(`\\('(\\w+)',\\s*'[^']+',\\s*'${cat}',\\s*'(?:normal|rare|super_rare)'`, 'g'))].map((m) => m[1]).sort()
  // cardArt.tsx は JSX なので、キーを文字で読む
  const art = readFileSync('src/home/cardArt.tsx', 'utf8')
  const keys = (prefix: string) => [...art.matchAll(new RegExp(`^  (${prefix}_\\w+): `, 'gm'))].map((m) => m[1]).sort()
  assert.deepEqual(keys('bg'), codes('background'))
  assert.deepEqual(keys('deco'), codes('decoration'))
  assert.deepEqual([...POSE_CODES].sort(), codes('pose'))
  assert.equal(codes('title').length, 24)
  for (const c of [null, ...POSE_CODES]) assert.ok(existsSync(`public${poseSrc(c)}`), `${c}`)
  assert.equal(poseSrc('pose_unknown'), '/nobit/card/front.webp')
})

test('gachaState: 引き済み・記録なし・引ける', () => {
  assert.equal(gachaState(0, false), 'no_record')
  assert.equal(gachaState(2, false), 'ready')
  assert.equal(gachaState(2, true), 'drawn')
  assert.ok(GACHA_NOTE.no_record.includes('1件記録'))
})

test('setLabel: バッジは設定できない', () => {
  assert.equal(setLabel('title'), '称号に設定する')
  assert.equal(setLabel('badge'), null)
})

test('acquiredLabel（JST）と duplicateNote', () => {
  assert.equal(acquiredLabel('2026-10-09T16:00:00Z'), '10月10日')
  assert.equal(duplicateNote(15), 'もう持っていたので、🪙+15 にかえました')
})

import { badgeProgressLabel, earnedOnLabel, splitBadges } from '../src/home/collectionModel.ts'
import type { BadgeRow } from '../src/home/collectionModel.ts'

const B = (code: string, rarity: BadgeRow['rarity'], goal: number, progress: number, earnedOn: string | null): BadgeRow =>
  ({ code, name: code, category: 'streak', rarity, goal, condition: '', earnedOn, progress })

test('splitBadges: 獲得はレアリティの高い順、同じなら新しい順。これからは進みの大きい順', () => {
  const { earned, upcoming } = splitBadges([
    B('a', 'normal', 3, 3, '2026-10-01'), B('b', 'rare', 7, 7, '2026-10-02'), B('c', 'normal', 1, 1, '2026-10-05'),
    B('d', 'super_rare', 30, 10, null), B('e', 'rare', 10, 9, null), B('f', 'normal', 1, 0, null),
  ])
  assert.deepEqual(earned.map((x) => x.code), ['b', 'c', 'a'])
  assert.deepEqual(upcoming.map((x) => x.code), ['e', 'd', 'f'])
})

test('badgeProgressLabel / earnedOnLabel', () => {
  assert.equal(badgeProgressLabel({ progress: 9, goal: 10 }), '9 / 10')
  assert.equal(earnedOnLabel('2026-10-04'), '10月4日')
})
