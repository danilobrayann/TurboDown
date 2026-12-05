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
  Add as MuiAdd,
} from '@mui/icons-material'
import { SpeedDial, SpeedDialAction } from '@mui/material'
import { createTheme, ThemeProvider } from '@mui/material/styles'
import { Minus, Square, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PlayerBar } from '@/components/PlayerBar'
import { LiquifyDefs } from '@/components/fx/liquify'
import { Nuvem } from '@/components/Nuvem'
import { Google } from '@/components/Google'
import { useTheme } from '@/hooks/useTheme'
import { StudioDashboard } from './Dashboard'
import { StudioYouTube } from './YouTube'
import { StudioDownloads } from './Downloads'
import { StudioSettings } from './Settings'
import { StudioSocial, StudioWallpapers, StudioGemini } from './WebSites'
import { Stream } from '@/components/Stream'

const api = (window as any).api

const NAV = [
  { id: 'dashboard', label: 'Dashboard', icon: MuiDashboard },
  { id: 'home', label: 'YouTube', icon: MuiTv },
  { id: 'stream', label: 'Stream', icon: MuiTv },
  { id: 'google', label: 'Google', icon: MuiSearch },
  { id: 'wallpapers', label: 'Wallpapers', icon: MuiImage },
  { id: 'gemini', label: 'Gemini', icon: MuiSparkles },
  { id: 'downloads', label: 'Downloads', icon: MuiDownload },
  { id: 'social', label: 'Redes +', icon: MuiGlobe },
  { id: 'nuvem', label: 'Nuvem', icon: MuiCloud },
  { id: 'settings', label: 'Configurações', icon: MuiSettings },
]

// Páginas do Studio — construídas do zero com MUI + shadcn
const PAGES: Record<string, ComponentType<any>> = {
  dashboard: StudioDashboard,
  home: StudioYouTube,
  stream: Stream,
  google: Google, // módulo complexo — migração gradual
  wallpapers: StudioWallpapers,
  gemini: StudioGemini,
  downloads: StudioDownloads,
  social: StudioSocial,
  nuvem: Nuvem, // módulo complexo — migração gradual
  settings: StudioSettings,
}

// Páginas que gerenciam o próprio scroll (webviews/Nuvem/Google)
const WEB_PAGES = new Set(['home', 'stream', 'google', 'social', 'wallpapers', 'gemini', 'nuvem'])

// Interface Studio — navegação via SpeedDial (FAB) flutuante, telas MUI do zero
export default function Studio() {
  const [active, setActive] = useState('dashboard')
  const [visited, setVisited] = useState<Set<string>>(() => new Set(['dashboard', 'home']))
  const [dialOpen, setDialOpen] = useState(false)
  const { theme: tdTheme } = useTheme()

  const muiTheme = useMemo(
    () =>
      createTheme({
        palette: {
          mode: 'dark',
          primary: { main: tdTheme.accentColor || '#8b5cf6' },
          background: { default: '#0c0c15', paper: '#12121f' },
          text: { primary: '#fff', secondary: 'rgba(255,255,255,.55)' },
        },
        shape: { borderRadius: 14 },
        components: {
          MuiSpeedDialAction: {
            styleOverrides: {
              fab: {
                width: 46, height: 46, borderRadius: '14px',
                background: 'rgba(20,20,36,.92)',
                border: '1px solid rgba(139,92,246,.3)',
                color: '#fff',
                boxShadow: '0 8px 24px -8px rgba(0,0,0,.7)',
                '&:hover': { background: 'rgba(139,92,246,.35)' },
              },
              staticTooltipLabel: {
                borderRadius: '10px', fontSize: 12, fontWeight: 700,
                background: 'rgba(14,14,26,.95)', border: '1px solid rgba(139,92,246,.3)',
              },
            },
          },
          MuiFab: {
            styleOverrides: {
              root: {
                background: 'linear-gradient(135deg, var(--td-brand-a, #8b5cf6), var(--td-brand-b, #d946ef))',
                '&:hover': { background: 'linear-gradient(135deg, var(--td-brand-a, #8b5cf6), var(--td-brand-b, #d946ef))', filter: 'brightness(1.15)' },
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
      <div className="iface-studio relative flex h-full flex-col overflow-hidden bg-[#0c0c15] text-foreground">
        <div className="aurora-orb aurora-orb-1" style={{ opacity: .13 }} />
        <div className="aurora-orb aurora-orb-2" style={{ opacity: .11 }} />
        <LiquifyDefs />

        {/* Faixa superior mínima — drag + marca + controles */}
        <header className="drag-region relative z-10 mx-4 mt-3 flex h-9 shrink-0 items-center justify-between px-1">
          <div className="flex items-center gap-2.5">
            <div className="grid h-6 w-6 place-items-center rounded-lg bg-gradient-to-br from-brand-a to-brand-b text-[10px] font-black text-white">
              TD
            </div>
            <span className="text-xs font-bold tracking-tight text-foreground/70">TurboDown</span>
            <span className="rounded-full border border-violet-400/25 bg-violet-400/10 px-2 py-px text-[8px] font-extrabold uppercase tracking-[.16em] text-violet-300">
              Studio
            </span>
          </div>
          <div className="flex items-center gap-0.5">
            <Button variant="ghost" size="icon-xs" onClick={() => api?.minimizeWindow?.()} title="Minimizar"><Minus /></Button>
            <Button variant="ghost" size="icon-xs" onClick={() => api?.maximizeWindow?.()} title="Maximizar"><Square /></Button>
            <Button variant="ghost" size="icon-xs" onClick={() => api?.closeWindow?.()} title="Fechar" className="hover:bg-red-500/20 hover:text-red-400"><X /></Button>
          </div>
        </header>

        {/* Conteúdo — páginas visitadas ficam montadas (webviews não recarregam) */}
        <main className="relative z-10 flex min-h-0 flex-1 flex-col overflow-hidden px-5 pb-28 pt-2">
          {Object.entries(PAGES).map(([id, Comp]) =>
            visited.has(id) ? (
              <div
                key={id}
                className={
                  active === id
                    ? `flex min-h-0 flex-1 flex-col ${WEB_PAGES.has(id) ? 'overflow-hidden' : 'overflow-y-auto'}`
                    : 'hidden'
                }
              >
                <Comp onNavigate={setActive} />
              </div>
            ) : null,
          )}
        </main>

        {/* SpeedDial — navegação flutuante */}
        <SpeedDial
          ariaLabel="Navegação"
          icon={<MuiAdd />}
          direction="up"
          open={dialOpen}
          onOpen={() => setDialOpen(true)}
          onClose={() => setDialOpen(false)}
          sx={{ position: 'absolute', bottom: 88, right: 22, zIndex: 30 }}
        >
          {NAV.map(({ id, label, icon: Icon }) => (
            <SpeedDialAction
              key={id}
              icon={<Icon sx={{ fontSize: 19 }} />}
              title={label}
              placement="left"
              onClick={() => { setActive(id); setDialOpen(false) }}
            />
          ))}
        </SpeedDial>

        <PlayerBar onOpenYouTube={() => setActive('home')} />
      </div>
    </ThemeProvider>
  )
}
