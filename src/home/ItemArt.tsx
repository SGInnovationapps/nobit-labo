import { Deco, Scene } from './cardArt'
import { poseSrc } from './collectionModel'
import type { Category } from './collectionModel'

/** 景品の絵（タイル・ガチャの結果）。称号とバッジは文字が主役なので、絵はない */
export function ItemArt({ category, code, locked = false }: { category: Category; code: string; locked?: boolean }) {
  if (category === 'pose') {
    return (
      <span className={locked ? 'item-art is-pose is-locked' : 'item-art is-pose'}>
        <img src={poseSrc(code)} alt="" width="96" height="96" loading="lazy" />
      </span>
    )
  }
  if (locked) return category === 'background' || category === 'decoration' ? <span className="item-art is-empty" /> : null
  if (category === 'background') return <span className="item-art"><Scene code={code} /></span>
  if (category === 'decoration') return <span className="item-art is-deco"><Deco code={code} /></span>
  return null
}
