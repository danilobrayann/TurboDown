import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ChevronLeft, ChevronRight, RotateCw, Home, Link2, Play, Download,
  User, Maximize2, Search, X,
} from 'lucide-react'
import { api } from '@/lib/api'
import { downloadEngine } from '@/lib/downloadEngine'
import { useDownloads } from '@/hooks/useDownloads'

// ── Normalização de URL (port de normalizeYouTubeUrl) ────────────────────────
function normalizeYouTubeUrl(url: string): string | null {
  const trimmed = (url || '').trim()
  if (!trimmed) return null
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed
  if (trimmed.match(/^(youtube\.com|www\.youtube\.com|youtu\.be)/)) return 'https://' + trimmed
  if (trimmed.match(/^[a-zA-Z0-9_-]{11}$/)) return `https://www.youtube.com/watch?v=${trimmed}`
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(trimmed)}`
}

const YT_HOME = 'https://www.youtube.com'

interface WebviewTag extends HTMLElement {
  canGoBack(): boolean
  canGoForward(): boolean
  goBack(): void
  goForward(): void
  reload(): void
  loadURL(url: string): void
  getURL(): string
  executeJavaScript(code: string, userGesture?: boolean): Promise<any>
  insertCSS(css: string): void
}

// ── Injeções no webview (port de renderer.js injectWebviewEnhancements) ─────
// Esconde ads no DOM, clica pular anúncio e spoofa fingerprint anti-bot.
const COSMETIC_AD_CSS = `
  ytd-display-ad-renderer, ytd-compact-promoted-video-renderer,
  ytd-promoted-sparkles-web-renderer, #player-ads, .ytp-ad-module,
  .video-ads, ytd-in-feed-ad-layout-renderer, ytd-banner-promo-renderer,
  .ytd-watch-flexy #below #related ytd-display-ad-renderer,
  [id^="ad-"], [class*="ad-slot"], [class*="adsbygoogle"],
  ins.adsbygoogle, div[id^="google_ads"], iframe[id^="aswift"],
  .adsbox, .ad-banner, .ad-container, .advertisement,
  [data-google-query-id]:not(video), ytd-merch-shelf-renderer
  { display: none !important; visibility: hidden !important; height: 0 !important; }
  .ytp-ad-overlay-container, .ytp-ad-text-overlay { display: none !important; }
`

const YT_AD_SKIP_JS = `(() => {
  if (window.__tdAdSkip) return;
  window.__tdAdSkip = true;
  const skipSelectors = '.ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-ad-overlay-close-button, .ytp-ad-text-overlay-close-button, .ytp-ad-image-overlay-close-button';
  const clickSkips = () => {
    try {
      document.querySelectorAll(skipSelectors).forEach(el => { try { el.click(); } catch(e){} });
    } catch(e) {}
  };
  setInterval(() => {
    try {
      clickSkips();
      const player = document.getElementById('movie_player');
      if (player && player.classList.contains('ad-showing')) {
        const v = document.querySelector('video.html5-main-video') || document.querySelector('video');
        if (v && isFinite(v.duration) && v.duration > 1 && v.currentTime < v.duration - 0.3) {
          v.currentTime = v.duration - 0.2;
        }
      }
    } catch(e) {}
  }, 400);
  try {
    new MutationObserver(clickSkips).observe(document.documentElement, { childList: true, subtree: true });
  } catch(e) {}
})()`

const FINGERPRINT_JS = `(() => {
  try {
    Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
    Object.defineProperty(navigator, 'languages', { get: () => ['pt-BR', 'pt', 'en-US', 'en'] });
    Object.defineProperty(navigator, 'plugins', { get: () => [1, 2, 3, 4, 5] });
    Object.defineProperty(navigator, 'platform', { get: () => 'Win32' });
    if (!window.chrome) window.chrome = { runtime: {}, app: {}, csi: function(){}, loadTimes: function(){} };
    const origQuery = navigator.permissions && navigator.permissions.query;
    if (origQuery) {
      navigator.permissions.query = (p) => p && p.name === 'notifications'
        ? Promise.resolve({ state: Notification.permission })
        : origQuery(p);
    }
  } catch(e) {}
})()`

export function YouTube() {
  const wvRef = useRef<WebviewTag | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const { prefs } = useDownloads()

  const [url, setUrl] = useState(YT_HOME)
  const [loading, setLoading] = useState(true)
  const [theater, setTheater] = useState(false)
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [sugOpen, setSugOpen] = useState(false)
  const sugTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Modal de download rápido
  const [dlOpen, setDlOpen] = useState(false)
  const [dlUrl, setDlUrl] = useState('')
  const [dlFormat, setDlFormat] = useState('default-video')
  const [dlSubs, setDlSubs] = useState(false)
  const [dlThumb, setDlThumb] = useState(false)
  const [dlSponsor, setDlSponsor] = useState(true)
  const [dlMp3, setDlMp3] = useState('320k')
  const [dlSpeed, setDlSpeed] = useState('')
  const [dlPlaylist, setDlPlaylist] = useState<{ title?: string; count?: number | null } | null>(null)
  const [dlScope, setDlScope] = useState<'video' | 'playlist'>('video')

  // ── Navegação ─────────────────────────────────────────────────────────────
  const loadUrl = useCallback((u: string) => {
    const n = normalizeYouTubeUrl(u)
    if (!n) return
    const wv = wvRef.current
    if (wv) wv.loadURL(n)
    setUrl(n)
    setSugOpen(false)
  }, [])

  // URL vinda de fora (ex: login Google nas Configurações)
  useEffect(() => {
    const h = (e: Event) => {
      const u = (e as CustomEvent<string>).detail
      if (u) loadUrl(u)
    }
    window.addEventListener('td-navigate-url', h)
    return () => window.removeEventListener('td-navigate-url', h)
  }, [loadUrl])

  // ── Eventos do webview ────────────────────────────────────────────────────
  useEffect(() => {
    const wv = wvRef.current
    if (!wv) return
    const onStart = () => setLoading(true)
    const onStop = async () => {
      setLoading(false)
      try {
        const u = wv.getURL()
        if (u && u !== url) setUrl(u)
      } catch {}
    }
    const onNav = (e: any) => { if (e.url) setUrl(e.url) }
    // Adblock cosmético + fingerprint (igual renderer.js legado)
    const inject = () => {
      try { wv.executeJavaScript(FINGERPRINT_JS) } catch {}
      try { wv.insertCSS?.(COSMETIC_AD_CSS) } catch {}
      try { wv.executeJavaScript(YT_AD_SKIP_JS) } catch {}
    }
    wv.addEventListener('dom-ready', inject)
    wv.addEventListener('did-navigate', inject)
    wv.addEventListener('did-navigate-in-page', inject)
    wv.addEventListener('did-start-loading', onStart)
    wv.addEventListener('did-stop-loading', onStop)
    wv.addEventListener('did-navigate', onNav)
    wv.addEventListener('did-navigate-in-page', onNav)
    return () => {
      wv.removeEventListener('dom-ready', inject)
      wv.removeEventListener('did-navigate', inject)
      wv.removeEventListener('did-navigate-in-page', inject)
      wv.removeEventListener('did-start-loading', onStart)
      wv.removeEventListener('did-stop-loading', onStop)
      wv.removeEventListener('did-navigate', onNav)
      wv.removeEventListener('did-navigate-in-page', onNav)
    }
  }, [url])

  // ── Sugestões do YouTube ──────────────────────────────────────────────────
  const onInput = (v: string) => {
    setUrl(v)
    if (sugTimer.current) clearTimeout(sugTimer.current)
    const q = v.trim()
    if (!q || /^https?:\/\//i.test(q) || q.includes('youtube.com') || q.includes('youtu.be')) {
      setSuggestions([]); setSugOpen(false); return
    }
    sugTimer.current = setTimeout(async () => {
      try {
        const items = await api.getSuggestions?.(q)
        if (v.trim() === q && items?.length) { setSuggestions(items); setSugOpen(true) }
      } catch {}
    }, 300)
  }

  const effFormat = dlFormat === 'default-audio' ? prefs.audioFormat : dlFormat === 'default-video' ? prefs.videoFormat : dlFormat
  const isAudioFmt = ['mp3', 'm4a', 'opus'].includes(effFormat)

  const openDlModal = async () => {
    setDlUrl(url)
    setDlPlaylist(null)
    setDlScope('video')
    setDlOpen(true)
    const u = url
    if (u.includes('list=') || u.includes('/playlist')) {
      try {
        const info = await api.inspectPlaylist?.(u)
        if (info) setDlPlaylist({ title: info.title, count: info.count ?? null })
      } catch {}
    }
  }

  const startQuickDownload = async () => {
    const u = dlUrl.trim() || url
    if (!u) return
    await downloadEngine.startDownload(u, dlFormat, {
      subs: dlSubs, thumbnail: dlThumb, sponsorblock: dlSponsor,
      mp3Quality: dlMp3, speedLimit: dlSpeed || undefined,
      downloadPlaylist: dlScope === 'playlist',
      playlistTitle: dlPlaylist?.title,
    })
    setDlOpen(false)
  }

  const googleLogin = () => {
    const u = 'https://accounts.google.com/ServiceLogin?continue=' + encodeURIComponent(YT_HOME)
    loadUrl(u)
  }

  const navBtn = 'grid h-8 w-8 place-items-center rounded-lg text-muted-foreground transition hover:bg-white/10 hover:text-foreground'

  return (
    <div className={`flex min-h-0 flex-1 flex-col gap-2 ${theater ? '' : ''}`}>
      {/* Barra de URL — some no modo cinema */}
      {!theater && (
        <div className="glass flex items-center gap-2 rounded-2xl px-2 py-1.5">
          <div className="flex items-center gap-0.5">
            <button className={navBtn} title="Voltar (Alt+←)" onClick={() => wvRef.current?.canGoBack() && wvRef.current.goBack()}><ChevronLeft size={16} /></button>
            <button className={navBtn} title="Avançar (Alt+→)" onClick={() => wvRef.current?.canGoForward() && wvRef.current.goForward()}><ChevronRight size={16} /></button>
            <button className={navBtn} title="Recarregar" onClick={() => wvRef.current?.reload()}><RotateCw size={14} /></button>
            <button className={navBtn} title="Início do YouTube" onClick={() => loadUrl(YT_HOME)}><Home size={14} /></button>
          </div>

          <div className="relative min-w-0 flex-1">
            <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 focus-within:border-brand-a/50">
              <Link2 size={13} className="shrink-0 text-muted-foreground" />
              <input
                ref={inputRef}
                value={url}
                onChange={(e) => onInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') loadUrl(url)
                  if (e.key === 'Escape') setSugOpen(false)
                }}
                onFocus={() => suggestions.length && setSugOpen(true)}
                placeholder="Cole o link ou pesquise no YouTube..."
                className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                spellCheck={false}
                autoComplete="off"
              />
              {suggestions.length > 0 && sugOpen && (
                <div className="absolute left-0 right-0 top-full z-50 mt-1 overflow-hidden rounded-xl border border-white/10 bg-[#14141f]/95 shadow-2xl backdrop-blur-xl">
                  {suggestions.map((s) => (
                    <button
                      key={s}
                      onMouseDown={(e) => { e.preventDefault(); setUrl(s); loadUrl(s) }}
                      className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm transition hover:bg-white/8"
                    >
                      <Search size={13} className="shrink-0 text-muted-foreground" />
                      <span className="truncate">{s}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <button
            onClick={() => loadUrl(url)}
            className="flex h-8 items-center gap-1.5 rounded-lg bg-gradient-to-r from-brand-a to-brand-b px-3 text-xs font-semibold text-white transition hover:opacity-90"
          ><Play size={13} /> Assistir</button>
          <button
            onClick={openDlModal}
            className="flex h-8 items-center gap-1.5 rounded-lg bg-white/[0.07] px-3 text-xs font-medium transition hover:bg-white/10"
          ><Download size={13} /> Baixar</button>
          <button className={navBtn} title="Login Google" onClick={googleLogin}><User size={15} /></button>
          <button className={navBtn} title="Modo cinema" onClick={() => setTheater(!theater)}><Maximize2 size={14} /></button>
        </div>
      )}

      {/* Webview */}
      <div className="relative min-h-0 flex-1 overflow-hidden rounded-2xl border border-white/10 bg-black">
        <webview
          ref={wvRef}
          id="youtube-player"
          src={YT_HOME}
          partition="persist:google"
          allowpopups
          webpreferences="contextIsolation=false"
          className="h-full w-full"
        />
        {loading && (
          <div className="absolute inset-0 grid place-items-center bg-black/60 backdrop-blur-sm">
            <div className="flex flex-col items-center gap-3">
              <div className="h-9 w-9 animate-spin rounded-full border-2 border-white/20 border-t-brand-a" />
              <span className="text-xs text-muted-foreground">Carregando YouTube...</span>
            </div>
          </div>
        )}
      </div>

      {/* Modal download rápido */}
      {dlOpen && (
        <div className="glass-strong fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur-sm" onClick={() => setDlOpen(false)}>
          <div className="glass w-full max-w-md rounded-2xl p-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-base font-bold"><Download size={17} className="text-brand-a" /> Download Rápido</h3>
              <button onClick={() => setDlOpen(false)} className="grid h-8 w-8 place-items-center rounded-lg text-muted-foreground hover:bg-white/10"><X size={15} /></button>
            </div>
            <p className="mt-3 truncate rounded-xl bg-white/[0.05] px-3 py-2 font-mono text-[11px] text-muted-foreground" title={dlUrl}>{dlUrl || url}</p>

            {/* Escopo: só este vídeo ou a playlist inteira */}
            {((dlUrl || url).includes('list=') || (dlUrl || url).includes('/playlist')) && (
              <div className="mt-3">
                <p className="mb-1.5 text-xs font-medium text-muted-foreground">
                  Escopo{dlPlaylist?.title ? ` — ${dlPlaylist.title}` : ''}
                  {dlPlaylist?.count ? ` (${dlPlaylist.count} vídeos)` : ''}
                </p>
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-white/[0.05] p-1">
                  {([['video', 'Só este vídeo'], ['playlist', 'Playlist inteira']] as const).map(([v, label]) => (
                    <button
                      key={v}
                      onClick={() => setDlScope(v)}
                      className={`rounded-lg py-2 text-xs font-semibold transition ${
                        dlScope === v ? 'bg-gradient-to-r from-brand-a to-brand-b text-white shadow' : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}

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
              <button onClick={startQuickDownload} className="flex-1 rounded-xl bg-gradient-to-r from-brand-a to-brand-b py-2.5 text-sm font-semibold text-white transition hover:opacity-90">⬇ Baixar Agora</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
