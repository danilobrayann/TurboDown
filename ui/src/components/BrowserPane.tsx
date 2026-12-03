import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, RotateCw, Home, Globe, AlertCircle } from 'lucide-react'

// webview do Electron — métodos imperativos acessados via ref (any)
export interface WebviewTag extends HTMLElement {
  canGoBack(): boolean
  canGoForward(): boolean
  goBack(): void
  goForward(): void
  reload(): void
  loadURL(url: string): void
  getURL(): string
}

interface Props {
  src: string
  partition?: string
  homeUrl?: string
  siteName?: string
  siteSub?: string
  loadingLabel?: string
  children?: ReactNode // conteúdo extra acima do webview (ex: lista lateral)
}

export function BrowserPane({ src, partition, homeUrl, siteName, siteSub, loadingLabel, children }: Props) {
  const wvRef = useRef<WebviewTag | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [host, setHost] = useState('')
  const homeRef = useRef(homeUrl || src)
  useEffect(() => { homeRef.current = homeUrl || src })

  useEffect(() => {
    const wv = wvRef.current
    if (!wv) return
    const onStart = () => { setLoading(true); setError('') }
    const onStop = () => setLoading(false)
    const onNav = (e: any) => {
      try { setHost(new URL(e.url).hostname) } catch {}
    }
    const onFail = (e: any) => {
      if (!e.isMainFrame || e.errorCode === -3) return
      setLoading(false)
      setError(`Não foi possível carregar ${siteName || 'a página'}. Verifique a conexão.`)
    }
    wv.addEventListener('did-start-loading', onStart)
    wv.addEventListener('did-stop-loading', onStop)
    wv.addEventListener('did-navigate', onNav)
    wv.addEventListener('did-navigate-in-page', onNav)
    wv.addEventListener('did-fail-load', onFail)
    try { setHost(new URL(wv.getURL?.() || src).hostname) } catch {}
    return () => {
      wv.removeEventListener('did-start-loading', onStart)
      wv.removeEventListener('did-stop-loading', onStop)
      wv.removeEventListener('did-navigate', onNav)
      wv.removeEventListener('did-navigate-in-page', onNav)
      wv.removeEventListener('did-fail-load', onFail)
    }
  }, [src, siteName])

  const nav = (fn: (w: WebviewTag) => void) => {
    const w = wvRef.current
    if (w) fn(w)
  }

  const btn = 'grid h-8 w-8 place-items-center rounded-lg text-muted-foreground transition hover:bg-white/10 hover:text-foreground disabled:opacity-30'

  return (
    <div className="flex min-h-0 flex-1 gap-3">
      {children}
      <section className="flex min-w-0 flex-1 flex-col gap-2">
        {/* Toolbar */}
        <div className="glass flex items-center gap-1 rounded-2xl px-2 py-1.5">
          <button className={btn} title="Voltar" onClick={() => nav((w) => w.canGoBack() && w.goBack())}><ChevronLeft size={16} /></button>
          <button className={btn} title="Avançar" onClick={() => nav((w) => w.canGoForward() && w.goForward())}><ChevronRight size={16} /></button>
          <button className={btn} title="Recarregar" onClick={() => nav((w) => w.reload())}><RotateCw size={14} /></button>
          <button className={btn} title="Página inicial" onClick={() => nav((w) => w.loadURL(homeRef.current))}><Home size={14} /></button>
          <div className="mx-2 h-5 w-px bg-white/10" />
          <div className="flex min-w-0 flex-1 items-center gap-2">
            {siteName ? (
              <>
                <span className="shrink-0 text-sm font-bold">{siteName}</span>
                <span className="truncate text-xs text-muted-foreground">{host || siteSub || ''}</span>
              </>
            ) : (
              <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                <Globe size={12} className="shrink-0" />
                <span className="truncate">{host || siteSub || 'Navegando...'}</span>
              </span>
            )}
          </div>
        </div>

        {/* Webview */}
        <div className="relative min-h-0 flex-1 overflow-hidden rounded-2xl border border-white/10 bg-black/40">
          <webview
            ref={wvRef}
            src={src}
            partition={partition}
            allowpopups
            webpreferences="contextIsolation=false"
            className="h-full w-full"
          />
          {loading && !error && (
            <div className="absolute inset-0 grid place-items-center bg-black/50 backdrop-blur-sm">
              <div className="flex flex-col items-center gap-3">
                <div className="h-9 w-9 animate-spin rounded-full border-2 border-white/20 border-t-brand-a" />
                <span className="text-xs text-muted-foreground">{loadingLabel || 'Carregando...'}</span>
              </div>
            </div>
          )}
          {error && (
            <div className="absolute inset-0 grid place-items-center bg-black/60 p-6">
              <div className="flex max-w-sm flex-col items-center gap-3 text-center">
                <AlertCircle size={28} className="text-red-400" />
                <p className="text-sm text-muted-foreground">{error}</p>
                <button
                  onClick={() => nav((w) => w.reload())}
                  className="rounded-lg bg-white/[0.08] px-4 py-2 text-xs font-medium transition hover:bg-white/15"
                >Tentar novamente</button>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
