import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowLeft, Download, Flame, Home, ListMusic, Loader2, Play, Search, X,
} from 'lucide-react'
import { motion, AnimatePresence } from 'motion/react'
import { api, type YtVideo } from '@/lib/api'
import { downloadEngine } from '@/lib/downloadEngine'
import { useDownloads } from '@/hooks/useDownloads'

// ── Webview do player embed ─────────────────────────────────────────────────
interface WebviewTag extends HTMLElement {
  loadURL(url: string): void
  executeJavaScript(code: string, userGesture?: boolean): Promise<any>
}

const EMBED_BASE = 'https://www.youtube.com/embed'

const PLAYER_STATE_JS = `(() => {
  const v = document.querySelector('video');
  if (!v) return { err: 'no-video' };
  const dur = v.duration;
  const pct = isFinite(dur) && dur > 0 ? (v.currentTime / dur) * 100 : 0;
  return { playing: !v.paused && !v.ended, time: v.currentTime, dur: isFinite(dur) ? dur : 0, pct };
})()`

const fmtTime = (s: number) => {
  if (!isFinite(s) || s <= 0) return '0:00'
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = Math.floor(s % 60)
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`
}

type FeedTab = 'home' | 'trending' | 'search'

export function Stream() {
  const { prefs } = useDownloads()

  const [tab, setTab] = useState<FeedTab>('home')
  const [videos, setVideos] = useState<YtVideo[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [playing, setPlaying] = useState<YtVideo | null>(null)
  const [queue, setQueue] = useState<YtVideo[]>([])
  const [qIndex, setQIndex] = useState(0)

  // Estado do player embed
  const wvRef = useRef<WebviewTag | null>(null)
  const [isPlaying, setIsPlaying] = useState(false)
  const [playerTime, setPlayerTime] = useState(0)
  const [playerDur, setPlayerDur] = useState(0)
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)

  // Modal download
  const [dlOpen, setDlOpen] = useState(false)
  const [dlFormat, setDlFormat] = useState('default-video')
  const [dlSubs, setDlSubs] = useState(false)
  const [dlThumb, setDlThumb] = useState(false)
  const [dlSponsor, setDlSponsor] = useState(true)
  const [dlMp3, setDlMp3] = useState('320k')
  const [dlSpeed, setDlSpeed] = useState('')

  const effFormat = dlFormat === 'default-audio' ? prefs.audioFormat : dlFormat === 'default-video' ? prefs.videoFormat : dlFormat
  const isAudioFmt = ['mp3', 'm4a', 'opus'].includes(effFormat)

  // ── Feed ──────────────────────────────────────────────────────────────────
  const loadFeed = useCallback(async (which: FeedTab, q = '') => {
    setLoading(true)
    setError('')
    try {
      const res = which === 'search' ? await api.ytSearch(q) : which === 'trending' ? await api.ytTrending() : await api.ytFeed()
      if (res?.success) setVideos(res.videos || [])
      else setError(res?.message || 'Falha ao carregar')
    } catch (e: any) {
      setError(e?.message || 'Falha ao carregar')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { loadFeed('home') }, [loadFeed])

  const doSearch = () => {
    const q = query.trim()
    if (!q) return
    setTab('search')
    loadFeed('search', q)
  }

  // ── Player ────────────────────────────────────────────────────────────────
  const playVideo = useCallback((v: YtVideo, list?: YtVideo[], idx?: number) => {
    const q = list && idx != null ? list : videos
    const i = list && idx != null ? idx : q.findIndex((x) => x.id === v.id)
    setQueue(q)
    setQIndex(Math.max(0, i))
    setPlaying(v)
    setIsPlaying(true)
    setPlayerTime(0)
    setPlayerDur(0)
    const wv = wvRef.current
    if (wv) wv.loadURL(`${EMBED_BASE}/${v.id}?autoplay=1&rel=0&modestbranding=1`)
  }, [videos])

  const playIndex = useCallback((i: number) => {
    if (!queue[i]) return
    setQIndex(i)
    setPlaying(queue[i])
    const wv = wvRef.current
    if (wv) wv.loadURL(`${EMBED_BASE}/${queue[i].id}?autoplay=1&rel=0&modestbranding=1`)
  }, [queue])

  const backToFeed = () => {
    setPlaying(null)
    setIsPlaying(false)
  }

  // Poll do estado do vídeo (play/pause/tempo) dentro do embed
  useEffect(() => {
    if (!playing) return
    const tick = async () => {
      const wv = wvRef.current
      if (!wv) return
      try {
        const s = await wv.executeJavaScript(PLAYER_STATE_JS)
        if (s && !s.err) {
          setIsPlaying(!!s.playing)
          setPlayerTime(s.time || 0)
          setPlayerDur(s.dur || 0)
          if (s.dur > 0 && s.time >= s.dur - 0.5 && qIndex < queue.length - 1) {
            playIndex(qIndex + 1) // auto-next
          }
        }
      } catch {}
    }
    pollRef.current = setInterval(tick, 1000)
    tick()
    return () => { if (pollRef.current) clearInterval(pollRef.current) }
  }, [playing, qIndex, queue.length, playIndex])

  const togglePlay = async () => {
    const wv = wvRef.current
    if (!wv) return
    try {
      await wv.executeJavaScript(`(() => { const v = document.querySelector('video'); if (!v) return; v.paused ? v.play() : v.pause(); })()`)
    } catch {}
  }
  const seek = async (pct: number) => {
    const wv = wvRef.current
    if (!wv || !playerDur) return
    try {
      await wv.executeJavaScript(`(() => { const v = document.querySelector('video'); if (v && isFinite(v.duration)) v.currentTime = ${playerDur} * ${pct / 100}; })()`)
    } catch {}
  }

  const startDownload = async () => {
    if (!playing) return
    const url = `https://www.youtube.com/watch?v=${playing.id}`
    await downloadEngine.startDownload(url, dlFormat, {
      subs: dlSubs, thumbnail: dlThumb, sponsorblock: dlSponsor,
      mp3Quality: dlMp3, speedLimit: dlSpeed || undefined,
    })
    setDlOpen(false)
  }

  // ── Render: player ────────────────────────────────────────────────────────
  if (playing) {
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-3">
        {/* Topo do player */}
        <div className="glass flex items-center gap-3 rounded-2xl px-4 py-3">
          <button onClick={backToFeed} className="grid h-9 w-9 place-items-center rounded-xl bg-white/[0.06] text-muted-foreground transition hover:bg-white/10 hover:text-foreground" title="Voltar ao feed">
            <ArrowLeft size={17} />
          </button>
          <img src={playing.thumb} alt="" className="h-11 w-16 rounded-lg object-cover" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{playing.title}</p>
            <p className="truncate text-xs text-muted-foreground">{playing.channel}{playing.views ? ` · ${playing.views}` : ''}</p>
          </div>
          {queue.length > 1 && (
            <span className="rounded-full bg-white/[0.06] px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
              {qIndex + 1}/{queue.length}
            </span>
          )}
          <button onClick={() => { setDlFormat('default-video'); setDlOpen(true) }} className="flex h-9 items-center gap-1.5 rounded-xl bg-gradient-to-r from-brand-a to-brand-b px-4 text-xs font-semibold text-white transition hover:opacity-90">
            <Download size={13} /> Baixar
          </button>
        </div>

        {/* Vídeo embed */}
        <div className="relative min-h-0 flex-1 overflow-hidden rounded-2xl border border-white/10 bg-black">
          <webview
            ref={wvRef}
            src={`${EMBED_BASE}/${playing.id}?autoplay=1&rel=0&modestbranding=1`}
            allowpopups
            webpreferences="contextIsolation=false"
            className="h-full w-full"
          />
        </div>

        {/* Controles custom */}
        <div className="glass rounded-2xl px-4 py-3">
          <div
            className="group relative h-1.5 w-full cursor-pointer rounded-full bg-white/10"
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect()
              seek(((e.clientX - r.left) / r.width) * 100)
            }}
          >
            <div className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-brand-a to-brand-b" style={{ width: `${playerDur ? (playerTime / playerDur) * 100 : 0}%` }} />
          </div>
          <div className="mt-2 flex items-center gap-3">
            <button onClick={() => playIndex(qIndex - 1)} disabled={qIndex <= 0} className="text-muted-foreground transition hover:text-foreground disabled:opacity-30" title="Anterior">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M6 6h2v12H6zm3.5 6l8.5 6V6z"/></svg>
            </button>
            <button onClick={togglePlay} className="grid h-10 w-10 place-items-center rounded-full bg-gradient-to-r from-brand-a to-brand-b text-white shadow-lg transition hover:scale-105" title={isPlaying ? 'Pausar' : 'Tocar'}>
              {isPlaying
                ? <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>
                : <Play size={16} className="ml-0.5" fill="currentColor" />}
            </button>
            <button onClick={() => playIndex(qIndex + 1)} disabled={qIndex >= queue.length - 1} className="text-muted-foreground transition hover:text-foreground disabled:opacity-30" title="Próximo">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M16 6h2v12h-2zM6 18l8.5-6L6 6z"/></svg>
            </button>
            <span className="ml-auto font-mono text-xs text-muted-foreground">{fmtTime(playerTime)} / {fmtTime(playerDur)}</span>
          </div>
        </div>

        {/* Modal download */}
        {dlOpen && (
          <div className="glass-strong fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur-sm" onClick={() => setDlOpen(false)}>
            <div className="glass w-full max-w-md rounded-2xl p-6" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-base font-bold"><Download size={17} className="text-brand-a" /> Baixar vídeo</h3>
                <button onClick={() => setDlOpen(false)} className="grid h-8 w-8 place-items-center rounded-lg text-muted-foreground hover:bg-white/10"><X size={15} /></button>
              </div>
              <p className="mt-3 truncate rounded-xl bg-white/[0.05] px-3 py-2 font-mono text-[11px] text-muted-foreground">{`https://www.youtube.com/watch?v=${playing.id}`}</p>
              <div className="mt-4 flex flex-col gap-3">
                <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground">
                  Formato
                  <select value={dlFormat} onChange={(e) => setDlFormat(e.target.value)} className="h-10 rounded-xl border border-white/10 bg-white/[0.05] px-3 text-sm text-foreground">
                    <optgroup label="Padrões salvos">
                      <option value="default-video">🎬 Vídeo (padrão — {prefs.videoFormat})</option>
                      <option value="default-audio">🎵 Áudio (padrão — {prefs.audioFormat})</option>
                    </optgroup>
                    <optgroup label="Vídeo">
                      <option value="2160p">🎬 MP4 4K (2160p)</option>
                      <option value="1440p">🎬 MP4 1440p</option>
                      <option value="1080p">🎬 MP4 1080p</option>
                      <option value="720p">🎬 MP4 720p</option>
                      <option value="480p">🎬 MP4 480p</option>
                      <option value="360p">🎬 MP4 360p</option>
                    </optgroup>
                    <optgroup label="Áudio">
                      <option value="mp3">🎵 MP3</option>
                      <option value="m4a">🎵 M4A</option>
                      <option value="opus">🎵 Opus</option>
                    </optgroup>
                  </select>
                </label>
                <div className="flex flex-wrap gap-x-5 gap-y-2">
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                    <input type="checkbox" checked={dlSubs} onChange={(e) => setDlSubs(e.target.checked)} className="accent-brand-a" /> Legendas
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                    <input type="checkbox" checked={dlThumb} onChange={(e) => setDlThumb(e.target.checked)} className="accent-brand-a" /> Thumbnail
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                    <input type="checkbox" checked={dlSponsor} onChange={(e) => setDlSponsor(e.target.checked)} className="accent-brand-a" /> Cortar patrocínios
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {isAudioFmt && (
                    <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground">
                      Qualidade MP3
                      <select value={dlMp3} onChange={(e) => setDlMp3(e.target.value)} className="h-10 rounded-xl border border-white/10 bg-white/[0.05] px-3 text-sm text-foreground">
                        <option value="128k">128 kbps</option>
                        <option value="192k">192 kbps</option>
                        <option value="320k">320 kbps</option>
                      </select>
                    </label>
                  )}
                  <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground">
                    Velocidade
                    <select value={dlSpeed} onChange={(e) => setDlSpeed(e.target.value)} className="h-10 rounded-xl border border-white/10 bg-white/[0.05] px-3 text-sm text-foreground">
                      <option value="">Padrão (config)</option>
                      <option value="500K">500 KB/s</option>
                      <option value="1M">1 MB/s</option>
                      <option value="2M">2 MB/s</option>
                      <option value="5M">5 MB/s</option>
                      <option value="10M">10 MB/s</option>
                      <option value="unlimited">Ilimitado</option>
                    </select>
                  </label>
                </div>
              </div>
              <div className="mt-5 flex gap-2">
                <button onClick={() => setDlOpen(false)} className="flex-1 rounded-xl bg-white/[0.07] py-2.5 text-sm font-medium transition hover:bg-white/10">Cancelar</button>
                <button onClick={startDownload} className="flex-1 rounded-xl bg-gradient-to-r from-brand-a to-brand-b py-2.5 text-sm font-semibold text-white transition hover:opacity-90">⬇ Baixar Agora</button>
              </div>
            </div>
          </div>
        )}
      </div>
    )
  }

  // ── Render: feed ──────────────────────────────────────────────────────────
  const tabs: { id: FeedTab; label: string; icon: React.ReactNode }[] = [
    { id: 'home', label: 'Início', icon: <Home size={15} /> },
    { id: 'trending', label: 'Em alta', icon: <Flame size={15} /> },
    { id: 'search', label: 'Busca', icon: <ListMusic size={15} /> },
  ]

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {/* Topo: abas + busca */}
      <div className="glass flex items-center gap-2 rounded-2xl px-3 py-2">
        <div className="flex items-center gap-1 rounded-xl bg-white/[0.05] p-1">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => { setTab(t.id); if (t.id !== 'search') loadFeed(t.id) }}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                tab === t.id ? 'bg-gradient-to-r from-brand-a to-brand-b text-white shadow' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {t.icon} {t.label}
            </button>
          ))}
        </div>
        <div className="relative min-w-0 flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && doSearch()}
            placeholder="Buscar vídeos, músicas, artistas..."
            className="h-9 w-full rounded-xl border border-white/10 bg-white/[0.04] pl-9 pr-8 text-sm outline-none placeholder:text-muted-foreground focus:border-brand-a/50"
            spellCheck={false}
            autoComplete="off"
          />
          {query && (
            <button onClick={() => { setQuery(''); setTab('home'); loadFeed('home') }} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Grid de vídeos */}
      <div className="min-h-0 flex-1 overflow-y-auto pr-1">
        {loading ? (
          <div className="grid h-full place-items-center">
            <div className="flex flex-col items-center gap-3">
              <Loader2 size={28} className="animate-spin text-brand-a" />
              <span className="text-xs text-muted-foreground">Carregando feed do YouTube...</span>
            </div>
          </div>
        ) : error ? (
          <div className="grid h-full place-items-center">
            <div className="glass rounded-2xl px-6 py-8 text-center">
              <p className="text-sm font-semibold text-red-400">{error}</p>
              <button onClick={() => loadFeed(tab === 'search' ? 'home' : tab, query)} className="mt-3 rounded-xl bg-white/[0.07] px-4 py-2 text-xs font-medium transition hover:bg-white/10">
                Tentar de novo
              </button>
            </div>
          </div>
        ) : videos.length === 0 ? (
          <div className="grid h-full place-items-center">
            <p className="text-sm text-muted-foreground">Nenhum vídeo encontrado</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 pb-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            <AnimatePresence>
              {videos.map((v, i) => (
                <motion.button
                  key={v.id}
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: Math.min(i * 0.03, 0.6), duration: 0.3 }}
                  onClick={() => playVideo(v)}
                  className="group relative overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] text-left transition hover:border-brand-a/40 hover:bg-white/[0.06]"
                >
                  <div className="relative aspect-video overflow-hidden">
                    <img src={v.thumb} alt="" loading="lazy" className="h-full w-full object-cover transition duration-300 group-hover:scale-105" />
                    <div className="absolute inset-0 grid place-items-center bg-black/0 transition group-hover:bg-black/40">
                      <span className="grid h-12 w-12 scale-75 place-items-center rounded-full bg-brand-a/90 text-white opacity-0 shadow-xl transition group-hover:scale-100 group-hover:opacity-100">
                        <Play size={20} fill="currentColor" />
                      </span>
                    </div>
                    {v.length && (
                      <span className="absolute bottom-1.5 right-1.5 rounded-md bg-black/80 px-1.5 py-0.5 text-[10px] font-semibold text-white">{v.length}</span>
                    )}
                  </div>
                  <div className="p-2.5">
                    <p className="line-clamp-2 text-[13px] font-semibold leading-snug">{v.title}</p>
                    <p className="mt-1 truncate text-[11px] text-muted-foreground">{v.channel}</p>
                    <p className="text-[11px] text-muted-foreground/70">{[v.views, v.published].filter(Boolean).join(' · ')}</p>
                  </div>
                </motion.button>
              ))}
            </AnimatePresence>
          </div>
        )}
      </div>
    </div>
  )
}
