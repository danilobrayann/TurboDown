import {
  MonitorPlay,
  Cloud,
  Download,
  Image,
  Settings,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Upload,
  Zap,
  FolderOpen,
  Clock3,
  Maximize2,
  Minimize2,
  Music,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { motion } from 'motion/react'
import { useClock, useClockGradient } from '@/hooks/useClock'
import { useActiveDownloads, useCloudStats, useNowPlaying, useUploadProgress } from '@/hooks/useDashboard'
import { dominantColor, hashTintColor } from '@/lib/dominantColor'
import { downloadEngine, loadHistory } from '@/lib/downloadEngine'
import {
  PLAYER_STATE_JS, PLAYER_TOGGLE_JS, PLAYER_PREV_JS, PLAYER_NEXT_JS,
  PLAYER_SEEK_JS, execYouTube,
} from '@/lib/playerBridge'
import type { NowPlaying } from '@/lib/api'

// Resolve a maior thumbnail disponível que realmente carrega:
// maxres (1280px) → cover da página → hqdefault → sddefault
function useBestCover(track: NowPlaying | null): string {
  const [url, setUrl] = useState('')
  const key = track ? `${track.videoId}|${track.cover}|${track.coverHQ}` : ''
  useEffect(() => {
    const candidates = [
      track?.coverHQ,
      track?.cover,
      track?.videoId ? `https://i.ytimg.com/vi/${track.videoId}/maxresdefault.jpg` : '',
      track?.videoId ? `https://i.ytimg.com/vi/${track.videoId}/hqdefault.jpg` : '',
      track?.videoId ? `https://i.ytimg.com/vi/${track.videoId}/sddefault.jpg` : '',
    ].filter((u): u is string => !!u)
    const uniq = candidates.filter((u, i) => candidates.indexOf(u) === i)
    if (!uniq.length) { setUrl(''); return }
    let alive = true, idx = 0
    const next = () => {
      if (!alive) return
      if (idx >= uniq.length) { setUrl(''); return }
      const img = document.createElement('img')
      img.onload = () => { if (alive) setUrl(uniq[idx]) }
      img.onerror = () => { idx++; next() }
      img.src = uniq[idx]
    }
    next()
    return () => { alive = false }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return url
}

// Capa do YouTube com cadeia de fallback: maxres → hq → vi/{id}/hqdefault
function TrackCover({ track }: { track: NowPlaying }) {
  const candidates = [
    track.coverHQ,
    track.cover,
    track.videoId ? `https://i.ytimg.com/vi/${track.videoId}/hqdefault.jpg` : '',
    track.videoId ? `https://i.ytimg.com/vi/${track.videoId}/mqdefault.jpg` : '',
  ].filter((u, i, a) => u && a.indexOf(u) === i)
  const [idx, setIdx] = useState(0)
  useEffect(() => setIdx(0), [track.videoId, track.cover, track.coverHQ])
  const src = candidates[Math.min(idx, candidates.length - 1)]
  if (!src) {
    return (
      <div className="grid h-full w-full place-items-center">
        <Music size={20} className="text-brand-a" />
      </div>
    )
  }
  return (
    <img
      src={src}
      alt=""
      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-110"
      onError={() => setIdx((i) => i + 1)}
    />
  )
}

// Estado do player dentro do webview (poll 1s — mesmo do PlayerBar)
interface PlayerState { paused: boolean; t: number; d: number }
function usePlayerState(enabled: boolean): PlayerState | null {
  const [st, setSt] = useState<PlayerState | null>(null)
  useEffect(() => {
    if (!enabled) { setSt(null); return }
    let alive = true
    const poll = async () => {
      const s = await execYouTube(PLAYER_STATE_JS)
      if (alive) setSt(s ? { paused: !!s.paused, t: s.t || 0, d: s.d || 0 } : null)
    }
    poll()
    const id = setInterval(poll, 1000)
    return () => { alive = false; clearInterval(id) }
  }, [enabled])
  return st
}

const fmtTime = (s: number) => {
  if (!isFinite(s) || s < 0) return '0:00'
  const m = Math.floor(s / 60), sec = Math.floor(s % 60)
  return `${m}:${sec.toString().padStart(2, '0')}`
}

// Downloads concluídos por dia — últimos 7 dias (sparkline)
function useWeekDownloads(): number[] {
  const version = useSyncExternalStore(downloadEngine.subscribe, downloadEngine.getVersion)
  return useMemo(() => {
    void version
    const days = new Array(7).fill(0)
    const now = Date.now()
    const DAY = 86400000
    for (const h of loadHistory()) {
      const age = Math.floor((now - (h.date || 0)) / DAY)
      if (age >= 0 && age < 7) days[6 - age]++
    }
    return days
  }, [version])
}

function Sparkline({ data, color = '#8b5cf6' }: { data: number[]; color?: string }) {
  const max = Math.max(...data, 1)
  const w = 72, h = 20
  const pts = data.map((v, i) => {
    const x = (i / (data.length - 1)) * w
    const y = h - 2 - (v / max) * (h - 5)
    return `${x.toFixed(1)},${y.toFixed(1)}`
  }).join(' ')
  return (
    <svg width={w} height={h} className="overflow-visible">
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" opacity="0.9" />
      <circle cx={(data.length - 1) / (data.length - 1) * w} cy={h - 2 - (data[6] / max) * (h - 5)} r="2.4" fill={color} />
    </svg>
  )
}

interface Props {
  onNavigate: (tab: string) => void
}

const SHORTCUTS = [
  { tab: 'home', label: 'YouTube', sub: 'Assistir e baixar', icon: MonitorPlay, tint: 'text-red-400' },
  { tab: 'nuvem', label: 'Nuvem', sub: 'Seus arquivos', icon: Cloud, tint: 'text-sky-400' },
  { tab: 'downloads', label: 'Downloads', sub: 'Histórico', icon: Download, tint: 'text-emerald-400' },
  { tab: 'wallpapers', label: 'Wallpapers', sub: 'Papéis de parede', icon: Image, tint: 'text-amber-400' },
  { tab: 'settings', label: 'Config', sub: 'Ajustes', icon: Settings, tint: 'text-brand-a' },
]

const fadeUp = {
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0 },
}

export function Dashboard({ onNavigate }: Props) {
  const clock = useClock()
  const gradient = useClockGradient()
  const cloud = useCloudStats()
  const activeDownloads = useActiveDownloads()
  const upload = useUploadProgress()
  const track = useNowPlaying()
  const weekDownloads = useWeekDownloads()
  const [focus, setFocus] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const orbA = useRef<HTMLDivElement>(null)
  const orbB = useRef<HTMLDivElement>(null)

  // Orbes que seguem o mouse com lerp suave (sem re-render)
  useEffect(() => {
    const pos = { x: innerWidth / 2, y: innerHeight / 3 }
    const cur = { x: pos.x, y: pos.y }
    let raf = 0
    const onMove = (e: MouseEvent) => { pos.x = e.clientX; pos.y = e.clientY }
    const loop = () => {
      cur.x += (pos.x - cur.x) * 0.04
      cur.y += (pos.y - cur.y) * 0.04
      const r = rootRef.current?.getBoundingClientRect()
      if (r && orbA.current && orbB.current) {
        orbA.current.style.transform = `translate(${cur.x - r.left - 140}px, ${cur.y - r.top - 140}px)`
        orbB.current.style.transform = `translate(${cur.x - r.left - 60}px, ${cur.y - r.top - 60}px)`
      }
      raf = requestAnimationFrame(loop)
    }
    window.addEventListener('mousemove', onMove)
    raf = requestAnimationFrame(loop)
    return () => { window.removeEventListener('mousemove', onMove); cancelAnimationFrame(raf) }
  }, [])

  // ── Capa do álbum como fundo do dashboard (port do legado) ──────────────
  const coverOn = !!(track?.cover && track.playing !== false && (track.title || track.artist))
  const artUrl = useBestCover(coverOn ? track : null)
  const bgCover = artUrl || track?.cover || ''
  const [glow, setGlow] = useState<{ r: number; g: number; b: number } | null>(null)
  const glowFor = useRef('')
  useEffect(() => {
    if (!coverOn || !bgCover || glowFor.current === bgCover) return
    glowFor.current = bgCover
    dominantColor(bgCover).then((c) => {
      const col = c || hashTintColor(bgCover)
      setGlow(col)
      document.documentElement.style.setProperty(
        '--dash-glow', `rgba(${col.r},${col.g},${col.b},.35)`)
    })
  }, [coverOn, bgCover])
  useEffect(() => () => {
    document.documentElement.style.removeProperty('--dash-glow')
  }, [])

  // ── Mini-player: estado real do vídeo no webview ─────────────────────────
  const hasTrack = !!(track && (track.title || track.artist))
  const player = usePlayerState(hasTrack)
  const playing = hasTrack && player ? !player.paused : !!track?.playing
  const progress = player && player.d > 0 ? Math.min(100, (player.t / player.d) * 100) : 0

  const seek = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!player?.d) return
    const rect = e.currentTarget.getBoundingClientRect()
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
    void execYouTube(PLAYER_SEEK_JS(ratio * player.d))
  }

  const stats = [
    { label: 'Downloads ativos', value: String(activeDownloads), icon: Zap, tint: 'text-amber-400', extra: <Sparkline data={weekDownloads} color="#fbbf24" /> },
    { label: 'Na nuvem', value: cloud.size, icon: Cloud, tint: 'text-sky-400' },
    { label: 'Arquivos na nuvem', value: cloud.count, icon: FolderOpen, tint: 'text-brand-a' },
    { label: 'Sessão', value: clock.uptime, icon: Clock3, tint: 'text-emerald-400' },
  ]

  return (
    <div ref={rootRef} className={`relative flex h-full min-h-0 flex-col gap-3 ${coverOn ? 'dash-cover-on' : ''}`}>
      {/* Capa do álbum como fundo (estilo legado) */}
      {coverOn && (
        <div
          className="dash-cover-bg on"
          style={{ backgroundImage: `url(${bgCover})` }}
        />
      )}
      {/* Orbes reativas ao mouse */}
      {!focus && (
        <>
          <div ref={orbA} className="dash-orb a" />
          <div ref={orbB} className="dash-orb b" />
        </>
      )}

      {/* Hero — relógio com gradiente por horário (+ cor dominante da capa) */}
      <motion.section
        {...fadeUp}
        transition={{ duration: 0.45, ease: 'easeOut' }}
        className="glass-sheen glass relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-3xl px-8 py-6 text-center"
        style={glow && coverOn ? {
          background: `linear-gradient(135deg, rgba(${glow.r},${glow.g},${glow.b},.30), rgba(${glow.b},${glow.r},${glow.g},.20), rgba(${glow.g},${glow.b},${glow.r},.16))`,
        } : undefined}
      >
        <button
          onClick={() => setFocus((f) => !f)}
          title={focus ? 'Sair do modo foco' : 'Modo foco (só relógio)'}
          className="absolute right-4 top-4 z-10 grid h-8 w-8 place-items-center rounded-xl bg-white/[0.06] text-muted-foreground transition hover:bg-white/[0.12] hover:text-foreground"
        >
          {focus ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
        </button>
        <div className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full bg-brand-a/15 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-28 -right-20 h-72 w-72 rounded-full bg-brand-b/10 blur-3xl" />
        <div className="relative flex h-full min-h-0 flex-1 flex-col items-center justify-center">
          {/* Arte do álbum em alta resolução */}
          {coverOn && artUrl && (
            <div className="dash-art-wrap mb-5">
              <img src={artUrl} alt="" className="dash-art" draggable={false} />
              <div className="mt-2 flex items-center justify-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-foreground/60">
                <span className="relative flex h-1.5 w-1.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-70" />
                  <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
                </span>
                Tocando agora
                {playing && <span className="eq ml-1"><i /><i /><i /><i /></span>}
              </div>
              {(track?.title || track?.artist) && (
                <p className="mt-1 max-w-[300px] truncate text-sm font-semibold text-foreground/85">
                  {track?.title}{track?.artist ? ` — ${track.artist}` : ''}
                </p>
              )}
            </div>
          )}
          <p className="text-sm font-medium text-muted-foreground">{clock.greeting}</p>
          <h1
            className="mt-2 text-7xl font-black tracking-tight"
            style={{
              backgroundImage: gradient || 'linear-gradient(90deg,#8b5cf6,#ec4899)',
              WebkitBackgroundClip: 'text',
              backgroundClip: 'text',
              color: 'transparent',
            }}
          >
            {clock.time}
          </h1>
          <p className="mt-2 text-sm capitalize text-muted-foreground">{clock.date}</p>
        </div>
      </motion.section>

      {!focus && (
        <>
          {/* Stats */}
          <motion.section
            {...fadeUp} transition={{ duration: 0.45, delay: 0.08, ease: 'easeOut' }}
            className="relative grid grid-cols-2 gap-3 xl:grid-cols-4"
          >
            {stats.map(({ label, value, icon: Icon, tint, extra }) => (
              <div key={label} className="glass glass-sheen flex items-center gap-3 rounded-2xl p-3">
                <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/[0.05]">
                  <Icon size={17} className={tint} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-base font-bold leading-tight">{value}</p>
                  <p className="truncate text-[11px] text-muted-foreground">{label}</p>
                  {extra && <div className="mt-1">{extra}</div>}
                </div>
              </div>
            ))}
          </motion.section>

          {/* Mini-player */}
          {hasTrack && (
            <motion.div {...fadeUp} transition={{ duration: 0.45, delay: 0.14, ease: 'easeOut' }}>
              <div className="glass group relative rounded-2xl p-3">
                <div className="flex items-center gap-3">
                  <button onClick={() => onNavigate('home')} className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-white/5">
                    <TrackCover track={track!} />
                    <div className="absolute inset-0 grid place-items-center bg-black/30 opacity-0 transition group-hover:opacity-100">
                      <Play size={18} className="text-white" />
                    </div>
                  </button>
                  <button onClick={() => onNavigate('home')} className="min-w-0 flex-1 text-left">
                    <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                      <span className="relative flex h-2 w-2">
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                        <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
                      </span>
                      Tocando agora
                    </p>
                    <p className="mt-0.5 truncate text-sm font-semibold">{track?.title || '—'}</p>
                    <p className="truncate text-xs text-muted-foreground">{track?.artist || ''}</p>
                  </button>
                  {/* Controles */}
                  <div className="flex shrink-0 items-center gap-0.5">
                    <button onClick={() => void execYouTube(PLAYER_PREV_JS)} title="Anterior"
                      className="grid h-8 w-8 place-items-center rounded-lg text-muted-foreground transition hover:bg-white/[0.08] hover:text-foreground">
                      <SkipBack size={15} />
                    </button>
                    <button onClick={() => void execYouTube(PLAYER_TOGGLE_JS)} title={playing ? 'Pausar' : 'Tocar'}
                      className="grid h-9 w-9 place-items-center rounded-full bg-brand-a/90 text-white shadow-lg shadow-brand-a/30 transition hover:bg-brand-a">
                      {playing ? <Pause size={15} /> : <Play size={15} className="ml-0.5" />}
                    </button>
                    <button onClick={() => void execYouTube(PLAYER_NEXT_JS)} title="Próxima"
                      className="grid h-8 w-8 place-items-center rounded-lg text-muted-foreground transition hover:bg-white/[0.08] hover:text-foreground">
                      <SkipForward size={15} />
                    </button>
                  </div>
                </div>
                {/* Progresso clicável */}
                {player && player.d > 0 && (
                  <div className="mt-2.5">
                    <div className="group/bar relative h-1.5 cursor-pointer rounded-full bg-white/10" onClick={seek}>
                      <div className="h-full rounded-full bg-gradient-to-r from-brand-a to-brand-b transition-[width] duration-1000"
                        style={{ width: `${progress}%` }} />
                      <div className="absolute top-1/2 h-3 w-3 -translate-y-1/2 rounded-full bg-white opacity-0 shadow transition group-hover/bar:opacity-100"
                        style={{ left: `calc(${progress}% - 6px)` }} />
                    </div>
                    <div className="mt-1 flex justify-between text-[10px] font-medium text-muted-foreground">
                      <span>{fmtTime(player.t)}</span>
                      <span>{fmtTime(player.d)}</span>
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          )}

          {/* Upload para a nuvem */}
          {upload.active && (
            <motion.button
              {...fadeUp} transition={{ duration: 0.45, delay: 0.2, ease: 'easeOut' }}
              onClick={() => onNavigate('nuvem')}
              className="glass group relative flex w-full items-center gap-3 rounded-2xl p-3 text-left transition hover:bg-white/[0.06]"
            >
              <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-sky-500/15">
                <Upload size={17} className="text-sky-400" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">{upload.title}</p>
                <p className="truncate text-xs text-muted-foreground">{upload.name || 'Arquivo(s) na fila'}</p>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-sky-400 to-brand-a transition-all duration-300"
                    style={{ width: `${upload.pct}%` }}
                  />
                </div>
              </div>
              <span className="text-lg font-bold text-sky-300">{upload.pct}%</span>
            </motion.button>
          )}

          {/* Atalhos */}
          <motion.section
            {...fadeUp} transition={{ duration: 0.45, delay: 0.26, ease: 'easeOut' }}
            className="relative grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5"
          >
            {SHORTCUTS.map(({ tab, label, sub, icon: Icon, tint }) => (
              <button
                key={tab}
                onClick={() => onNavigate(tab)}
                className="glass glass-sheen group rounded-2xl p-3 text-left transition-all duration-200 hover:-translate-y-0.5 hover:bg-white/[0.07]"
              >
                <Icon size={19} className={`${tint} transition-transform duration-200 group-hover:scale-110`} />
                <p className="mt-2 text-[13px] font-semibold">{label}</p>
                <p className="text-[11px] text-muted-foreground">{sub}</p>
              </button>
            ))}
          </motion.section>
        </>
      )}
    </div>
  )
}
