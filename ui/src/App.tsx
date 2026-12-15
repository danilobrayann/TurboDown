import { useEffect, useRef, useState, type ComponentType } from 'react'
import {
  LayoutDashboard,
  MonitorPlay,
  Search,
  Image,
  Sparkles,
  Download,
  Globe,
  Cloud,
  Settings as SettingsIcon,
  Menu,
  Minus,
  Square,
  X,
  CloudUpload,
  HardDrive,
} from 'lucide-react'
import { Dashboard } from '@/components/Dashboard'
import { Downloads } from '@/components/Downloads'
import { Settings } from '@/components/Settings'
import { Social } from '@/components/Social'
import { Wallpapers } from '@/components/Wallpapers'
import { Gemini } from '@/components/Gemini'
import { YouTube } from '@/components/YouTube'
import { Stream } from '@/components/Stream'
import { PlayerBar } from '@/components/PlayerBar'
import { LiquifyDefs } from '@/components/fx/liquify'
import { Nuvem } from '@/components/Nuvem'
import { Google } from '@/components/Google'
import { useTheme } from '@/hooks/useTheme'
import { useNowPlaying } from '@/hooks/useDashboard'
import { dominantColor, hashTintColor } from '@/lib/dominantColor'

const api = (window as any).api

const NAV = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'home', label: 'YouTube', icon: MonitorPlay },
  { id: 'stream', label: 'Stream', icon: MonitorPlay },
  { id: 'google', label: 'Google', icon: Search },
  { id: 'wallpapers', label: 'Wallpapers', icon: Image },
  { id: 'gemini', label: 'Gemini', icon: Sparkles },
  { id: 'downloads', label: 'Downloads', icon: Download },
  { id: 'social', label: 'Redes +', icon: Globe },
  { id: 'nuvem', label: 'Nuvem', icon: Cloud },
  { id: 'settings', label: 'Configurações', icon: SettingsIcon },
]

function Placeholder({ tab }: { tab: string }) {
  const item = NAV.find((n) => n.id === tab)
  const Icon = item?.icon ?? LayoutDashboard
  return (
    <div className="glass flex flex-1 flex-col items-center justify-center gap-4 rounded-3xl p-10 text-center">
      <div className="grid h-16 w-16 place-items-center rounded-2xl bg-white/[0.06]">
        <Icon size={28} className="text-brand-a" />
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

// Abas com webview ficam montadas depois da 1ª visita (display:none) —
// senão o <webview> recarregaria a cada troca de aba.
const BROWSER_TABS: Record<string, ComponentType> = {
  home: YouTube,
  stream: Stream,
  google: Google,
  social: Social,
  wallpapers: Wallpapers,
  gemini: Gemini,
}

export default function App() {
  const [active, setActive] = useState('dashboard')
  const [sidebarOpen, setSidebarOpen] = useState(true)
  // 'home' monta no boot: o player flutuante controla o webview do YouTube
  const [visited, setVisited] = useState<Set<string>>(() => new Set(['dashboard', 'home']))
  useTheme() // carrega e aplica o tema salvo (accent, vidro, fundo, imagem)

  // Sidebar assume a cor dominante da capa enquanto a música toca
  const track = useNowPlaying()
  const coverOn = !!(track?.cover && track.playing !== false && (track.title || track.artist))
  const artUrl = coverOn ? (track.coverHQ || track.cover || '') : ''
  const [navTint, setNavTint] = useState<{ r: number; g: number; b: number } | null>(null)
  const tintFor = useRef('')
  const tintIntensity = (() => {
    try { return Math.min(100, Math.max(0, parseInt(localStorage.getItem('td-tint-intensity') || '60', 10))) / 60 }
    catch { return 1 }
  })()
  useEffect(() => {
    if (!artUrl) { tintFor.current = ''; setNavTint(null); return }
    if (tintFor.current === artUrl) return
    tintFor.current = artUrl
    dominantColor(artUrl).then((c) => setNavTint(c || hashTintColor(artUrl)))
  }, [artUrl])

  useEffect(() => {
    setVisited((v) => (v.has(active) ? v : new Set(v).add(active)))
  }, [active])

  return (
    <div className="flex h-full flex-col bg-background text-foreground">
      <LiquifyDefs />
      {/* ═══ Topbar glass — arrastável pela janela sem frame ═══ */}
      <header
        className="glass-strong mx-3 mt-3 flex h-12 shrink-0 items-center gap-3 rounded-2xl px-4"
        style={navTint ? {
          background: `linear-gradient(90deg, rgba(${navTint.r},${navTint.g},${navTint.b},${Math.min(.55, .32 * tintIntensity)}), rgba(${navTint.r},${navTint.g},${navTint.b},${Math.min(.35, .16 * tintIntensity)}) 55%, rgba(10,10,22,.45))`,
          borderBottomColor: `rgba(${navTint.r},${navTint.g},${navTint.b},${Math.min(.8, .45 * tintIntensity)})`,
        } : undefined}
      >
        <div className="drag-region flex h-full flex-1 items-center gap-3">
          <button
            onClick={() => setSidebarOpen((v) => !v)}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-muted-foreground transition hover:bg-white/10 hover:text-foreground"
            title={sidebarOpen ? 'Recolher menu' : 'Expandir menu'}
          >
            <Menu size={16} />
          </button>
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-brand-a to-brand-b text-xs font-black text-white shadow-lg shadow-brand-a/30">
            TD
          </div>
          <span className="text-sm font-semibold tracking-tight">TurboDown</span>
          <span className="rounded-md bg-white/[0.06] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-brand-a">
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
        {/* ═══ Sidebar glass (recolhível) ═══ */}
        {sidebarOpen && (
        <aside
          className="glass flex w-56 shrink-0 flex-col gap-1 overflow-y-auto rounded-2xl p-3"
          style={navTint ? {
            background: `linear-gradient(180deg, rgba(${navTint.r},${navTint.g},${navTint.b},${Math.min(.8, .5 * tintIntensity)}), rgba(${navTint.r},${navTint.g},${navTint.b},${Math.min(.55, .28 * tintIntensity)}) 45%, rgba(10,10,22,.5))`,
            borderRightColor: `rgba(${navTint.r},${navTint.g},${navTint.b},${Math.min(.9, .6 * tintIntensity)})`,
          } : undefined}
        >
          <nav className="flex flex-1 flex-col gap-1">
            {NAV.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                onClick={() => setActive(id)}
                className={`group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-200 ${
                  active === id
                    ? 'bg-gradient-to-r from-brand-a/90 to-brand-b/80 text-white shadow-lg shadow-brand-a/25'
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
        )}

        {/* ═══ Conteúdo ═══ */}
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden pr-1">
          <div className={active === 'dashboard' ? 'flex h-full min-h-0 flex-1 flex-col overflow-hidden' : 'hidden'}>
            <Dashboard onNavigate={setActive} />
          </div>
          <div className={active === 'downloads' ? 'flex min-h-0 flex-1 flex-col overflow-y-auto' : 'hidden'}>
            <Downloads />
          </div>
          <div className={active === 'settings' ? 'flex min-h-0 flex-1 flex-col overflow-y-auto' : 'hidden'}>
            <Settings onNavigate={setActive} />
          </div>
          <div className={active === 'nuvem' ? 'flex min-h-0 flex-1 flex-col overflow-hidden' : 'hidden'}>
            <Nuvem />
          </div>
          {Object.entries(BROWSER_TABS).map(([id, Comp]) =>
            visited.has(id) ? (
              <div key={id} className={active === id ? 'flex min-h-0 flex-1 flex-col' : 'hidden'}>
                <Comp />
              </div>
            ) : null,
          )}
          {!BROWSER_TABS[active] && !['dashboard', 'downloads', 'settings', 'nuvem'].includes(active) && (
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
              <Placeholder tab={active} />
            </div>
          )}
        </main>
      </div>

      {/* ═══ Player flutuante (música do YouTube) ═══ */}
      <PlayerBar onOpenYouTube={() => setActive('home')} />
    </div>
  )
}
