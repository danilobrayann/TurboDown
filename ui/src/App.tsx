import { useState } from 'react'
import {
  LayoutDashboard,
  MonitorPlay,
  Search,
  Image,
  Sparkles,
  Download,
  Globe,
  Cloud,
  Settings,
  Minus,
  Square,
  X,
  CloudUpload,
  HardDrive,
} from 'lucide-react'
import { Dashboard } from '@/components/Dashboard'

const api = (window as any).api

const NAV = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'home', label: 'YouTube', icon: MonitorPlay },
  { id: 'google', label: 'Google', icon: Search },
  { id: 'wallpapers', label: 'Wallpapers', icon: Image },
  { id: 'gemini', label: 'Gemini', icon: Sparkles },
  { id: 'downloads', label: 'Downloads', icon: Download },
  { id: 'social', label: 'Redes +', icon: Globe },
  { id: 'nuvem', label: 'Nuvem', icon: Cloud },
  { id: 'settings', label: 'Configurações', icon: Settings },
]

function Placeholder({ tab }: { tab: string }) {
  const item = NAV.find((n) => n.id === tab)
  const Icon = item?.icon ?? LayoutDashboard
  return (
    <div className="glass flex flex-1 flex-col items-center justify-center gap-4 rounded-3xl p-10 text-center">
      <div className="grid h-16 w-16 place-items-center rounded-2xl bg-white/[0.06]">
        <Icon size={28} className="text-violet-400" />
      </div>
      <div>
        <h2 className="text-lg font-bold">{item?.label ?? tab}</h2>
        <p className="mt-1 max-w-sm text-sm text-muted-foreground">
          Esta aba ainda está sendo migrada para a nova interface. As funcionalidades
          atuais seguem disponíveis na UI legada.
        </p>
      </div>
    </div>
  )
}

export default function App() {
  const [active, setActive] = useState('dashboard')

  return (
    <div className="flex h-full flex-col bg-background text-foreground">
      {/* ═══ Topbar glass — arrastável pela janela sem frame ═══ */}
      <header className="glass-strong mx-3 mt-3 flex h-12 shrink-0 items-center gap-3 rounded-2xl px-4">
        <div className="drag-region flex h-full flex-1 items-center gap-3">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-violet-500 to-fuchsia-500 text-xs font-black text-white shadow-lg shadow-violet-500/30">
            TD
          </div>
          <span className="text-sm font-semibold tracking-tight">TurboDown</span>
          <span className="rounded-md bg-white/[0.06] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-violet-300">
            Beta UI
          </span>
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
        <aside className="glass flex w-56 shrink-0 flex-col gap-1 overflow-y-auto rounded-2xl p-3">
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
                  className={`shrink-0 transition-transform duration-200 group-hover:scale-110 ${
                    active === id ? '' : 'opacity-80'
                  }`}
                />
                <span className="truncate">{label}</span>
              </button>
            ))}
          </nav>
          <div className="glass-sheen glass mt-2 rounded-xl p-3">
            <div className="flex items-center gap-2 text-xs">
              <CloudUpload size={14} className="text-sky-400" />
              <span className="font-medium">Nuvem</span>
            </div>
            <p className="mt-1 flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <HardDrive size={11} /> Backup e sync
            </p>
          </div>
        </aside>

        {/* ═══ Conteúdo ═══ */}
        <main className="min-w-0 flex-1 overflow-y-auto pr-1">
          {active === 'dashboard' ? (
            <Dashboard onNavigate={setActive} />
          ) : (
            <Placeholder tab={active} />
          )}
        </main>
      </div>
    </div>
  )
}
