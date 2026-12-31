import { useEffect, useRef } from 'react'
import { MyCard } from './MyCard'
import { acquiredLabel, categoryLabel, RARITY_LABEL, setLabel, tryOn } from './collectionModel'
import type { CardLook, OwnedView } from './collectionModel'

type Props = {
  item: OwnedView
  look: CardLook
  name: string | null
  grade: string | null
  streakDays: number
  busy: boolean
  error: string | null
  onEquip: () => void
  onClose: () => void
}

/** 景品のためし見。いまのマイカードに、この景品を合わせて見せてから設定する */
export function ItemSheet({ item, look, name, grade, streakDays, busy, error, onEquip, onClose }: Props) {
  const first = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    first.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="sheet-backdrop">
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="item-sheet-title">
        <div className={`r-${item.rarity}`}>
          <p className="item-rarity">{RARITY_LABEL[item.rarity]}　{categoryLabel(item.category)}</p>
          <h2 id="item-sheet-title" className="sheet-title">{item.name}</h2>
        </div>
        <MyCard look={tryOn(look, item)} name={name} grade={grade} streakDays={streakDays} />
        <p className="muted"><span className="num">{acquiredLabel(item.acquiredAt)}</span>に手に入れた</p>
        {error && <p className="error" role="alert">{error}</p>}
        <button ref={first} type="button" className={item.equipped ? 'btn btn-secondary' : 'btn btn-primary'} disabled={busy} onClick={onEquip}>
          {busy ? '設定中…' : item.equipped ? '設定を外す' : setLabel(item.category)}
        </button>
        <button type="button" className="btn btn-quiet" disabled={busy} onClick={onClose}>閉じる</button>
      </div>
    </div>
  )
}
