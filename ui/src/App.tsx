import { useState } from 'react'
import {
  Home,
  Download,
  Music,
  Cloud,
  Globe,
  Image,
  Settings,
  Minus,
  Square,
  X,
  Play,
  Upload,
  FileVideo,
  CheckCircle2,
  Clock,
} from 'lucide-react'
import { Button } from '@/components/ui/button'

const api = (window as any).api

const NAV = [
  { id: 'home', label: 'Início', icon: Home },
  { id: 'downloads', label: 'Downloads', icon: Download },
  { id: 'player', label: 'Player', icon: Music },
  { id: 'nuvem', label: 'Nuvem', icon: Cloud },
  { id: 'redes', label: 'Redes +', icon: Globe },
  { id: 'wallpapers', label: 'Wallpapers', icon: Image },
  { id: 'config', label: 'Configurações', icon: Settings },
]

const MOCK_DOWNLOADS = [
  { name: 'Rick Astley - Never Gonna Give You Up', pct: 100, state: 'done' },
  { name: 'lo-fi beats to study/relax to', pct: 64, state: 'active' },
  { name: 'Big Buck Bunny 4K', pct: 23, state: 'active' },
]

export default function App() {
  const [active, setActive] = useState('home')

  return (
    <div className="flex h-full flex-col bg-background text-foreground">
      {/* ═══ Topbar glass — arrastável pela janela sem frame ═══ */}
      <header className="glass-strong mx-3 mt-3 flex h-12 items-center gap-3 rounded-2xl px-4">
        <div className="drag-region flex h-full flex-1 items-center gap-3">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-violet-500 to-fuchsia-500 text-xs font-black text-white shadow-lg shadow-violet-500/30">
            TD
          </div>
          <span className="text-sm font-semibold tracking-tight">TurboDown</span>
        </div>

        {/* Controles da janela (frame: false) */}
        <div className="flex items-center gap-1">
          <button
            onClick={() => api?.minimizeWindow?.()}
            className="grid h-8 w-9 place-items-center rounded-lg text-muted-foreground transition hover:bg-white/10 hover:text-foreground"
            title="Minimizar"
          >
            <Minus size={15} />
          </button>
          <button
            onClick={() => api?.maximizeWindow?.()}
            className="grid h-8 w-9 place-items-center rounded-lg text-muted-foreground transition hover:bg-white/10 hover:text-foreground"
            title="Maximizar"
          >
            <Square size={13} />
          </button>
          <button
            onClick={() => api?.closeWindow?.()}
            className="grid h-8 w-9 place-items-center rounded-lg text-muted-foreground transition hover:bg-red-500/80 hover:text-white"
            title="Fechar"
          >
            <X size={15} />
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 gap-3 p-3">
        {/* ═══ Sidebar glass ═══ */}
        <aside className="glass flex w-56 flex-col gap-1 rounded-2xl p-3">
          <nav className="flex flex-1 flex-col gap-1">
            {NAV.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                onClick={() => setActive(id)}
                className={`group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-200 ${
                  active === id
                    ? 'bg-gradient-to-r from-violet-500/90 to-fuchsia-500/80 text-white shadow-lg shadow-violet-500/25'
                    : 'text-muted-foreground hover:bg-white/5 hover:text-foreground'
                }`}
              >
                <Icon
                  size={17}
                  className={`transition-transform duration-200 group-hover:scale-110 ${
                    active === id ? '' : 'opacity-80'
                  }`}
                />
                {label}
              </button>
            ))}
          </nav>
          <div className="glass-sheen glass mt-2 rounded-xl p-3 text-xs text-muted-foreground">
            <div className="flex items-center gap-2">
              <Cloud size={14} className="text-sky-400" />
              <span className="font-medium text-foreground">Nuvem</span>
            </div>
            <p className="mt-1">12,4 GB de 50 GB</p>
          </div>
        </aside>

        {/* ═══ Conteúdo ═══ */}
        <main className="flex min-w-0 flex-1 flex-col gap-4 overflow-y-auto">
          {/* Hero clock */}
          <section className="glass-sheen glass relative overflow-hidden rounded-3xl p-6">
            <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-violet-500/20 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-24 -left-16 h-56 w-56 rounded-full bg-fuchsia-500/15 blur-3xl" />
            <div className="relative flex items-end justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Boa noite, Danilo</p>
                <h1 className="mt-1 bg-gradient-to-r from-white via-violet-200 to-fuchsia-200 bg-clip-text text-5xl font-black tracking-tight text-transparent">
                  21:47
                </h1>
                <p className="mt-1 text-sm text-muted-foreground">segunda-feira, 1 de dezembro</p>
              </div>
              <Button className="rounded-xl bg-gradient-to-r from-violet-500 to-fuchsia-500 text-white shadow-lg shadow-violet-500/30 hover:opacity-90">
                <Play size={15} className="mr-1.5" /> Ouvir
              </Button>
            </div>
          </section>

          {/* Stats */}
          <section className="grid grid-cols-3 gap-4">
            {[
              { label: 'Downloads ativos', value: '2', icon: Download, tint: 'text-sky-400' },
              { label: 'Na nuvem', value: '87', icon: Cloud, tint: 'text-violet-400' },
              { label: 'Upload agora', value: '47%', icon: Upload, tint: 'text-fuchsia-400' },
            ].map(({ label, value, icon: Icon, tint }) => (
              <div key={label} className="glass glass-sheen rounded-2xl p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">{label}</span>
                  <Icon size={16} className={tint} />
                </div>
                <p className="mt-2 text-2xl font-bold">{value}</p>
              </div>
            ))}
          </section>

          {/* Lista de downloads (mock) */}
          <section className="glass rounded-2xl p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-semibold">
                <FileVideo size={16} className="text-sky-400" /> Downloads recentes
              </h2>
              <Button variant="ghost" size="sm" className="text-xs text-muted-foreground">
                Ver todos
              </Button>
            </div>
            <div className="flex flex-col gap-2">
              {MOCK_DOWNLOADS.map((d) => (
                <div
                  key={d.name}
                  className="flex items-center gap-3 rounded-xl bg-white/[0.04] px-3 py-2.5 transition hover:bg-white/[0.07]"
                >
                  {d.state === 'done' ? (
                    <CheckCircle2 size={16} className="shrink-0 text-emerald-400" />
                  ) : (
                    <Clock size={16} className="shrink-0 text-amber-400" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{d.name}</p>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-500 transition-all"
                        style={{ width: `${d.pct}%` }}
                      />
                    </div>
                  </div>
                  <span className="w-10 text-right text-xs font-semibold text-muted-foreground">
                    {d.pct}%
                  </span>
                </div>
              ))}
            </div>
          </section>
        </main>
      </div>
    </div>
  )
}
