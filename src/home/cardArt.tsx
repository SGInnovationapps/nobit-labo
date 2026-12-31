import { useId } from 'react'
import type { ReactNode } from 'react'

/**
 * 背景と装飾の絵。画像ではなく図形で描く（350×200。タイルでもカードでも同じ絵を縮めて使う）。
 * 景品の code から引く。景品を足すときは、マイグレーションとここの両方に足す（test/collection.test.ts で過不足を見る）。
 * 黄色（--yellow）はコインだけの色なので、星や光にも使わない。
 * カードの左下には文字の札、右にはノビットが立つので、見せ場は左上と地面に置く
 */
const W = 350
const H = 200

type Grad = (from: string, to: string, mid?: string) => ReactNode

const Cloud = ({ x, y, s = 1, o = 0.95 }: { x: number; y: number; s?: number; o?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`} fill="#ffffff" opacity={o}>
    <circle cx="14" cy="16" r="12" /><circle cx="32" cy="11" r="16" /><circle cx="50" cy="17" r="11" />
    <rect x="4" y="15" width="56" height="13" rx="6.5" />
  </g>
)

/** 4つの角の星（ノビットの素材のきらきらと同じ形） */
const Spark = ({ x, y, r, fill = '#ffffff', o = 1 }: { x: number; y: number; r: number; fill?: string; o?: number }) => (
  <path transform={`translate(${x} ${y}) scale(${r})`} fill={fill} opacity={o} d="M0-1Q.16-.16 1 0 .16.16 0 1-.16.16-1 0-.16-.16 0-1Z" />
)

/** 5つの角の星 */
const Star = ({ x, y, r, fill, stroke }: { x: number; y: number; r: number; fill: string; stroke?: string }) => (
  <path
    transform={`translate(${x} ${y}) scale(${r})`} fill={fill} stroke={stroke} strokeWidth={stroke ? 0.18 : 0} strokeLinejoin="round"
    d="M0-1 .26-.36.95-.31.42.14.59.81 0 .44-.59.81-.42.14-.95-.31-.26-.36Z"
  />
)

/** 芽（双葉）。上向き */
const Sprout = ({ x, y, r = 0, s = 1, c = '#2f9a4b', c2 = '#4bb35f' }: { x: number; y: number; r?: number; s?: number; c?: string; c2?: string }) => (
  <g transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`}>
    <path d="M0 0V-8" stroke={c} strokeWidth="2.4" strokeLinecap="round" />
    <path d="M0-7C-3-15-11-17-16-14-14-7-7-4 0-7Z" fill={c} />
    <path d="M0-7C2-16 10-19 16-16 14-8 7-4 0-7Z" fill={c2} />
  </g>
)

const Tree = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <path d="M-4 0 -2-34H3L5 0Z" fill="#a5806c" />
    <g fill="#ffd3dc"><circle cx="-18" cy="-42" r="18" /><circle cx="18" cy="-44" r="19" /><circle cx="0" cy="-60" r="22" /></g>
    <g fill="#ffe6eb"><circle cx="-7" cy="-64" r="10" /><circle cx="14" cy="-51" r="8" /></g>
  </g>
)

const rows = (n: number) => Array.from({ length: n }, (_, i) => i)

const BOOKS: ReadonlyArray<[number, number, string]> = [
  [10, 40, '#7fb8a4'], [8, 34, '#e79a8f'], [12, 42, '#8ea6cf'], [9, 37, '#f1e2c4'], [11, 40, '#b7a6dd'], [8, 32, '#7fb8a4'], [13, 41, '#d9826f'],
  [9, 36, '#8ea6cf'], [10, 42, '#f1e2c4'], [8, 38, '#6f9c8c'], [12, 35, '#c6b6e6'], [9, 41, '#e79a8f'],
]

const SCENES: Record<string, (g: Grad) => ReactNode> = {
  bg_mint_morning: (g) => (
    <>
      {g('#d3f3e8', '#f6fdfa')}
      <circle cx="84" cy="62" r="30" fill="#ffffff" />
      <circle cx="84" cy="62" r="42" fill="#ffffff" opacity=".45" />
      <Cloud x={150} y={26} s={0.9} />
      <path d="M0 140Q70 104 150 134T350 116V200H0Z" fill="#a9e6d2" />
      <path d="M0 168Q110 138 210 162T350 154V200H0Z" fill="#74d6b8" />
    </>
  ),
  bg_pale_sky: (g) => (
    <>
      {g('#bfe0fa', '#f3faff')}
      <Cloud x={24} y={24} s={1.3} /><Cloud x={150} y={56} s={0.85} o={0.8} /><Cloud x={268} y={18} s={1.05} />
      <path d="M0 170Q90 156 180 166T350 160V200H0Z" fill="#cfeadf" />
    </>
  ),
  bg_grid_note: () => (
    <>
      <rect width={W} height={H} fill="#fbfcff" />
      <g stroke="#d3e1f2" strokeWidth="1">
        {rows(17).map((i) => <path key={`v${i}`} d={`M${i * 20 + 15} 0V200`} />)}
        {rows(10).map((i) => <path key={`h${i}`} d={`M0 ${i * 20 + 10}H350`} />)}
      </g>
      <path d="M35 0V200" stroke="#f4a9ae" strokeWidth="1.6" />
      <path d="M55 70C85 70 80 30 110 30S135 70 165 70" fill="none" stroke="#5b7fb8" strokeWidth="3" strokeLinecap="round" />
      <path d="M50 70H172M110 78V20" stroke="#8b97ad" strokeWidth="1.6" strokeLinecap="round" />
      <g transform="translate(196 176) rotate(-6)">
        <rect width="104" height="11" rx="2" fill="#38cda1" /><path d="M0 0H-12L-24 5.5-12 11H0Z" fill="#f3dcc0" /><path d="M-18 2.8-24 5.5-18 8.2Z" fill="#1f2b45" />
        <rect x="104" width="8" height="11" fill="#c9d2e0" /><rect x="112" width="12" height="11" rx="3" fill="#ff9fa6" />
      </g>
    </>
  ),
  bg_blackboard: () => (
    <>
      <rect width={W} height={H} fill="#cda67c" />
      <rect x="10" y="10" width="330" height="164" rx="3" fill="#2f6152" />
      <path d="M30 150Q120 90 330 60V174H10V160Z" fill="#38705f" opacity=".45" />
      <g fill="none" stroke="#f2f7f4" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" opacity=".9">
        <path d="M34 78 74 28 104 78Z" /><path d="M74 28V78M74 70H82V78" strokeWidth="1.8" />
        <circle cx="150" cy="52" r="25" /><path d="M150 52 170 37" strokeWidth="1.8" />
      </g>
      <g stroke="#ffb8bd" strokeWidth="2.6" strokeLinecap="round" opacity=".9"><path d="M196 34H240M196 48H226" /></g>
      <rect x="0" y="174" width={W} height="9" fill="#b98e62" />
      <rect x="206" y="169" width="24" height="5" rx="2" fill="#ffffff" /><rect x="184" y="169" width="16" height="5" rx="2" fill="#ff9fa6" />
    </>
  ),
  bg_rain_window: (g) => (
    <>
      {g('#a9bfd4', '#dbe6ef')}
      <path d="M0 132Q60 106 120 126T240 116 350 128V200H0Z" fill="#8fb3ae" opacity=".7" />
      <g stroke="#ffffff" strokeWidth="2.4" strokeLinecap="round" opacity=".75">
        {[[28, 22], [62, 58], [96, 26], [126, 82], [142, 40], [200, 30], [226, 74], [250, 24], [290, 52], [318, 24], [330, 92], [44, 98], [190, 104]].map(([x, y]) => <path key={`${x}`} d={`M${x} ${y}l-5 16`} />)}
      </g>
      <g fill="#ffffff"><rect x="166" width="12" height="172" /><rect y="0" width={W} height="10" /><rect width="10" height="180" /><rect x="340" width="10" height="180" /></g>
      <rect y="170" width={W} height="30" fill="#f3f6fa" /><rect y="170" width={W} height="4" fill="#d6dfe9" />
      <g transform="translate(196 170)"><path d="M-12-20H12L9 0H-9Z" fill="#ff9fa6" /><Sprout x={0} y={-18} s={1.1} /></g>
    </>
  ),
  bg_sunset_note: (g) => (
    <>
      {g('#ffc2a8', '#ffe9d6', '#ffd3bd')}
      <circle cx="110" cy="92" r="34" fill="#ff8f86" />
      <g fill="#ffffff" opacity=".6"><rect x="24" y="40" width="88" height="7" rx="3.5" /><rect x="142" y="60" width="70" height="7" rx="3.5" /><rect x="230" y="32" width="96" height="7" rx="3.5" /></g>
      <path d="M0 118H350V200H0Z" fill="#fff8f1" />
      <g stroke="#f0b9a4" strokeWidth="1.6">{[128, 140, 155, 173, 194].map((y) => <path key={y} d={`M0 ${y}H350`} />)}</g>
    </>
  ),
  bg_library: () => (
    <>
      <rect width={W} height={H} fill="#f7ead8" />
      <rect x="0" y="8" width="230" height="126" fill="#c89d74" />
      {[14, 74].map((y, k) => (
        <g key={y}>
          <rect x="6" y={y} width="218" height="54" fill="#a87d57" />
          {BOOKS.concat(BOOKS).slice(k * 3, k * 3 + 19).reduce<{ x: number; out: ReactNode[] }>((a, [w, h, c], i) => {
            if (a.x + w < 220) a.out.push(<g key={i}><rect x={a.x} y={y + 54 - h} width={w} height={h} rx="1.5" fill={c} /><rect x={a.x + 2} y={y + 60 - h} width={w - 4} height="2.4" fill="#ffffff" opacity=".6" /></g>)
            return { x: a.x + w + 1, out: a.out }
          }, { x: 10, out: [] }).out}
        </g>
      ))}
      <rect x="250" y="14" width="86" height="104" rx="43" fill="#ffffff" /><rect x="256" y="20" width="74" height="92" rx="37" fill="#cfe9f7" />
      <path d="M293 20V112M256 68H330" stroke="#ffffff" strokeWidth="5" />
      <path d="M256 112 330 112 280 166H150Z" fill="#ffffff" opacity=".45" />
      <rect y="166" width={W} height="34" fill="#dcb68d" /><rect y="166" width={W} height="4" fill="#c89d74" />
    </>
  ),
  bg_spring_road: (g) => (
    <>
      {g('#cfeafc', '#f8fcff')}
      <Cloud x={120} y={22} s={0.9} />
      <path d="M0 136Q90 120 180 132T350 126V200H0Z" fill="#bfe5b4" />
      <path d="M196 130 214 130 330 200H120Z" fill="#f2e6d6" />
      <Tree x={50} y={146} s={1.15} /><Tree x={140} y={136} s={0.78} /><Tree x={322} y={142} s={1.05} />
      <g fill="#ffc0cc">{[[92, 40], [176, 72], [214, 38], [232, 98], [110, 104], [270, 28], [190, 150], [168, 178], [240, 184]].map(([x, y], i) => <ellipse key={i} cx={x} cy={y} rx="4.4" ry="2.6" transform={`rotate(${i * 37} ${x} ${y})`} />)}</g>
    </>
  ),
  bg_gym: () => (
    <>
      <rect width={W} height={H} fill="#eef3f8" />
      {[14, 98, 182, 266].map((x) => <g key={x}><rect x={x} y="12" width="70" height="34" rx="3" fill="#c6e3f5" /><path d={`M${x + 35} 12V46`} stroke="#eef3f8" strokeWidth="4" /></g>)}
      <rect y="132" width={W} height="68" fill="#e9c79c" />
      <g stroke="#d9b182" strokeWidth="1.4">{[146, 162, 182].map((y) => <path key={y} d={`M0 ${y}H350`} />)}</g>
      <rect y="126" width={W} height="6" fill="#c9d6e3" />
      <g stroke="#7d8ba3" strokeLinecap="round"><path d="M34 150V62M166 150V62" strokeWidth="5" /><path d="M30 64H170" strokeWidth="4" stroke="#1f2b45" /><path d="M34 74 12 150M166 74 188 150" strokeWidth="1.6" /></g>
      <path d="M0 152H196L214 176H0Z" fill="#5f8fd0" /><path d="M0 176H214V186H0Z" fill="#4675b6" />
      <path d="M214 170H350V186H206Z" fill="#7ea8de" />
    </>
  ),
  bg_violet_dawn: (g) => (
    <>
      {g('#4b3aa8', '#ffd0c4', '#9b8afb')}
      <Spark x={42} y={30} r={7} /><Spark x={120} y={20} r={4} o={0.8} /><Spark x={176} y={48} r={5} o={0.9} /><Spark x={320} y={24} r={6} /><Spark x={78} y={62} r={3.4} o={0.8} />
      <circle cx="170" cy="150" r="32" fill="#fff1ea" />
      <path d="M0 146 48 96 86 132 128 88 190 150 236 118 292 154 350 104V200H0Z" fill="#7564d8" />
      <path d="M0 172Q90 146 180 168T350 158V200H0Z" fill="#4b3aa8" />
    </>
  ),
  bg_starry: (g) => (
    <>
      {g('#141d3a', '#4a4f95', '#28306a')}
      <path d="M-20 130Q120 90 200 40T380-30V20Q250 60 190 104T-20 190Z" fill="#8f8fe0" opacity=".28" />
      <path d="M-20 146Q130 104 206 54T380-10V6Q250 50 190 92T-20 172Z" fill="#c8c6ff" opacity=".22" />
      {[[24, 24, 6], [66, 52, 3], [98, 18, 4], [136, 44, 7], [170, 16, 3], [204, 72, 4], [232, 22, 6], [286, 40, 3.4], [324, 18, 5], [334, 74, 4], [44, 82, 4], [116, 84, 3], [182, 108, 3]].map(([x, y, r]) => <Spark key={x} x={x} y={y} r={r} />)}
      <path d="M64 30 132 46M132 46 160 82" stroke="#ffffff" strokeWidth="1" opacity=".5" />
      <path d="M0 172Q70 148 150 166T350 150V200H0Z" fill="#101833" />
      <g fill="#101833"><path d="M22 172 34 138 46 172Z" /><path d="M42 172 52 146 62 172Z" /><path d="M316 164 328 126 342 164Z" /></g>
    </>
  ),
  bg_podium: (g) => (
    <>
      {g('#0b4f49', '#1a8a74')}
      <g fill="#ffffff"><path d="M60 0 90 0 330 180H200Z" opacity=".13" /><path d="M290 0 316 0 330 180H200Z" opacity=".16" /><path d="M180 0 204 0 330 180H200Z" opacity=".1" /></g>
      <Spark x={36} y={36} r={7} o={0.9} /><Spark x={92} y={66} r={4} o={0.8} /><Spark x={146} y={28} r={5} o={0.9} /><Spark x={206} y={60} r={5} o={0.8} /><Spark x={330} y={48} r={6} o={0.9} />
      <rect y="182" width={W} height="18" fill="#083b37" />
      <rect x="196" y="172" width="140" height="28" fill="#f3fbf8" /><rect x="196" y="172" width="140" height="6" fill="#ffffff" />
    </>
  ),
}

const line = { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' } as const

const DECOS: Record<string, () => ReactNode> = {
  deco_thin_frame: () => <rect x="7" y="7" width="336" height="186" rx="12" {...line} stroke="#1f2b45" strokeWidth="1.8" />,
  deco_dotted: () => <rect x="8" y="8" width="334" height="184" rx="12" {...line} stroke="#0b7a5a" strokeWidth="4" strokeDasharray="0.1 9.6" />,
  deco_corner: () => (
    <g {...line} stroke="#b4313d" strokeWidth="3.4">
      <path d="M8 40V18Q8 8 18 8H40" /><path d="M310 8H332Q342 8 342 18V40" /><path d="M342 160V182Q342 192 332 192H310" /><path d="M40 192H18Q8 192 8 182V160" />
      <g strokeWidth="1.6"><path d="M15 34V24Q15 15 24 15H34" /><path d="M316 15H326Q335 15 335 24V34" /><path d="M335 166V176Q335 185 326 185H316" /><path d="M34 185H24Q15 185 15 176V166" /></g>
    </g>
  ),
  deco_tape: () => (
    <>
      <g transform="translate(28 18) rotate(-32)"><path d="M-44-10H44L40-5 44 0 40 5 44 10H-44L-40 5-44 0-40-5Z" fill="#8fe0c8" opacity=".94" /><g stroke="#ffffff" strokeWidth="3" opacity=".75">{[-30, -15, 0, 15, 30].map((x) => <path key={x} d={`M${x - 4} 10 ${x + 4}-10`} />)}</g></g>
      <g transform="translate(322 182) rotate(-32)"><path d="M-44-10H44L40-5 44 0 40 5 44 10H-44L-40 5-44 0-40-5Z" fill="#ffb3b8" opacity=".94" /><g fill="#ffffff" opacity=".85">{[-30, -15, 0, 15, 30].map((x) => <circle key={x} cx={x} r="3" />)}</g></g>
    </>
  ),
  deco_ring: () => (
    <g>
      {rows(14).map((i) => <g key={i} transform={`translate(${19 + i * 24} 0)`}><circle cy="14" r="4" fill="#1f2b45" opacity=".55" /><path d="M0 14V-2" stroke="#ffffff" strokeWidth="6" strokeLinecap="round" /><path d="M0 14V-2" stroke="#7d8ba3" strokeWidth="3" strokeLinecap="round" /></g>)}
    </g>
  ),
  deco_double_frame: () => (
    <g {...line} stroke="#5a45c9"><rect x="6" y="6" width="338" height="188" rx="13" strokeWidth="3" /><rect x="12" y="12" width="326" height="176" rx="8" strokeWidth="1.4" /></g>
  ),
  deco_sprout: () => (
    <>
      <rect x="9" y="9" width="332" height="182" rx="12" {...line} stroke="#2f9a4b" strokeWidth="1.8" />
      {[[16, 16, 135], [334, 16, 225], [334, 184, 315], [16, 184, 45]].map(([x, y, r]) => <Sprout key={`${x}${y}`} x={x} y={y} r={r - 0} s={1.05} />)}
    </>
  ),
  deco_wave: () => {
    const top = rows(14).map(() => `q6.25 9 12.5 0t12.5 0`).join('')
    const side = rows(8).map(() => `q9 6.25 0 12.5t0 12.5`).join('')
    return (
      <g {...line} strokeWidth="3.4" stroke="#3c7fc4">
        <path d={`M0 6${top}`} /><path d={`M0 194${top}`} /><path d={`M6 0${side}`} /><path d={`M344 0${side}`} />
      </g>
    )
  },
  deco_stamp: () => (
    <>
      <path d="M0 0H350V200H0ZM10 10V190H340V10Z" fill="#ffffff" fillRule="evenodd" />
      <g fill="#c3ccda">
        {rows(18).map((i) => <g key={i}><circle cx={5 + i * 20} cy="0" r="5" /><circle cx={5 + i * 20} cy="200" r="5" /></g>)}
        {rows(10).map((i) => <g key={i}><circle cx="0" cy={10 + i * 20} r="5" /><circle cx="350" cy={10 + i * 20} r="5" /></g>)}
      </g>
      <rect x="11" y="11" width="328" height="178" {...line} stroke="#b4313d" strokeWidth="1.4" />
    </>
  ),
  deco_star: () => (
    <>
      <rect x="9" y="9" width="332" height="182" rx="12" {...line} stroke="#7866e6" strokeWidth="2.4" />
      {[[14, 14, 13], [336, 14, 13], [14, 186, 13], [336, 186, 13], [96, 9, 7], [175, 9, 10], [254, 9, 7], [96, 191, 7], [175, 191, 10], [254, 191, 7], [9, 100, 8], [341, 100, 8]].map(([x, y, r]) => (
        <Star key={`${x}-${y}`} x={x} y={y} r={r} fill="#b9adff" stroke="#5a45c9" />
      ))}
    </>
  ),
  deco_wreath: () => (
    <>
      <rect x="9" y="9" width="332" height="182" rx="14" {...line} stroke="#2f7d3f" strokeWidth="2" />
      {rows(11).map((i) => <g key={i}><Sprout x={25 + i * 30} y={13} r={90} s={0.72} /><Sprout x={25 + i * 30} y={187} r={-90} s={0.72} c="#4bb35f" c2="#2f9a4b" /></g>)}
      {rows(5).map((i) => <g key={i}><Sprout x={13} y={40 + i * 30} r={0} s={0.72} /><Sprout x={337} y={40 + i * 30} r={180} s={0.72} c="#4bb35f" c2="#2f9a4b" /></g>)}
      {[[70, 9], [280, 9], [70, 191], [280, 191]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="4.4" fill="#ff7d86" />)}
    </>
  ),
  deco_laurel: () => {
    const branch = rows(8).map((i) => {
      const t = i / 7
      const x = 9 + 60 * t * t
      const y = 56 + 126 * (1 - (1 - t) * (1 - t)) 
      return <g key={i} transform={`translate(${x} ${y}) rotate(${-8 - t * 74})`}><ellipse cx="-4" cy="-9" rx="4.6" ry="11" transform="rotate(-24)" fill="#0b7a5a" /><ellipse cx="6" cy="-8" rx="4.6" ry="11" transform="rotate(30)" fill="#2aa37c" /></g>
    })
    return (
      <>
        <rect x="6" y="6" width="338" height="188" rx="12" {...line} stroke="#0b7a5a" strokeWidth="2.2" />
        <g>{branch}</g><g transform="translate(350 0) scale(-1 1)">{branch}</g>
        <g transform="translate(175 8)"><path d="M-16-2-24 22-12 17-6 26 0 4Z" fill="#ff7d86" /><path d="M16-2 24 22 12 17 6 26 0 4Z" fill="#e8616b" /><circle cy="4" r="14" fill="#ffffff" stroke="#0b7a5a" strokeWidth="2.4" /><Star x={0} y={4.6} r={8} fill="#5a45c9" /></g>
      </>
    )
  },
}

/** 背景。code が null・知らない code のときは何も描かない（下の地の色が出る） */
export function Scene({ code, className }: { code: string | null; className?: string }) {
  const id = `sc${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  const draw = code ? SCENES[code] : undefined
  if (!draw) return null
  const grad: Grad = (from, to, mid) => (
    <>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={from} />{mid && <stop offset=".5" stopColor={mid} />}<stop offset="1" stopColor={to} />
        </linearGradient>
      </defs>
      <rect width={W} height={H} fill={`url(#${id})`} />
    </>
  )
  return <svg className={className} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true">{draw(grad)}</svg>
}

/** 装飾（ふち）。カードの上に重ねる */
export function Deco({ code, className }: { code: string | null; className?: string }) {
  const draw = code ? DECOS[code] : undefined
  if (!draw) return null
  return <svg className={className} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">{draw()}</svg>
}
