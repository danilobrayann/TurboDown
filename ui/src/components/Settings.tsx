import { useCallback, useEffect, useState } from 'react'
import {
  Palette, Download, User, Wrench, LayoutTemplate,
  FolderOpen, RefreshCw,
  Upload, Image as ImageIcon, Trash2, CheckCircle2,
  ChevronDown, ChevronUp, LogIn, LogOut,
} from 'lucide-react'
import { api } from '@/lib/api'
import { useTheme } from '@/hooks/useTheme'
import { PRESETS, presetName, type Theme } from '@/lib/theme'
import { INTERFACES, getInterface, getInterfaceId, setInterfaceId } from '@/lib/interfaces'

const GROUPS = [
  { id: 'aparencia', label: 'Aparência', icon: Palette },
  { id: 'downloads', label: 'Downloads', icon: Download },
  { id: 'conta', label: 'Conta', icon: User },
  { id: 'diagnostico', label: 'Diagnóstico', icon: Wrench },
  { id: 'interface', label: 'Interface', icon: LayoutTemplate },
] as const

type GroupId = (typeof GROUPS)[number]['id']

// ── Peças reutilizáveis ──────────────────────────────────────────────────────
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="glass rounded-2xl p-5">
      <h3 className="mb-4 text-sm font-bold">{title}</h3>
      <div className="flex flex-col gap-4">{children}</div>
    </section>
  )
}

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-xs font-medium text-muted-foreground">{label}</label>
      {children}
      {hint && <p className="text-[11px] leading-relaxed text-muted-foreground/70">{hint}</p>}
    </div>
  )
}

const inputCls = 'h-10 w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 text-sm outline-none transition focus:border-brand-a/50 focus:bg-white/[0.06]'
const selectCls = inputCls

function Toggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors duration-200 ${checked ? 'bg-brand-a' : 'bg-white/15'}`}
    >
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all duration-200 ${checked ? 'left-[22px]' : 'left-0.5'}`} />
    </button>
  )
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex items-center gap-3">
      <input
        type="color"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-10 w-14 cursor-pointer rounded-xl border border-white/10 bg-transparent p-1"
      />
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        <p className="font-mono text-xs">{value}</p>
      </div>
    </div>
  )
}

// ── Aparência ────────────────────────────────────────────────────────────────
function AppearanceGroup({ theme, apply }: { theme: Theme; apply: (t: Partial<Theme>) => Promise<unknown> }) {
  const [iconData, setIconData] = useState<{ variantId: string; variants: { id: string; name: string; color: string; glow: string }[] } | null>(null)
  const [iconStatus, setIconStatus] = useState('')

  useEffect(() => {
    api.getAppIconVariant?.().then(setIconData).catch(() => {})
  }, [])

  const pickBg = async () => {
    const p = await api.selectBackgroundImage?.()
    if (p) apply({ backgroundImage: p })
  }

  return (
    <>
      {/* Seletor de temas */}
      <Section title="🎨 Tema">
        <div className="flex items-center gap-3">
          {/* Preview do tema atual */}
          <div
            className="h-11 w-16 shrink-0 rounded-xl border border-white/10"
            style={{
              background: PRESETS[theme.preset]?.gradientEnabled
                ? `linear-gradient(${PRESETS[theme.preset].gradientAngle}deg, ${PRESETS[theme.preset].gradientColor1}, ${PRESETS[theme.preset].gradientColor2})`
                : PRESETS[theme.preset]?.bgColor || theme.bgColor,
            }}
          />
          <select
            value={PRESETS[theme.preset] ? theme.preset : ''}
            onChange={(e) => {
              const p = PRESETS[e.target.value]
              // Trocar de tema limpa a imagem de fundo — senão ela
              // continua por cima e as cores do tema não aparecem
              if (p) apply({ ...p, backgroundImage: null })
            }}
            className="min-w-0 flex-1 cursor-pointer rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2.5 text-sm font-medium text-foreground outline-none transition hover:bg-white/[0.09] focus:border-brand-a/60"
          >
            {!PRESETS[theme.preset] && <option value="">Personalizado</option>}
            {Object.entries(PRESETS).map(([id, p]) => (
              <option key={id} value={id} className="bg-[#1a1a2e] text-foreground">
                {p.name || presetName(id)}
              </option>
            ))}
          </select>
        </div>
        <p className="text-[11px] text-muted-foreground/70">
          {PRESETS[theme.preset]
            ? `Tema atual: ${PRESETS[theme.preset].name || presetName(theme.preset)}`
            : 'Tema personalizado — ajuste as cores abaixo.'}
        </p>
      </Section>

      {/* Cores */}
      <Section title="🖌️ Cores">
        <div className="grid gap-4 sm:grid-cols-2">
          <ColorField label="Cor de Destaque" value={theme.accentColor} onChange={(v) => apply({ accentColor: v })} />
          <ColorField label="Cor de Fundo" value={theme.bgColor} onChange={(v) => apply({ bgColor: v, backgroundImage: null })} />
        </div>
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <ColorField
              label="Cor do Texto"
              value={theme.textColor || '#ffffff'}
              onChange={(v) => apply({ textColor: v })}
            />
          </div>
          {theme.textColor && (
            <button
              onClick={() => apply({ textColor: '' })}
              className="shrink-0 rounded-lg bg-white/[0.06] px-3 py-2 text-[11px] font-semibold text-muted-foreground transition hover:bg-white/10 hover:text-foreground"
              title="Voltar pra cor automática do tema"
            >
              Auto
            </button>
          )}
        </div>
        {theme.textColor && (
          <p className="-mt-2 text-[11px] text-muted-foreground/70">Cor personalizada ativa — clique em Auto pra voltar ao padrão do tema.</p>
        )}
      </Section>

      {/* Gradiente */}
      <Section title="🌈 Gradiente de fundo">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-muted-foreground">Ativar gradiente</span>
          <Toggle checked={theme.gradientEnabled} onChange={(v) => apply({ gradientEnabled: v, ...(v ? { backgroundImage: null } : {}) })} />
        </div>
        {theme.gradientEnabled && (
          <div className="mt-1 flex flex-col gap-4">
            <Row label={`Ângulo — ${theme.gradientAngle}°`}>
              <input type="range" min={0} max={360} value={theme.gradientAngle}
                onChange={(e) => apply({ gradientAngle: Number(e.target.value) })}
                className="w-full accent-brand-a" />
            </Row>
            <div className="grid gap-4 sm:grid-cols-2">
              <ColorField label="Cor 1" value={theme.gradientColor1} onChange={(v) => apply({ gradientColor1: v, backgroundImage: null })} />
              <ColorField label="Cor 2" value={theme.gradientColor2} onChange={(v) => apply({ gradientColor2: v, backgroundImage: null })} />
            </div>
          </div>
        )}
      </Section>

      {/* Glass */}
      <Section title="💎 Efeito Glass">
        <Row label={`Desfoque — ${theme.glassBlur}px`}>
          <input type="range" min={0} max={40} value={theme.glassBlur}
            onChange={(e) => apply({ glassBlur: Number(e.target.value) })}
            className="w-full accent-brand-a" />
        </Row>
        <Row label={`Opacidade do vidro — ${theme.glassOpacity}%`}>
          <input type="range" min={0} max={50} value={theme.glassOpacity}
            onChange={(e) => apply({ glassOpacity: Number(e.target.value) })}
            className="w-full accent-brand-a" />
        </Row>
      </Section>

      {/* Imagem de fundo */}
      <Section title="🖼️ Imagem de Fundo">
        <div className="flex items-center gap-4">
          <div className="grid h-16 w-24 shrink-0 place-items-center overflow-hidden rounded-xl border border-white/10 bg-white/5">
            {theme.backgroundImage ? (
              <img src={theme.backgroundImage.replace(/\\/g, '/')} alt="Fundo" className="h-full w-full object-cover" />
            ) : (
              <ImageIcon size={18} className="text-muted-foreground" />
            )}
          </div>
          <div className="flex flex-1 flex-col gap-2">
            <p className="truncate text-xs text-muted-foreground" title={theme.backgroundImage || ''}>
              {theme.backgroundImage ? theme.backgroundImage.split(/[\\/]/).pop() : 'Nenhuma imagem — usando cor/gradiente'}
            </p>
            <div className="flex gap-2">
              <button onClick={pickBg} className="flex items-center gap-1.5 rounded-lg bg-white/[0.07] px-3 py-1.5 text-xs font-medium transition hover:bg-white/10">
                <FolderOpen size={13} /> Escolher do PC
              </button>
              {theme.backgroundImage && (
                <button onClick={() => apply({ backgroundImage: null })} className="flex items-center gap-1.5 rounded-lg bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-400 transition hover:bg-red-500/20">
                  <Trash2 size={13} /> Remover
                </button>
              )}
            </div>
          </div>
        </div>
      </Section>

      {/* Transparência */}
      <Section title="🔮 Transparência">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium">Fundo transparente</p>
            <p className="text-[11px] text-muted-foreground">Mostra a área de trabalho atrás do app</p>
          </div>
          <Toggle checked={theme.transparencyEnabled} onChange={(v) => apply({ transparencyEnabled: v })} />
        </div>
      </Section>

      {/* Ícone do app */}
      {iconData && (
        <Section title="✨ Logo e Ícone do app">
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            Troca a logo, o ícone da janela e o atalho da Área de Trabalho.
          </p>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
            {iconData.variants.map((v) => {
              const active = iconData.variantId === v.id
              return (
                <button
                  key={v.id}
                  onClick={async () => {
                    const r: any = await api.setAppIconVariant?.(v.id)
                    setIconData((d) => d ? { ...d, variantId: r?.variantId || v.id } : d)
                    setIconStatus(`Ícone alterado para ${v.name}`)
                    setTimeout(() => setIconStatus(''), 2500)
                  }}
                  className={`flex flex-col items-center gap-1 rounded-xl border p-2 transition ${active ? 'border-brand-a bg-brand-a/10' : 'border-white/10 hover:bg-white/5'}`}
                  title={v.name}
                >
                  <span className="h-8 w-8 rounded-lg" style={{ background: `linear-gradient(135deg, ${v.color}, ${v.glow})` }} />
                  <span className="w-full truncate text-center text-[9px] text-muted-foreground">{v.name}</span>
                </button>
              )
            })}
          </div>
          {iconStatus && <p className="flex items-center gap-1.5 text-xs text-emerald-400"><CheckCircle2 size={12} /> {iconStatus}</p>}
        </Section>
      )}
    </>
  )
}

// ── Downloads ────────────────────────────────────────────────────────────────
function DownloadsGroup() {
  const [prefs, setPrefs] = useState({ videoFormat: '720p', audioFormat: 'mp3' })
  const [dlPath, setDlPath] = useState('')
  const [ua, setUa] = useState('')
  const [advanced, setAdvanced] = useState({ speedLimit: '', proxyUrl: '', cookiesFromBrowser: '' })

  useEffect(() => {
    ;(async () => {
      try {
        const [p, path, uaV, adv] = await Promise.all([
          api.getDownloadPreferences?.(), api.getDownloadPath?.(),
          api.getCustomUserAgent?.(), api.getDownloadAdvanced?.(),
        ])
        if (p) setPrefs({ videoFormat: p.videoFormat || '720p', audioFormat: p.audioFormat || 'mp3' })
        if (path) setDlPath(path)
        if (uaV) setUa(uaV)
        if (adv) setAdvanced({ speedLimit: adv.speedLimit || '', proxyUrl: adv.proxyUrl || '', cookiesFromBrowser: adv.cookiesFromBrowser || '' })
      } catch {}
    })()
  }, [])

  const savePrefs = async (patch: Partial<typeof prefs>) => {
    const next = { ...prefs, ...patch }
    setPrefs(next)
    try { await api.saveDownloadPreferences?.(next) } catch {}
  }
  const saveAdv = async (patch: Partial<typeof advanced>) => {
    const next = { ...advanced, ...patch }
    setAdvanced(next)
    try { await api.saveDownloadAdvanced?.(next) } catch {}
  }

  return (
    <Section title="📥 Configurações de Download">
      <Row label="Pasta de Download">
        <div className="flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 font-mono text-xs text-muted-foreground" title={dlPath}>
            {dlPath || '—'}
          </span>
          <button
            onClick={async () => { try { const p = await api.setDownloadPath?.(); if (p) setDlPath(p) } catch {} }}
            className="shrink-0 rounded-lg bg-white/[0.07] px-3 py-2 text-xs font-medium transition hover:bg-white/10"
          >Alterar</button>
        </div>
      </Row>
      <div className="grid gap-4 sm:grid-cols-2">
        <Row label="Qualidade padrão de vídeo">
          <select className={selectCls} value={prefs.videoFormat} onChange={(e) => savePrefs({ videoFormat: e.target.value })}>
            <option value="2160p">MP4 4K (2160p)</option>
            <option value="1440p">MP4 1440p</option>
            <option value="1080p">MP4 1080p</option>
            <option value="720p">MP4 720p</option>
            <option value="480p">MP4 480p</option>
            <option value="360p">MP4 360p</option>
          </select>
        </Row>
        <Row label="Formato padrão de áudio">
          <select className={selectCls} value={prefs.audioFormat} onChange={(e) => savePrefs({ audioFormat: e.target.value })}>
            <option value="mp3">MP3</option>
            <option value="m4a">M4A</option>
            <option value="opus">Opus</option>
          </select>
        </Row>
      </div>
      <Row label="User-Agent personalizado" hint="Deixe vazio para o padrão (Chrome atual)">
        <input className={inputCls} value={ua} placeholder="Chrome 130 (padrão)"
          onChange={(e) => setUa(e.target.value)}
          onBlur={() => api.setCustomUserAgent?.(ua.trim()).catch(() => {})}
        />
      </Row>
      <div className="grid gap-4 sm:grid-cols-3">
        <Row label="Limite de velocidade">
          <select className={selectCls} value={advanced.speedLimit} onChange={(e) => saveAdv({ speedLimit: e.target.value })}>
            <option value="">Sem limite</option>
            <option value="500K">500 KB/s</option>
            <option value="1M">1 MB/s</option>
            <option value="2M">2 MB/s</option>
            <option value="5M">5 MB/s</option>
            <option value="10M">10 MB/s</option>
          </select>
        </Row>
        <Row label="Cookies do navegador">
          <select className={selectCls} value={advanced.cookiesFromBrowser} onChange={(e) => saveAdv({ cookiesFromBrowser: e.target.value })}>
            <option value="">Não usar</option>
            <option value="chrome">Chrome</option>
            <option value="edge">Edge</option>
            <option value="firefox">Firefox</option>
            <option value="brave">Brave</option>
            <option value="opera">Opera</option>
          </select>
        </Row>
        <Row label="Proxy (opcional)">
          <input className={inputCls} value={advanced.proxyUrl} placeholder="http://127.0.0.1:8080"
            onChange={(e) => setAdvanced((a) => ({ ...a, proxyUrl: e.target.value }))}
            onBlur={() => api.saveDownloadAdvanced?.(advanced).catch(() => {})} />
        </Row>
      </div>
    </Section>
  )
}

// ── Conta ────────────────────────────────────────────────────────────────────
function AccountGroup({ onNavigate }: { onNavigate: (t: string) => void }) {
  const [google, setGoogle] = useState<{ loggedIn?: boolean } | null>(null)
  const [ytAnon, setYtAnon] = useState(false)
  const [sponsorblock, setSponsorblock] = useState(true)
  const [adblock, setAdblock] = useState(false)
  const [discord, setDiscord] = useState({ enabled: false, clientId: '' })

  const refreshGoogle = useCallback(async () => {
    try { setGoogle(await api.getGoogleAccountStatus?.()) } catch { setGoogle(null) }
  }, [])

  useEffect(() => {
    refreshGoogle()
    ;(async () => {
      try {
        const [anon, sb, adb, dc] = await Promise.all([
          api.getYoutubeAnonymous?.(), api.getSponsorblock?.(),
          api.getAdblockStatus?.(), api.getDiscordSettings?.(),
        ])
        if (anon !== undefined) setYtAnon(Boolean(anon))
        if (sb !== undefined) setSponsorblock(Boolean(sb))
        if (adb) setAdblock(Boolean(adb.enabled))
        if (dc) setDiscord({ enabled: Boolean(dc.enabled), clientId: dc.clientId || '' })
      } catch {}
    })()
  }, [refreshGoogle])

  const toggle = async (setter: (v: boolean) => void, v: boolean, fn: () => Promise<any>, msg?: string) => {
    setter(v)
    try { await fn() } catch {}
    if (msg) setTimeout(() => alert(msg), 100)
  }

  return (
    <>
      <Section title="👤 Conta Google">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-muted-foreground">Status</p>
            <p className={`text-sm font-semibold ${google?.loggedIn ? 'text-emerald-400' : 'text-muted-foreground'}`}>
              {google === null ? 'Verificando...' : google.loggedIn ? '● Conectado' : '○ Não conectado'}
            </p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => {
                onNavigate('home')
                window.dispatchEvent(new CustomEvent('td-navigate-url', {
                  detail: 'https://accounts.google.com/ServiceLogin?continue=' + encodeURIComponent('https://www.youtube.com'),
                }))
                setTimeout(refreshGoogle, 15000)
              }}
              className="flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-brand-a to-brand-b px-3.5 py-2 text-xs font-semibold text-white transition hover:opacity-90"
            ><LogIn size={13} /> Entrar com Google</button>
            <button
              onClick={async () => { await api.googleLogout?.().catch(() => {}); refreshGoogle() }}
              className="flex items-center gap-1.5 rounded-lg bg-white/[0.07] px-3.5 py-2 text-xs font-medium transition hover:bg-white/10"
            ><LogOut size={13} /> Sair</button>
          </div>
        </div>
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          Um único login vale para YouTube, YouTube Music e Google Web.
        </p>
      </Section>

      <Section title="🕶️ YouTube anônimo">
        <div className="flex items-center justify-between gap-4">
          <p className="text-xs leading-relaxed text-muted-foreground">
            Navega sem login — limpa cookies do YouTube a cada abertura, evitando o aviso "confirme que você não é um bot".
          </p>
          <Toggle checked={ytAnon} onChange={(v) => toggle(setYtAnon, v, () => api.setYoutubeAnonymous?.(v), 'Reinicie o app para aplicar o modo anônimo.')} />
        </div>
      </Section>

      <Section title="⏭️ SponsorBlock">
        <div className="flex items-center justify-between gap-4">
          <p className="text-xs leading-relaxed text-muted-foreground">
            Pula patrocínios, auto-promoção, intros e outros trechos marcados pela comunidade ao assistir no player.
          </p>
          <Toggle checked={sponsorblock} onChange={(v) => toggle(setSponsorblock, v, () => api.setSponsorblock?.(v))} />
        </div>
      </Section>

      <Section title="🛡️ Bloqueador de anúncios">
        <div className="flex items-center justify-between gap-4">
          <p className="text-xs leading-relaxed text-muted-foreground">
            Remove banners, pop-ups e trackers de todos os sites. No YouTube bloqueia a maioria dos anúncios display.
          </p>
          <Toggle checked={adblock} onChange={(v) => toggle(setAdblock, v, () => api.setAdblock?.(v))} />
        </div>
      </Section>

      <Section title="💬 Discord Rich Presence">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-muted-foreground">Mostrar atividade no Discord</span>
          <Toggle checked={discord.enabled} onChange={(v) => {
            const next = { ...discord, enabled: v }
            setDiscord(next)
            api.saveDiscordSettings?.(next).catch(() => {})
          }} />
        </div>
        <Row label="Client ID do aplicativo" hint="discord.com/developers → New Application → Application ID">
          <input className={inputCls} value={discord.clientId} placeholder="Crie em discord.com/developers"
            onChange={(e) => setDiscord((d) => ({ ...d, clientId: e.target.value }))}
            onBlur={() => api.saveDiscordSettings?.(discord).catch(() => {})} />
        </Row>
      </Section>
    </>
  )
}

// ── Diagnóstico ──────────────────────────────────────────────────────────────
function DiagnosticsGroup() {
  const [version, setVersion] = useState('')
  const [update, setUpdate] = useState<any>(null)
  const [tools, setTools] = useState<{ ytdlp?: any; ffmpeg?: any } | null>(null)
  const [toolPaths, setToolPaths] = useState({ ffmpeg: '', ytdlp: '' })
  const [logs, setLogs] = useState<any[]>([])
  const [showLogs, setShowLogs] = useState(false)
  const [busy, setBusy] = useState('')

  const checkTools = useCallback(async () => {
    setBusy('tools')
    try {
      const [t, fp, yp] = await Promise.all([
        api.checkDownloadTools?.(), api.getFfmpegPath?.(), api.getYtDlpPath?.(),
      ])
      setTools(t)
      setToolPaths({ ffmpeg: fp || '', ytdlp: yp || '' })
    } catch (e: any) {
      setTools({ ytdlp: { installed: false, error: e?.message }, ffmpeg: { installed: false } })
    } finally { setBusy('') }
  }, [])

  useEffect(() => {
    ;(async () => {
      try {
        const [v, u, l] = await Promise.all([
          api.getAppVersion?.(), api.getAppUpdateStatus?.(), api.getRecentLogs?.(),
        ])
        setVersion(v || '')
        setUpdate(u)
        setLogs(l || [])
      } catch {}
      checkTools()
    })()
    api.on?.('app-update-status', setUpdate)
  }, [checkTools])

  const checkUpdate = async () => {
    setBusy('update')
    setUpdate({ status: 'checking', message: 'Verificando atualizações...' })
    try { setUpdate(await api.checkAppUpdate?.()) } catch (e: any) {
      setUpdate({ status: 'error', message: 'Não foi possível verificar.', error: e?.message })
    } finally { setBusy('') }
  }

  const updateYtdlp = async () => {
    setBusy('ytdlp')
    try {
      const r: any = await api.updateYtDlp?.()
      if (!r?.installed) throw new Error(r?.error || 'yt-dlp não encontrado')
      await checkTools()
    } catch (e: any) {
      alert(`Falha ao atualizar yt-dlp: ${e?.message}`)
    } finally { setBusy('') }
  }

  const toolStatus = (t: any, path: string) =>
    t?.installed
      ? `Instalado — ${t.version || '?'}${t.outdated ? ` ⚠ desatualizado (latest ${t.latest})` : ''}${path.includes('resources') ? ' (embutido)' : ''}`
      : `Não encontrado${t?.error ? ` — ${t.error}` : ''}`

  return (
    <Section title="🛠️ Diagnóstico e atualizações">
      {/* App */}
      <div className="flex items-center justify-between gap-3 rounded-xl bg-white/[0.04] p-3.5">
        <div className="min-w-0">
          <p className="text-sm font-semibold">TurboDown {version && <span className="text-muted-foreground">v{version}</span>}</p>
          <p className="truncate text-xs text-muted-foreground" title={update?.error || ''}>
            {update?.message || update?.status || 'Verificando versão...'}
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <button onClick={checkUpdate} disabled={busy === 'update'}
            className="flex items-center gap-1.5 rounded-lg bg-white/[0.07] px-3 py-1.5 text-xs font-medium transition hover:bg-white/10 disabled:opacity-50">
            <RefreshCw size={12} className={busy === 'update' ? 'animate-spin' : ''} /> Verificar
          </button>
          {update?.status === 'downloaded' && (
            <button onClick={() => api.installAppUpdate?.().catch((e: any) => alert(e?.message))}
              className="rounded-lg bg-gradient-to-r from-brand-a to-brand-b px-3 py-1.5 text-xs font-semibold text-white">
              Reiniciar e instalar
            </button>
          )}
        </div>
      </div>

      {/* yt-dlp */}
      <div className="flex items-center justify-between gap-3 rounded-xl bg-white/[0.04] p-3.5">
        <div className="min-w-0">
          <p className="text-sm font-semibold">yt-dlp</p>
          <p className="truncate text-xs text-muted-foreground">
            {tools ? toolStatus(tools.ytdlp, toolPaths.ytdlp) : 'Verificando...'}
          </p>
        </div>
        <button onClick={updateYtdlp} disabled={busy === 'ytdlp' || toolPaths.ytdlp.includes('resources')}
          title={toolPaths.ytdlp.includes('resources') ? 'Embutido no instalador — atualize o app' : ''}
          className="shrink-0 rounded-lg bg-white/[0.07] px-3 py-1.5 text-xs font-medium transition hover:bg-white/10 disabled:opacity-50">
          {busy === 'ytdlp' ? 'Atualizando...' : 'Atualizar'}
        </button>
      </div>

      {/* FFmpeg */}
      <div className="flex items-center justify-between gap-3 rounded-xl bg-white/[0.04] p-3.5">
        <div className="min-w-0">
          <p className="text-sm font-semibold">FFmpeg</p>
          <p className="truncate text-xs text-muted-foreground">
            {tools ? toolStatus(tools.ffmpeg, toolPaths.ffmpeg) : 'Verificando...'}
          </p>
        </div>
        <button onClick={checkTools} className="shrink-0 rounded-lg bg-white/[0.07] px-3 py-1.5 text-xs font-medium transition hover:bg-white/10">
          Verificar
        </button>
      </div>

      {/* Logs */}
      <div className="flex items-center justify-between gap-3 rounded-xl bg-white/[0.04] p-3.5">
        <div>
          <p className="text-sm font-semibold">Logs de download</p>
          <p className="text-xs text-muted-foreground">Diagnóstico do yt-dlp</p>
        </div>
        <button onClick={() => api.openLogsFolder?.().catch((e: any) => alert(e?.message))}
          className="flex shrink-0 items-center gap-1.5 rounded-lg bg-white/[0.07] px-3 py-1.5 text-xs font-medium transition hover:bg-white/10">
          <FolderOpen size={12} /> Abrir pasta
        </button>
      </div>

      {logs.length > 0 && (
        <div>
          <button onClick={() => setShowLogs(!showLogs)} className="flex items-center gap-1.5 text-xs text-muted-foreground transition hover:text-foreground">
            {showLogs ? <ChevronUp size={13} /> : <ChevronDown size={13} />} Logs recentes ({logs.length})
          </button>
          {showLogs && (
            <div className="mt-2 flex max-h-56 flex-col gap-1.5 overflow-y-auto">
              {logs.map((l, i) => (
                <details key={i} className="rounded-xl bg-white/[0.04] px-3 py-2">
                  <summary className="cursor-pointer text-xs font-medium">{l.name} <span className="text-muted-foreground">({l.date})</span></summary>
                  <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap text-[10px] text-muted-foreground">{l.preview}</pre>
                </details>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Export / Import */}
      <div className="flex gap-2 border-t border-white/[0.06] pt-4">
        <button onClick={() => api.exportSettings?.().catch(() => {})}
          className="flex items-center gap-1.5 rounded-lg bg-white/[0.07] px-3.5 py-2 text-xs font-medium transition hover:bg-white/10">
          <Upload size={13} /> Exportar config
        </button>
        <button onClick={async () => {
          try { const r = await api.importSettings?.(); if (r === false) return } catch {}
          window.location.reload()
        }}
          className="flex items-center gap-1.5 rounded-lg bg-white/[0.07] px-3.5 py-2 text-xs font-medium transition hover:bg-white/10">
          <Download size={13} /> Importar config
        </button>
      </div>
      <p className="text-[11px] leading-relaxed text-muted-foreground">
        O TurboDown verifica atualizações ao iniciar. Para receber novas versões, elas precisam ser publicadas no GitHub.
      </p>
    </Section>
  )
}

// ── Interface (variantes React + volta pra UI clássica) ──────────────────────
function InterfaceGroup() {
  const current = getInterfaceId()
  return (
    <Section title="🧪 Interface">
      <p className="text-xs font-medium text-muted-foreground">Versão React</p>
      <div className="flex items-center gap-3">
        <select
          value={current}
          onChange={(e) => {
            if (e.target.value !== current && confirm('Trocar de interface? O app vai reiniciar.')) {
              setInterfaceId(e.target.value)
            }
          }}
          className="min-w-0 flex-1 cursor-pointer rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2.5 text-sm font-medium text-foreground outline-none transition hover:bg-white/[0.09] focus:border-brand-a/60"
        >
          {INTERFACES.map((i) => (
            <option key={i.id} value={i.id} className="bg-[#1a1a2e] text-foreground">
              {i.label}
            </option>
          ))}
        </select>
      </div>
      <p className="-mt-1 text-[11px] text-muted-foreground/70">
        {getInterface(current).description}
      </p>

      {/* Lista de todas as interfaces em construção */}
      <div className="mt-2 flex flex-col gap-2">
        {INTERFACES.map((i) => {
          const isCurrent = i.id === current
          return (
            <div
              key={i.id}
              className={`flex items-center gap-3 rounded-xl border p-3 transition ${
                isCurrent
                  ? 'border-brand-a/50 bg-brand-a/10'
                  : 'border-white/[0.07] bg-white/[0.03]'
              }`}
            >
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 text-sm font-semibold">
                  {i.label}
                  {isCurrent && (
                    <span className="rounded-md bg-brand-a/20 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-brand-a">
                      Ativa
                    </span>
                  )}
                </p>
                <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{i.description}</p>
              </div>
              {!isCurrent && (
                <button
                  onClick={() => {
                    if (confirm(`Trocar para "${i.label}"? O app vai reiniciar.`)) {
                      setInterfaceId(i.id)
                    }
                  }}
                  className="shrink-0 rounded-lg bg-white/[0.07] px-3 py-1.5 text-xs font-semibold transition hover:bg-brand-a/20 hover:text-brand-a"
                >
                  Usar
                </button>
              )}
            </div>
          )
        })}
      </div>

      <div className="mt-3 border-t border-white/[0.07] pt-4">
        <p className="text-xs leading-relaxed text-muted-foreground">
          A <strong>interface clássica</strong> continua disponível com todos os recursos —
          temas, nuvem e configurações são compartilhados entre as duas.
        </p>
        <button
          onClick={() => {
            if (confirm('Voltar para a interface clássica? O app vai reiniciar.')) {
              api.setUiMode?.('legacy')
            }
          }}
          className="mt-3 flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-white/[0.06] text-sm font-semibold transition hover:bg-white/10"
        >
          ← Voltar para a interface clássica
        </button>
        <p className="mt-2 text-[11px] text-muted-foreground/70">
          Dica: na interface clássica, em Configurações → Interface, você pode voltar pra cá quando quiser.
        </p>
      </div>
    </Section>
  )
}

// ── Settings (raiz) ──────────────────────────────────────────────────────────
export function Settings({ onNavigate }: { onNavigate: (t: string) => void }) {
  const [group, setGroup] = useState<GroupId>('aparencia')
  const { theme, apply } = useTheme()
  const [savedFlash, setSavedFlash] = useState(false)

  // Autosave flash: apply() já persiste; mostramos feedback visual rápido
  const applyAndFlash = useCallback(async (t: Partial<Theme>) => {
    await apply(t)
    setSavedFlash(true)
    setTimeout(() => setSavedFlash(false), 1200)
  }, [apply])

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Configurações</h1>
        {savedFlash && (
          <span className="flex items-center gap-1.5 rounded-lg bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-400">
            <CheckCircle2 size={13} /> Salvo
          </span>
        )}
      </div>

      {/* Seletor de grupo */}
      <div className="glass flex gap-1 rounded-2xl p-1.5">
        {GROUPS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setGroup(id)}
            className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
              group === id ? 'bg-gradient-to-r from-brand-a to-brand-b text-white shadow' : 'text-muted-foreground hover:bg-white/5 hover:text-foreground'
            }`}
          >
            <Icon size={15} /> {label}
          </button>
        ))}
      </div>

      {group === 'aparencia' && <AppearanceGroup theme={theme} apply={applyAndFlash} />}
      {group === 'downloads' && <DownloadsGroup />}
      {group === 'conta' && <AccountGroup onNavigate={onNavigate} />}
      {group === 'diagnostico' && <DiagnosticsGroup />}
      {group === 'interface' && <InterfaceGroup />}
    </div>
  )
}
