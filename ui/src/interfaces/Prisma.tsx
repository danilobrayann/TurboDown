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
  Menu as MuiMenu,
  ChevronLeft as MuiChevronLeft,
  Remove as MuiMinimize,
  CropSquare as MuiMaximize,
  Close as MuiClose,
} from '@mui/icons-material'
import {
  AppBar,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Toolbar,
  Tooltip,
  Typography,
} from '@mui/material'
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

const DRAWER_W = 232

// Interface Prisma — MUI Drawer + AppBar com vidro, tema sincronizado
export default function Prisma() {
  const [active, setActive] = useState('dashboard')
  const [visited, setVisited] = useState<Set<string>>(() => new Set(['dashboard', 'home']))
  const [drawerOpen, setDrawerOpen] = useState(true)
  const { theme: tdTheme } = useTheme()

  const muiTheme = useMemo(
    () =>
      createTheme({
        palette: {
          mode: 'dark',
          primary: { main: tdTheme.accentColor || '#8b5cf6' },
          background: { default: '#0a0a12', paper: 'rgba(13,13,24,.9)' },
          text: { primary: '#fff', secondary: 'rgba(255,255,255,.6)' },
        },
        shape: { borderRadius: 14 },
        components: {
          MuiListItemButton: {
            styleOverrides: {
              root: {
                borderRadius: 12,
                margin: '1px 8px',
                '&.Mui-selected': {
                  background: `linear-gradient(90deg, ${tdTheme.accentColor || '#8b5cf6'}cc, ${tdTheme.accentColor || '#8b5cf6'}88)`,
                  color: '#fff',
                  boxShadow: `0 4px 18px -6px ${tdTheme.accentColor || '#8b5cf6'}`,
                  '& .MuiListItemIcon-root': { color: '#fff' },
                  '&:hover': { background: `linear-gradient(90deg, ${tdTheme.accentColor || '#8b5cf6'}dd, ${tdTheme.accentColor || '#8b5cf6'}99)` },
                },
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

  return (
    <ThemeProvider theme={muiTheme}>
      <div className="iface-prisma relative flex h-full flex-col overflow-hidden bg-[#0a0a12] text-foreground">
        {/* Orbes suaves de fundo */}
        <div className="aurora-orb aurora-orb-1" style={{ opacity: .14 }} />
        <div className="aurora-orb aurora-orb-2" style={{ opacity: .12 }} />
        <LiquifyDefs />

        <div className="relative z-10 flex min-h-0 flex-1">
          {/* ═══ Drawer MUI — vidro escuro ═══ */}
          <Drawer
            variant="permanent"
            open={drawerOpen}
            sx={{
              width: drawerOpen ? DRAWER_W : 0,
              flexShrink: 0,
              '& .MuiDrawer-paper': {
                width: drawerOpen ? DRAWER_W : 0,
                overflowX: 'hidden',
                background: 'rgba(11,11,20,.78)',
                backdropFilter: 'blur(24px) saturate(150%)',
                WebkitBackdropFilter: 'blur(24px) saturate(150%)',
                borderRight: '1px solid rgba(139,92,246,.14)',
                boxShadow: '8px 0 40px -18px rgba(0,0,0,.8)',
                transition: 'width .25s ease, background .3s ease',
              },
            }}
          >
            <Toolbar sx={{ minHeight: 64 }} />
            <List sx={{ px: 0, pb: 2 }}>
              {NAV.map(({ id, label, icon: Icon }) => (
                <ListItemButton
                  key={id}
                  selected={active === id}
                  onClick={() => setActive(id)}
                  sx={{ py: 1 }}
                >
                  <ListItemIcon sx={{ minWidth: 38 }}>
                    <Icon sx={{ fontSize: 19 }} />
                  </ListItemIcon>
                  <ListItemText
                    primary={label}
                    slotProps={{ primary: { sx: { fontSize: 13, fontWeight: 600 } } }}
                  />
                </ListItemButton>
              ))}
            </List>
            <Divider sx={{ mx: 2, borderColor: 'rgba(255,255,255,.08)' }} />
            <div className="mx-3 mt-3 rounded-xl border border-sky-400/15 bg-sky-400/[0.07] p-3">
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'skyblue', display: 'block' }}>
                Nuvem TurboDown
              </Typography>
              <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: 10 }}>
                Backup e sync dos seus arquivos
              </Typography>
            </div>
          </Drawer>

          {/* ═══ Coluna principal: AppBar + conteúdo ═══ */}
          <div className="flex min-w-0 flex-1 flex-col">
            <AppBar
              position="static"
              elevation={0}
              className="drag-region"
              sx={{
                background: 'transparent',
                boxShadow: 'none',
                minHeight: 56,
              }}
            >
              <Toolbar variant="dense" sx={{ gap: 1, px: { xs: 1.5, sm: 2 } }}>
                <Tooltip title={drawerOpen ? 'Recolher menu' : 'Expandir menu'}>
                  <IconButton
                    onClick={() => setDrawerOpen((v) => !v)}
                    size="small"
                    sx={{ color: 'text.secondary', '&:hover': { backgroundColor: 'rgba(255,255,255,.08)' } }}
                  >
                    {drawerOpen ? <MuiChevronLeft sx={{ fontSize: 20 }} /> : <MuiMenu sx={{ fontSize: 20 }} />}
                  </IconButton>
                </Tooltip>

                <div className="drag-region flex items-center gap-2.5">
                  <div className="grid h-8 w-8 place-items-center rounded-xl bg-gradient-to-br from-brand-a to-brand-b text-xs font-black text-white shadow-lg shadow-brand-a/30">
                    TD
                  </div>
                  <div className="leading-tight">
                    <Typography variant="subtitle2" sx={{ fontWeight: 800, letterSpacing: '-0.02em' }}>
                      TurboDown
                    </Typography>
                    <Typography variant="caption" sx={{ color: 'primary.main', fontSize: 9, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.12em' }}>
                      Prisma
                    </Typography>
                  </div>
                </div>

                <div className="flex-1" />

                {/* Controles da janela */}
                <div className="flex items-center gap-0.5">
                  <IconButton size="small" onClick={() => api?.minimizeWindow?.()} sx={{ color: 'text.secondary' }}>
                    <MuiMinimize sx={{ fontSize: 16 }} />
                  </IconButton>
                  <IconButton size="small" onClick={() => api?.maximizeWindow?.()} sx={{ color: 'text.secondary' }}>
                    <MuiMaximize sx={{ fontSize: 13 }} />
                  </IconButton>
                  <IconButton
                    size="small"
                    onClick={() => api?.closeWindow?.()}
                    sx={{ color: 'text.secondary', '&:hover': { backgroundColor: 'rgba(239,68,68,.25)', color: '#fff' } }}
                  >
                    <MuiClose sx={{ fontSize: 16 }} />
                  </IconButton>
                </div>
              </Toolbar>
            </AppBar>

            {/* ═══ Conteúdo ═══ */}
            <main className="flex min-h-0 flex-1 flex-col overflow-hidden p-3 pt-0">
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
        </div>

        <PlayerBar onOpenYouTube={() => setActive('home')} />
      </div>
    </ThemeProvider>
  )
}
