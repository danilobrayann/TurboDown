import type { ReactNode } from 'react'

// Marquee — scroll infinito horizontal (estilo Magic UI)
// Uso: <Marquee><span>item</span><span>item</span></Marquee>
export function Marquee({
  children,
  speed = 30,
  pauseOnHover = true,
  className = '',
}: {
  children: ReactNode
  speed?: number
  pauseOnHover?: boolean
  className?: string
}) {
  return (
    <div className={`overflow-hidden ${className}`}>
      <div
        className={`flex w-max gap-6 ${pauseOnHover ? '[&:hover>*]:[animation-play-state:paused]' : ''}`}
        style={{ animation: `marquee-scroll ${speed}s linear infinite` }}
      >
        <div className="flex gap-6">{children}</div>
        <div className="flex gap-6" aria-hidden="true">{children}</div>
      </div>
      <style>{`
        @keyframes marquee-scroll { to { transform: translateX(-50%); } }
      `}</style>
    </div>
  )
}
