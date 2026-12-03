import { useEffect, useMemo, useState, type ComponentType } from 'react'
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
} from '@mui/icons-material'
import { BottomNavigation, BottomNavigationAction, Paper } from '@mui/material'
import { createTheme, ThemeProvider } from '@mui/material/styles'
import { Minus, Square, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dashboard } from '@/components/Dashboard'
import { Downloads } from '@/components/Downloads'
import { Settings } from '@/components/Settings'
import { Social } from '@/components/Social'
import { Wallpapers } from '@/components/Wallpapers'
import { Gemini } from '@/components/Gemini'
import { YouTube } from '@/components/YouTube'
import { PlayerBar } from '@/components/PlayerBar'
import { LiquifyDefs } from '@/components/fx/liquify'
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
  { id: 'settings', label: 'Config', icon: MuiSettings },
]

function Placeholder({ tab }: { tab: string }) {
  const item = NAV.find((n) => n.id === tab)
  const Icon = item?.icon ?? MuiDashboard
  return (
    <div className="glass flex flex-1 flex-col items-center justify-center gap-4 rounded-3xl p-10 text-center">
      <div className="grid h-16 w-16 place-items-center rounded-2xl bg-white/[0.06]">
        <Icon sx={{ fontSize: 28 }} />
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

// Interface Orbit — dock flutuante embaixo (BottomNavigation MUI),
// sem sidebar e sem abas no topo. Conceito próprio.
export default function Orbit() {
  const [active, setActive] = useState('dashboard')
  const [visited, setVisited] = useState<Set<string>>(() => new Set(['dashboard', 'home']))
  const { theme: tdTheme } = useTheme()

  const muiTheme = useMemo(
    () =>
      createTheme({
        palette: {
          mode: 'dark',
          primary: { main: tdTheme.accentColor || '#8b5cf6' },
          background: { default: '#0b0b13', paper: '#10101c' },
          text: { primary: '#fff', secondary: 'rgba(255,255,255,.55)' },
        },
        shape: { borderRadius: 16 },
        components: {
          MuiBottomNavigation: {
            styleOverrides: {
              root: {
                height: 64,
                borderRadius: 22,
                backgroundColor: 'rgba(14,14,26,.72)',
                backdropFilter: 'blur(28px) saturate(160%)',
                WebkitBackdropFilter: 'blur(28px) saturate(160%)',
                border: '1px solid rgba(139,92,246,.2)',
                boxShadow:
                  '0 18px 50px -12px rgba(0,0,0,.75), 0 0 40px -18px var(--td-brand-a, #8b5cf6)',
              },
            },
          },
          MuiBottomNavigationAction: {
            styleOverrides: {
              root: {
                minWidth: 52,
                maxWidth: 76,
                padding: '6px 4px',
                color: 'rgba(255,255,255,.5)',
                transition: 'color .2s ease, transform .2s ease',
                '&.Mui-selected': { color: '#fff' },
                '& .MuiBottomNavigationAction-label': {
                  fontSize: 10,
                  fontWeight: 700,
                  marginTop: 2,
                  transition: 'font-size .2s ease',
                },
                '&.Mui-selected .MuiBottomNavigationAction-label': { fontSize: 10.5 },
              },
            },
          },
        },
      }),
    [tdTheme.accentColor],
  )

  useEffect(() => {
    setVisited((v) => (v.has(active) ? v : new Set(v).add(active)))
  }, [active])

  return (
    <ThemeProvider theme={muiTheme}>
      <div className="iface-orbit relative flex h-full flex-col overflow-hidden bg-[#0b0b13] text-foreground">
        {/* Orbes de luz ambiente */}
        <div className="aurora-orb aurora-orb-1" style={{ opacity: .16 }} />
        <div className="aurora-orb aurora-orb-2" style={{ opacity: .14 }} />
        <div className="aurora-orb aurora-orb-3" style={{ opacity: .08 }} />
        <LiquifyDefs />

        {/* ═══ Faixa superior fina — só drag + logo + controles ═══ */}
        <header className="drag-region relative z-10 mx-4 mt-3 flex h-9 shrink-0 items-center justify-between px-2">
          <div className="flex items-center gap-2.5">
            <div className="grid h-6 w-6 place-items-center rounded-lg bg-gradient-to-br from-brand-a to-brand-b text-[10px] font-black text-white">
              TD
            </div>
            <span className="text-xs font-bold tracking-tight text-foreground/70">TurboDown</span>
          </div>
          <div className="flex items-center gap-0.5">
            <Button variant="ghost" size="icon-xs" onClick={() => api?.minimizeWindow?.()} title="Minimizar">
              <Minus />
            </Button>
            <Button variant="ghost" size="icon-xs" onClick={() => api?.maximizeWindow?.()} title="Maximizar">
              <Square />
            </Button>
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={() => api?.closeWindow?.()}
              title="Fechar"
              className="hover:bg-red-500/20 hover:text-red-400"
            >
              <X />
            </Button>
          </div>
        </header>

        {/* ═══ Conteúdo — área limpa, respiro generoso ═══ */}
        <main className="relative z-10 flex min-h-0 flex-1 flex-col overflow-hidden px-5 pb-24 pt-2">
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

        {/* ═══ Dock flutuante — BottomNavigation do MUI ═══ */}
        <div className="pointer-events-none absolute inset-x-0 bottom-[74px] z-20 flex justify-center px-6">
          <Paper elevation={0} className="pointer-events-auto w-full max-w-2xl">
            <BottomNavigation
              showLabels
              value={active}
              onChange={(_, v) => setActive(v)}
              sx={{ px: 1 }}
            >
              {NAV.map(({ id, label, icon: Icon }) => (
                <BottomNavigationAction
                  key={id}
                  value={id}
                  label={label}
                  icon={<Icon sx={{ fontSize: 19 }} />}
                />
              ))}
            </BottomNavigation>
          </Paper>
        </div>

        <PlayerBar onOpenYouTube={() => setActive('home')} />
      </div>
    </ThemeProvider>
  )
}
