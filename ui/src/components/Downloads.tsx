import { useEffect, useRef, useState } from 'react'
import {
  Link2, Download, FolderOpen, HardDrive, RefreshCw, Play, Pause,
  X, RotateCcw, Trash2, Send, CheckCircle2, AlertCircle, Clock,
  Loader2, ListVideo, Music2, ChevronDown, ChevronUp, History,
} from 'lucide-react'
import { api } from '@/lib/api'
import { formatBytes } from '@/lib/format'
import { useDownloads, useHistory, type DlItem, type DlStatus } from '@/hooks/useDownloads'

const AUDIO_FORMATS = new Set(['mp3', 'm4a', 'opus'])

const STATUS_META: Record<DlStatus, { label: string; cls: string; icon: any }> = {
  pending:     { label: 'Aguardando', cls: 'text-amber-400', icon: Clock },
  downloading: { label: 'Baixando',   cls: 'text-sky-400',   icon: Loader2 },
  processing:  { label: 'Processando',cls: 'text-brand-a',icon: Loader2 },
  pausing:     { label: 'Pausando…',  cls: 'text-amber-400', icon: Loader2 },
  paused:      { label: 'Pausado',    cls: 'text-amber-400', icon: Pause },
  complete:    { label: 'Concluído',  cls: 'text-emerald-400', icon: CheckCircle2 },
  error:       { label: 'Erro',       cls: 'text-red-400',   icon: AlertCircle },
  cancelled:   { label: 'Cancelado',  cls: 'text-zinc-400',  icon: X },
}

// Gradiente da barra de progresso por faixa (port de getProgressStyle)
function progressGradient(pct: number, status: DlStatus): string {
  if (status === 'complete') return 'linear-gradient(90deg,#00f5a0,#00d9f5)'
  if (pct <= 15) return 'linear-gradient(90deg,#ff007f,#ff2a85)'
  if (pct <= 30) return 'linear-gradient(90deg,#b829ea,#7b2cbf)'
  if (pct <= 45) return 'linear-gradient(90deg,#3a86ff,#4361ee)'
  if (pct <= 60) return 'linear-gradient(90deg,#00f0ff,#00b4d8)'
  if (pct <= 75) return 'linear-gradient(90deg,#06d6a0,#10b981)'
  if (pct <= 90) return 'linear-gradient(90deg,#ffb703,#fb8500)'
  return 'linear-gradient(90deg,#00f5a0,#00d9f5,#7928ca)'
}

function fmtDate(ts: number) {
  return new Date(ts).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}

export function Downloads() {
  const dl = useDownloads()
  const { history, clear: clearHistory } = useHistory()
  const [url, setUrl] = useState('')
  const [format, setFormat] = useState('default-video')
  const [showOpts, setShowOpts] = useState(false)
  const [subs, setSubs] = useState(false)
  const [thumbnail, setThumbnail] = useState(false)
  const [sponsorblock, setSponsorblock] = useState(true)
  const [mp3Quality, setMp3Quality] = useState('320k')
  const [space, setSpace] = useState('')
  const [playlistPrompt, setPlaylistPrompt] = useState<{ url: string; title?: string; count?: number | null } | null>(null)
  const [showHistory, setShowHistory] = useState(false)
  const urlRef = useRef<HTMLInputElement>(null)

  const effFormat = format === 'default-audio' ? dl.prefs.audioFormat : format === 'default-video' ? dl.prefs.videoFormat : format
  const showMp3Quality = AUDIO_FORMATS.has(effFormat)

  // Espaço livre
  useEffect(() => {
    const load = async () => {
      try {
        const s = await api.getDownloadSpace?.()
        if (s?.freeBytes != null) setSpace(formatBytes(s.freeBytes))
      } catch {}
    }
    load()
  }, [dl.downloadPath])

  const submit = async () => {
    const u = url.trim()
    if (!u) { urlRef.current?.focus(); return }
    setUrl('')
    if (u.includes('list=') || u.includes('/playlist')) {
      // Inspeciona playlist antes de baixar
      let info: any = null
      try { info = await api.inspectPlaylist?.(u) } catch {}
      setPlaylistPrompt({ url: u, title: info?.title, count: info?.count ?? null })
    } else {
      await dl.startDownload(u, format, { subs, thumbnail, sponsorblock, mp3Quality })
    }
  }

  const confirmPlaylist = async (whole: boolean) => {
    if (!playlistPrompt) return
    await dl.startDownload(playlistPrompt.url, format, {
      downloadPlaylist: whole,
      subs, thumbnail, sponsorblock, mp3Quality,
      playlistTitle: playlistPrompt.title,
    })
    setPlaylistPrompt(null)
  }

  const openPath = async (p?: string) => {
    try { await api.openFolder?.(p || dl.downloadPath) } catch (e: any) { alert(e?.message || 'Falha ao abrir pasta') }
  }
  const changePath = async () => {
    try {
      const p = await api.setDownloadPath?.()
      if (p) dl.setDownloadPath(p)
    } catch {}
  }

  return (
    <div className="flex flex-col gap-4">
      {/* ═══ Input de URL ═══ */}
      <section className="glass rounded-2xl p-4">
        <div className="flex flex-col gap-3 lg:flex-row">
          <div className="relative flex-1">
            <Link2 size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              ref={urlRef}
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && submit()}
              placeholder="URL do vídeo, playlist ou música..."
              className="h-11 w-full rounded-xl border border-white/10 bg-white/[0.04] pl-10 pr-4 text-sm outline-none transition placeholder:text-muted-foreground focus:border-brand-a/50 focus:bg-white/[0.06]"
            />
          </div>
          <select
            value={format}
            onChange={(e) => setFormat(e.target.value)}
            className="h-11 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-sm outline-none focus:border-brand-a/50"
          >
            <optgroup label="Padrões salvos">
              <option value="default-video">🎬 Vídeo (padrão — {dl.prefs.videoFormat})</option>
              <option value="default-audio">🎵 Áudio (padrão — {dl.prefs.audioFormat})</option>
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
          <button
            onClick={submit}
            className="flex h-11 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-brand-a to-brand-b px-6 text-sm font-semibold text-white shadow-lg shadow-brand-a/25 transition hover:opacity-90 active:scale-[0.98]"
          >
            <Download size={16} /> Baixar
          </button>
        </div>

        {/* Opções recolhíveis */}
        <button
          onClick={() => setShowOpts(!showOpts)}
          className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground transition hover:text-foreground"
        >
          {showOpts ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          Opções avançadas
        </button>
        {showOpts && (
          <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-white/[0.06] pt-3">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
              <input type="checkbox" checked={subs} onChange={(e) => setSubs(e.target.checked)} className="accent-brand-a" />
              Legendas (.srt)
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
              <input type="checkbox" checked={thumbnail} onChange={(e) => setThumbnail(e.target.checked)} className="accent-brand-a" />
              Thumbnail
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground" title="Corta patrocínios via SponsorBlock">
              <input type="checkbox" checked={sponsorblock} onChange={(e) => setSponsorblock(e.target.checked)} className="accent-brand-a" />
              Cortar patrocínios
            </label>
            {showMp3Quality && (
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                Qualidade MP3:
                <select value={mp3Quality} onChange={(e) => setMp3Quality(e.target.value)} className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-xs">
                  <option value="128k">128k</option>
                  <option value="192k">192k</option>
                  <option value="256k">256k</option>
                  <option value="320k">320k</option>
                </select>
              </label>
            )}
          </div>
        )}
      </section>

      {/* ═══ Barra de pasta ═══ */}
      <section className="glass rounded-2xl p-4">
        <div className="flex flex-wrap items-center gap-3">
          <HardDrive size={18} className="shrink-0 text-brand-a" />
          <div className="min-w-0 flex-1">
            <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Pasta base</p>
            <p className="truncate text-sm font-medium" title={dl.downloadPath}>{dl.downloadPath || '—'}</p>
          </div>
          {space && <span className="rounded-lg bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-400">Livre: {space}</span>}
          <button onClick={async () => { const s = await api.getDownloadSpace?.(); if (s?.freeBytes != null) setSpace(formatBytes(s.freeBytes)) }} className="grid h-8 w-8 place-items-center rounded-lg text-muted-foreground transition hover:bg-white/10 hover:text-foreground" title="Atualizar espaço">
            <RefreshCw size={14} />
          </button>
          <button onClick={changePath} className="rounded-lg bg-white/[0.06] px-3 py-1.5 text-xs font-medium transition hover:bg-white/10">Alterar</button>
          <button onClick={() => openPath()} className="flex items-center gap-1.5 rounded-lg bg-white/[0.06] px-3 py-1.5 text-xs font-medium transition hover:bg-white/10">
            <FolderOpen size={13} /> Abrir
          </button>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-3">
          <span className="text-[11px] uppercase tracking-wider text-muted-foreground">Pastas:</span>
          {(['videos', 'musicas', 'playlists'] as const).map((cat) => (
            <button
              key={cat}
              onClick={async () => {
                try { await api.openCategoryFolder?.({ category: cat, basePath: dl.downloadPath }) } catch (e: any) { alert(e?.message) }
              }}
              className="rounded-lg bg-white/[0.05] px-2.5 py-1 text-xs capitalize transition hover:bg-white/10"
            >
              {cat === 'musicas' ? 'Músicas' : cat === 'playlists' ? 'Playlists' : 'Vídeos'}
            </button>
          ))}
        </div>
      </section>

      {/* ═══ Modal playlist ═══ */}
      {playlistPrompt && (
        <div className="glass-strong fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur-sm" onClick={() => setPlaylistPrompt(null)}>
          <div className="glass w-full max-w-md rounded-2xl p-6" onClick={(e) => e.stopPropagation()}>
            <h3 className="flex items-center gap-2 text-base font-bold">
              <ListVideo size={18} className="text-brand-a" /> Playlist detectada
            </h3>
            <p className="mt-2 truncate text-sm text-muted-foreground" title={playlistPrompt.url}>
              {playlistPrompt.title || playlistPrompt.url}
            </p>
            {playlistPrompt.count != null && (
              <p className="mt-1 text-xs text-sky-400">{playlistPrompt.count} itens encontrados</p>
            )}
            <div className="mt-5 grid grid-cols-2 gap-3">
              <button
                onClick={() => confirmPlaylist(true)}
                className="rounded-xl bg-gradient-to-r from-brand-a to-brand-b px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-90"
              >
                Baixar playlist
              </button>
              <button
                onClick={() => confirmPlaylist(false)}
                className="rounded-xl bg-white/[0.07] px-4 py-2.5 text-sm font-medium transition hover:bg-white/10"
              >
                Só este vídeo
              </button>
            </div>
            <button onClick={() => setPlaylistPrompt(null)} className="mt-3 w-full text-center text-xs text-muted-foreground hover:text-foreground">
              Cancelar
            </button>
          </div>
        </div>
      )}

      {/* ═══ Lista de downloads ═══ */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-muted-foreground">
            {dl.items.length ? `${dl.items.length} download(s)` : 'Nenhum download ainda'}
          </h2>
          {dl.items.some((i) => ['complete', 'error', 'cancelled', 'paused'].includes(i.status)) && (
            <button onClick={dl.clearFinished} className="text-xs text-muted-foreground transition hover:text-foreground">
              Limpar finalizados
            </button>
          )}
        </div>

        {dl.items.length === 0 && (
          <div className="glass flex flex-col items-center gap-3 rounded-3xl py-14 text-center">
            <Download size={36} className="text-muted-foreground/40" />
            <p className="text-sm text-muted-foreground">Cole uma URL acima e clique em Baixar</p>
          </div>
        )}

        {dl.items.map((d) => (
          <DownloadCard key={d.id} d={d} onPause={dl.pause} onResume={dl.resume} onRetry={dl.retry} onCancel={dl.cancel} onRemove={dl.remove} />
        ))}
      </section>

      {/* ═══ Histórico ═══ */}
      {history.length > 0 && (
        <section className="glass rounded-2xl">
          <button
            onClick={() => setShowHistory(!showHistory)}
            className="flex w-full items-center justify-between p-4 text-left"
          >
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <History size={15} className="text-muted-foreground" /> Histórico recente ({history.length})
            </h3>
            {showHistory ? <ChevronUp size={15} className="text-muted-foreground" /> : <ChevronDown size={15} className="text-muted-foreground" />}
          </button>
          {showHistory && (
            <div className="border-t border-white/[0.06] p-3">
              <div className="mb-2 flex justify-end">
                <button onClick={clearHistory} className="text-xs text-muted-foreground hover:text-red-400">Limpar histórico</button>
              </div>
              <div className="flex max-h-64 flex-col gap-1.5 overflow-y-auto">
                {history.map((h, i) => (
                  <div key={i} className="flex items-center gap-3 rounded-xl bg-white/[0.03] px-3 py-2">
                    {AUDIO_FORMATS.has(h.format) ? <Music2 size={14} className="shrink-0 text-brand-b" /> : <Download size={14} className="shrink-0 text-sky-400" />}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium">{h.title}</p>
                      <p className="text-[10px] text-muted-foreground">{fmtDate(h.date)}{h.targetFolder ? ` • ${h.targetFolder.split(/[\\/]/).slice(-2).join('/')}` : ''}</p>
                    </div>
                    {h.filePath && (
                      <button onClick={() => api.revealPath?.(h.filePath!)} className="grid h-7 w-7 place-items-center rounded-lg text-muted-foreground transition hover:bg-white/10 hover:text-foreground" title="Revelar arquivo">
                        <FolderOpen size={13} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  )
}

// ── Card de download ─────────────────────────────────────────────────────────
function DownloadCard({ d, onPause, onResume, onRetry, onCancel, onRemove }: {
  d: DlItem
  onPause: (id: string) => void
  onResume: (id: string) => void
  onRetry: (id: string) => void
  onCancel: (id: string) => void
  onRemove: (id: string) => void
}) {
  const meta = STATUS_META[d.status]
  const StatusIcon = meta.icon
  const active = d.status === 'downloading' || d.status === 'processing' || d.status === 'pausing'
  const pct = Math.min(100, d.percent || 0)
  const isAudio = AUDIO_FORMATS.has(d.format)

  const actionBtn = 'flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition'

  return (
    <div className={`glass rounded-2xl p-4 transition ${d.status === 'complete' ? 'border-emerald-400/20' : ''}`}>
      <div className="flex items-start gap-3">
        <div className={`mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl ${isAudio ? 'bg-brand-b/15' : 'bg-sky-500/15'}`}>
          {isAudio ? <Music2 size={16} className="text-brand-b" /> : <Download size={16} className="text-sky-400" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <p className="truncate text-sm font-semibold" title={d.title || d.url}>
              {d.title || d.url}
            </p>
            <span className={`flex items-center gap-1 text-[11px] font-medium ${meta.cls}`}>
              <StatusIcon size={12} className={active ? 'animate-spin' : ''} style={active ? { animationDuration: '2s' } : {}} />
              {meta.label}
            </span>
            {d.isPlaylist && d.currentItem && d.totalItems ? (
              <span className="rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-muted-foreground">
                Item {d.currentItem}/{d.totalItems}
              </span>
            ) : null}
          </div>
          <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
            {d.message || d.url}
            {d.targetFolder ? ` • ${d.targetFolder.replace(/\\/g, '/').split('/').slice(-2).join('/')}` : ''}
          </p>

          {/* Barra de progresso */}
          <div className="mt-2.5 flex items-center gap-3">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.08]">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{ width: `${pct}%`, background: progressGradient(pct, d.status) }}
              />
            </div>
            <span className="w-11 text-right text-xs font-bold" style={{ color: d.status === 'complete' ? '#00f5a0' : undefined }}>
              {d.status === 'complete' ? '100%' : `${pct}%`}
            </span>
            {active && d.speed && <span className="text-[11px] text-muted-foreground">⚡{d.speed}</span>}
            {active && d.eta && <span className="text-[11px] text-muted-foreground">⏱{d.eta}</span>}
          </div>
          {d.status === 'error' && d.message && (
            <p className="mt-1.5 rounded-lg bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-300" title={d.errorDetails}>{d.message}</p>
          )}
        </div>

        {/* Ações */}
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
          {d.status === 'pending' && (
            <button onClick={() => onCancel(d.id)} className={`${actionBtn} bg-red-500/10 text-red-400 hover:bg-red-500/20`}>
              <X size={13} /> Remover
            </button>
          )}
          {active && (
            <>
              <button onClick={() => onPause(d.id)} className={`${actionBtn} bg-white/[0.06] text-foreground hover:bg-white/10`}>
                <Pause size={13} /> Pausar
              </button>
              <button onClick={() => onCancel(d.id)} className={`${actionBtn} bg-red-500/10 text-red-400 hover:bg-red-500/20`}>
                <X size={13} /> Cancelar
              </button>
            </>
          )}
          {d.status === 'pausing' && (
            <button disabled className={`${actionBtn} bg-white/[0.06] text-muted-foreground`}>
              <Loader2 size={13} className="animate-spin" /> Pausando...
            </button>
          )}
          {d.status === 'paused' && (
            <>
              <button onClick={() => onResume(d.id)} className={`${actionBtn} bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25`}>
                <Play size={13} /> Retomar
              </button>
              <button onClick={() => onCancel(d.id)} className={`${actionBtn} bg-red-500/10 text-red-400 hover:bg-red-500/20`}>
                <X size={13} /> Cancelar
              </button>
            </>
          )}
          {d.status === 'error' && (
            <>
              <button onClick={() => onRetry(d.id)} className={`${actionBtn} bg-brand-a/15 text-brand-a hover:bg-brand-a/25`}>
                <RotateCcw size={13} /> Tentar
              </button>
              <button onClick={() => onRemove(d.id)} className={`${actionBtn} bg-white/[0.06] text-muted-foreground hover:bg-white/10`}>
                <Trash2 size={13} />
              </button>
            </>
          )}
          {d.status === 'complete' && (
            <>
              <button
                onClick={async () => {
                  if (d.filePath) { try { await api.revealPath?.(d.filePath) } catch { await api.openFolder?.(d.targetFolder || '') } }
                  else await api.openFolder?.(d.targetFolder || '')
                }}
                className={`${actionBtn} bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25`}
              >
                <FolderOpen size={13} /> Pasta
              </button>
              {d.filePath && !d.isPlaylist && (
                <button onClick={() => api.openFile?.(d.filePath!).catch((e: any) => alert(e?.message))} className={`${actionBtn} bg-white/[0.06] hover:bg-white/10`}>
                  <Play size={13} />
                </button>
              )}
              {d.filePath && (
                <button
                  onClick={() => api.uploadFileTelegram?.({ filePath: d.filePath, title: d.title || d.url, format: d.format, downloadId: d.id })}
                  className={`${actionBtn} bg-sky-500/10 text-sky-400 hover:bg-sky-500/20`}
                  title="Enviar para a nuvem"
                >
                  <Send size={13} /> TG
                </button>
              )}
              <button onClick={() => onRemove(d.id)} className={`${actionBtn} bg-white/[0.06] text-muted-foreground hover:bg-white/10`}>
                <Trash2 size={13} />
              </button>
            </>
          )}
          {d.status === 'cancelled' && (
            <button onClick={() => onRemove(d.id)} className={`${actionBtn} bg-white/[0.06] text-muted-foreground hover:bg-white/10`}>
              <Trash2 size={13} />
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
