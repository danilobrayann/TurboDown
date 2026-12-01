import { useState } from 'react'
import groups from '@/lib/social-links.json'
import { BrowserPane } from './BrowserPane'

interface SocialLink { url: string; name: string; icon: string }
interface SocialGroup { label: string; links: SocialLink[] }

const TINTS = [
  'bg-sky-500/15 text-sky-400', 'bg-emerald-500/15 text-emerald-400',
  'bg-amber-500/15 text-amber-400', 'bg-rose-500/15 text-rose-400',
  'bg-violet-500/15 text-violet-400', 'bg-cyan-500/15 text-cyan-400',
  'bg-orange-500/15 text-orange-400', 'bg-teal-500/15 text-teal-400',
]

export function Social() {
  const first = (groups as SocialGroup[]).flatMap((g) => g.links)[0]
  const [current, setCurrent] = useState<SocialLink>(first)
  const [src, setSrc] = useState(first.url)

  const open = (link: SocialLink) => {
    setCurrent(link)
    setSrc(link.url)
  }

  return (
    <BrowserPane
      src={src}
      partition="persist:social"
      homeUrl={current.url}
      siteName={current.name}
      loadingLabel={`Carregando ${current.name}...`}
    >
      {/* Rail de sites */}
      <aside className="glass hidden w-52 shrink-0 flex-col gap-1 overflow-y-auto rounded-2xl p-3 md:flex">
        {(groups as SocialGroup[]).map((g) => (
          <div key={g.label}>
            <p className="px-2 pb-1 pt-3 text-[10px] font-bold uppercase tracking-widest text-muted-foreground/60">
              {g.label}
            </p>
            <div className="flex flex-col gap-0.5">
              {g.links.map((l) => {
                const active = current.url === l.url
                const idx = g.links.indexOf(l)
                return (
                  <button
                    key={l.url}
                    onClick={() => open(l)}
                    className={`flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm transition ${
                      active
                        ? 'bg-gradient-to-r from-brand-a to-brand-b font-semibold text-white shadow'
                        : 'text-muted-foreground hover:bg-white/5 hover:text-foreground'
                    }`}
                  >
                    <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg text-xs font-bold ${active ? 'bg-white/20' : TINTS[idx % TINTS.length]}`}>
                      {l.icon || l.name[0]}
                    </span>
                    <span className="truncate">{l.name}</span>
                  </button>
                )
              })}
            </div>
          </div>
        ))}
      </aside>
    </BrowserPane>
  )
}
