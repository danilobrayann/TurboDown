import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  IconButton, TextField, InputAdornment, Tooltip, Typography, Box, Alert,
} from '@mui/material'
import {
  ChevronLeft, ChevronRight, Refresh, Home, Language, ArrowForward,
} from '@mui/icons-material'

// webview do Electron — métodos imperativos via ref
export interface WebviewTag extends HTMLElement {
  canGoBack(): boolean
  canGoForward(): boolean
  goBack(): void
  goForward(): void
  reload(): void
  loadURL(url: string): void
  getURL(): string
  executeJavaScript?(code: string, userGesture?: boolean): Promise<any>
  insertCSS?(css: string): void
  addEventListener(t: string, fn: (e?: any) => void): void
  removeEventListener(t: string, fn: (e?: any) => void): void
}

interface Props {
  src: string
  partition?: string
  homeUrl?: string
  siteName?: string
  siteSub?: string
  loadingLabel?: string
  normalizeUrl?: (u: string) => string | null
  children?: ReactNode // rail lateral etc.
  webviewId?: string
  onWebview?: (wv: WebviewTag | null) => void
  bare?: boolean // só o webview, sem toolbar (p/ abas com UI própria)
}

const navBtnSx = {
  color: 'text.secondary',
  '&:hover': { backgroundColor: 'rgba(255,255,255,.08)', color: 'text.primary' },
} as const

export function StudioWebPane({
  src, partition, homeUrl, siteName, siteSub, loadingLabel, normalizeUrl, children, webviewId, onWebview, bare,
}: Props) {
  const wvRef = useRef<WebviewTag | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [host, setHost] = useState('')
  const [addr, setAddr] = useState('')
  const homeRef = useRef(homeUrl || src)
  useEffect(() => { homeRef.current = homeUrl || src })

  useEffect(() => {
    const wv = wvRef.current
    if (!wv) return
    onWebview?.(wv)
    const onStart = () => { setLoading(true); setError('') }
    const onStop = () => setLoading(false)
    const onNav = (e: any) => {
      try {
        setHost(new URL(e.url).hostname)
        setAddr(e.url)
      } catch {}
    }
    const onFail = (e: any) => {
      if (!e.isMainFrame || e.errorCode === -3) return
      setLoading(false)
      setError(`Não foi possível carregar ${siteName || 'a página'}.`)
    }
    wv.addEventListener('did-start-loading', onStart)
    wv.addEventListener('did-stop-loading', onStop)
    wv.addEventListener('did-navigate', onNav)
    wv.addEventListener('did-navigate-in-page', onNav)
    wv.addEventListener('did-fail-load', onFail)
    try { setHost(new URL(wv.getURL?.() || src).hostname); setAddr(wv.getURL?.() || src) } catch {}
    return () => {
      onWebview?.(null)
      wv.removeEventListener('did-start-loading', onStart)
      wv.removeEventListener('did-stop-loading', onStop)
      wv.removeEventListener('did-navigate', onNav)
      wv.removeEventListener('did-navigate-in-page', onNav)
      wv.removeEventListener('did-fail-load', onFail)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src])

  const nav = (fn: (w: WebviewTag) => void) => {
    const w = wvRef.current
    if (w) fn(w)
  }

  const go = () => {
    const raw = addr.trim()
    if (!raw) return
    const target = normalizeUrl ? normalizeUrl(raw) : (/^https?:\/\//i.test(raw) ? raw : `https://www.google.com/search?q=${encodeURIComponent(raw)}`)
    if (target) nav((w) => w.loadURL(target))
  }

  return (
    <Box sx={{ display: 'flex', minHeight: 0, flex: 1, gap: 2 }}>
      {children}
      <Box sx={{ display: 'flex', minWidth: 0, flex: 1, flexDirection: 'column', gap: 1.5 }}>
        {/* Toolbar MUI */}
        {!bare && (
        <Box
          sx={{
            display: 'flex', alignItems: 'center', gap: 0.5,
            borderRadius: '14px', px: 1, py: 0.75,
            background: 'rgba(255,255,255,.05)',
            border: '1px solid rgba(139,92,246,.15)',
            backdropFilter: 'blur(18px)',
            WebkitBackdropFilter: 'blur(18px)',
          }}
        >
          <Tooltip title="Voltar"><span><IconButton size="small" sx={navBtnSx} onClick={() => nav((w) => w.canGoBack() && w.goBack())}><ChevronLeft fontSize="small" /></IconButton></span></Tooltip>
          <Tooltip title="Avançar"><span><IconButton size="small" sx={navBtnSx} onClick={() => nav((w) => w.canGoForward() && w.goForward())}><ChevronRight fontSize="small" /></IconButton></span></Tooltip>
          <Tooltip title="Recarregar"><IconButton size="small" sx={navBtnSx} onClick={() => nav((w) => w.reload())}><Refresh sx={{ fontSize: 15 }} /></IconButton></Tooltip>
          <Tooltip title="Página inicial"><IconButton size="small" sx={navBtnSx} onClick={() => nav((w) => w.loadURL(homeRef.current))}><Home sx={{ fontSize: 15 }} /></IconButton></Tooltip>

          <TextField
            value={addr}
            onChange={(e) => setAddr(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && go()}
            placeholder={siteName ? `Pesquisar ou colar link — ${siteName}` : 'Endereço ou busca...'}
            size="small"
            fullWidth
            variant="outlined"
            sx={{
              mx: 1,
              '& .MuiOutlinedInput-root': {
                borderRadius: '10px', fontSize: 13, height: 36,
                background: 'rgba(255,255,255,.04)',
                '& fieldset': { borderColor: 'rgba(255,255,255,.1)' },
                '&:hover fieldset': { borderColor: 'rgba(139,92,246,.4)' },
                '&.Mui-focused fieldset': { borderColor: 'var(--td-accent, #8b5cf6)' },
              },
            }}
            slotProps={{
              input: {
                startAdornment: <InputAdornment position="start"><Language sx={{ fontSize: 15, color: 'text.secondary' }} /></InputAdornment>,
                endAdornment: (
                  <InputAdornment position="end">
                    <IconButton size="small" onClick={go} sx={{ color: 'primary.main' }}><ArrowForward sx={{ fontSize: 16 }} /></IconButton>
                  </InputAdornment>
                ),
              },
            }}
          />
          {siteName && (
            <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 700, whiteSpace: 'nowrap', pr: 1 }}>
              {host || siteName}
            </Typography>
          )}
        </Box>
        )}

        {/* Webview */}
        <Box sx={{ position: 'relative', minHeight: 0, flex: 1, overflow: 'hidden', borderRadius: '16px', border: '1px solid rgba(255,255,255,.09)', background: '#000' }}>
          <webview
            ref={wvRef as any}
            id={webviewId}
            src={src}
            partition={partition}
            allowpopups
            webpreferences="contextIsolation=false"
            style={{ width: '100%', height: '100%', display: 'block' }}
          />
          {loading && !error && (
            <Box sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', bgcolor: 'rgba(0,0,0,.55)', backdropFilter: 'blur(6px)' }}>
              <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                <span className="studio-spin" />
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>{siteSub || loadingLabel || 'Carregando...'}</Typography>
              </Box>
            </Box>
          )}
          {error && (
            <Box sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', bgcolor: 'rgba(0,0,0,.6)', p: 3 }}>
              <Alert severity="error" action={<button onClick={() => nav((w) => w.reload())} style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', fontSize: 12, fontWeight: 700 }}>Tentar novamente</button>}>
                {error}
              </Alert>
            </Box>
          )}
        </Box>
      </Box>
      <style>{`.studio-spin{width:34px;height:34px;border-radius:50%;border:3px solid rgba(255,255,255,.15);border-top-color:var(--td-accent,#8b5cf6);animation:studio-spin 1s linear infinite}@keyframes studio-spin{to{transform:rotate(360deg)}}`}</style>
    </Box>
  )
}
