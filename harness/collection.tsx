import { createRoot } from 'react-dom/client'
import '../src/styles.css'
import { CollectionView } from '../src/home/Collection'
import { ContactSettingView } from '../src/home/ContactSetting'
import type { CollectionData, GachaResult } from '../src/home/collectionApi'
import type { ItemDef } from '../src/home/collectionModel'
import { MyCard } from '../src/home/MyCard'
import { POSE_CODES } from '../src/home/collectionModel'
import { CompletionSheet } from '../src/home/CompletionSheet'
import { buildBand } from '../src/home/homeModel'

// 景品はマイグレーションから読む（画面と DB の過不足が見える）
import gachaSql from '../supabase/migrations/20261010180000_gacha.sql?raw'
import moreSql from '../supabase/migrations/20261231100000_collection_items.sql?raw'
const items: ItemDef[] = [...(gachaSql + moreSql).matchAll(/\('(\w+)',\s*'([^']+)',\s*'(pose|title|background|decoration|badge)',\s*'(\w+)',\s*(\d+)\)/g)]
  .map(([, id, name, category, rarity, n]) => ({ id, code: id, name, category, rarity, sortOrder: Number(n) }) as ItemDef)
const own = (ids: string[], on: string[]) => ids.map((itemId, i) => ({ itemId, acquiredAt: `2026-10-${String(9 - (i % 8)).padStart(2, '0')}T01:00:00Z`, equipped: on.includes(itemId) }))
const many = own(['pose_wave', 'pose_study', 'pose_star', 'pose_smile', 'pose_commute', 'bg_sunset_note', 'bg_starry', 'bg_blackboard', 'bg_pale_sky', 'deco_sprout', 'deco_tape', 'deco_star', 'title_first_step', 'title_landing', 'title_partner', 'badge_first_draw'], ['pose_star', 'bg_starry', 'deco_star', 'title_partner'])

const base: CollectionData = {
  streak: { current: 12, longest: 21 }, coins: 240, items,
  owned: [
    { itemId: 'title_first_step', acquiredAt: '2026-10-05T01:00:00Z', equipped: false },
    { itemId: 'title_partner', acquiredAt: '2026-10-08T01:00:00Z', equipped: true },
    { itemId: 'bg_sunset_note', acquiredAt: '2026-10-09T01:00:00Z', equipped: false },
    { itemId: 'badge_first_draw', acquiredAt: '2026-10-04T01:00:00Z', equipped: false },
  ],
  recordsToday: 2, drawnToday: false, extraDrawnToday: false,
  badges: [
    { code: 'streak_3', name: '3日連続', category: 'streak', rarity: 'normal', goal: 3, condition: '3日連続で学習を記録する', earnedOn: '2026-10-04', progress: 3 },
    { code: 'streak_7', name: '7日連続', category: 'streak', rarity: 'rare', goal: 7, condition: '7日連続で学習を記録する', earnedOn: '2026-10-08', progress: 7 },
    { code: 'subject_eng', name: '英語のはじめて', category: 'subject', rarity: 'normal', goal: 1, condition: '英語を初めて記録する', earnedOn: '2026-10-01', progress: 1 },
    { code: 'streak_30', name: '30日連続', category: 'streak', rarity: 'super_rare', goal: 30, condition: '30日連続で学習を記録する', earnedOn: null, progress: 21 },
    { code: 'focus_10', name: '集中のつみかさね', category: 'action', rarity: 'rare', goal: 10, condition: '15分集中を10回達成する', earnedOn: null, progress: 9 },
    { code: 'focus_first', name: '15分チャレンジャー', category: 'action', rarity: 'normal', goal: 1, condition: '15分集中を初めて達成する', earnedOn: null, progress: 0 },
    { code: 'mission_join', name: 'クラブミッション参加', category: 'event', rarity: 'normal', goal: 1, condition: 'クラブミッションに初めて参加する', earnedOn: null, progress: 0 },
  ],
}
const everything = own(items.map((i) => i.id), [])
const none = { ...base, owned: [], recordsToday: 0, badges: base.badges.map((b) => ({ ...b, earnedOn: null, progress: 0 })) }
const props = {
  displayName: '表示名', grade: 8, error: null, gachaOpen: false, result: null, equipped: false, busy: false, gachaError: null,
  onOpenGacha() {}, onCloseGacha() {}, onDraw() {}, onEquip() {}, onEquipOwned() {}, onTab() {}, onOpenExtra() {}, onDrawExtra() {},
}
const res = (o: Partial<GachaResult>): GachaResult => ({
  itemId: 'x', name: 'ひらめき上手', category: 'title', rarity: 'rare', duplicate: false, coinsGranted: 0, drawnAt: '2026-10-10T01:00:00Z', ...o,
})
const cells = buildBand([{ date: '2026-10-08', count: 2 }, { date: '2026-10-09', count: 3 }], '2026-10-09', 14, [])
const screens: Record<string, JSX.Element> = {
  sheet_badge: <CompletionSheet label="バッジ獲得" title="数学を記録" completedAt="2026-10-09T08:05:00Z" cells={cells} currentDays={4} completedToday={2} badges={['数学のはじめて']} onClose={() => {}} />,
  many: <CollectionView {...props} data={{ ...base, owned: many }} />,
  tab_bg: <CollectionView {...props} data={{ ...base, owned: many }} initialTab="background" />,
  tab_deco: <CollectionView {...props} data={{ ...base, owned: many }} initialTab="decoration" />,
  tab_title: <CollectionView {...props} data={{ ...base, owned: many }} initialTab="title" />,
  tab_badge: <CollectionView {...props} data={{ ...base, owned: many }} initialTab="badge" />,
  tryon: <CollectionView {...props} data={{ ...base, owned: many }} openItem="bg_sunset_note" />,
  win_pose: <CollectionView {...props} data={base} gachaOpen result={res({ itemId: 'pose_gift', name: 'とびだすプレゼント', category: 'pose', rarity: 'super_rare' })} />,
  win_bg: <CollectionView {...props} data={base} gachaOpen result={res({ itemId: 'bg_library', name: '図書室の午後', category: 'background' })} />,
  cards: <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 350px)', gap: 12 }}>
    {items.filter((i) => i.category === 'background').map((b, n) => <MyCard key={b.id} look={{ background: b.code, decoration: items.filter((i) => i.category === 'decoration')[n].code, pose: POSE_CODES[n + 6], title: items.filter((i) => i.category === 'title')[n * 2].name }} name="表示名" grade="中2" streakDays={12} />)}
  </div>,
  all_pose: <CollectionView {...props} data={{ ...base, owned: everything }} />,
  all_deco: <CollectionView {...props} data={{ ...base, owned: everything }} initialTab="decoration" />,
  ready: <CollectionView {...props} data={base} footer={<ContactSettingView allowed onChange={() => {}} busy={false} error={null} />} />,
  contact_off: <CollectionView {...props} data={base} footer={<ContactSettingView allowed={false} onChange={() => {}} busy={false} error={null} />} />,
  norecord: <CollectionView {...props} data={{ ...base, recordsToday: 0 }} />,
  drawn: <CollectionView {...props} data={{ ...base, drawnToday: true }} />,
  empty: <CollectionView {...props} data={none} />,
  before: <CollectionView {...props} data={base} gachaOpen />,
  rare: <CollectionView {...props} data={base} gachaOpen result={res({})} />,
  super: <CollectionView {...props} data={base} gachaOpen result={res({ rarity: 'super_rare', name: 'ノビットの相棒' })} />,
  dup: <CollectionView {...props} data={base} gachaOpen result={res({ rarity: 'normal', name: 'ガチャ初引き', category: 'badge', duplicate: true, coinsGranted: 5 })} />,
}
createRoot(document.getElementById('root')!).render(<div className="shell">{screens[location.hash.slice(1)]}</div>)
