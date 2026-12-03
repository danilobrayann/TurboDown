import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  RotateCw,
  Home,
  Search,
  Star,
  History,
  Shield,
  ShieldOff,
  Plus,
  EyeOff,
  X,
} from 'lucide-react'
import { api } from '@/lib/api'
import type { WebviewTag } from '@/components/BrowserPane'

// ── resolveNavigationTarget (port de browser-utils.js) ─────────────────────
function resolveNavigationTarget(input: string): string {
  const value = typeof input === 'string' ? input.trim() : ''
  if (!value) return 'https://www.google.com/'
  if (/^[a-z][a-z\d+.-]*:\/\//i.test(value)) return validateWebUrl(value)
  const looksLikeHost = !/\s/.test(value) && (
    value.includes('.') ||
    /^localhost(?::\d+)?(?:\/|$)/i.test(value) ||
    /^\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?(?:\/|$)/.test(value)
  )
  if (looksLikeHost) {
    try { return validateWebUrl(`https://${value}`) } catch (e) { if (value.includes('://')) throw e }
  }
  return `https://www.google.com/search?q=${encodeURIComponent(value)}`
}
function validateWebUrl(value: string): string {
  let parsed: URL
  try { parsed = new URL(value) } catch { throw new Error('Digite um endereço web válido ou um termo para pesquisar.') }
  if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname || parsed.username || parsed.password) {
    throw new Error('A navegação aceita somente endereços HTTP ou HTTPS sem credenciais.')
  }
  return parsed.href
}

// ── Tipos ──────────────────────────────────────────────────────────────────
interface GTab { id: string; title: string; url: string; src: string; isPrivate: boolean }
interface LibEntry { url: string; title?: string; visitedAt?: number; savedAt?: number }

const GOOGLE_HOME = 'https://www.google.com/'
const HISTORY_KEY = 'turbodown-google-history'
const BOOKMARKS_KEY = 'turbodown-google-bookmarks'
const PILL_LINKS = [
  { label: 'Google', url: 'https://www.google.com' },
  { label: '🏛️ Internet Archive', url: 'https://archive.org' },
  { label: '🎵 Jamendo (Músicas)', url: 'https://www.jamendo.com' },
  { label: '📚 LibriVox (Audiobooks)', url: 'https://librivox.org' },
  { label: '💻 DistroWatch (Linux)', url: 'https://distrowatch.com' },
  { label: '⚽ Goalzen', url: 'https://www.goalzen.site' },
  { label: '⚽ Sofascore', url: 'https://www.sofascore.com/pt' },
  { label: '⚽ Flashscore', url: 'https://www.flashscore.com/' },
  { label: '✨ Gemini', url: 'https://gemini.google.com/app' },
]

function loadList(key: string): LibEntry[] {
  try {
    const stored = JSON.parse(localStorage.getItem(key) || '[]')
    return Array.isArray(stored) ? stored.filter((e) => e && typeof e.url === 'string') : []
  } catch { return [] }
}
function saveList(key: string, entries: LibEntry[]) {
  try { localStorage.setItem(key, JSON.stringify(entries)) } catch {}
}

// ── Webview de uma aba ─────────────────────────────────────────────────────
function TabWebview({ tab, active, onNav, onTitle, onLoading }: {
  tab: GTab
  active: boolean
  onNav: (id: string, url: string) => void
  onTitle: (id: string, title: string) => void
  onLoading: (id: string, loading: boolean) => void
}) {
  const ref = useRef<WebviewTag | null>(null)
  useEffect(() => {
    const wv = ref.current
    if (!wv) return
    const id = tab.id
    const start = () => onLoading(id, true)
    const stop = () => onLoading(id, false)
    const nav = (e: any) => { if (e.isMainFrame !== false) onNav(id, e.url) }
    const title = (e: any) => onTitle(id, e.title || '')
    const fail = (e: any) => { if (e.isMainFrame && e.errorCode !== -3) onLoading(id, false) }
    wv.addEventListener('did-start-loading', start)
    wv.addEventListener('did-stop-loading', stop)
    wv.addEventListener('did-navigate', nav)
    wv.addEventListener('did-navigate-in-page', nav)
    wv.addEventListener('page-title-updated', title)
    wv.addEventListener('did-fail-load', fail)
    return () => {
      wv.removeEventListener('did-start-loading', start)
      wv.removeEventListener('did-stop-loading', stop)
      wv.removeEventListener('did-navigate', nav)
      wv.removeEventListener('did-navigate-in-page', nav)
      wv.removeEventListener('page-title-updated', title)
      wv.removeEventListener('did-fail-load', fail)
    }
  }, [tab.id, onNav, onTitle, onLoading])
  return (
    <webview
      ref={ref}
      data-tab-id={tab.id}
      src={tab.src}
      partition={tab.isPrivate ? 'google-private' : 'persist:google'}
      allowpopups
      webpreferences="contextIsolation=false"
      className="h-full w-full"
      style={{ display: active ? 'flex' : 'none' }}
    />
  )
}

// ── Componente principal ───────────────────────────────────────────────────
export function Google() {
  const [tabs, setTabs] = useState<GTab[]>([])
  const [activeId, setActiveId] = useState('')
  const [loadingId, setLoadingId] = useState('')
  const [urlText, setUrlText] = useState('')
  const [history, setHistory] = useState<LibEntry[]>(() => loadList(HISTORY_KEY))
  const [bookmarks, setBookmarks] = useState<LibEntry[]>(() => loadList(BOOKMARKS_KEY))
  const [library, setLibrary] = useState<'' | 'bookmarks' | 'history'>('')
  const [shields, setShields] = useState({ enabled: true, blockedCount: 0 })
  const wvRefs = useRef(new Map<string, WebviewTag>())
  const urlFocused = useRef(false)
  const tabsRef = useRef<GTab[]>([])
  useEffect(() => { tabsRef.current = tabs })

  const activeTab = tabs.find((t) => t.id === activeId)
  const activeWv = () => wvRefs.current.get(activeId)

  // ── Init: escudo + primeira aba ──
  useEffect(() => {
    api.getGoogleShieldStatus?.().then((s: any) => { if (s) setShields({ enabled: !!s.enabled, blockedCount: s.blockedCount || 0 }) })
    api.on?.('google-shield-status', (s: any) => { if (s) setShields({ enabled: !!s.enabled, blockedCount: s.blockedCount || 0 }) })
    setTabs((prev) => {
      if (prev.length) return prev
      const t: GTab = { id: `gt-${Date.now()}`, title: 'Nova guia', url: GOOGLE_HOME, src: GOOGLE_HOME, isPrivate: false }
      setActiveId(t.id)
      return [t]
    })
  }, [])

  // Captura refs dos webviews (via query no container)
  useEffect(() => {
    const container = document.getElementById('google-webviews-root')
    if (!container) return
    const sync = () => {
      container.querySelectorAll('webview').forEach((wv: any) => {
        const id = (wv as HTMLElement).dataset?.tabId
        if (id) wvRefs.current.set(id, wv as WebviewTag)
      })
    }
    sync()
    const mo = new MutationObserver(sync)
    mo.observe(container, { childList: true, subtree: true })
    return () => mo.disconnect()
  }, [tabs.length])

  // URL do input segue a aba ativa (se não estiver digitando)
  const activeUrl = activeTab?.url
  const activeTabId = activeTab?.id
  useEffect(() => {
    if (!urlFocused.current && activeUrl) setUrlText(activeUrl)
  }, [activeUrl, activeTabId])

  // ── Histórico ──
  const recordHistory = useCallback((tab: GTab, url: string, title: string) => {
    if (tab.isPrivate) return
    let parsed: URL
    try { parsed = new URL(url) } catch { return }
    if (!['http:', 'https:'].includes(parsed.protocol)) return
    const entry: LibEntry = { url: parsed.href, title: title || parsed.hostname, visitedAt: Date.now() }
    setHistory((prev) => {
      const next = prev[0]?.url === entry.url
        ? [entry, ...prev.slice(1)]
        : [entry, ...prev.filter((i) => i.url !== entry.url)].slice(0, 300)
      saveList(HISTORY_KEY, next)
      return next
    })
  }, [])

  const onNav = useCallback((id: string, url: string) => {
    setTabs((prev) => prev.map((t) => {
      if (t.id !== id) return t
      const nt = { ...t, url }
      if (id === activeId) setUrlText(url)
      recordHistory(nt, url, t.title)
      return nt
    }))
  }, [activeId, recordHistory])

  const onTitle = useCallback((id: string, title: string) => {
    setTabs((prev) => prev.map((t) => {
      if (t.id !== id) return t
      let fallback = 'Página'
      try { fallback = new URL(t.url || GOOGLE_HOME).hostname } catch {}
      const nt = { ...t, title: title || fallback }
      if (id === activeId) recordHistory(nt, t.url, nt.title)
      return nt
    }))
  }, [activeId, recordHistory])

  const onLoading = useCallback((id: string, loading: boolean) => {
    setLoadingId((prev) => (loading ? id : prev === id ? '' : prev))
  }, [])

  // ── Ações de navegação ──
  const loadUrl = useCallback((input: string) => {
    let target: string
    try { target = resolveNavigationTarget(input) } catch (e: any) { alert(e.message); return }
    setTabs((prev) => {
      if (!prev.length) {
        const t: GTab = { id: `gt-${Date.now()}`, title: 'Nova guia', url: target, src: target, isPrivate: false }
        setActiveId(t.id)
        return [t]
      }
      return prev.map((t) => (t.id === activeId ? { ...t, url: target, src: target } : t))
    })
    setUrlText(target)
  }, [activeId])

  const createTab = useCallback((isPrivate = false) => {
    const t: GTab = { id: `gt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, title: isPrivate ? 'Aba privada' : 'Nova guia', url: GOOGLE_HOME, src: GOOGLE_HOME, isPrivate }
    setTabs((prev) => [...prev, t])
    setActiveId(t.id)
    setUrlText(GOOGLE_HOME)
  }, [])

  const closeTab = useCallback((id: string) => {
    setTabs((prev) => {
      const tab = prev.find((t) => t.id === id)
      const next = prev.filter((t) => t.id !== id)
      wvRefs.current.delete(id)
      if (tab?.isPrivate && !next.some((t) => t.isPrivate)) api.clearGooglePrivateData?.().catch(() => {})
      if (next.length === 0) {
        const t: GTab = { id: `gt-${Date.now()}`, title: 'Nova guia', url: GOOGLE_HOME, src: GOOGLE_HOME, isPrivate: false }
        setActiveId(t.id)
        setUrlText(GOOGLE_HOME)
        return [t]
      }
      if (id === activeId) {
        const idx = prev.findIndex((t) => t.id === id)
        const nt = next[Math.min(idx, next.length - 1)]
        setActiveId(nt.id)
        setUrlText(nt.url)
      }
      return next
    })
  }, [activeId])

  const wvAction = (fn: (w: WebviewTag) => void) => { const w = activeWv(); if (w) fn(w) }

  // ── Favoritos ──
  const isBookmarked = activeTab ? bookmarks.some((b) => b.url === activeTab.url) : false
  const toggleBookmark = () => {
    if (!activeTab || !/^https?:/i.test(activeTab.url)) return
    setBookmarks((prev) => {
      const exists = prev.find((b) => b.url === activeTab.url)
      const next = exists
        ? prev.filter((b) => b.url !== activeTab.url)
        : [{ url: activeTab.url, title: activeTab.title || new URL(activeTab.url).hostname, savedAt: Date.now() }, ...prev]
      saveList(BOOKMARKS_KEY, next)
      return next
    })
  }

  const libraryEntries = library === 'history' ? history : bookmarks

  const btn = 'grid h-8 w-8 place-items-center rounded-lg text-muted-foreground transition hover:bg-white/10 hover:text-foreground disabled:opacity-30'

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      {/* Barra de abas */}
      <div className="glass flex items-center gap-1 rounded-2xl px-2 py-1.5">
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto" id="google-tabs-strip">
          {tabs.map((t) => (
            <button
              key={t.id}
              className={`gtab ${t.id === activeId ? 'active' : ''} ${t.isPrivate ? 'private' : ''}`}
              onClick={() => { setActiveId(t.id); setUrlText(t.url) }}
              title={t.title}>
              <span className="gtab-title">{t.isPrivate ? '🕶 ' : ''}{t.title || 'Nova guia'}</span>
              <span className="gtab-close" role="button" aria-label="Fechar aba"
                onClick={(e) => { e.stopPropagation(); closeTab(t.id) }}>×</span>
            </button>
          ))}
        </div>
        <button className={btn} title="Nova aba (Ctrl+T)" onClick={() => createTab(false)}><Plus size={15} /></button>
        <button className={btn} title="Nova aba privada" onClick={() => createTab(true)}><EyeOff size={14} /></button>
      </div>

      {/* Barra de URL */}
      <div className="glass flex items-center gap-1 rounded-2xl px-2 py-1.5">
        <button className={btn} title="Voltar" onClick={() => wvAction((w) => w.canGoBack() && w.goBack())}><ChevronLeft size={16} /></button>
        <button className={btn} title="Avançar" onClick={() => wvAction((w) => w.canGoForward() && w.goForward())}><ChevronRight size={16} /></button>
        <button className={btn} title="Recarregar" onClick={() => wvAction((w) => w.reload())}><RotateCw size={14} /></button>
        <button className={btn} title="Início" onClick={() => loadUrl(GOOGLE_HOME)}><Home size={14} /></button>
        <input
          className="mx-1 h-8 min-w-0 flex-1 rounded-lg border border-white/10 bg-white/[0.05] px-3 text-xs text-foreground outline-none focus:border-brand-a/60"
          value={urlText}
          placeholder="Pesquisar no Google ou digitar endereço"
          onChange={(e) => setUrlText(e.target.value)}
          onFocus={() => { urlFocused.current = true }}
          onBlur={() => { urlFocused.current = false }}
          onKeyDown={(e) => { if (e.key === 'Enter') loadUrl(urlText) }}
        />
        <button className={btn} title={isBookmarked ? 'Remover dos favoritos' : 'Adicionar aos favoritos'} onClick={toggleBookmark}>
          <Star size={14} className={isBookmarked ? 'fill-amber-400 text-amber-400' : ''} />
        </button>
        <button className={btn} title="Buscar" onClick={() => loadUrl(urlText)}><Search size={14} /></button>
        <div className="mx-1 h-5 w-px bg-white/10" />
        <button className={`flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold transition ${library === 'bookmarks' ? 'bg-amber-400/20 text-amber-300' : 'text-muted-foreground hover:bg-white/10 hover:text-foreground'}`}
          title="Mostrar favoritos" onClick={() => setLibrary(library === 'bookmarks' ? '' : 'bookmarks')}>
          <Star size={13} />
        </button>
        <button className={`flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold transition ${library === 'history' ? 'bg-sky-400/20 text-sky-300' : 'text-muted-foreground hover:bg-white/10 hover:text-foreground'}`}
          title="Mostrar histórico" onClick={() => setLibrary(library === 'history' ? '' : 'history')}>
          <History size={13} />
        </button>
        <button
          className={`flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold transition ${shields.enabled ? 'bg-emerald-400/15 text-emerald-300' : 'text-muted-foreground hover:bg-white/10'}`}
          title={shields.enabled ? 'Proteção contra anúncios e rastreadores — clique para desativar' : 'Proteção desativada — clique para ativar'}
          onClick={async () => {
            const s = await api.setGoogleShields?.(!shields.enabled)
            if (s) setShields({ enabled: !!s.enabled, blockedCount: s.blockedCount || 0 })
          }}>
          {shields.enabled ? <Shield size={13} /> : <ShieldOff size={13} />}
          <span>{shields.enabled ? 'Ativo' : 'Off'}</span>
          {shields.blockedCount > 0 && <small className="rounded bg-white/10 px-1">{shields.blockedCount}</small>}
        </button>
      </div>

      {/* Painel de favoritos/histórico */}
      {library && (
        <div className="glass rounded-2xl border border-white/10">
          <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-2.5">
            <strong className="text-xs">{library === 'history' ? 'Histórico' : 'Favoritos'}</strong>
            <div className="flex items-center gap-2">
              {library === 'history' && (
                <button className="text-[11px] text-muted-foreground hover:text-foreground" onClick={() => { setHistory([]); saveList(HISTORY_KEY, []) }}>Limpar histórico</button>
              )}
              <button className={btn} onClick={() => setLibrary('')}><X size={12} /></button>
            </div>
          </div>
          <div className="max-h-56 overflow-y-auto p-2">
            {libraryEntries.length === 0 && (
              <p className="p-3 text-center text-xs text-muted-foreground">
                {library === 'history' ? 'O histórico está vazio.' : 'Nenhum favorito salvo ainda.'}
              </p>
            )}
            {libraryEntries.map((entry) => (
              <div key={entry.url} className="group flex items-center gap-1 rounded-lg px-2 py-1.5 hover:bg-white/[0.06]">
                <button className="min-w-0 flex-1 text-left" onClick={() => { setLibrary(''); loadUrl(entry.url) }}>
                  <div className="truncate text-xs font-semibold">{entry.title || entry.url}</div>
                  <div className="truncate text-[10px] text-muted-foreground">{entry.url}</div>
                </button>
                {library === 'bookmarks' && (
                  <button className="grid h-6 w-6 place-items-center rounded-md text-muted-foreground opacity-0 transition hover:bg-white/10 hover:text-red-400 group-hover:opacity-100"
                    title="Remover favorito"
                    onClick={() => setBookmarks((prev) => {
                      const next = prev.filter((b) => b.url !== entry.url)
                      saveList(BOOKMARKS_KEY, next)
                      return next
                    })}><X size={11} /></button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Atalhos rápidos */}
      <div className="glass flex items-center gap-1.5 overflow-x-auto rounded-2xl px-3 py-2">
        <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Atalhos:</span>
        {PILL_LINKS.map((p) => (
          <button key={p.url} onClick={() => loadUrl(p.url)}
            className="shrink-0 rounded-lg bg-white/[0.05] px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition hover:bg-white/10 hover:text-foreground">
            {p.label}
          </button>
        ))}
      </div>

      {/* Webviews */}
      <div id="google-webviews-root" className="relative min-h-0 flex-1 overflow-hidden rounded-2xl border border-white/10 bg-black/40">
        {tabs.map((t) => (
          <TabWebview key={t.id} tab={t} active={t.id === activeId} onNav={onNav} onTitle={onTitle} onLoading={onLoading} />
        ))}
        {loadingId && (
          <div className="absolute inset-0 grid place-items-center bg-black/50 backdrop-blur-sm">
            <div className="flex flex-col items-center gap-3">
              <div className="h-9 w-9 animate-spin rounded-full border-2 border-white/20 border-t-brand-a" />
              <span className="text-xs text-muted-foreground">
                Carregando {tabs.find((t) => t.id === loadingId)?.title || 'página'}...
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
