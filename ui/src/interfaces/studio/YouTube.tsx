import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Box, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle,
  FormControl, FormControlLabel, IconButton, InputLabel, List, ListItemButton,
  ListItemText, MenuItem, Select, Tooltip, Typography,
} from '@mui/material'
import {
  PlayArrow, Download, Login, Fullscreen, Search as SearchIcon, Close,
} from '@mui/icons-material'
import { api } from '@/lib/api'
import { downloadEngine } from '@/lib/downloadEngine'
import { useDownloads } from '@/hooks/useDownloads'
import { StudioWebPane, type WebviewTag } from './WebPane'

const YT_HOME = 'https://www.youtube.com'

function normalizeYouTubeUrl(url: string): string | null {
  const trimmed = (url || '').trim()
  if (!trimmed) return null
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed
  if (trimmed.match(/^(youtube\.com|www\.youtube\.com|youtu\.be)/)) return 'https://' + trimmed
  if (trimmed.match(/^[a-zA-Z0-9_-]{11}$/)) return `https://www.youtube.com/watch?v=${trimmed}`
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(trimmed)}`
}

// Injeções anti-ads (port do componente YouTube)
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
    try { document.querySelectorAll(skipSelectors).forEach(el => { try { el.click(); } catch(e){} }); } catch(e) {}
  };
  setInterval(() => {
    try {
      clickSkips();
      const player = document.getElementById('movie_player');
      if (player && player.classList.contains('ad-showing')) {
        const v = document.querySelector('video.html5-main-video') || document.querySelector('video');
        if (v && isFinite(v.duration) && v.duration > 1 && v.currentTime < v.duration - 0.3) v.currentTime = v.duration - 0.2;
      }
    } catch(e) {}
  }, 400);
  try { new MutationObserver(clickSkips).observe(document.documentElement, { childList: true, subtree: true }); } catch(e) {}
})()`
const FINGERPRINT_JS = `(() => {
  try {
    Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
    Object.defineProperty(navigator, 'languages', { get: () => ['pt-BR', 'pt', 'en-US', 'en'] });
    Object.defineProperty(navigator, 'plugins', { get: () => [1, 2, 3, 4, 5] });
    Object.defineProperty(navigator, 'platform', { get: () => 'Win32' });
    if (!window.chrome) window.chrome = { runtime: {}, app: {}, csi: function(){}, loadTimes: function(){} };
    const origQuery = navigator.permissions && navigator.permissions.query;
    if (origQuery) navigator.permissions.query = (p) => p && p.name === 'notifications' ? Promise.resolve({ state: Notification.permission }) : origQuery(p);
  } catch(e) {}
})()`

export function StudioYouTube() {
  const wvRef = useRef<WebviewTag | null>(null)
  const { prefs } = useDownloads()
  const [url, setUrl] = useState(YT_HOME)
  const [theater, setTheater] = useState(false)
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [sugOpen, setSugOpen] = useState(false)
  const sugTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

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

  const loadUrl = useCallback((u: string) => {
    const n = normalizeYouTubeUrl(u)
    if (!n) return
    wvRef.current?.loadURL(n)
    setUrl(n)
    setSugOpen(false)
  }, [])

  useEffect(() => {
    const h = (e: Event) => {
      const u = (e as CustomEvent<string>).detail
      if (u) loadUrl(u)
    }
    window.addEventListener('td-navigate-url', h)
    return () => window.removeEventListener('td-navigate-url', h)
  }, [loadUrl])

  const onWebview = useCallback((wv: WebviewTag | null) => {
    wvRef.current = wv
    if (!wv) return
    // Sincroniza a barra de URL com navegações dentro do YouTube
    const onNav = (e: any) => { if (e?.url) setUrl(e.url) }
    wv.addEventListener('did-navigate', onNav)
    wv.addEventListener('did-navigate-in-page', onNav)
    const inject = () => {
      try { wv.executeJavaScript?.(FINGERPRINT_JS) } catch {}
      try { wv.insertCSS?.(COSMETIC_AD_CSS) } catch {}
      try { wv.executeJavaScript?.(YT_AD_SKIP_JS) } catch {}
    }
    wv.addEventListener('dom-ready', inject)
    wv.addEventListener('did-navigate', inject)
    wv.addEventListener('did-navigate-in-page', inject)
  }, [])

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

  const isPlaylist = (dlUrl || url).includes('list=') || (dlUrl || url).includes('/playlist')

  return (
    <Box sx={{ display: 'flex', minHeight: 0, flex: 1, flexDirection: 'column', gap: 1.5 }}>
      {/* Toolbar custom — URL + ações YouTube */}
      {!theater && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25, borderRadius: '12px', px: 0.75, py: 0.5, background: 'rgba(255,255,255,.05)', border: '1px solid rgba(139,92,246,.15)', backdropFilter: 'blur(16px)' }}>
            <IconButton size="small" sx={{ color: 'text.secondary' }} onClick={() => wvRef.current?.canGoBack() && wvRef.current.goBack()}><ChevronLeftIcon /></IconButton>
            <IconButton size="small" sx={{ color: 'text.secondary' }} onClick={() => wvRef.current?.canGoForward() && wvRef.current.goForward()}><ChevronRightIcon /></IconButton>
            <IconButton size="small" sx={{ color: 'text.secondary' }} onClick={() => wvRef.current?.reload()}><RotateIcon /></IconButton>
            <IconButton size="small" sx={{ color: 'text.secondary' }} onClick={() => loadUrl(YT_HOME)}><HomeIcon /></IconButton>
          </Box>

          <Box sx={{ position: 'relative', flex: 1, minWidth: 220 }}>
            <TextFieldLite
              value={url}
              onChange={(v) => onInput(v)}
              onEnter={() => loadUrl(url)}
              onFocus={() => suggestions.length && setSugOpen(true)}
              onEscape={() => setSugOpen(false)}
              placeholder="Link ou pesquisa no YouTube..."
            />
            {suggestions.length > 0 && sugOpen && (
              <Paper elevation={8} sx={{ position: 'absolute', left: 0, right: 0, top: '100%', mt: 0.5, zIndex: 50, borderRadius: '12px', overflow: 'hidden', bgcolor: 'rgba(16,16,28,.97)', border: '1px solid rgba(139,92,246,.25)', backdropFilter: 'blur(16px)' }}>
                <List dense disablePadding>
                  {suggestions.map((s) => (
                    <ListItemButton key={s} onMouseDown={(e) => { e.preventDefault(); setUrl(s); loadUrl(s) }} sx={{ px: 1.5, py: 0.75 }}>
                      <SearchIcon sx={{ fontSize: 14, mr: 1, color: 'text.secondary' }} />
                      <ListItemText primary={s} slotProps={{ primary: { sx: { fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } } }} />
                    </ListItemButton>
                  ))}
                </List>
              </Paper>
            )}
          </Box>

          <Button variant="contained" size="small" startIcon={<PlayArrow />} onClick={() => loadUrl(url)}
            sx={{ borderRadius: '10px', textTransform: 'none', fontWeight: 700, bgcolor: 'primary.main', '&:hover': { bgcolor: 'primary.light' } }}>
            Assistir
          </Button>
          <Button variant="outlined" size="small" startIcon={<Download />} onClick={openDlModal}
            sx={{ borderRadius: '10px', textTransform: 'none', fontWeight: 600, borderColor: 'rgba(255,255,255,.2)', color: 'text.primary' }}>
            Baixar
          </Button>
          <Tooltip title="Login Google"><IconButton size="small" sx={{ color: 'text.secondary' }} onClick={() => loadUrl('https://accounts.google.com/ServiceLogin?continue=' + encodeURIComponent(YT_HOME))}><Login sx={{ fontSize: 17 }} /></IconButton></Tooltip>
          <Tooltip title="Modo cinema"><IconButton size="small" sx={{ color: 'text.secondary' }} onClick={() => setTheater(!theater)}><Fullscreen sx={{ fontSize: 16 }} /></IconButton></Tooltip>
        </Box>
      )}

      {/* Webview */}
      <Box sx={{ position: 'relative', minHeight: 0, flex: 1, overflow: 'hidden', borderRadius: '16px', border: '1px solid rgba(255,255,255,.09)', background: '#000' }}>
        <StudioWebPane
          src={YT_HOME}
          partition="persist:google"
          webviewId="youtube-player-studio"
          loadingLabel="Carregando YouTube..."
          normalizeUrl={normalizeYouTubeUrl}
          onWebview={onWebview}
          bare
        />
      </Box>

      {/* Dialog download rápido */}
      <Dialog open={dlOpen} onClose={() => setDlOpen(false)} maxWidth="xs" fullWidth
        slotProps={{ paper: { sx: { borderRadius: '20px', bgcolor: 'rgba(14,14,26,.97)', border: '1px solid rgba(139,92,246,.25)', backdropFilter: 'blur(20px)' } } }}>
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', pb: 1 }}>
          <Typography variant="h6" sx={{ fontWeight: 800, display: 'flex', alignItems: 'center', gap: 1 }}>
            <Download sx={{ color: 'primary.main' }} fontSize="small" /> Download Rápido
          </Typography>
          <IconButton size="small" onClick={() => setDlOpen(false)}><Close fontSize="small" /></IconButton>
        </DialogTitle>
        <DialogContent dividers={false}>
          <Typography variant="caption" sx={{ display: 'block', fontFamily: 'monospace', color: 'text.secondary', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={dlUrl || url}>
            {dlUrl || url}
          </Typography>

          {isPlaylist && (
            <Box sx={{ mt: 2 }}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: '.06em', fontSize: 10.5, display: 'block', mb: 1 }}>
                Escopo{dlPlaylist?.title ? ` — ${dlPlaylist.title}` : ''}{dlPlaylist?.count ? ` (${dlPlaylist.count} vídeos)` : ''}
              </Typography>
              <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1, p: 0.5, borderRadius: '12px', bgcolor: 'rgba(255,255,255,.05)' }}>
                {([['video', 'Só este vídeo'], ['playlist', 'Playlist inteira']] as const).map(([v, label]) => (
                  <Button key={v} size="small" onClick={() => setDlScope(v)}
                    sx={{
                      borderRadius: '9px', textTransform: 'none', fontWeight: 700, fontSize: 12,
                      bgcolor: dlScope === v ? 'primary.main' : 'transparent',
                      color: dlScope === v ? '#fff' : 'text.secondary',
                      '&:hover': { bgcolor: dlScope === v ? 'primary.dark' : 'rgba(255,255,255,.08)' },
                    }}>
                    {label}
                  </Button>
                ))}
              </Box>
            </Box>
          )}

          <Box sx={{ mt: 2.5, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <FormControl size="small" fullWidth>
              <InputLabel>Formato</InputLabel>
              <Select value={dlFormat} label="Formato" onChange={(e) => setDlFormat(e.target.value)}>
                <MenuItem disabled sx={{ opacity: .6 }}>Padrões salvos</MenuItem>
                <MenuItem value="default-video">Vídeo (padrão — {prefs.videoFormat})</MenuItem>
                <MenuItem value="default-audio">Áudio (padrão — {prefs.audioFormat})</MenuItem>
                <MenuItem disabled sx={{ opacity: .6 }}>Vídeo</MenuItem>
                {['2160p', '1440p', '1080p', '720p', '480p', '360p'].map((f) => <MenuItem key={f} value={f}>MP4 {f}</MenuItem>)}
                <MenuItem disabled sx={{ opacity: .6 }}>Áudio</MenuItem>
                {['mp3', 'm4a', 'opus'].map((f) => <MenuItem key={f} value={f}>{f.toUpperCase()}</MenuItem>)}
              </Select>
            </FormControl>

            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2 }}>
              <FormControlLabel control={<Checkbox size="small" checked={dlSubs} onChange={(e) => setDlSubs(e.target.checked)} sx={{ color: 'primary.main', '&.Mui-checked': { color: 'primary.main' } }} />} label={<Typography variant="caption">Legendas</Typography>} />
              <FormControlLabel control={<Checkbox size="small" checked={dlThumb} onChange={(e) => setDlThumb(e.target.checked)} sx={{ color: 'primary.main', '&.Mui-checked': { color: 'primary.main' } }} />} label={<Typography variant="caption">Thumbnail</Typography>} />
              <FormControlLabel control={<Checkbox size="small" checked={dlSponsor} onChange={(e) => setDlSponsor(e.target.checked)} sx={{ color: 'primary.main', '&.Mui-checked': { color: 'primary.main' } }} />} label={<Typography variant="caption">Cortar patrocínios</Typography>} />
            </Box>

            <Box sx={{ display: 'grid', gridTemplateColumns: isAudioFmt ? '1fr 1fr' : '1fr', gap: 2 }}>
              {isAudioFmt && (
                <FormControl size="small" fullWidth>
                  <InputLabel>Qualidade MP3</InputLabel>
                  <Select value={dlMp3} label="Qualidade MP3" onChange={(e) => setDlMp3(e.target.value)}>
                    <MenuItem value="128k">128 kbps</MenuItem>
                    <MenuItem value="192k">192 kbps</MenuItem>
                    <MenuItem value="320k">320 kbps</MenuItem>
                  </Select>
                </FormControl>
              )}
              <FormControl size="small" fullWidth>
                <InputLabel>Velocidade</InputLabel>
                <Select value={dlSpeed} label="Velocidade" onChange={(e) => setDlSpeed(e.target.value)}>
                  <MenuItem value="">Padrão (config)</MenuItem>
                  <MenuItem value="500K">500 KB/s</MenuItem>
                  <MenuItem value="1M">1 MB/s</MenuItem>
                  <MenuItem value="2M">2 MB/s</MenuItem>
                  <MenuItem value="5M">5 MB/s</MenuItem>
                  <MenuItem value="10M">10 MB/s</MenuItem>
                  <MenuItem value="unlimited">Ilimitado</MenuItem>
                </Select>
              </FormControl>
            </Box>
          </Box>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5, gap: 1 }}>
          <Button onClick={() => setDlOpen(false)} sx={{ textTransform: 'none', fontWeight: 600 }}>Cancelar</Button>
          <Button variant="contained" onClick={startQuickDownload} startIcon={<Download />} sx={{ textTransform: 'none', fontWeight: 700, borderRadius: '10px' }}>
            Baixar agora
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  )
}

// TextField simples pro YouTube (evita depender do WebPane toolbar)
import { Paper, TextField } from '@mui/material'
function TextFieldLite({ value, onChange, onEnter, onFocus, onEscape, placeholder }: {
  value: string; onChange: (v: string) => void; onEnter: () => void; onFocus: () => void; onEscape: () => void; placeholder: string
}) {
  return (
    <TextField
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => { if (e.key === 'Enter') onEnter(); if (e.key === 'Escape') onEscape() }}
      onFocus={onFocus}
      placeholder={placeholder}
      size="small"
      fullWidth
      variant="outlined"
      sx={{
        '& .MuiOutlinedInput-root': {
          borderRadius: '11px', fontSize: 13, height: 38, bgcolor: 'rgba(255,255,255,.04)',
          '& fieldset': { borderColor: 'rgba(255,255,255,.1)' },
          '&:hover fieldset': { borderColor: 'rgba(139,92,246,.4)' },
          '&.Mui-focused fieldset': { borderColor: 'var(--td-accent,#8b5cf6)' },
        },
      }}
    />
  )
}

// ícones locais pros botões de navegação
import { ChevronLeft as ChevronLeftIcon, ChevronRight as ChevronRightIcon, Refresh as RotateIcon, Home as HomeIcon } from '@mui/icons-material'
