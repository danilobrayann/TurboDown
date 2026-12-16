import { useCallback, useEffect, useState } from 'react'
import {
  Box, Button, Chip, Divider, FormControl,
  InputLabel, MenuItem, Select, Slider, Switch,
  TextField, Typography,
} from '@mui/material'
import {
  Palette, Download, AccountCircle, Build, Style, FolderOpen, Refresh,
  Upload, Image as ImageIcon, Delete, CheckCircle, Login, Logout, UnfoldMore,
} from '@mui/icons-material'
import { api } from '@/lib/api'
import { useTheme } from '@/hooks/useTheme'
import { PRESETS } from '@/lib/theme'
import { INTERFACES, getInterfaceId, setInterfaceId } from '@/lib/interfaces'
import { Section, Field } from './primitives'

const inputSx = {
  '& .MuiOutlinedInput-root': {
    borderRadius: '12px', fontSize: 13, bgcolor: 'rgba(255,255,255,.04)',
    '& fieldset': { borderColor: 'rgba(255,255,255,.1)' },
    '&:hover fieldset': { borderColor: 'rgba(139,92,246,.4)' },
    '&.Mui-focused fieldset': { borderColor: 'var(--td-accent,#8b5cf6)' },
  },
} as const

const sliderSx = { color: 'primary.main', '& .MuiSlider-thumb': { width: 14, height: 14 } } as const

function ColorPick({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
      <input
        type="color" value={value} onChange={(e) => onChange(e.target.value)}
        style={{ width: 46, height: 38, borderRadius: 10, border: '1px solid rgba(255,255,255,.15)', background: 'transparent', cursor: 'pointer', padding: 2 }}
      />
      <Box sx={{ minWidth: 0, flex: 1 }}>
        <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 700, display: 'block' }}>{label}</Typography>
        <Typography variant="caption" sx={{ fontFamily: 'monospace' }}>{value}</Typography>
      </Box>
    </Box>
  )
}

// ═══ Aparência ═══
function Appearance() {
  const { theme, apply } = useTheme()
  const [iconData, setIconData] = useState<{ variantId: string; variants: { id: string; name: string; color: string; glow: string }[] } | null>(null)
  const [iconStatus, setIconStatus] = useState('')

  useEffect(() => { api.getAppIconVariant?.().then(setIconData).catch(() => {}) }, [])
  const pickBg = async () => {
    const p = await api.selectBackgroundImage?.()
    if (p) apply({ backgroundImage: p })
  }

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, maxWidth: 860, mx: 'auto', width: '100%' }}>
      <Section title="Tema">
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <Box sx={{
            width: 64, height: 44, borderRadius: '10px', border: '1px solid rgba(255,255,255,.15)', flexShrink: 0,
            background: PRESETS[theme.preset]?.gradientEnabled
              ? `linear-gradient(${PRESETS[theme.preset].gradientAngle}deg, ${PRESETS[theme.preset].gradientColor1}, ${PRESETS[theme.preset].gradientColor2})`
              : PRESETS[theme.preset]?.bgColor || theme.bgColor,
          }} />
          <FormControl size="small" fullWidth>
            <InputLabel>Tema</InputLabel>
            <Select
              value={PRESETS[theme.preset] ? theme.preset : ''}
              label="Tema"
              onChange={(e) => {
                const p = PRESETS[e.target.value]
                if (p) apply({ ...p, backgroundImage: null })
              }}
            >
              {!PRESETS[theme.preset] && <MenuItem value="" disabled>Personalizado</MenuItem>}
              {Object.entries(PRESETS).map(([id, p]) => (
                <MenuItem key={id} value={id}>{p.name || id}</MenuItem>
              ))}
            </Select>
          </FormControl>
        </Box>
      </Section>

      <Section title="Cores">
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
          <ColorPick label="Cor de Destaque" value={theme.accentColor} onChange={(v) => apply({ accentColor: v })} />
          <ColorPick label="Cor de Fundo" value={theme.bgColor} onChange={(v) => apply({ bgColor: v, backgroundImage: null })} />
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <Box sx={{ flex: 1 }}>
            <ColorPick label="Cor do Texto" value={theme.textColor || '#ffffff'} onChange={(v) => apply({ textColor: v })} />
          </Box>
          {theme.textColor && (
            <Button size="small" variant="outlined" onClick={() => apply({ textColor: '' })} sx={{ borderRadius: '10px', textTransform: 'none', whiteSpace: 'nowrap' }}>Auto</Button>
          )}
        </Box>
        {theme.textColor && (
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>Cor personalizada ativa — Auto volta ao padrão do tema.</Typography>
        )}
      </Section>

      <Section title="Gradiente de fundo">
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>Ativar gradiente</Typography>
          <Switch checked={theme.gradientEnabled} onChange={(e) => apply({ gradientEnabled: e.target.checked, ...(e.target.checked ? { backgroundImage: null } : {}) })} sx={{ '& .MuiSwitch-switchBase.Mui-checked': { color: 'primary.main' }, '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': { bgcolor: 'primary.main' } }} />
        </Box>
        {theme.gradientEnabled && (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 1 }}>
            <Field label={`Ângulo — ${theme.gradientAngle}°`}>
              <Slider min={0} max={360} value={theme.gradientAngle} onChange={(_, v) => apply({ gradientAngle: v as number })} sx={sliderSx} />
            </Field>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
              <ColorPick label="Cor 1" value={theme.gradientColor1} onChange={(v) => apply({ gradientColor1: v, backgroundImage: null })} />
              <ColorPick label="Cor 2" value={theme.gradientColor2} onChange={(v) => apply({ gradientColor2: v, backgroundImage: null })} />
            </Box>
          </Box>
        )}
      </Section>

      <Section title="Vidro (glass)">
        <Field label={`Desfoque — ${theme.glassBlur}px`}>
          <Slider min={0} max={40} value={theme.glassBlur} onChange={(_, v) => apply({ glassBlur: v as number })} sx={sliderSx} />
        </Field>
        <Field label={`Opacidade — ${theme.glassOpacity}%`}>
          <Slider min={0} max={50} value={theme.glassOpacity} onChange={(_, v) => apply({ glassOpacity: v as number })} sx={sliderSx} />
        </Field>
      </Section>

      <Section title="Imagem de fundo">
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          <Box sx={{ width: 88, height: 56, borderRadius: '10px', overflow: 'hidden', border: '1px solid rgba(255,255,255,.12)', bgcolor: 'rgba(255,255,255,.04)', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
            {theme.backgroundImage ? (
              <img src={theme.backgroundImage.replace(/\\/g, '/')} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            ) : <ImageIcon sx={{ fontSize: 18, color: 'text.secondary' }} />}
          </Box>
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={theme.backgroundImage || ''}>
              {theme.backgroundImage ? theme.backgroundImage.split(/[\\/]/).pop() : 'Nenhuma imagem — usando cor/gradiente'}
            </Typography>
            <Box sx={{ display: 'flex', gap: 1, mt: 1 }}>
              <Button size="small" variant="outlined" startIcon={<FolderOpen />} onClick={pickBg} sx={{ borderRadius: '9px', textTransform: 'none', fontSize: 12 }}>Escolher do PC</Button>
              {theme.backgroundImage && (
                <Button size="small" variant="outlined" color="error" startIcon={<Delete />} onClick={() => apply({ backgroundImage: null })} sx={{ borderRadius: '9px', textTransform: 'none', fontSize: 12 }}>Remover</Button>
              )}
            </Box>
          </Box>
        </Box>
      </Section>

      <Section title="Transparência">
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2 }}>
          <Box>
            <Typography variant="body2" sx={{ fontWeight: 600 }}>Fundo transparente</Typography>
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>Mostra a área de trabalho atrás do app</Typography>
          </Box>
          <Switch checked={theme.transparencyEnabled} onChange={(e) => apply({ transparencyEnabled: e.target.checked })} sx={{ '& .MuiSwitch-switchBase.Mui-checked': { color: 'primary.main' }, '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': { bgcolor: 'primary.main' } }} />
        </Box>
      </Section>

      {iconData && (
        <Section title="Logo e ícone do app">
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>Troca a logo, o ícone da janela e o atalho da Área de Trabalho.</Typography>
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(64px, 1fr))', gap: 1 }}>
            {iconData.variants.map((v) => {
              const active = iconData.variantId === v.id
              return (
                <Button
                  key={v.id}
                  onClick={async () => {
                    const r: any = await api.setAppIconVariant?.(v.id)
                    setIconData((d) => d ? { ...d, variantId: r?.variantId || v.id } : d)
                    setIconStatus(`Ícone alterado para ${v.name}`)
                    setTimeout(() => setIconStatus(''), 2500)
                  }}
                  sx={{
                    flexDirection: 'column', gap: 0.75, p: 1, borderRadius: '12px', textTransform: 'none',
                    border: `1px solid ${active ? 'var(--td-accent,#8b5cf6)' : 'rgba(255,255,255,.1)'}`,
                    bgcolor: active ? 'rgba(139,92,246,.12)' : 'rgba(255,255,255,.03)',
                    '&:hover': { bgcolor: 'rgba(255,255,255,.07)' },
                  }}
                >
                  <Box sx={{ width: 30, height: 30, borderRadius: '8px', background: `linear-gradient(135deg, ${v.color}, ${v.glow})` }} />
                  <Typography variant="caption" sx={{ fontSize: 9, color: 'text.secondary', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '100%' }}>{v.name}</Typography>
                </Button>
              )
            })}
          </Box>
          {iconStatus && <Typography variant="caption" sx={{ color: '#34d399', display: 'flex', alignItems: 'center', gap: 0.5 }}><CheckCircle sx={{ fontSize: 13 }} /> {iconStatus}</Typography>}
        </Section>
      )}
    </Box>
  )
}

// ═══ Downloads prefs ═══
function DownloadPrefs() {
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
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, maxWidth: 860, mx: 'auto', width: '100%' }}>
      <Section title="Pasta e formatos">
        <Field label="Pasta de download">
          <Box sx={{ display: 'flex', gap: 1 }}>
            <TextField value={dlPath} size="small" fullWidth disabled sx={{ ...inputSx, '& .MuiInputBase-input': { fontFamily: 'monospace', fontSize: 11 } }} />
            <Button size="small" variant="outlined" onClick={async () => { try { const p = await api.setDownloadPath?.(); if (p) setDlPath(p) } catch {} }} sx={{ borderRadius: '10px', textTransform: 'none', whiteSpace: 'nowrap' }}>Alterar</Button>
          </Box>
        </Field>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
          <Field label="Qualidade padrão de vídeo">
            <FormControl size="small" fullWidth><Select value={prefs.videoFormat} onChange={(e) => savePrefs({ videoFormat: e.target.value })} sx={inputSx}>
              <MenuItem value="2160p">MP4 4K (2160p)</MenuItem><MenuItem value="1440p">MP4 1440p</MenuItem><MenuItem value="1080p">MP4 1080p</MenuItem><MenuItem value="720p">MP4 720p</MenuItem><MenuItem value="480p">MP4 480p</MenuItem><MenuItem value="360p">MP4 360p</MenuItem>
            </Select></FormControl>
          </Field>
          <Field label="Formato padrão de áudio">
            <FormControl size="small" fullWidth><Select value={prefs.audioFormat} onChange={(e) => savePrefs({ audioFormat: e.target.value })} sx={inputSx}>
              <MenuItem value="mp3">MP3</MenuItem><MenuItem value="m4a">M4A</MenuItem><MenuItem value="opus">Opus</MenuItem>
            </Select></FormControl>
          </Field>
        </Box>
      </Section>

      <Section title="Avançado">
        <Field label="User-Agent personalizado" hint="Deixe vazio para o padrão (Chrome atual)">
          <TextField value={ua} size="small" fullWidth placeholder="Chrome 130 (padrão)" sx={inputSx}
            onChange={(e) => setUa(e.target.value)}
            onBlur={() => api.setCustomUserAgent?.(ua.trim()).catch(() => {})} />
        </Field>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr 1fr' }, gap: 2 }}>
          <Field label="Limite de velocidade">
            <FormControl size="small" fullWidth><Select value={advanced.speedLimit} onChange={(e) => saveAdv({ speedLimit: e.target.value })} sx={inputSx}>
              <MenuItem value="">Sem limite</MenuItem><MenuItem value="500K">500 KB/s</MenuItem><MenuItem value="1M">1 MB/s</MenuItem><MenuItem value="2M">2 MB/s</MenuItem><MenuItem value="5M">5 MB/s</MenuItem><MenuItem value="10M">10 MB/s</MenuItem>
            </Select></FormControl>
          </Field>
          <Field label="Cookies do navegador">
            <FormControl size="small" fullWidth><Select value={advanced.cookiesFromBrowser} onChange={(e) => saveAdv({ cookiesFromBrowser: e.target.value })} sx={inputSx}>
              <MenuItem value="">Não usar</MenuItem><MenuItem value="chrome">Chrome</MenuItem><MenuItem value="edge">Edge</MenuItem><MenuItem value="firefox">Firefox</MenuItem><MenuItem value="brave">Brave</MenuItem><MenuItem value="opera">Opera</MenuItem>
            </Select></FormControl>
          </Field>
          <Field label="Proxy">
            <TextField value={advanced.proxyUrl} size="small" fullWidth placeholder="http://127.0.0.1:8080" sx={inputSx}
              onChange={(e) => setAdvanced((a) => ({ ...a, proxyUrl: e.target.value }))}
              onBlur={() => api.saveDownloadAdvanced?.(advanced).catch(() => {})} />
          </Field>
        </Box>
      </Section>
    </Box>
  )
}

// ═══ Conta ═══
function Account() {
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

  const toggle = async (setter: (v: boolean) => void, v: boolean, fn: () => Promise<any>) => {
    setter(v)
    try { await fn() } catch {}
  }
  const swSx = { '& .MuiSwitch-switchBase.Mui-checked': { color: 'primary.main' }, '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': { bgcolor: 'primary.main' } } as const

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, maxWidth: 860, mx: 'auto', width: '100%' }}>
      <Section title="Conta Google">
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2, flexWrap: 'wrap' }}>
          <Box>
            <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.06em', fontSize: 10.5, display: 'block' }}>Status</Typography>
            <Typography variant="body1" sx={{ fontWeight: 800, color: google?.loggedIn ? '#34d399' : 'text.secondary' }}>
              {google === null ? 'Verificando...' : google.loggedIn ? '● Conectado' : '○ Não conectado'}
            </Typography>
          </Box>
          <Box sx={{ display: 'flex', gap: 1 }}>
            <Button size="small" variant="contained" startIcon={<Login />} onClick={() => {
              window.dispatchEvent(new CustomEvent('td-navigate-url', {
                detail: 'https://accounts.google.com/ServiceLogin?continue=' + encodeURIComponent('https://www.youtube.com'),
              }))
              setTimeout(refreshGoogle, 15000)
            }} sx={{ borderRadius: '10px', textTransform: 'none', fontWeight: 700 }}>Entrar com Google</Button>
            <Button size="small" variant="outlined" startIcon={<Logout />} onClick={async () => { await api.googleLogout?.().catch(() => {}); refreshGoogle() }} sx={{ borderRadius: '10px', textTransform: 'none' }}>Sair</Button>
          </Box>
        </Box>
        <Typography variant="caption" sx={{ color: 'text.secondary' }}>Um único login vale para YouTube, YouTube Music e Google Web.</Typography>
      </Section>

      <Section title="YouTube anônimo">
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2 }}>
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>Navega sem login — limpa cookies do YouTube a cada abertura, evitando o aviso "confirme que você não é um bot".</Typography>
          <Switch checked={ytAnon} onChange={(e) => toggle(setYtAnon, e.target.checked, () => api.setYoutubeAnonymous?.(e.target.checked))} sx={swSx} />
        </Box>
      </Section>

      <Section title="SponsorBlock">
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2 }}>
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>Pula patrocínios, auto-promoção, intros e outros trechos marcados pela comunidade.</Typography>
          <Switch checked={sponsorblock} onChange={(e) => toggle(setSponsorblock, e.target.checked, () => api.setSponsorblock?.(e.target.checked))} sx={swSx} />
        </Box>
      </Section>

      <Section title="Bloqueador de anúncios">
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2 }}>
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>Remove banners, pop-ups e trackers de todos os sites. No YouTube bloqueia a maioria dos anúncios display.</Typography>
          <Switch checked={adblock} onChange={(e) => toggle(setAdblock, e.target.checked, () => api.setAdblock?.(e.target.checked))} sx={swSx} />
        </Box>
      </Section>

      <Section title="Discord Rich Presence">
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>Mostrar atividade no Discord</Typography>
          <Switch checked={discord.enabled} onChange={(e) => {
            const next = { ...discord, enabled: e.target.checked }
            setDiscord(next)
            api.saveDiscordSettings?.(next).catch(() => {})
          }} sx={swSx} />
        </Box>
        <Field label="Client ID do aplicativo" hint="discord.com/developers → New Application → Application ID">
          <TextField value={discord.clientId} size="small" fullWidth placeholder="Crie em discord.com/developers" sx={inputSx}
            onChange={(e) => setDiscord((d) => ({ ...d, clientId: e.target.value }))}
            onBlur={() => api.saveDiscordSettings?.(discord).catch(() => {})} />
        </Field>
      </Section>
    </Box>
  )
}

// ═══ Diagnóstico ═══
function Diagnostics() {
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
        const [v, u, l] = await Promise.all([api.getAppVersion?.(), api.getAppUpdateStatus?.(), api.getRecentLogs?.()])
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
    } catch (e: any) { alert(`Falha ao atualizar yt-dlp: ${e?.message}`) } finally { setBusy('') }
  }
  const toolStatus = (t: any, path: string) =>
    t?.installed ? `Instalado — ${t.version || '?'}${t.outdated ? ` ⚠ desatualizado (latest ${t.latest})` : ''}${path.includes('resources') ? ' (embutido)' : ''}` : `Não encontrado${t?.error ? ` — ${t.error}` : ''}`

  const row = (title: string, sub: string, right: React.ReactNode) => (
    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2, borderRadius: '12px', bgcolor: 'rgba(255,255,255,.04)', p: 2 }}>
      <Box sx={{ minWidth: 0 }}>
        <Typography variant="body2" sx={{ fontWeight: 700 }}>{title}</Typography>
        <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{sub}</Typography>
      </Box>
      {right}
    </Box>
  )

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, maxWidth: 860, mx: 'auto', width: '100%' }}>
      <Section title="Diagnóstico e atualizações">
        {row(
          `TurboDown${version ? ` v${version}` : ''}`,
          update?.message || update?.status || 'Verificando versão...',
          <Box sx={{ display: 'flex', gap: 1, flexShrink: 0 }}>
            <Button size="small" variant="outlined" startIcon={<Refresh />} onClick={checkUpdate} disabled={busy === 'update'} sx={{ borderRadius: '9px', textTransform: 'none', fontSize: 12 }}>Verificar</Button>
            {update?.status === 'downloaded' && (
              <Button size="small" variant="contained" onClick={() => api.installAppUpdate?.().catch((e: any) => alert(e?.message))} sx={{ borderRadius: '9px', textTransform: 'none', fontSize: 12 }}>Reiniciar e instalar</Button>
            )}
          </Box>,
        )}
        {row(
          'yt-dlp',
          tools ? toolStatus(tools.ytdlp, toolPaths.ytdlp) : 'Verificando...',
          <Button size="small" variant="outlined" onClick={updateYtdlp} disabled={busy === 'ytdlp' || toolPaths.ytdlp.includes('resources')} sx={{ borderRadius: '9px', textTransform: 'none', fontSize: 12, flexShrink: 0 }}>{busy === 'ytdlp' ? 'Atualizando...' : 'Atualizar'}</Button>,
        )}
        {row(
          'FFmpeg',
          tools ? toolStatus(tools.ffmpeg, toolPaths.ffmpeg) : 'Verificando...',
          <Button size="small" variant="outlined" onClick={checkTools} sx={{ borderRadius: '9px', textTransform: 'none', fontSize: 12, flexShrink: 0 }}>Verificar</Button>,
        )}
        {row('Logs de download', 'Diagnóstico do yt-dlp', (
          <Button size="small" variant="outlined" startIcon={<FolderOpen />} onClick={() => api.openLogsFolder?.().catch((e: any) => alert(e?.message))} sx={{ borderRadius: '9px', textTransform: 'none', fontSize: 12, flexShrink: 0 }}>Abrir pasta</Button>
        ))}

        {logs.length > 0 && (
          <Box>
            <Button size="small" onClick={() => setShowLogs(!showLogs)} startIcon={showLogs ? <UnfoldMore sx={{ transform: 'rotate(180deg)' }} /> : <UnfoldMore />} sx={{ textTransform: 'none', color: 'text.secondary', fontSize: 12 }}>
              Logs recentes ({logs.length})
            </Button>
            {showLogs && (
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1, mt: 1, maxHeight: 220, overflow: 'auto' }}>
                {logs.map((l, i) => (
                  <Box key={i} component="details" sx={{ borderRadius: '10px', bgcolor: 'rgba(255,255,255,.04)', px: 1.5, py: 1 }}>
                    <Box component="summary" sx={{ cursor: 'pointer', fontSize: 12, fontWeight: 600 }}>{l.name} <span style={{ color: 'text.secondary' }}>({l.date})</span></Box>
                    <Box component="pre" sx={{ mt: 1, maxHeight: 160, overflow: 'auto', whiteSpace: 'pre-wrap', fontSize: 10, color: 'text.secondary', m: 0 }}>{l.preview}</Box>
                  </Box>
                ))}
              </Box>
            )}
          </Box>
        )}

        <Divider sx={{ borderColor: 'rgba(255,255,255,.08)' }} />
        <Box sx={{ display: 'flex', gap: 1 }}>
          <Button size="small" variant="outlined" startIcon={<Upload />} onClick={() => api.exportSettings?.().catch(() => {})} sx={{ borderRadius: '9px', textTransform: 'none', fontSize: 12 }}>Exportar config</Button>
          <Button size="small" variant="outlined" startIcon={<Download />} onClick={async () => { try { const r = await api.importSettings?.(); if (r === false) return } catch {} window.location.reload() }} sx={{ borderRadius: '9px', textTransform: 'none', fontSize: 12 }}>Importar config</Button>
        </Box>
        <Typography variant="caption" sx={{ color: 'text.secondary' }}>O TurboDown verifica atualizações ao iniciar. Para receber novas versões, elas precisam ser publicadas no GitHub.</Typography>
      </Section>
    </Box>
  )
}

// ═══ Interface ═══
function InterfaceSection() {
  const current = getInterfaceId()
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, maxWidth: 860, mx: 'auto', width: '100%' }}>
      <Section title="Interface">
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          {INTERFACES.map((i) => {
            const isCurrent = i.id === current
            return (
              <Box
                key={i.id}
                sx={{
                  display: 'flex', alignItems: 'center', gap: 1.5,
                  borderRadius: '14px', p: 1.5,
                  border: `1px solid ${isCurrent ? 'rgba(139,92,246,.5)' : 'rgba(255,255,255,.08)'}`,
                  bgcolor: isCurrent ? 'rgba(139,92,246,.1)' : 'rgba(255,255,255,.03)',
                }}
              >
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Typography variant="body2" sx={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 1 }}>
                    {i.label}
                    {isCurrent && <Chip size="small" label="Ativa" sx={{ height: 16, fontSize: 9, fontWeight: 800, bgcolor: 'rgba(139,92,246,.25)', color: '#c4b5fd' }} />}
                  </Typography>
                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>{i.description}</Typography>
                </Box>
                {!isCurrent && (
                  <Button size="small" variant="outlined" onClick={() => {
                    if (confirm(`Trocar para "${i.label}"? O app vai reiniciar.`)) setInterfaceId(i.id)
                  }} sx={{ borderRadius: '9px', textTransform: 'none', fontSize: 12, flexShrink: 0 }}>Usar</Button>
                )}
              </Box>
            )
          })}
        </Box>
        <Divider sx={{ borderColor: 'rgba(255,255,255,.08)' }} />
        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
          A <strong>interface clássica</strong> continua disponível — em Configurações dela você volta pra cá quando quiser.
        </Typography>
        <Button
          variant="outlined" onClick={() => {
            if (confirm('Voltar para a interface clássica? O app vai reiniciar.')) api.setUiMode?.('legacy')
          }}
          sx={{ borderRadius: '10px', textTransform: 'none', alignSelf: 'flex-start' }}
        >Voltar para a interface clássica</Button>
      </Section>
    </Box>
  )
}

// ═══ Settings raiz ═══
const GROUPS = [
  { id: 'aparencia', label: 'Aparência', icon: Palette },
  { id: 'downloads', label: 'Downloads', icon: Download },
  { id: 'conta', label: 'Conta', icon: AccountCircle },
  { id: 'diagnostico', label: 'Diagnóstico', icon: Build },
  { id: 'interface', label: 'Interface', icon: Style },
] as const

type GroupId = (typeof GROUPS)[number]['id']

export function StudioSettings() {
  const [group, setGroup] = useState<GroupId>('aparencia')

  return (
    <Box sx={{ display: 'flex', gap: 2, flex: 1, minHeight: 0, flexDirection: { xs: 'column', md: 'row' } }}>
      {/* Nav lateral de grupos */}
      <Box
        sx={{
          width: { xs: '100%', md: 190 }, flexShrink: 0,
          borderRadius: '16px', p: 1,
          background: 'rgba(255,255,255,.045)', border: '1px solid rgba(139,92,246,.14)',
          backdropFilter: 'blur(18px)', alignSelf: 'flex-start',
        }}
      >
        {GROUPS.map(({ id, label, icon: Icon }) => (
          <Button
            key={id}
            fullWidth
            onClick={() => setGroup(id)}
            startIcon={<Icon sx={{ fontSize: 17 }} />}
            sx={{
              justifyContent: 'flex-start', textTransform: 'none', fontWeight: 600, fontSize: 13,
              borderRadius: '10px', mb: 0.25, py: 1,
              color: group === id ? '#fff' : 'text.secondary',
              bgcolor: group === id ? 'rgba(139,92,246,.25)' : 'transparent',
              '&:hover': { bgcolor: group === id ? 'rgba(139,92,246,.3)' : 'rgba(255,255,255,.06)' },
            }}
          >
            {label}
          </Button>
        ))}
      </Box>

      {/* Conteúdo do grupo */}
      <Box sx={{ flex: 1, minWidth: 0, overflowY: 'auto', pr: 0.5 }}>
        {group === 'aparencia' && <Appearance />}
        {group === 'downloads' && <DownloadPrefs />}
        {group === 'conta' && <Account />}
        {group === 'diagnostico' && <Diagnostics />}
        {group === 'interface' && <InterfaceSection />}
      </Box>
    </Box>
  )
}
