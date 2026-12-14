import { useEffect, useState } from 'react'
import {
  Alert, Box, Button, Card, CardContent, Checkbox, Chip, Collapse, Dialog,
  DialogActions, DialogContent, DialogTitle, FormControl, FormControlLabel,
  IconButton, InputLabel, LinearProgress, List, ListItem, ListItemIcon, ListItemText,
  MenuItem, Select, TextField, Tooltip, Typography,
} from '@mui/material'
import {
  Link as LinkIcon, Download, FolderOpen, Storage, Refresh, PlayArrow, Pause,
  Close, RotateLeft, Delete, Send, CheckCircle, ErrorOutlined, Schedule,
  HourglassEmpty, VideoLibrary, MusicNote, ExpandMore, ExpandLess, History,
} from '@mui/icons-material'
import { api } from '@/lib/api'
import { formatBytes } from '@/lib/format'
import { useDownloads, useHistory, type DlItem, type DlStatus } from '@/hooks/useDownloads'
import { Section } from './primitives'

const AUDIO_FORMATS = new Set(['mp3', 'm4a', 'opus'])

const STATUS_META: Record<DlStatus, { label: string; color: string; icon: any }> = {
  pending:     { label: 'Aguardando', color: '#fbbf24', icon: Schedule },
  downloading: { label: 'Baixando',   color: '#38bdf8', icon: HourglassEmpty },
  processing:  { label: 'Processando',color: '#a78bfa', icon: HourglassEmpty },
  pausing:     { label: 'Pausando…',  color: '#fbbf24', icon: HourglassEmpty },
  paused:      { label: 'Pausado',    color: '#fbbf24', icon: Pause },
  complete:    { label: 'Concluído',  color: '#34d399', icon: CheckCircle },
  error:       { label: 'Erro',       color: '#f87171', icon: ErrorOutlined },
  cancelled:   { label: 'Cancelado',  color: '#a1a1aa', icon: Close },
}

function fmtDate(ts: number) {
  return new Date(ts).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}

export function StudioDownloads() {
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

  const effFormat = format === 'default-audio' ? dl.prefs.audioFormat : format === 'default-video' ? dl.prefs.videoFormat : format
  const showMp3Quality = AUDIO_FORMATS.has(effFormat)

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
    if (!u) return
    setUrl('')
    if (u.includes('list=') || u.includes('/playlist')) {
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
      downloadPlaylist: whole, subs, thumbnail, sponsorblock, mp3Quality,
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
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, maxWidth: 980, mx: 'auto', width: '100%' }}>
      {/* URL */}
      <Section title="Nova transferência">
        <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap' }}>
          <TextField
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && submit()}
            placeholder="URL do vídeo, playlist ou música..."
            size="small"
            fullWidth
            slotProps={{ input: { startAdornment: <LinkIcon sx={{ fontSize: 16, mr: 1, color: 'text.secondary' }} /> } }}
            sx={{
              '& .MuiOutlinedInput-root': {
                borderRadius: '12px', bgcolor: 'rgba(255,255,255,.04)',
                '& fieldset': { borderColor: 'rgba(255,255,255,.1)' },
                '&:hover fieldset': { borderColor: 'rgba(139,92,246,.4)' },
                '&.Mui-focused fieldset': { borderColor: 'var(--td-accent,#8b5cf6)' },
              },
            }}
          />
          <FormControl size="small" sx={{ minWidth: 170 }}>
            <InputLabel>Formato</InputLabel>
            <Select value={format} label="Formato" onChange={(e) => setFormat(e.target.value)}>
              <MenuItem disabled sx={{ opacity: .6 }}>Padrões</MenuItem>
              <MenuItem value="default-video">Vídeo ({dl.prefs.videoFormat})</MenuItem>
              <MenuItem value="default-audio">Áudio ({dl.prefs.audioFormat})</MenuItem>
              <MenuItem disabled sx={{ opacity: .6 }}>Vídeo</MenuItem>
              {['2160p', '1440p', '1080p', '720p', '480p', '360p'].map((f) => <MenuItem key={f} value={f}>MP4 {f}</MenuItem>)}
              <MenuItem disabled sx={{ opacity: .6 }}>Áudio</MenuItem>
              {['mp3', 'm4a', 'opus'].map((f) => <MenuItem key={f} value={f}>{f.toUpperCase()}</MenuItem>)}
            </Select>
          </FormControl>
          <Button variant="contained" startIcon={<Download />} onClick={submit}
            sx={{ borderRadius: '12px', textTransform: 'none', fontWeight: 700, px: 3, whiteSpace: 'nowrap' }}>
            Baixar
          </Button>
        </Box>

        <Button size="small" onClick={() => setShowOpts(!showOpts)} startIcon={showOpts ? <ExpandLess /> : <ExpandMore />}
          sx={{ alignSelf: 'flex-start', textTransform: 'none', color: 'text.secondary' }}>
          Opções avançadas
        </Button>
        <Collapse in={showOpts}>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, pt: 1, borderTop: '1px solid rgba(255,255,255,.07)' }}>
            <FormControlLabel control={<Checkbox size="small" checked={subs} onChange={(e) => setSubs(e.target.checked)} sx={{ color: 'primary.main', '&.Mui-checked': { color: 'primary.main' } }} />} label={<Typography variant="caption">Legendas (.srt)</Typography>} />
            <FormControlLabel control={<Checkbox size="small" checked={thumbnail} onChange={(e) => setThumbnail(e.target.checked)} sx={{ color: 'primary.main', '&.Mui-checked': { color: 'primary.main' } }} />} label={<Typography variant="caption">Thumbnail</Typography>} />
            <FormControlLabel control={<Checkbox size="small" checked={sponsorblock} onChange={(e) => setSponsorblock(e.target.checked)} sx={{ color: 'primary.main', '&.Mui-checked': { color: 'primary.main' } }} />} label={<Typography variant="caption">Cortar patrocínios</Typography>} />
            {showMp3Quality && (
              <FormControl size="small" sx={{ minWidth: 120 }}>
                <InputLabel>MP3</InputLabel>
                <Select value={mp3Quality} label="MP3" onChange={(e) => setMp3Quality(e.target.value)}>
                  {['128k', '192k', '256k', '320k'].map((q) => <MenuItem key={q} value={q}>{q}</MenuItem>)}
                </Select>
              </FormControl>
            )}
          </Box>
        </Collapse>
      </Section>

      {/* Pasta */}
      <Section title="Destino">
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
          <Storage sx={{ color: 'primary.main' }} />
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Typography variant="caption" sx={{ color: 'text.secondary', textTransform: 'uppercase', letterSpacing: '.06em', fontSize: 10, fontWeight: 700, display: 'block' }}>Pasta base</Typography>
            <Typography variant="body2" sx={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={dl.downloadPath}>{dl.downloadPath || '—'}</Typography>
          </Box>
          {space && <Chip size="small" label={`Livre: ${space}`} sx={{ bgcolor: 'rgba(52,211,153,.12)', color: '#34d399', fontWeight: 700 }} />}
          <Tooltip title="Atualizar espaço"><IconButton size="small" sx={{ color: 'text.secondary' }} onClick={async () => { const s = await api.getDownloadSpace?.(); if (s?.freeBytes != null) setSpace(formatBytes(s.freeBytes)) }}><Refresh sx={{ fontSize: 16 }} /></IconButton></Tooltip>
          <Button size="small" variant="outlined" onClick={changePath} sx={{ borderRadius: '10px', textTransform: 'none' }}>Alterar</Button>
          <Button size="small" variant="outlined" startIcon={<FolderOpen />} onClick={() => openPath()} sx={{ borderRadius: '10px', textTransform: 'none' }}>Abrir</Button>
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
          <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.06em', fontSize: 10 }}>Pastas:</Typography>
          {(['videos', 'musicas', 'playlists'] as const).map((cat) => (
            <Chip
              key={cat} label={cat === 'musicas' ? 'Músicas' : cat === 'playlists' ? 'Playlists' : 'Vídeos'}
              size="small" variant="outlined"
              onClick={async () => { try { await api.openCategoryFolder?.({ category: cat, basePath: dl.downloadPath }) } catch (e: any) { alert(e?.message) } }}
              sx={{ borderRadius: '8px', fontSize: 11, cursor: 'pointer' }}
            />
          ))}
        </Box>
      </Section>

      {/* Playlist prompt */}
      <Dialog open={!!playlistPrompt} onClose={() => setPlaylistPrompt(null)} maxWidth="xs" fullWidth
        slotProps={{ paper: { sx: { borderRadius: '20px', bgcolor: 'rgba(14,14,26,.97)', border: '1px solid rgba(139,92,246,.25)' } } }}>
        <DialogTitle sx={{ fontWeight: 800, display: 'flex', alignItems: 'center', gap: 1 }}>
          <VideoLibrary sx={{ color: 'primary.main' }} /> Playlist detectada
        </DialogTitle>
        <DialogContent>
          <Typography variant="body2" sx={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={playlistPrompt?.url}>
            {playlistPrompt?.title || playlistPrompt?.url}
          </Typography>
          {playlistPrompt?.count != null && (
            <Typography variant="caption" sx={{ color: '#38bdf8' }}>{playlistPrompt.count} itens encontrados</Typography>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2, gap: 1 }}>
          <Button onClick={() => setPlaylistPrompt(null)} sx={{ textTransform: 'none' }}>Cancelar</Button>
          <Button variant="outlined" onClick={() => confirmPlaylist(false)} sx={{ textTransform: 'none', borderRadius: '10px' }}>Só este vídeo</Button>
          <Button variant="contained" onClick={() => confirmPlaylist(true)} sx={{ textTransform: 'none', fontWeight: 700, borderRadius: '10px' }}>Baixar playlist</Button>
        </DialogActions>
      </Dialog>

      {/* Lista */}
      <Section
        title={`${dl.items.length ? `${dl.items.length} download(s)` : 'Nenhum download ainda'}`}
        action={dl.items.some((i) => ['complete', 'error', 'cancelled', 'paused'].includes(i.status)) && (
          <Button size="small" onClick={dl.clearFinished} sx={{ textTransform: 'none', color: 'text.secondary', fontSize: 11 }}>Limpar finalizados</Button>
        )}
      >
        {dl.items.length === 0 && (
          <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.5, py: 6 }}>
            <Download sx={{ fontSize: 36, color: 'text.disabled' }} />
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>Cole uma URL acima e clique em Baixar</Typography>
          </Box>
        )}
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          {dl.items.map((d) => (
            <DownloadCardMui key={d.id} d={d} onPause={dl.pause} onResume={dl.resume} onRetry={dl.retry} onCancel={dl.cancel} onRemove={dl.remove} />
          ))}
        </Box>
      </Section>

      {/* Histórico */}
      {history.length > 0 && (
        <Section title="">
          <Button
            fullWidth
            onClick={() => setShowHistory(!showHistory)}
            startIcon={<History />}
            endIcon={showHistory ? <ExpandLess /> : <ExpandMore />}
            sx={{ justifyContent: 'space-between', textTransform: 'none', color: 'text.primary', fontWeight: 700 }}
          >
            Histórico recente ({history.length})
          </Button>
          <Collapse in={showHistory}>
            <Box sx={{ display: 'flex', justifyContent: 'flex-end', mb: 1 }}>
              <Button size="small" onClick={clearHistory} sx={{ textTransform: 'none', color: 'text.secondary', fontSize: 11 }}>Limpar histórico</Button>
            </Box>
            <List dense disablePadding sx={{ maxHeight: 260, overflow: 'auto' }}>
              {history.map((h, i) => (
                <ListItem key={i} disableGutters sx={{ borderRadius: '10px', mb: 0.5, bgcolor: 'rgba(255,255,255,.03)', px: 1.5 }}>
                  <ListItemIcon sx={{ minWidth: 30 }}>
                    {AUDIO_FORMATS.has(h.format) ? <MusicNote sx={{ fontSize: 15, color: '#a78bfa' }} /> : <Download sx={{ fontSize: 15, color: '#38bdf8' }} />}
                  </ListItemIcon>
                  <ListItemText
                    primary={h.title}
                    secondary={`${fmtDate(h.date)}${h.targetFolder ? ` • ${h.targetFolder.split(/[\\/]/).slice(-2).join('/')}` : ''}`}
                    slotProps={{
                      primary: { sx: { fontSize: 12, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } },
                      secondary: { sx: { fontSize: 10 } },
                    }}
                  />
                  {h.filePath && (
                    <Tooltip title="Revelar arquivo">
                      <IconButton size="small" onClick={() => api.revealPath?.(h.filePath!)} sx={{ color: 'text.secondary' }}>
                        <FolderOpen sx={{ fontSize: 15 }} />
                      </IconButton>
                    </Tooltip>
                  )}
                </ListItem>
              ))}
            </List>
          </Collapse>
        </Section>
      )}
    </Box>
  )
}

function DownloadCardMui({ d, onPause, onResume, onRetry, onCancel, onRemove }: {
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

  return (
    <Card elevation={0} sx={{
      borderRadius: '14px',
      background: 'rgba(255,255,255,.04)',
      border: `1px solid ${d.status === 'complete' ? 'rgba(52,211,153,.25)' : 'rgba(139,92,246,.14)'}`,
      backdropFilter: 'blur(14px)',
    }}>
      <CardContent sx={{ py: 1.75, '&:last-child': { pb: 1.75 } }}>
        <Box sx={{ display: 'flex', gap: 1.5, alignItems: 'flex-start' }}>
          <Box sx={{ width: 38, height: 38, borderRadius: '11px', display: 'grid', placeItems: 'center', bgcolor: isAudio ? 'rgba(167,139,250,.14)' : 'rgba(56,189,248,.14)', flexShrink: 0 }}>
            {isAudio ? <MusicNote sx={{ fontSize: 17 }} /> : <Download sx={{ fontSize: 17 }} />}
          </Box>
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1 }}>
              <Typography variant="body2" sx={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '55%' }} title={d.title || d.url}>
                {d.title || d.url}
              </Typography>
              <Chip
                size="small" icon={<StatusIcon sx={{ fontSize: 12, color: meta.color }} />}
                label={meta.label}
                sx={{ height: 20, fontSize: 10, fontWeight: 700, color: meta.color, bgcolor: `${meta.color}18`, '& .MuiChip-icon': { color: meta.color } }}
              />
              {d.isPlaylist && d.currentItem && d.totalItems && (
                <Chip size="small" label={`Item ${d.currentItem}/${d.totalItems}`} sx={{ height: 18, fontSize: 9, bgcolor: 'rgba(255,255,255,.07)' }} />
              )}
            </Box>
            <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {d.message || d.url}{d.targetFolder ? ` • ${d.targetFolder.replace(/\\/g, '/').split('/').slice(-2).join('/')}` : ''}
            </Typography>

            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mt: 1 }}>
              <LinearProgress
                variant="determinate" value={pct}
                sx={{
                  flex: 1, height: 6, borderRadius: 99,
                  bgcolor: 'rgba(255,255,255,.08)',
                  '& .MuiLinearProgress-bar': {
                    borderRadius: 99,
                    background: d.status === 'complete'
                      ? 'linear-gradient(90deg,#00f5a0,#00d9f5)'
                      : `linear-gradient(90deg, hsl(${200 - pct * 1.6} 90% 55%), hsl(${280 - pct * 0.8} 85% 60%))`,
                  },
                }}
              />
              <Typography variant="caption" sx={{ fontWeight: 800, width: 38, textAlign: 'right', color: d.status === 'complete' ? '#00f5a0' : 'text.primary' }}>
                {d.status === 'complete' ? '100%' : `${pct}%`}
              </Typography>
              {active && d.speed && <Typography variant="caption" sx={{ color: 'text.secondary' }}>⚡{d.speed}</Typography>}
              {active && d.eta && <Typography variant="caption" sx={{ color: 'text.secondary' }}>⏱{d.eta}</Typography>}
            </Box>
            {d.status === 'error' && d.message && (
              <Alert severity="error" sx={{ mt: 1, py: 0, fontSize: 11 }} title={d.errorDetails}>{d.message}</Alert>
            )}
          </Box>

          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, justifyContent: 'flex-end', flexShrink: 0 }}>
            {d.status === 'pending' && (
              <Button size="small" color="error" variant="outlined" startIcon={<Close />} onClick={() => onRemove(d.id)} sx={{ borderRadius: '8px', textTransform: 'none', fontSize: 11 }}>Remover</Button>
            )}
            {active && (
              <>
                <Button size="small" variant="outlined" startIcon={<Pause />} onClick={() => onPause(d.id)} sx={{ borderRadius: '8px', textTransform: 'none', fontSize: 11 }}>Pausar</Button>
                <Button size="small" color="error" variant="outlined" startIcon={<Close />} onClick={() => onCancel(d.id)} sx={{ borderRadius: '8px', textTransform: 'none', fontSize: 11 }}>Cancelar</Button>
              </>
            )}
            {d.status === 'pausing' && (
              <Button size="small" variant="outlined" disabled sx={{ borderRadius: '8px', textTransform: 'none', fontSize: 11 }}>Pausando…</Button>
            )}
            {d.status === 'paused' && (
              <>
                <Button size="small" variant="contained" startIcon={<PlayArrow />} onClick={() => onResume(d.id)} sx={{ borderRadius: '8px', textTransform: 'none', fontSize: 11, bgcolor: '#10b981', '&:hover': { bgcolor: '#059669' } }}>Retomar</Button>
                <Button size="small" color="error" variant="outlined" startIcon={<Close />} onClick={() => onCancel(d.id)} sx={{ borderRadius: '8px', textTransform: 'none', fontSize: 11 }}>Cancelar</Button>
              </>
            )}
            {d.status === 'error' && (
              <>
                <Button size="small" variant="contained" startIcon={<RotateLeft />} onClick={() => onRetry(d.id)} sx={{ borderRadius: '8px', textTransform: 'none', fontSize: 11 }}>Tentar</Button>
                <Tooltip title="Remover"><IconButton size="small" onClick={() => onRemove(d.id)} sx={{ color: 'text.secondary' }}><Delete sx={{ fontSize: 15 }} /></IconButton></Tooltip>
              </>
            )}
            {d.status === 'complete' && (
              <>
                <Button
                  size="small" variant="contained" startIcon={<FolderOpen />}
                  onClick={async () => {
                    if (d.filePath) { try { await api.revealPath?.(d.filePath) } catch { await api.openFolder?.(d.targetFolder || '') } }
                    else await api.openFolder?.(d.targetFolder || '')
                  }}
                  sx={{ borderRadius: '8px', textTransform: 'none', fontSize: 11, bgcolor: '#10b981', '&:hover': { bgcolor: '#059669' } }}
                >Pasta</Button>
                {d.filePath && !d.isPlaylist && (
                  <Tooltip title="Reproduzir">
                    <IconButton size="small" onClick={() => api.openFile?.(d.filePath!).catch((e: any) => alert(e?.message))} sx={{ color: 'text.secondary' }}><PlayArrow sx={{ fontSize: 15 }} /></IconButton>
                  </Tooltip>
                )}
                {d.filePath && (
                  <Tooltip title="Enviar para a nuvem">
                    <IconButton size="small" onClick={() => api.uploadFileTelegram?.({ filePath: d.filePath, title: d.title || d.url, format: d.format, downloadId: d.id })} sx={{ color: '#38bdf8' }}><Send sx={{ fontSize: 15 }} /></IconButton>
                  </Tooltip>
                )}
                <Tooltip title="Remover"><IconButton size="small" onClick={() => onRemove(d.id)} sx={{ color: 'text.secondary' }}><Delete sx={{ fontSize: 15 }} /></IconButton></Tooltip>
              </>
            )}
            {d.status === 'cancelled' && (
              <Tooltip title="Remover"><IconButton size="small" onClick={() => onRemove(d.id)} sx={{ color: 'text.secondary' }}><Delete sx={{ fontSize: 15 }} /></IconButton></Tooltip>
            )}
          </Box>
        </Box>
      </CardContent>
    </Card>
  )
}
