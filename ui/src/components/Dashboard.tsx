import {
  MonitorPlay,
  Cloud,
  Download,
  Image,
  Settings,
  Play,
  Music,
  Upload,
  Zap,
  FolderOpen,
  Clock3,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useClock, useClockGradient } from '@/hooks/useClock'
import { useActiveDownloads, useCloudStats, useNowPlaying, useUploadProgress } from '@/hooks/useDashboard'
import { dominantColor } from '@/lib/dominantColor'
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

export function Dashboard({ onNavigate }: Props) {
  const clock = useClock()
  const gradient = useClockGradient()
  const cloud = useCloudStats()
  const activeDownloads = useActiveDownloads()
  const upload = useUploadProgress()
  const track = useNowPlaying()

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
      setGlow(c)
      if (c) {
        document.documentElement.style.setProperty(
          '--dash-glow', `rgba(${c.r},${c.g},${c.b},.35)`)
      }
    })
  }, [coverOn, bgCover])
  useEffect(() => () => {
    document.documentElement.style.removeProperty('--dash-glow')
  }, [])

  const stats = [
    { label: 'Downloads ativos', value: String(activeDownloads), icon: Zap, tint: 'text-amber-400' },
    { label: 'Na nuvem', value: cloud.size, icon: Cloud, tint: 'text-sky-400' },
    { label: 'Arquivos na nuvem', value: cloud.count, icon: FolderOpen, tint: 'text-brand-a' },
    { label: 'Sessão', value: clock.uptime, icon: Clock3, tint: 'text-emerald-400' },
  ]

  return (
    <div className={`relative flex h-full min-h-0 flex-col gap-3 ${coverOn ? 'dash-cover-on' : ''}`}>
      {/* Capa do álbum como fundo (estilo legado) */}
      {coverOn && (
        <div
          className="dash-cover-bg on"
          style={{ backgroundImage: `url(${bgCover})` }}
        />
      )}
      {/* Hero — relógio com gradiente por horário (+ cor dominante da capa) */}
      <section
        className="glass-sheen glass relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-3xl px-8 py-6 text-center"
        style={glow && coverOn ? {
          background: `linear-gradient(135deg, rgba(${glow.r},${glow.g},${glow.b},.30), rgba(${glow.b},${glow.r},${glow.g},.20), rgba(${glow.g},${glow.b},${glow.r},.16))`,
        } : undefined}
      >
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
      </section>

      {/* Stats */}
      <section className="relative grid grid-cols-2 gap-3 xl:grid-cols-4">
        {stats.map(({ label, value, icon: Icon, tint }) => (
          <div key={label} className="glass glass-sheen flex items-center gap-3 rounded-2xl p-3">
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/[0.05]">
              <Icon size={17} className={tint} />
            </div>
            <div className="min-w-0">
              <p className="truncate text-base font-bold leading-tight">{value}</p>
              <p className="truncate text-[11px] text-muted-foreground">{label}</p>
            </div>
          </div>
        ))}
      </section>

      {/* Now playing */}
      {track && (track.title || track.artist) && (
        <button
          onClick={() => onNavigate('home')}
          className="glass group relative flex w-full items-center gap-3 rounded-2xl p-3 text-left transition hover:bg-white/[0.06]"
        >
          <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-xl bg-white/5">
            <TrackCover track={track} />
            <div className="absolute inset-0 grid place-items-center bg-black/30 opacity-0 transition group-hover:opacity-100">
              <Play size={18} className="text-white" />
            </div>
          </div>
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
              </span>
              Tocando agora
            </p>
            <p className="mt-0.5 truncate text-sm font-semibold">{track.title || '—'}</p>
            <p className="truncate text-xs text-muted-foreground">{track.artist || ''}</p>
          </div>
        </button>
      )}

      {/* Upload para a nuvem */}
      {upload.active && (
        <button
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
        </button>
      )}

      {/* Atalhos */}
      <section className="relative grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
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
      </section>
    </div>
  )
}
