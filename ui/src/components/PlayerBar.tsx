import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Play, Pause, SkipBack, SkipForward, Shuffle, Repeat,
  Volume2, VolumeX, Mic, Palette, SunMoon, Minus, Music, X,
  PanelBottom, PanelTop, PanelLeft, PanelRight,
} from 'lucide-react'
import { api } from '@/lib/api'

// ── Seletores dentro do webview do YouTube (port de player-selectors.js) ─────
const VIDEO_JS = `(() => {
  const vids = Array.from(document.querySelectorAll('video'));
  let pick = null;
  for (const v of vids) {
    if (!v.duration) continue;
    if (!pick || (pick.paused && !v.paused) || (pick.paused === v.paused && v.duration > pick.duration)) pick = v;
  }
  return pick || document.querySelector('video.html5-main-video') || document.querySelector('video');
})()`
const STATE_JS = `(() => { const v = ${VIDEO_JS}; if (!v || !v.duration) return null; return { paused: v.paused, t: v.currentTime, d: v.duration }; })()`
const TOGGLE_JS = `(() => { const v = ${VIDEO_JS}; if (v) v.paused ? v.play() : v.pause(); })()`
const PREV_JS = `document.querySelector('ytmusic-player-bar .previous-button, ytmusic-player-bar [class*="previous"], .ytp-prev-button')?.click()`
const NEXT_JS = `document.querySelector('ytmusic-player-bar .next-button, ytmusic-player-bar [class*="next"], .ytp-next-button')?.click()`
const SHUFFLE_JS = `document.querySelector('ytmusic-player-bar .shuffle-button, ytmusic-player-bar [class*="shuffle"], [aria-label*="huffle" i]')?.click()`
const REPEAT_JS = `document.querySelector('ytmusic-player-bar .repeat-button, ytmusic-player-bar [class*="repeat"], [aria-label*="epeat" i]')?.click()`
const META_JS = `(() => {
  const v = document.querySelector('video.html5-main-video') || document.querySelector('video');
  if (!v) return null;
  // videoId: ?v=, /shorts/, /live/, /embed/, youtu.be, canonical ou ytInitialPlayerResponse
  let videoId = new URLSearchParams(location.search).get('v') || '';
  if (!videoId) {
    const m = location.pathname.match(/\\/(?:shorts|live|embed|v)\\/([A-Za-z0-9_-]{11})/);
    if (m) videoId = m[1];
  }
  if (!videoId && location.hostname === 'youtu.be') videoId = location.pathname.slice(1, 12);
  if (!videoId) {
    const c = document.querySelector('link[rel="canonical"]');
    const cm = c && (c.getAttribute('href') || '').match(/[?&]v=([A-Za-z0-9_-]{11})/);
    if (cm) videoId = cm[1];
  }
  if (!videoId) {
    try {
      const pr = window.ytInitialPlayerResponse;
      videoId = (pr && pr.videoDetails && pr.videoDetails.videoId) || '';
    } catch (e) {}
  }
  let ytThumbs = [];
  try {
    const pr = window.ytInitialPlayerResponse;
    ytThumbs = (pr && pr.videoDetails && pr.videoDetails.thumbnail && pr.videoDetails.thumbnail.thumbnails) || [];
  } catch (e) {}
  let title = '', artist = '';
  if (location.pathname.startsWith('/watch')) {
    const titleEl = document.querySelector('h1 yt-formatted-string, #title h1 yt-formatted-string, h1');
    const chEl = document.querySelector('#channel-name a, ytd-channel-name a, .ytd-channel-name a, #owner ytd-channel-name a');
    title = titleEl ? titleEl.textContent.trim() : '';
    artist = chEl ? chEl.textContent.trim() : '';
  }
  if (!title) title = (document.title || '').replace(/ - YouTube$/, '').replace(/ \\| YouTube$/, '').trim();
  const poster = v.poster || '';
  const bar = document.querySelector('ytmusic-player-bar');
  const img = bar ? bar.querySelector('img') : null;
  const titleEl2 = bar ? bar.querySelector('.title') : null;
  const subEl = bar ? bar.querySelector('.subtitle') : null;
  const sub = subEl ? subEl.textContent.trim() : '';
  // Fallbacks de imagem: thumbs do ytInitialPlayerResponse > player-bar > og:image > poster
  let cover = '';
  if (ytThumbs.length) cover = ytThumbs[ytThumbs.length - 1].url || '';
  if (!cover && videoId) cover = 'https://i.ytimg.com/vi/' + videoId + '/hqdefault.jpg';
  if (!cover && img) cover = img.src || img.getAttribute('src') || '';
  if (!cover) {
    const og = document.querySelector('meta[property="og:image"]');
    if (og) cover = og.getAttribute('content') || '';
  }
  if (!cover) cover = poster;
  return {
    videoId,
    cover,
    coverHQ: videoId ? 'https://i.ytimg.com/vi/' + videoId + '/maxresdefault.jpg' : cover,
    title: title || (titleEl2 ? titleEl2.textContent.trim() : ''),
    artist: artist || sub.split('\\u2022')[0].trim() || sub.split(' - ')[0].trim() || ''
  };
})()`

// ── Discord Rich Presence (port de pollDiscordMusicState do renderer.js) ────
const DISCORD_YT_JS = `(() => {
  const v = ${VIDEO_JS};
  if (!v) return { playing: false };
  const isWatch = location.pathname === '/watch' || location.pathname.startsWith('/shorts/');
  const titleEl = document.querySelector('h1.ytd-watch-metadata h1 yt-formatted-string, #title h1 yt-formatted-string, h1 yt-formatted-string');
  const channelEl = document.querySelector('#channel-name a, ytd-channel-name a, .ytd-channel-name a');
  let title = titleEl ? titleEl.innerText.trim() : '';
  if (!title) title = (document.title || '').replace(/ - YouTube$/, '').trim();
  if (!title || !isWatch) return { playing: false };
  const videoId = new URLSearchParams(location.search).get('v')
    || (location.pathname.match(/\\/(?:shorts|live)\\/([\\w-]{11})/) || [])[1] || '';
  return {
    playing: !v.paused && !v.ended && v.readyState > 1,
    title,
    artist: channelEl ? channelEl.innerText.trim() : 'YouTube',
    label: 'Vendo',
    image: videoId ? 'https://i.ytimg.com/vi/' + videoId + '/hqdefault.jpg' : null,
    position: v.currentTime || 0,
    duration: isFinite(v.duration) ? v.duration : 0
  };
})()`
const DISCORD_GENERIC_JS = `(() => {
  const media = document.querySelector('video, audio');
  if (!media) return { playing: false };
  const playing = !media.paused && !media.ended && media.readyState > 1;
  if (!playing) return { playing: false };
  const title = (document.title || '').trim();
  return {
    playing: true,
    title: title || location.hostname,
    artist: location.hostname,
    label: 'Reproduzindo',
    position: media.currentTime || 0,
    duration: isFinite(media.duration) ? media.duration : 0
  };
})()`

const FP_THEMES = ['fp-theme-0', 'fp-theme-1', 'fp-theme-2', 'fp-theme-3', 'fp-theme-4', 'fp-theme-5', 'fp-theme-t']

// Posições do player: rodapé (dock), topo, ou flutuante lateral
export type PlayerPos = 'bottom' | 'top' | 'left' | 'right'
const PLAYER_POS: PlayerPos[] = ['bottom', 'top', 'left', 'right']
const POS_ICONS: Record<PlayerPos, typeof PanelBottom> = {
  bottom: PanelBottom, top: PanelTop, left: PanelLeft, right: PanelRight,
}
const POS_LABELS: Record<PlayerPos, string> = {
  bottom: 'Rodapé', top: 'Topo', left: 'Esquerda', right: 'Direita',
}

const fmt = (s: number) => {
  s = Math.max(0, Math.floor(s || 0))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

function ytVideoId(u: string) {
  try {
    const url = new URL(u)
    const v = url.searchParams.get('v')
    if (v) return v
    const m = url.pathname.match(/\/(?:shorts|live|embed)\/([A-Za-z0-9_-]{11})/)
    return m ? m[1] : ''
  } catch { return '' }
}

interface WebviewTag extends HTMLElement {
  executeJavaScript(code: string, userGesture?: boolean): Promise<any>
  getURL(): string
}

export function PlayerBar({ onOpenYouTube }: { onOpenYouTube: () => void }) {
  const [visible, setVisible] = useState(false)
  const [minimized, setMinimized] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [paused, setPaused] = useState(true)
  const [cur, setCur] = useState(0)
  const [dur, setDur] = useState(0)
  const [title, setTitle] = useState('')
  const [artist, setArtist] = useState('')
  const [cover, setCover] = useState('')
  const [muted, setMuted] = useState(false)
  const [vol, setVol] = useState(100)
  const [themeIdx, setThemeIdx] = useState(0)
  const [customColor, setCustomColor] = useState('')
  const [lyricsOpen, setLyricsOpen] = useState(false)
  const [lyrics, setLyrics] = useState('')
  const [shuffleOn, setShuffleOn] = useState(false)
  const [repeatOn, setRepeatOn] = useState(false)
  const [pos, setPos] = useState<PlayerPos>('bottom')
  const pausedRef = useRef(true)
  const barRef = useRef<HTMLDivElement>(null)
  const colorInputRef = useRef<HTMLInputElement>(null)
  const volRef = useRef<HTMLInputElement>(null)

  // SponsorBlock state (refs — polling)
  const sb = useRef({ enabled: true, enabledAt: 0, videoId: '', segments: [] as number[][], loading: false })

  const wv = useCallback((): WebviewTag | null => document.getElementById('youtube-player') as WebviewTag | null, [])
  const exec = useCallback((js: string): Promise<any> => {
    const w = wv()
    if (!w?.executeJavaScript) return Promise.resolve(null)
    return Promise.race([
      w.executeJavaScript(js, true).catch(() => null),
      new Promise((r) => setTimeout(() => r(null), 2500)),
    ])
  }, [wv])

  // ── Poll 1s: estado do vídeo ──────────────────────────────────────────────
  useEffect(() => {
    const id = setInterval(async () => {
      const st = await exec(STATE_JS)
      if (!st) {
        setVisible(false); setMinimized(false)
        window.dispatchEvent(new CustomEvent('td-nowplaying', { detail: { title: '', artist: '', cover: '', coverHQ: '', playing: false } }))
        return
      }
      setVisible(true)
      setPlaying(!st.paused)
      setPaused(st.paused)
      pausedRef.current = st.paused
      setCur(st.t); setDur(st.d)
      // SponsorBlock skip
      const s = sb.current
      if (Date.now() - s.enabledAt > 30000) {
        s.enabledAt = Date.now()
        api.getSponsorblock?.().then((v: any) => { s.enabled = v !== false }).catch(() => {})
      }
      const w = wv()
      const vid = w ? ytVideoId(w.getURL()) : ''
      if (vid && vid !== s.videoId) {
        s.videoId = vid; s.segments = []; s.loading = false
        if (api.sponsorblockSegments && !s.loading) {
          s.loading = true
          api.sponsorblockSegments(vid).then((r: any) => { s.segments = r?.segments || [] }).catch(() => {}).finally(() => { s.loading = false })
        }
      }
      if (s.enabled && s.segments.length && !st.paused) {
        const seg = s.segments.find((sg) => st.t >= sg[0] - 0.25 && st.t < sg[1])
        if (seg) exec(`(() => { const v = ${VIDEO_JS}; if (v) v.currentTime = ${seg[1] + 0.15}; })()`)
      }
      // Sync volume/mute
      exec(`(() => { const v = ${VIDEO_JS}; if (!v) return null; return { muted: v.muted, vol: Math.round(v.volume * 100) }; })()`)
        .then((r: any) => {
          if (r === null) return
          setMuted(!!r.muted)
          if (document.activeElement !== volRef.current) setVol(r.vol)
        })
    }, 1000)
    return () => clearInterval(id)
  }, [exec, wv])

  // ── Poll 5s: meta (título/capa) ───────────────────────────────────────────
  useEffect(() => {
    const poll = async () => {
      const meta = await exec(META_JS)
      if (meta && (meta.title || meta.artist)) {
        setTitle(meta.title || '')
        setArtist(meta.artist || '')
        if (meta.title) document.title = `TurboDown — ${meta.title}`
      }
      if (meta?.cover) setCover(meta.coverHQ || meta.cover)
      window.dispatchEvent(new CustomEvent('td-nowplaying', {
        detail: {
          title: meta?.title || '', artist: meta?.artist || '',
          cover: meta?.cover || '', coverHQ: meta?.coverHQ || '', videoId: meta?.videoId || '',
          playing: meta ? !pausedRef.current : false,
        },
      }))
    }
    poll()
    const id = setInterval(poll, 5000)
    return () => clearInterval(id)
  }, [exec])

  // ── Discord Rich Presence: reporta o que tá tocando a cada 15s ────────────
  useEffect(() => {
    const poll = async () => {
      const yt = await exec(DISCORD_YT_JS)
      if (yt?.playing) { api.setDiscordMusicState?.(yt); return }
      const g = await exec(DISCORD_GENERIC_JS)
      api.setDiscordMusicState?.(g?.playing ? g : { playing: false })
    }
    poll()
    const id = setInterval(poll, 15000)
    return () => clearInterval(id)
  }, [exec])

  const applyCustomColor = (hex: string) => {
    const bar = barRef.current
    if (!bar) return
    const n = parseInt(hex.slice(1), 16)
    const r = Math.min(255, ((n >> 16) & 255) + 60), g = Math.min(255, ((n >> 8) & 255) + 60), b = Math.min(255, (n & 255) + 60)
    bar.style.setProperty('--fp-accent2', `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`)
  }

  // ── Tema + cor custom (localStorage, igual legado) ────────────────────────
  useEffect(() => {
    try {
      const t = localStorage.getItem('td-fp-theme')
      if (t && FP_THEMES.includes(t)) setThemeIdx(FP_THEMES.indexOf(t))
      const c = localStorage.getItem('td-fp-custom')
      if (c) { setCustomColor(c); applyCustomColor(c) }
      const p = localStorage.getItem('td-fp-pos')
      if (p && PLAYER_POS.includes(p as PlayerPos)) setPos(p as PlayerPos)
    } catch {}
  }, [])

  const cycleTheme = () => {
    const next = (themeIdx + 1) % FP_THEMES.length
    setThemeIdx(next)
    try { localStorage.setItem('td-fp-theme', FP_THEMES[next]) } catch {}
    if (next !== FP_THEMES.length - 1) {
      setCustomColor('')
      try { localStorage.removeItem('td-fp-custom') } catch {}
      barRef.current?.style.removeProperty('--fp-accent')
      barRef.current?.style.removeProperty('--fp-accent2')
    }
  }

  const pickColor = (hex: string) => {
    setCustomColor(hex)
    try { localStorage.setItem('td-fp-custom', hex) } catch {}
    const bar = barRef.current
    if (bar) {
      bar.style.setProperty('--fp-accent', hex)
      applyCustomColor(hex)
    }
  }

  const cyclePos = () => {
    setPos((p) => {
      const next = PLAYER_POS[(PLAYER_POS.indexOf(p) + 1) % PLAYER_POS.length]
      try { localStorage.setItem('td-fp-pos', next) } catch {}
      return next
    })
  }

  // ── Ações ─────────────────────────────────────────────────────────────────
  const toggle = () => exec(TOGGLE_JS)
  const seek = (frac: number) => exec(`(() => { const v = ${VIDEO_JS}; if (v && v.duration) v.currentTime = v.duration * ${frac}; })()`)
  const seekBy = (sec: number) => exec(`(() => { const v = ${VIDEO_JS}; if (v && v.duration) v.currentTime = Math.min(v.duration, Math.max(0, v.currentTime + ${sec})); })()`)
  const setVolume = (v: number) => {
    setVol(v)
    exec(`(() => { const v = ${VIDEO_JS}; if (v) { v.volume = ${v / 100}; v.muted = false; } })()`)
  }
  const toggleMute = () => {
    exec(`(() => { const v = ${VIDEO_JS}; if (v) v.muted = !v.muted; return v ? v.muted : null; })()`)
      .then((m: any) => { if (m !== null) setMuted(!!m) })
  }

  // ── Letra (LRCLIB) ────────────────────────────────────────────────────────
  const openLyrics = async () => {
    setLyricsOpen(true)
    setLyrics('Buscando letra...')
    const artistName = artist.split('•')[0].split('-')[0].trim()
    if (!title) { setLyrics('Nenhuma música tocando.'); return }
    try {
      const res = await fetch(`https://lrclib.net/api/get?track_name=${encodeURIComponent(title)}&artist_name=${encodeURIComponent(artistName)}`)
      if (!res.ok) throw new Error('nf')
      const data = await res.json()
      const text = data.plainLyrics || (data.syncedLyrics ? data.syncedLyrics.split('\n').map((l: string) => l.replace(/^\[\d+:[\d.]+\]\s?/, '')).join('\n') : '')
      setLyrics(text || 'Letra não encontrada.')
    } catch { setLyrics('Letra não encontrada para esta música.') }
  }

  // ── Atalhos de teclado ────────────────────────────────────────────────────
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase()
      if (['input', 'textarea', 'select'].includes(tag) || e.ctrlKey || e.altKey || e.metaKey) return
      if (!visible || minimized) return
      if (e.code === 'Space') { e.preventDefault(); toggle() }
      else if (e.code === 'ArrowRight') { e.preventDefault(); seekBy(5) }
      else if (e.code === 'ArrowLeft') { e.preventDefault(); seekBy(-5) }
      else if (e.code === 'ArrowUp') { e.preventDefault(); setVolume(Math.min(100, vol + 5)) }
      else if (e.code === 'ArrowDown') { e.preventDefault(); setVolume(Math.max(0, vol - 5)) }
      else if (e.key === 'm' || e.key === 'M') toggleMute()
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  })

  if (!visible) return null

  const PosIcon = POS_ICONS[pos]
  const side = pos === 'left' || pos === 'right'

  // Posição do botão flutuante quando minimizado
  const reopenPos =
    pos === 'top' ? 'fixed top-4 right-4 z-50'
    : pos === 'left' ? 'fixed left-4 top-1/2 z-50 -translate-y-1/2'
    : pos === 'right' ? 'fixed right-4 top-1/2 z-50 -translate-y-1/2'
    : 'fixed bottom-4 right-4 z-50'

  // ── Minimizado: botão flutuante ───────────────────────────────────────────
  if (minimized) {
    return (
      <button
        onClick={() => setMinimized(false)}
        className={`${reopenPos} grid h-12 w-12 place-items-center overflow-hidden rounded-full shadow-xl transition hover:scale-110`}
        title="Abrir player"
        style={{ background: 'linear-gradient(135deg, var(--fp-accent, #7ab8ff), var(--fp-accent2, #a78bfa))' }}
      >
        {cover ? <img src={cover} alt="" className="h-full w-full object-cover" onError={(e) => { const i = e.currentTarget; if (cover && !i.src.endsWith('/hqdefault.jpg')) i.src = cover.replace('maxresdefault', 'hqdefault') }} /> : <Music size={18} className="text-black/70" />}
      </button>
    )
  }

  const pct = dur > 0 ? Math.min(100, (cur / dur) * 100) : 0

  // Layout lateral (left/right): card flutuante vertical compacto
  if (side) {
    const sideCls = pos === 'left' ? 'left-3 top-1/2 -translate-y-1/2' : 'right-3 top-1/2 -translate-y-1/2'
    return (
      <>
        <div
          ref={barRef}
          className={`fp-bar fp-theme-${themeIdx === 6 ? 't' : themeIdx} fp-bar-side fixed z-40 flex w-[68px] flex-col items-center gap-2.5 rounded-2xl border border-white/10 bg-[#101018]/85 px-2 py-3 backdrop-blur-2xl ${playing ? 'playing' : ''} ${sideCls}`}
          style={{ ['--fp-accent' as any]: customColor || undefined }}
        >
          {/* Capa */}
          <button onClick={onOpenYouTube} className="fp-disc-wrap relative h-12 w-12 shrink-0" title="Abrir no YouTube">
            <div className="fp-cover absolute inset-0 overflow-hidden rounded-full border-2 border-white/15 bg-white/5">
              {cover && <img src={cover} alt="" className="h-full w-full object-cover" onError={(e) => { const i = e.currentTarget; if (!i.src.endsWith('/hqdefault.jpg')) i.src = i.src.replace('maxresdefault', 'hqdefault') }} />}
            </div>
            <div className="fp-eq pointer-events-none absolute -bottom-0.5 -right-0.5 flex h-4 items-end gap-[2px]">
              <span /><span /><span /><span />
            </div>
          </button>

          {/* Play central */}
          <button onClick={toggle} className="fp-btn fp-play h-11 w-11 shrink-0 rounded-full text-white transition hover:scale-105"
            style={{ background: 'linear-gradient(135deg, var(--fp-accent, #7ab8ff), var(--fp-accent2, #a78bfa))' }}>
            {paused ? <Play size={18} className="ml-0.5" /> : <Pause size={18} />}
          </button>

          {/* Anterior / Próximo */}
          <div className="flex shrink-0 flex-col items-center gap-1">
            <button onClick={() => exec(PREV_JS)} className="fp-btn" title="Anterior"><SkipBack size={15} /></button>
            <button onClick={() => exec(NEXT_JS)} className="fp-btn" title="Próximo"><SkipForward size={15} /></button>
          </div>

          {/* Progresso vertical */}
          <div
            className="fp-progress-v relative h-24 w-1.5 cursor-pointer rounded-full bg-white/15"
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect()
              seek(Math.min(1, Math.max(0, 1 - (e.clientY - r.top) / r.height)))
            }}
          >
            <div className="absolute bottom-0 left-0 w-full rounded-full" style={{ height: `${pct}%`, background: 'linear-gradient(180deg, var(--fp-accent, #7ab8ff), var(--fp-accent2, #a78bfa))' }} />
          </div>
          <span className="text-[9px] tabular-nums text-white/50">{fmt(cur)}</span>

          {/* Volume (só mudo) + extras */}
          <button onClick={toggleMute} className="fp-btn" title={muted ? 'Ativar som' : 'Mudo'}>
            {muted || vol === 0 ? <VolumeX size={15} /> : <Volume2 size={15} />}
          </button>
          <button onClick={openLyrics} className="fp-btn" title="Letra da música"><Mic size={14} /></button>
          <button onClick={cyclePos} className="fp-btn" title={`Posição: ${POS_LABELS[pos]} — clique p/ trocar`}><PosIcon size={14} /></button>
          <button onClick={cycleTheme} className="fp-btn" title="Tema do player"><SunMoon size={14} /></button>
          <button onClick={() => setMinimized(true)} className="fp-btn" title="Minimizar player"><Minus size={14} /></button>
        </div>

        {/* Modal de letra */}
        {lyricsOpen && (
          <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur-sm" onClick={() => setLyricsOpen(false)}>
            <div className="glass-strong w-full max-w-lg rounded-2xl p-5" onClick={(e) => e.stopPropagation()}>
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-bold">{title || 'Letra'}</h3>
                <button onClick={() => setLyricsOpen(false)} className="grid h-8 w-8 place-items-center rounded-lg text-muted-foreground hover:bg-white/10"><X size={15} /></button>
              </div>
              <div className="max-h-[50vh] overflow-y-auto whitespace-pre-wrap text-sm leading-relaxed text-foreground/85">{lyrics}</div>
            </div>
          </div>
        )}
      </>
    )
  }

  // Topo ou rodapé: barra horizontal
  const barCls = pos === 'top'
    ? 'fixed top-0 inset-x-0 z-40 flex h-16 items-center gap-3 border-b border-white/10 bg-[#101018]/85 px-4 backdrop-blur-2xl rounded-none'
    : 'relative z-40 flex h-16 shrink-0 items-center gap-3 border-t border-white/10 bg-[#101018]/85 px-4 backdrop-blur-2xl'

  return (
    <>
      <div
        ref={barRef}
        className={`fp-bar fp-theme-${themeIdx === 6 ? 't' : themeIdx} ${barCls} ${playing ? 'playing' : ''}`}
        style={{ ['--fp-accent' as any]: customColor || undefined }}
      >
        {/* Capa + eq */}
        <button onClick={onOpenYouTube} className="fp-disc-wrap relative h-11 w-11 shrink-0" title="Abrir no YouTube">
          <div className="fp-cover absolute inset-0 overflow-hidden rounded-full border-2 border-white/15 bg-white/5">
            {cover && <img src={cover} alt="" className="h-full w-full object-cover" onError={(e) => { const i = e.currentTarget; if (!i.src.endsWith('/hqdefault.jpg')) i.src = i.src.replace('maxresdefault', 'hqdefault') }} />}
          </div>
          <div className="fp-eq pointer-events-none absolute -bottom-0.5 -right-0.5 flex h-4 items-end gap-[2px]">
            <span /><span /><span /><span />
          </div>
        </button>

        {/* Info */}
        <div className="w-52 min-w-0 shrink-0">
          <p className="truncate text-[13px] font-semibold text-white">{title || '—'}</p>
          <p className="truncate text-[11px] text-white/50">{artist || ''}</p>
        </div>

        {/* Controles */}
        <div className="flex shrink-0 items-center gap-1">
          <button onClick={() => { exec(SHUFFLE_JS); setShuffleOn(!shuffleOn) }} className={`fp-btn ${shuffleOn ? 'active' : ''}`} title="Aleatório"><Shuffle size={15} /></button>
          <button onClick={() => exec(PREV_JS)} className="fp-btn" title="Anterior"><SkipBack size={17} /></button>
          <button onClick={toggle} className="fp-btn fp-play mx-1 h-10 w-10 shrink-0 rounded-full text-white transition hover:scale-105"
            style={{ background: 'linear-gradient(135deg, var(--fp-accent, #7ab8ff), var(--fp-accent2, #a78bfa))' }}>
            {paused ? <Play size={17} className="ml-0.5" /> : <Pause size={17} />}
          </button>
          <button onClick={() => exec(NEXT_JS)} className="fp-btn" title="Próximo"><SkipForward size={17} /></button>
          <button onClick={() => { exec(REPEAT_JS); setRepeatOn(!repeatOn) }} className={`fp-btn ${repeatOn ? 'active' : ''}`} title="Repetir"><Repeat size={15} /></button>
        </div>

        {/* Progresso */}
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span className="w-9 text-right text-[10px] tabular-nums text-white/50">{fmt(cur)}</span>
          <div className="fp-progress relative h-1.5 flex-1 cursor-pointer rounded-full bg-white/15" onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect()
            seek(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)))
          }}>
            <div className="h-full rounded-full" style={{ width: `${pct}%`, background: 'linear-gradient(90deg, var(--fp-accent, #7ab8ff), var(--fp-accent2, #a78bfa))' }} />
          </div>
          <span className="w-9 text-[10px] tabular-nums text-white/50">{fmt(dur)}</span>
        </div>

        {/* Volume */}
        <div className="flex shrink-0 items-center gap-1.5">
          <button onClick={toggleMute} className="fp-btn" title={muted ? 'Ativar som' : 'Mudo'}>
            {muted || vol === 0 ? <VolumeX size={15} /> : <Volume2 size={15} />}
          </button>
          <input
            ref={volRef}
            type="range" min={0} max={100} value={vol}
            onChange={(e) => setVolume(Number(e.target.value))}
            className="fp-vol-slider w-16"
            title="Volume"
          />
        </div>

        {/* Extras */}
        <button onClick={openLyrics} className="fp-btn" title="Letra da música"><Mic size={15} /></button>
        <button onClick={() => colorInputRef.current?.click()} className="fp-btn" title="Cor do player"><Palette size={15} /></button>
        <input ref={colorInputRef} type="color" value={customColor || '#7ab8ff'} onChange={(e) => pickColor(e.target.value)} className="hidden" />
        <button onClick={cycleTheme} className="fp-btn" title="Tema do player"><SunMoon size={15} /></button>
        <button onClick={cyclePos} className="fp-btn" title={`Posição: ${POS_LABELS[pos]} — clique p/ trocar`}><PosIcon size={15} /></button>
        <button onClick={() => setMinimized(true)} className="fp-btn" title="Minimizar player"><Minus size={15} /></button>
      </div>

      {/* Modal de letra */}
      {lyricsOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur-sm" onClick={() => setLyricsOpen(false)}>
          <div className="glass-strong w-full max-w-lg rounded-2xl p-5" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-bold">{title || 'Letra'}</h3>
              <button onClick={() => setLyricsOpen(false)} className="grid h-8 w-8 place-items-center rounded-lg text-muted-foreground hover:bg-white/10"><X size={15} /></button>
            </div>
            <div className="max-h-[50vh] overflow-y-auto whitespace-pre-wrap text-sm leading-relaxed text-foreground/85">{lyrics}</div>
          </div>
        </div>
      )}
    </>
  )
}
