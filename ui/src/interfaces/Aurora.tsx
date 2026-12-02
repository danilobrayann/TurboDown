import { useEffect, useMemo, useState, type ComponentType, type ReactNode } from 'react'
import {
  Dashboard as MuiDashboard,
  SmartDisplay as MuiTv,
  Search as MuiSearch,
  Image as MuiImage,
  AutoAwesome as MuiSparkles,
  Download as MuiDownload,
  Public as MuiGlobe,
  Cloud as MuiCloud,
  Settings as MuiSettings,
  Remove as MuiMinimize,
  CropSquare as MuiMaximize,
  Close as MuiClose,
  Bolt as MuiBolt,
} from '@mui/icons-material'
import { IconButton, Tooltip } from '@mui/material'
import { createTheme, ThemeProvider } from '@mui/material/styles'
import { Dashboard } from '@/components/Dashboard'
import { Downloads } from '@/components/Downloads'
import { Settings } from '@/components/Settings'
import { Social } from '@/components/Social'
import { Wallpapers } from '@/components/Wallpapers'
import { Gemini } from '@/components/Gemini'
import { YouTube } from '@/components/YouTube'
import { PlayerBar } from '@/components/PlayerBar'
import { LiquifyDefs } from '@/components/fx/liquify'
import { BorderBeam } from '@/components/fx/border-beam'
import { Nuvem } from '@/components/Nuvem'
import { Google } from '@/components/Google'
import { useTheme } from '@/hooks/useTheme'

const api = (window as any).api

const NAV = [
  { id: 'dashboard', label: 'Dashboard', icon: MuiDashboard },
  { id: 'home', label: 'YouTube', icon: MuiTv },
  { id: 'google', label: 'Google', icon: MuiSearch },
  { id: 'wallpapers', label: 'Wallpapers', icon: MuiImage },
  { id: 'gemini', label: 'Gemini', icon: MuiSparkles },
  { id: 'downloads', label: 'Downloads', icon: MuiDownload },
  { id: 'social', label: 'Redes +', icon: MuiGlobe },
  { id: 'nuvem', label: 'Nuvem', icon: MuiCloud },
  { id: 'settings', label: 'Configurações', icon: MuiSettings },
]

function Placeholder({ tab }: { tab: string }) {
  const item = NAV.find((n) => n.id === tab)
  const Icon = item?.icon ?? MuiDashboard
  return (
    <div className="glass flex flex-1 flex-col items-center justify-center gap-4 rounded-3xl p-10 text-center">
      <div className="grid h-16 w-16 place-items-center rounded-2xl bg-white/[0.06]">
        <Icon sx={{ fontSize: 28 }} className="text-brand-a" />
      </div>
      <div>
        <h2 className="text-lg font-bold">{item?.label ?? tab}</h2>
        <p className="mt-1 max-w-sm text-sm text-muted-foreground">Em breve nesta interface.</p>
      </div>
    </div>
  )
}

const BROWSER_TABS: Record<string, ComponentType> = {
  home: YouTube,
  google: Google,
  social: Social,
  wallpapers: Wallpapers,
  gemini: Gemini,
}

// Interface Aurora — rail de ícones MUI, orbes de luz, superfícies neon
export default function Aurora() {
  const [active, setActive] = useState('dashboard')
  const [visited, setVisited] = useState<Set<string>>(() => new Set(['dashboard', 'home']))
  const { theme: tdTheme } = useTheme()

  // Tema MUI escuro sincronizado com a cor de destaque do TurboDown
  const muiTheme = useMemo(
    () =>
      createTheme({
        palette: {
          mode: 'dark',
          primary: { main: tdTheme.accentColor || '#8b5cf6' },
          background: { default: '#07070f', paper: '#0d0d1b' },
        },
        shape: { borderRadius: 14 },
        components: {
          MuiTooltip: {
            styleOverrides: {
              tooltip: {
                fontSize: 11,
                fontWeight: 600,
                backgroundColor: 'rgba(15,15,27,.95)',
                border: '1px solid rgba(139,92,246,.25)',
                backdropFilter: 'blur(12px)',
              },
              arrow: { color: 'rgba(15,15,27,.95)' },
            },
          },
        },
      }),
    [tdTheme.accentColor],
  )

  useEffect(() => {
    setVisited((v) => (v.has(active) ? v : new Set(v).add(active)))
  }, [active])

  const winBtn = (onClick: () => void, title: string, children: ReactNode, hover?: string) => (
    <IconButton
      size="small"
      onClick={onClick}
      title={title}
      sx={{
        color: 'text.secondary',
        borderRadius: 2,
        '&:hover': { backgroundColor: hover || 'rgba(255,255,255,.08)', color: 'text.primary' },
      }}
    >
      {children}
    </IconButton>
  )

  return (
    <ThemeProvider theme={muiTheme}>
      <div className="iface-aurora relative flex h-full flex-col overflow-hidden bg-[#07070f] text-foreground">
        {/* Orbes de luz ambiente */}
        <div className="aurora-orb aurora-orb-1" />
        <div className="aurora-orb aurora-orb-2" />
        <div className="aurora-orb aurora-orb-3" />
        <LiquifyDefs />

        {/* ═══ Topbar — marca + controles da janela ═══ */}
        <header className="relative z-10 mx-3 mt-3 flex h-11 shrink-0 items-center gap-3 rounded-2xl border border-white/[0.07] bg-[#0b0b16]/80 px-4 backdrop-blur-xl">
          <div className="drag-region flex h-full flex-1 items-center gap-3">
            <BorderBeam size={60} duration={6}>
              <div className="grid h-7 w-7 place-items-center rounded-lg bg-gradient-to-br from-brand-a to-brand-b text-[11px] font-black text-white">
                TD
              </div>
            </BorderBeam>
            <span className="text-sm font-bold tracking-tight">TurboDown</span>
            <span className="flex items-center gap-1.5 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-widest text-emerald-300">
              <span className="h-1 w-1 animate-pulse rounded-full bg-emerald-400" />
              Aurora
            </span>
          </div>

          <div className="flex items-center gap-0.5">
            {winBtn(() => api?.minimizeWindow?.(), 'Minimizar', <MuiMinimize sx={{ fontSize: 16 }} />)}
            {winBtn(() => api?.maximizeWindow?.(), 'Maximizar', <MuiMaximize sx={{ fontSize: 13 }} />)}
            {winBtn(() => api?.closeWindow?.(), 'Fechar', <MuiClose sx={{ fontSize: 16 }} />, 'rgba(239,68,68,.25)')}
          </div>
        </header>

        <div className="relative z-10 flex min-h-0 flex-1 gap-3 p-3">
          {/* ═══ Rail de navegação — ícones MUI com tooltip ═══ */}
          <nav className="glass flex w-[68px] shrink-0 flex-col items-center gap-1 overflow-y-auto rounded-3xl py-3">
            {NAV.map(({ id, label, icon: Icon }) => {
              const isActive = active === id
              return (
                <Tooltip key={id} title={label} placement="right" arrow>
                  <button
                    onClick={() => setActive(id)}
                    className={`group relative flex w-[52px] flex-col items-center gap-1 rounded-2xl py-2.5 transition-all duration-200 ${
                      isActive
                        ? 'bg-gradient-to-b from-brand-a/85 to-brand-b/75 text-white shadow-[0_0_24px_-6px_var(--td-brand-a)]'
                        : 'text-muted-foreground hover:bg-white/[0.06] hover:text-foreground'
                    }`}
                  >
                    {isActive && (
                      <span className="absolute -left-1.5 top-1/2 h-6 w-1 -translate-y-1/2 rounded-r-full bg-brand-a shadow-[0_0_10px_var(--td-brand-a)]" />
                    )}
                    <Icon sx={{ fontSize: 19 }} className="shrink-0 transition-transform duration-200 group-hover:scale-110" />
                    <span className="w-full truncate text-center text-[9px] font-semibold leading-none">
                      {label.split(' ')[0]}
                    </span>
                  </button>
                </Tooltip>
              )
            })}

            <div className="mt-auto flex flex-col items-center gap-2 pt-3">
              <div className="grid h-8 w-8 place-items-center rounded-xl border border-sky-400/20 bg-sky-400/10">
                <MuiBolt sx={{ fontSize: 15 }} className="text-sky-300" />
              </div>
              <p className="text-[8px] font-bold uppercase tracking-widest text-muted-foreground">Pro</p>
            </div>
          </nav>

          {/* ═══ Conteúdo ═══ */}
          <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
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

        <PlayerBar onOpenYouTube={() => setActive('home')} />
      </div>
    </ThemeProvider>
  )
}
