import { Deco, Scene } from './cardArt'
import { poseSrc } from './collectionModel'
import type { CardLook } from './collectionModel'

type Props = {
  look: CardLook
  name: string | null
  grade?: string | null
  streakDays: number
}

/** マイカード：設定中の背景・装飾・すがた・称号が、そのまま見えるカード（コレクションの先頭と、ためし見で使う） */
export function MyCard({ look, name, grade, streakDays }: Props) {
  return (
    <div className="mycard" role="group" aria-label="マイカード">
      <Scene code={look.background} className="mycard-layer" />
      <Deco code={look.decoration} className="mycard-layer mycard-deco" />
      <img className="mycard-nobit" src={poseSrc(look.pose)} alt="ノビット" width="150" height="150" />
      <div className="mycard-plate">
        {look.title && <p className="mycard-title">{look.title}</p>}
        <p className="mycard-name">{name ?? 'ノビット'}{grade && <span className="mycard-grade">{grade}</span>}</p>
        <p className="mycard-streak">連続 <span className="num">{streakDays}</span> 日</p>
      </div>
    </div>
  )
}
