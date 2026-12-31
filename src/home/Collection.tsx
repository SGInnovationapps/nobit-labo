import { useCallback, useEffect, useState } from 'react'
import { gradeLabel } from '../lib/steps'
import { drawGacha, drawGachaExtra, drawGachaReward, equipItem, GachaError, loadCollection } from './collectionApi'
import type { CollectionData, GachaResult } from './collectionApi'
import { acquiredLabel, badgeProgressLabel, BADGE_CATEGORY_LABEL, earnedOnLabel, equippedLook, EXTRA_NOTE, extraGachaState, GACHA_NOTE, gachaState, groupCollection, lockedByRarity, RARITY_LABEL, rewardGachaNote, splitBadges } from './collectionModel'
import type { Category, CollectionGroup, GachaMode, OwnedView } from './collectionModel'
import { ItemArt } from './ItemArt'
import { ItemSheet } from './ItemSheet'
import { MyCard } from './MyCard'
import { GachaSheet } from './GachaSheet'
import { Coin } from './Coin'
import { ContactSetting } from './ContactSetting'
import { TabBar } from './TabBar'
import type { Tab } from './TabBar'

type Props = {
  displayName: string | null
  grade: number | null
  onTab: (tab: Tab) => void
  /** ホームから「今日のガチャを引く」（free）・「ごほうびのガチャを引く」（reward）で来たとき、ガチャを開いた状態で始める */
  autoGacha?: GachaMode | null
  onAutoGacha?: () => void
}

const FAIL = '通信できませんでした。通信を確認して、もう一度お試しください。'

/** コレクション（04）：読み込みとガチャの操作 */
export function Collection({ displayName, grade, onTab, autoGacha = null, onAutoGacha }: Props) {
  const [data, setData] = useState<CollectionData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [gachaOpen, setGachaOpen] = useState(false)
  const [mode, setMode] = useState<GachaMode>('free')
  // コレクションの「追加で引く」から開いたときは、シートを開いてすぐ追加ガチャの演出を始める
  const [startExtra, setStartExtra] = useState(false)
  const [result, setResult] = useState<GachaResult | null>(null)
  const [equipped, setEquipped] = useState(false)
  const [busy, setBusy] = useState(false)
  const [gachaError, setGachaError] = useState<string | null>(null)
  // ためし見で開いている景品
  const [openItem, setOpenItem] = useState<string | null>(null)
  const [itemError, setItemError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setData(await loadCollection())
    } catch (e) {
      console.error(e)
      setError('読み込めませんでした。通信を確認して、もう一度お試しください。')
    }
  }, [])
  useEffect(() => { void load() }, [load])
  useEffect(() => {
    if (!autoGacha || !data) return
    const ok = autoGacha === 'reward'
      ? data.weeklyReward?.available === true
      : gachaState(data.recordsToday, data.drawnToday) === 'ready'
    if (ok) { setMode(autoGacha); setResult(null); setGachaError(null); setGachaOpen(true) }
    onAutoGacha?.()
  }, [autoGacha, data, onAutoGacha])

  async function onDraw(kind: 'free' | 'extra' | 'reward') {
    setBusy(true)
    setGachaError(null)
    try {
      setResult(await (kind === 'extra' ? drawGachaExtra() : kind === 'reward' ? drawGachaReward() : drawGacha()))
      setEquipped(false)
      await load()
    } catch (e) {
      console.error(e)
      const code = e instanceof GachaError ? e.code : 'other'
      setGachaError(
        code === 'no_record_today' ? '今日の学習を1件記録すると、引けます。'
        : code === 'already_drawn' ? '今日はもう引きました。次は、あすの0:00からです。'
        : code === 'already_drawn_extra' ? '今日の追加ガチャは、もう引きました。'
        : code === 'not_enough_coins' ? 'コインが足りません。'
        : code === 'no_weekly_reward' ? 'ごほうびのガチャは、もう引きました。'
        : code === 'free_draw_first' ? '先に、今日の無料ガチャを引いてください。' : FAIL,
      )
    } finally {
      setBusy(false)
    }
  }

  async function onEquip() {
    if (!result) return
    setBusy(true)
    setGachaError(null)
    try {
      setEquipped(await equipItem(result.itemId))
      await load()
    } catch (e) {
      console.error(e)
      setGachaError(FAIL)
    } finally {
      setBusy(false)
    }
  }

  /** ためし見から設定する・外す。できたら閉じて、先頭のマイカードに反映する */
  async function onEquipOwned(id: string) {
    setBusy(true)
    setItemError(null)
    try {
      await equipItem(id)
      await load()
      setOpenItem(null)
      window.scrollTo({ top: 0 })
    } catch (e) {
      console.error(e)
      setItemError(FAIL)
    } finally {
      setBusy(false)
    }
  }

  return (
    <CollectionView
      displayName={displayName}
      grade={grade}
      data={data}
      error={error}
      gachaOpen={gachaOpen}
      mode={mode}
      result={result}
      equipped={equipped}
      busy={busy}
      gachaError={gachaError}
      onOpenGacha={() => { setMode('free'); setResult(null); setGachaError(null); setGachaOpen(true) }}
      onOpenReward={() => { setMode('reward'); setResult(null); setGachaError(null); setGachaOpen(true) }}
      onCloseGacha={() => { setGachaOpen(false); setStartExtra(false) }}
      onDraw={() => void onDraw(mode)}
      onDrawExtra={() => { setMode('free'); void onDraw('extra') }}
      onOpenExtra={() => { setMode('free'); setResult(null); setGachaError(null); setStartExtra(true); setGachaOpen(true) }}
      startExtra={startExtra}
      onEquip={() => void onEquip()}
      onEquipOwned={(id) => void onEquipOwned(id)}
      openItem={openItem}
      itemError={itemError}
      onOpenItem={(id) => { setItemError(null); setOpenItem(id) }}
      onTab={onTab}
      footer={<ContactSetting />}
    />
  )
}

type ViewProps = {
  displayName: string | null
  grade: number | null
  data: CollectionData | null
  error: string | null
  gachaOpen: boolean
  /** シートで引くのが、毎日の無料か、週の目標のごほうびか */
  mode?: GachaMode
  result: GachaResult | null
  equipped: boolean
  busy: boolean
  gachaError: string | null
  onOpenGacha: () => void
  onOpenReward?: () => void
  onCloseGacha: () => void
  onDraw: () => void
  onDrawExtra: () => void
  onOpenExtra: () => void
  /** シートを開いてすぐ、追加ガチャを引く */
  startExtra?: boolean
  onEquip: () => void
  onEquipOwned: (itemId: string) => void
  /** ためし見で開いている景品（なければ null） */
  openItem?: string | null
  itemError?: string | null
  onOpenItem?: (itemId: string | null) => void
  /** 最初に開くタブ（画面の確認用） */
  initialTab?: Category
  onTab: (tab: Tab) => void
  /** 一覧の下に置くもの（連絡の受け取り設定） */
  footer?: React.ReactNode
}

export function CollectionView(p: ViewProps) {
  const { data } = p
  const groups = data ? groupCollection(data.items, data.owned) : []
  const state = data ? gachaState(data.recordsToday, data.drawnToday) : 'drawn'
  const extra = data ? extraGachaState(data.drawnToday, data.extraDrawnToday, data.coins) : 'locked'
  const look = data ? equippedLook(data.items, data.owned) : null
  const badges = data ? splitBadges(data.badges) : { earned: [], upcoming: [] }
  // タブの数：バッジは、条件でもらえるものとガチャ限定を合わせる。景品がまだない分類（反映前の DB）は出さない
  const tabs = groups
    .map((g) => g.key === 'badge'
      ? { key: g.key, label: 'バッジ', owned: g.owned.length + badges.earned.length, total: g.total + (data?.badges.length ?? 0) }
      : { key: g.key, label: g.label, owned: g.owned.length, total: g.total })
    .filter((t) => t.total > 0)
  const [picked, setPicked] = useState<Category>(p.initialTab ?? 'pose')
  const tab = tabs.some((t) => t.key === picked) ? picked : tabs[0]?.key
  const group = groups.find((g) => g.key === tab)
  const ownedTotal = tabs.reduce((n, t) => n + t.owned, 0)
  const total = tabs.reduce((n, t) => n + t.total, 0)
  const opened = p.openItem ? groups.flatMap((g) => g.owned).find((o) => o.id === p.openItem) : undefined
  const grade = p.grade ? gradeLabel(p.grade) : null

  return (
    <div className="home collection">
      <header className="home-head">
        <h1 className="brand">コレクション</h1>
        {data && <p className="home-wallet"><Coin amount={data.coins} /></p>}
      </header>

      {p.error && <p className="error" role="alert">{p.error}</p>}
      {!data && !p.error && <p className="muted" role="status">読み込み中…</p>}

      {data && look && (
        <>
          <MyCard look={look} name={p.displayName} grade={grade} streakDays={data.streak.current} />
          <p className="muted mycard-note">最長 <span className="num">{data.streak.longest}</span> 日　景品を選ぶと、カードが変わります。</p>

          <section className="section" aria-labelledby="gacha-h">
            <h2 id="gacha-h">ガチャ</h2>
            <p className="muted">{GACHA_NOTE[state]}</p>
            {state !== 'drawn' && (
              <button type="button" className="btn btn-primary coll-btn" disabled={state !== 'ready'} onClick={p.onOpenGacha}>無料ガチャを引く</button>
            )}
            {data.weeklyReward?.available && (
              <div className="coll-sub">
                <p className="muted">{rewardGachaNote(data.weeklyReward.week, data.weeklyReward.thisWeek)}</p>
                <button type="button" className="btn btn-primary coll-btn" disabled={p.busy || !p.onOpenReward} onClick={p.onOpenReward}>
                  ごほうびのガチャを引く
                </button>
              </div>
            )}
            <div className="coll-sub">
              <p className="muted">{EXTRA_NOTE[extra]}</p>
              {extra === 'ready' && (
                <button type="button" className="btn btn-secondary coll-btn" disabled={p.busy} onClick={p.onOpenExtra}>追加で引く</button>
              )}
            </div>
          </section>

          <section className="section" aria-labelledby="coll-h">
            <div className="today-head">
              <h2 id="coll-h">集めたもの</h2>
              <p className="coll-total"><span className="num">{ownedTotal}</span> / <span className="num">{total}</span></p>
            </div>
            <div className="coll-tabs" role="group" aria-label="種類">
              {tabs.map((t) => (
                <button key={t.key} type="button" className="coll-tab" aria-pressed={t.key === tab} onClick={() => setPicked(t.key)}>
                  {t.label}<span className="num">{t.owned}/{t.total}</span>
                </button>
              ))}
            </div>
            {tab === 'badge' ? <BadgeTab badges={badges} gacha={group} /> : group && <ItemTiles group={group} onOpen={(id) => p.onOpenItem?.(id)} />}
          </section>
        </>
      )}

      {data && look && opened && (
        <ItemSheet
          item={opened} look={look} name={p.displayName} grade={grade} streakDays={data.streak.current}
          busy={p.busy} error={p.itemError ?? null}
          onEquip={() => p.onEquipOwned(opened.id)} onClose={() => p.onOpenItem?.(null)}
        />
      )}
      {p.gachaOpen && (
        <GachaSheet mode={p.mode ?? 'free'} startExtra={p.startExtra ?? false} result={p.result} itemCode={data?.items.find((i) => i.id === p.result?.itemId)?.code} equipped={p.equipped} busy={p.busy} error={p.gachaError} onDraw={p.onDraw} extra={extra} onDrawExtra={p.onDrawExtra} onEquip={p.onEquip} onClose={p.onCloseGacha} />
      )}
      {p.data && p.footer}
      <TabBar current="コレクション" onSelect={p.onTab} />
    </div>
  )
}

/** すがた・背景・装飾・称号：手に入れたものを先に、まだのものは伏せて並べる。押すと、ためし見が開く */
function ItemTiles({ group, onOpen }: { group: CollectionGroup; onOpen: (id: string) => void }) {
  const wide = group.key === 'title'
  return (
    <>
      {group.owned.length === 0 && <p className="muted">まだありません。ガチャで手に入ります。</p>}
      <ul className={wide ? 'tiles is-wide' : 'tiles'}>
        {group.owned.map((o: OwnedView) => (
          <li key={o.id}>
            <button type="button" className={`tile r-${o.rarity}${o.equipped ? ' is-equipped' : ''}`} onClick={() => onOpen(o.id)}>
              <ItemArt category={o.category} code={o.code} />
              <span className="tile-name">{o.name}</span>
              <span className="item-rarity">{o.equipped ? '設定中' : RARITY_LABEL[o.rarity]}</span>
            </button>
          </li>
        ))}
        {!wide && group.locked.map((d) => (
          <li key={d.id} className="tile is-locked">
            <ItemArt category={d.category} code={d.code} locked />
            <span className="tile-name" aria-label="まだ手に入れていないもの">？？？</span>
            <span className="item-rarity">{RARITY_LABEL[d.rarity]}</span>
          </li>
        ))}
      </ul>
      {/* 称号は絵がないので、伏せた札を並べず、残りの数だけを出す */}
      {wide && group.locked.length > 0 && (
        <p className="muted coll-missing">
          まだの称号　{lockedByRarity(group.locked).map((r) => <span key={r.rarity} className="nowrap">{RARITY_LABEL[r.rarity]} <span className="num">{r.count}</span>　</span>)}
        </p>
      )}
    </>
  )
}

/** バッジ：条件でもらえるもの、これからもらえるもの、ガチャ限定 */
function BadgeTab({ badges, gacha }: { badges: ReturnType<typeof splitBadges>; gacha: CollectionGroup | undefined }) {
  const owned = gacha?.owned ?? []
  return (
    <>
      {badges.earned.length + owned.length === 0 ? (
        <p className="muted">まだありません。学習を記録すると、もらえます。</p>
      ) : (
        <ul className="item-grid">
          {badges.earned.map((b) => (
            <li key={b.code} className={`item-card r-${b.rarity}`}>
              <p className="item-rarity">{RARITY_LABEL[b.rarity]}</p>
              <p className="item-name">{b.name}</p>
              <p className="item-date num">{b.earnedOn ? earnedOnLabel(b.earnedOn) : ''}</p>
            </li>
          ))}
          {owned.map((o) => (
            <li key={o.id} className={`item-card r-${o.rarity}`}>
              <p className="item-rarity">{RARITY_LABEL[o.rarity]}　ガチャ限定</p>
              <p className="item-name">{o.name}</p>
              <p className="item-date num">{acquiredLabel(o.acquiredAt)}</p>
            </li>
          ))}
        </ul>
      )}
      {gacha && gacha.locked.length > 0 && <p className="muted coll-missing">ガチャ限定バッジは、あと <span className="num">{gacha.locked.length}</span> 個</p>}
      {badges.upcoming.length > 0 && (
        <ul className="badge-next" aria-label="これからもらえるバッジ">
          {badges.upcoming.map((b) => (
            <li key={b.code}>
              <div className="badge-next-head">
                <p className="badge-next-name">{b.name}</p>
                <p className="badge-next-n num">{badgeProgressLabel(b)}</p>
              </div>
              <p className="muted badge-next-cond">{BADGE_CATEGORY_LABEL[b.category]}　{b.condition}</p>
              <div className="next-bar" role="progressbar" aria-valuemin={0} aria-valuemax={b.goal} aria-valuenow={b.progress} aria-label={`${b.name}の進み`}>
                <i style={{ width: `${Math.round((b.progress / b.goal) * 100)}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
