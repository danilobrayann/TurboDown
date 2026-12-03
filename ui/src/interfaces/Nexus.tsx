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
import { AppBar, Tab, Tabs, Toolbar, Tooltip } from '@mui/material'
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

// Interface Nexus — MUI Tabs no topo + shadcn Button, visual limpo e direto
export default function Nexus() {
  const [active, setActive] = useState('dashboard')
  const [visited, setVisited] = useState<Set<string>>(() => new Set(['dashboard', 'home']))
  const { theme: tdTheme } = useTheme()

  const muiTheme = useMemo(
    () =>
      createTheme({
        palette: {
          mode: 'dark',
          primary: { main: tdTheme.accentColor || '#8b5cf6' },
          background: { default: '#0d0d14', paper: '#12121c' },
          text: { primary: '#fff', secondary: 'rgba(255,255,255,.55)' },
        },
        shape: { borderRadius: 12 },
        components: {
          MuiTabs: {
            styleOverrides: {
              indicator: { height: 3, borderRadius: 3 },
            },
          },
          MuiTab: {
            styleOverrides: {
              root: {
                minHeight: 48,
                textTransform: 'none',
                fontSize: 13,
                fontWeight: 600,
                color: 'rgba(255,255,255,.55)',
                '&.Mui-selected': { color: '#fff' },
              },
            },
          },
          MuiTooltip: {
            styleOverrides: {
              tooltip: {
                fontSize: 11,
                fontWeight: 600,
                backgroundColor: 'rgba(15,15,27,.95)',
                border: '1px solid rgba(139,92,246,.25)',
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

  const navIndex = Math.max(0, NAV.findIndex((n) => n.id === active))

  return (
    <ThemeProvider theme={muiTheme}>
      <div className="iface-nexus relative flex h-full flex-col overflow-hidden bg-[#0d0d14] text-foreground">
        <LiquifyDefs />

        {/* ═══ Topbar — logo + abas MUI + controles shadcn ═══ */}
        <AppBar
          position="static"
          elevation={0}
          className="drag-region"
          sx={{
            background: 'rgba(13,13,20,.85)',
            backdropFilter: 'blur(20px)',
            WebkitBackdropFilter: 'blur(20px)',
            borderBottom: '1px solid rgba(139,92,246,.14)',
            boxShadow: '0 8px 30px -18px rgba(0,0,0,.8)',
          }}
        >
          <Toolbar variant="dense" sx={{ gap: 1, px: { xs: 1.5, sm: 2 }, minHeight: 56 }}>
            {/* Logo */}
            <div className="drag-region flex shrink-0 items-center gap-2.5">
              <div className="grid h-8 w-8 place-items-center rounded-xl bg-gradient-to-br from-brand-a to-brand-b text-xs font-black text-white shadow-lg shadow-brand-a/30">
                TD
              </div>
              <span className="hidden text-sm font-extrabold tracking-tight sm:inline">TurboDown</span>
            </div>

            {/* Abas de navegação — MUI Tabs */}
            <Tabs
              value={navIndex}
              onChange={(_, i) => setActive(NAV[i].id)}
              variant="scrollable"
              scrollButtons="auto"
              allowScrollButtonsMobile
              sx={{ flex: 1, minWidth: 0, '& .MuiTabs-scroller': { overflowX: 'auto' } }}
            >
              {NAV.map(({ id, label, icon: Icon }) => (
                <Tab
                  key={id}
                  icon={<Icon sx={{ fontSize: 17 }} />}
                  iconPosition="start"
                  label={label}
                  id={`nexus-tab-${id}`}
                />
              ))}
            </Tabs>

            {/* Controles da janela — shadcn Button */}
            <div className="flex shrink-0 items-center gap-1">
              <Tooltip title="Minimizar">
                <Button variant="ghost" size="icon-sm" onClick={() => api?.minimizeWindow?.()}>
                  <Minus />
                </Button>
              </Tooltip>
              <Tooltip title="Maximizar">
                <Button variant="ghost" size="icon-sm" onClick={() => api?.maximizeWindow?.()}>
                  <Square />
                </Button>
              </Tooltip>
              <Tooltip title="Fechar">
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => api?.closeWindow?.()}
                  className="hover:bg-red-500/20 hover:text-red-400"
                >
                  <X />
                </Button>
              </Tooltip>
            </div>
          </Toolbar>
        </AppBar>

        {/* ═══ Conteúdo ═══ */}
        <main className="flex min-h-0 flex-1 flex-col overflow-hidden p-3">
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

        <PlayerBar onOpenYouTube={() => setActive('home')} />
      </div>
    </ThemeProvider>
  )
}
