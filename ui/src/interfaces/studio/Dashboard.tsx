import { useEffect, useRef, useState } from 'react'
import { Card, CardContent, Grid, Typography, IconButton, Chip } from '@mui/material'
import {
  OndemandVideo, Cloud, Download, Settings, PlayArrow, MusicNote,
  Upload, Bolt, FolderOpen, AccessTime, OpenInNew,
} from '@mui/icons-material'
import { useClock, useClockGradient } from '@/hooks/useClock'
import { useActiveDownloads, useCloudStats, useNowPlaying, useUploadProgress } from '@/hooks/useDashboard'
import { dominantColor, hashTintColor } from '@/lib/dominantColor'
import type { NowPlaying } from '@/lib/api'

const SHORTCUTS = [
  { tab: 'home', label: 'YouTube', sub: 'Assistir e baixar', icon: OndemandVideo },
  { tab: 'google', label: 'Google', sub: 'Busca e conta', icon: OpenInNew },
  { tab: 'nuvem', label: 'Nuvem', sub: 'Seus arquivos', icon: Cloud },
  { tab: 'downloads', label: 'Downloads', sub: 'Fila e histórico', icon: Download },
  { tab: 'settings', label: 'Ajustes', sub: 'Tema e prefs', icon: Settings },
]

function useBestCover(track: NowPlaying | null): string {
  const [url, setUrl] = useState('')
  const key = track ? `${track.videoId}|${track.cover}|${track.coverHQ}` : ''
  useEffect(() => {
    const candidates = [
      track?.coverHQ, track?.cover,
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

function TrackCover({ track }: { track: NowPlaying }) {
  const candidates = [
    track.coverHQ, track.cover,
    track.videoId ? `https://i.ytimg.com/vi/${track.videoId}/hqdefault.jpg` : '',
    track.videoId ? `https://i.ytimg.com/vi/${track.videoId}/mqdefault.jpg` : '',
  ].filter((u, i, a) => u && a.indexOf(u) === i)
  const [idx, setIdx] = useState(0)
  useEffect(() => setIdx(0), [track.videoId, track.cover, track.coverHQ])
  const src = candidates[Math.min(idx, candidates.length - 1)]
  if (!src) return <MusicNote sx={{ fontSize: 22 }} color="primary" />
  return (
    <img
      src={src} alt=""
      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
      onError={() => setIdx((i) => i + 1)}
    />
  )
}

export function StudioDashboard({ onNavigate }: { onNavigate: (t: string) => void }) {
  const clock = useClock()
  const gradient = useClockGradient()
  const cloud = useCloudStats()
  const activeDownloads = useActiveDownloads()
  const upload = useUploadProgress()
  const track = useNowPlaying()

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
      document.documentElement.style.setProperty('--dash-glow', `rgba(${col.r},${col.g},${col.b},.35)`)
    })
  }, [coverOn, bgCover])
  useEffect(() => () => {
    document.documentElement.style.removeProperty('--dash-glow')
  }, [])

  const stats = [
    { label: 'Downloads ativos', value: String(activeDownloads), icon: Bolt },
    { label: 'Na nuvem', value: cloud.size, icon: Cloud },
    { label: 'Arquivos na nuvem', value: cloud.count, icon: FolderOpen },
    { label: 'Sessão', value: clock.uptime, icon: AccessTime },
  ]

  const cardSx = {
    height: '100%',
    borderRadius: '18px',
    background: coverOn ? 'rgba(255,255,255,.07)' : 'rgba(255,255,255,.05)',
    border: '1px solid rgba(139,92,246,.15)',
    backdropFilter: 'blur(20px)',
    WebkitBackdropFilter: 'blur(20px)',
    transition: 'transform .18s ease, box-shadow .18s ease',
    '&:hover': { transform: 'translateY(-2px)', boxShadow: '0 14px 34px -14px rgba(0,0,0,.6)' },
  } as const

  return (
    <div className={`studio-dash relative flex h-full min-h-0 flex-col gap-4 ${coverOn ? 'dash-cover-on' : ''}`}>
      {coverOn && <div className="dash-cover-bg on" style={{ backgroundImage: `url(${bgCover})` }} />}

      {/* Hero — relógio */}
      <Card elevation={0} sx={{ ...cardSx, position: 'relative', overflow: 'hidden', flexShrink: 0 }}>
        {glow && coverOn && (
          <div style={{
            position: 'absolute', inset: 0, pointerEvents: 'none',
            background: `linear-gradient(135deg, rgba(${glow.r},${glow.g},${glow.b},.28), rgba(${glow.g},${glow.b},${glow.r},.18))`,
          }} />
        )}
        <CardContent sx={{ position: 'relative', py: 4, textAlign: 'center' }}>
          {coverOn && artUrl && (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: 16 }}>
              <div className="dash-art" style={{ ['--dash-glow' as string]: undefined }}>
                <img src={artUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 22 }} />
              </div>
              <Chip
                size="small"
                icon={<span style={{ width: 7, height: 7, borderRadius: '50%', background: '#34d399', display: 'inline-block' }} />}
                label="Tocando agora"
                sx={{ mt: 1.5, fontSize: 10, fontWeight: 800, letterSpacing: '.14em', textTransform: 'uppercase', color: 'rgba(255,255,255,.65)', background: 'rgba(255,255,255,.07)', border: '1px solid rgba(255,255,255,.12)' }}
              />
              {(track?.title || track?.artist) && (
                <Typography variant="body2" sx={{ mt: 1, fontWeight: 700, maxWidth: 340, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {track?.title}{track?.artist ? ` — ${track.artist}` : ''}
                </Typography>
              )}
            </div>
          )}
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>{clock.greeting}</Typography>
          <Typography
            variant="h1"
            sx={{
              mt: 1, fontSize: 'clamp(48px, 8vw, 84px)', fontWeight: 900, lineHeight: 1, letterSpacing: '-.03em',
              backgroundImage: gradient || 'linear-gradient(90deg,#8b5cf6,#ec4899)',
              WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent',
            }}
          >
            {clock.time}
          </Typography>
          <Typography variant="body2" sx={{ mt: 1.5, color: 'text.secondary', textTransform: 'capitalize' }}>{clock.date}</Typography>
        </CardContent>
      </Card>

      {/* Stats */}
      <Grid container spacing={2} sx={{ flexShrink: 0 }}>
        {stats.map(({ label, value, icon: Icon }) => (
          <Grid key={label} size={{ xs: 6, xl: 3 }}>
            <Card elevation={0} sx={cardSx}>
              <CardContent sx={{ display: 'flex', alignItems: 'center', gap: 1.5, py: 2, '&:last-child': { pb: 2 } }}>
                <div style={{ width: 38, height: 38, borderRadius: 12, display: 'grid', placeItems: 'center', background: 'rgba(139,92,246,.14)', flexShrink: 0 }}>
                  <Icon sx={{ fontSize: 19 }} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <Typography variant="h6" sx={{ fontWeight: 800, lineHeight: 1.1, fontSize: 17 }}>{value}</Typography>
                  <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: 11 }}>{label}</Typography>
                </div>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      {/* Now playing */}
      {track && (track.title || track.artist) && (
        <Card
          elevation={0} sx={{ ...cardSx, position: 'relative', cursor: 'pointer', flexShrink: 0 }}
          onClick={() => onNavigate('home')}
        >
          <CardContent sx={{ display: 'flex', alignItems: 'center', gap: 2, py: 1.5, '&:last-child': { pb: 1.5 } }}>
            <div style={{ width: 52, height: 52, borderRadius: 14, overflow: 'hidden', background: 'rgba(255,255,255,.06)', position: 'relative', flexShrink: 0 }}>
              <TrackCover track={track} />
              <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', background: 'rgba(0,0,0,.35)', opacity: 0, transition: 'opacity .2s' }} className="np-hover">
                <PlayArrow sx={{ color: '#fff', fontSize: 20 }} />
              </div>
            </div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <Typography variant="caption" sx={{ color: '#34d399', fontWeight: 800, letterSpacing: '.1em', textTransform: 'uppercase', fontSize: 10, display: 'flex', alignItems: 'center', gap: 1 }}>
                <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#34d399', display: 'inline-block' }} />
                Tocando agora
              </Typography>
              <Typography variant="body2" sx={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{track.title || '—'}</Typography>
              <Typography variant="caption" sx={{ color: 'text.secondary' }}>{track.artist || ''}</Typography>
            </div>
            <IconButton size="small" sx={{ color: 'text.secondary' }}><OpenInNew sx={{ fontSize: 16 }} /></IconButton>
          </CardContent>
        </Card>
      )}

      {/* Upload */}
      {upload.active && (
        <Card elevation={0} sx={{ ...cardSx, position: 'relative', flexShrink: 0 }} onClick={() => onNavigate('nuvem')}>
          <CardContent sx={{ py: 1.5, '&:last-child': { pb: 1.5 } }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ width: 38, height: 38, borderRadius: 12, display: 'grid', placeItems: 'center', background: 'rgba(56,189,248,.14)', flexShrink: 0 }}>
                <Upload sx={{ fontSize: 18 }} />
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <Typography variant="body2" sx={{ fontWeight: 700 }}>{upload.title}</Typography>
                <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{upload.name || 'Arquivo(s) na fila'}</Typography>
                <div style={{ marginTop: 8, height: 6, borderRadius: 99, background: 'rgba(255,255,255,.1)', overflow: 'hidden' }}>
                  <div style={{ height: '100%', width: `${upload.pct}%`, borderRadius: 99, background: 'linear-gradient(90deg,#38bdf8,#8b5cf6)', transition: 'width .3s' }} />
                </div>
              </div>
              <Typography variant="h6" sx={{ fontWeight: 800, color: '#7dd3fc' }}>{upload.pct}%</Typography>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Atalhos */}
      <Grid container spacing={2} sx={{ flexShrink: 0 }}>
        {SHORTCUTS.map(({ tab, label, sub, icon: Icon }) => (
          <Grid key={tab} size={{ xs: 6, sm: 4 }}>
            <Card
              elevation={0} sx={{ ...cardSx, cursor: 'pointer', height: '100%' }}
              onClick={() => onNavigate(tab)}
            >
              <CardContent sx={{ py: 2, '&:last-child': { pb: 2 } }}>
                <Icon sx={{ fontSize: 22 }} />
                <Typography variant="body2" sx={{ mt: 1.5, fontWeight: 700, fontSize: 13 }}>{label}</Typography>
                <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: 11 }}>{sub}</Typography>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      <style>{`
        .np-hover { opacity: 0; transition: opacity .2s; }
        .dash-art img:hover + * {}
        .studio-dash .MuiCard-root:hover .np-hover { opacity: 1; }
      `}</style>
    </div>
  )
}
