import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Cloud,
  RefreshCw,
  Settings as SettingsIcon,
  X,
} from 'lucide-react'
import { api } from '@/lib/api'
import { formatBytes } from '@/lib/format'

// ── Tipos ──────────────────────────────────────────────────────────────────
interface TgFile {
  id: string
  fileName: string
  title?: string
  size?: number
  date?: number
  folder?: string
  source?: string
  messageId?: number
  trashDate?: number
}
interface TgConfig {
  enabled?: boolean
  botToken?: string
  autoUpload?: boolean
  deleteAfterUpload?: boolean
  chatType?: string
  chatId?: string
}
interface UploadEvent {
  type: 'start' | 'progress' | 'done' | 'error'
  fileName?: string
  size?: number
  loaded?: number
}
type TgView = 'drive' | 'recent' | 'starred' | 'archived' | 'backups' | 'trash'

const VIEWS: { id: TgView; label: string; icon: string }[] = [
  { id: 'drive', label: 'Meu Drive', icon: '🗂️' },
  { id: 'recent', label: 'Recentes', icon: '🕐' },
  { id: 'starred', label: 'Estrelados', icon: '⭐' },
  { id: 'archived', label: 'Arquivados', icon: '🗄️' },
  { id: 'backups', label: 'Backups', icon: '💾' },
  { id: 'trash', label: 'Lixeira', icon: '🗑️' },
]
const TYPE_FILTERS = [
  { value: '', label: 'Todos tipos' },
  { value: 'img', label: '🖼️ Imagens' },
  { value: 'vid', label: '🎬 Vídeos' },
  { value: 'aud', label: '🎵 Áudios' },
  { value: 'zip', label: '🗜️ Compactados' },
  { value: 'doc', label: '📄 Documentos' },
]
const FOLDER_COLORS = ['#3b82f6', '#8b5cf6', '#ec4899', '#ef4444', '#f97316', '#eab308', '#22c55e', '#14b8a6', '#06b6d4', '#64748b']
const FOLDER_EMOJIS = ['📁', '🎵', '🎬', '🖼️', '📄', '🗜️', '📚', '💼', '🎮', '❤️', '⭐', '🗂️']
const IMG_EXT = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'svg', 'avif']
const AUD_EXT = ['mp3', 'm4a', 'ogg', 'opus', 'wav', 'flac', 'aac']
const VID_EXT = ['mp4', 'mkv', 'webm', 'mov', 'avi', 'm4v']
const ZIP_EXT = ['zip', 'rar', '7z', 'tar', 'tgz', 'gz']
const DOC_ALL = [...IMG_EXT, ...VID_EXT, ...AUD_EXT, ...ZIP_EXT]

function fileEmoji(name: string): string {
  const ext = (name.split('.').pop() || '').toLowerCase()
  if (AUD_EXT.includes(ext)) return '🎵'
  if (VID_EXT.includes(ext)) return '🎬'
  if (ZIP_EXT.includes(ext)) return '🗜️'
  if (IMG_EXT.includes(ext)) return '🖼️'
  if (ext === 'pdf') return '📕'
  if (['doc', 'docx', 'txt', 'rtf', 'odt'].includes(ext)) return '📝'
  if (['xls', 'xlsx', 'csv', 'ods'].includes(ext)) return '📊'
  if (['ppt', 'pptx', 'odp'].includes(ext)) return '📽️'
  if (['iso', 'img', 'dmg'].includes(ext)) return '💿'
  if (['apk', 'exe', 'msi'].includes(ext)) return '🤖'
  if (['js', 'ts', 'html', 'css', 'json', 'py', 'java', 'cpp', 'c', 'rs', 'go', 'php', 'rb', 'sql'].includes(ext)) return '💻'
  if (ext === 'torrent') return '🧲'
  if (['epub', 'mobi'].includes(ext)) return '📚'
  return '📄'
}
function previewKindOf(name: string): 'img' | 'aud' | 'vid' | null {
  const ext = (String(name || '').match(/\.[a-z0-9]+$/i) || [''])[0].slice(1).toLowerCase()
  if (IMG_EXT.includes(ext)) return 'img'
  if (AUD_EXT.includes(ext)) return 'aud'
  if (VID_EXT.includes(ext)) return 'vid'
  return null
}
const fileUrl = (p: string) => 'file:///' + String(p).replace(/\\/g, '/')

// ── Modal de input (window.prompt não existe no Electron) ────────────────────
function PromptModal({ message, def, onDone }: { message: string; def?: string; onDone: (v: string | null) => void }) {
  const [val, setVal] = useState(def || '')
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => { ref.current?.focus(); ref.current?.select() }, [])
  const done = (v: string | null) => onDone(v)
  return (
    <div className="tg-overlay" onClick={(e) => { if (e.target === e.currentTarget) done(null) }}>
      <div className="tg-prompt">
        <div className="tg-prompt-msg">{message}</div>
        <input ref={ref} className="tg-prompt-input" value={val} onChange={(e) => setVal(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') done(val); if (e.key === 'Escape') done(null) }} />
        <div className="tg-prompt-btns">
          <button className="tg-btn-primary" onClick={() => done(val)}>OK</button>
          <button className="tg-btn-ghost" onClick={() => done(null)}>Cancelar</button>
        </div>
      </div>
    </div>
  )
}

// ── Seletor de estilo da pasta (cor + emoji) ─────────────────────────────────
function StylePicker({ folderPath, currentIcon, onClose }: { folderPath: string; currentIcon: string; onClose: () => void }) {
  const pick = async (fn: () => Promise<any>) => { await fn(); onClose() }
  return (
    <div className="tg-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="tg-style-box">
        <div className="tg-style-title">Estilo da pasta</div>
        <div className="tg-style-colors">
          {FOLDER_COLORS.map((c) => (
            <button key={c} className="tg-color-dot" style={{ background: c }} title={c}
              onClick={() => pick(() => api.telegramSetFolderColor(folderPath, c))} />
          ))}
          <button className="tg-color-dot tg-color-none" title="Sem cor" onClick={() => pick(() => api.telegramSetFolderColor(folderPath, ''))}>✕</button>
        </div>
        <div className="tg-style-emojis">
          {FOLDER_EMOJIS.map((em) => (
            <button key={em} className={`tg-emoji-opt ${em === currentIcon ? 'active' : ''}`}
              onClick={() => pick(() => api.telegramSetFolderIcon(folderPath, em))}>{em}</button>
          ))}
        </div>
      </div>
    </div>
  )
}

// ── Preview de mídia (galeria / playlist com setas) ─────────────────────────
function PreviewModal({ file, allFiles, playlist, onClose, onDownload }: {
  file: TgFile
  allFiles: TgFile[]
  playlist?: TgFile[] | null
  onClose: () => void
  onDownload: (f: TgFile) => void
}) {
  const [cur, setCur] = useState<TgFile>(file)
  const [siblings, setSiblings] = useState<TgFile[]>([])
  const [idx, setIdx] = useState(-1)
  const [media, setMedia] = useState<{ kind: 'img' | 'aud' | 'vid' | null; url: string } | null>(null)
  const [error, setError] = useState('')
  const [dlPct, setDlPct] = useState(0)

  useEffect(() => {
    const k = previewKindOf(cur.fileName)
    if (!k) { setSiblings([]); setIdx(-1); return }
    const sibs = (playlist && playlist.length
      ? playlist.filter((x) => previewKindOf(x.fileName) === k)
      : allFiles
        .filter((x) => !x.trashDate && (x.folder || '') === (cur.folder || '') && previewKindOf(x.fileName) === k)
    ).sort((a, b) => (a.fileName || '').localeCompare(b.fileName || ''))
    setSiblings(sibs)
    setIdx(sibs.findIndex((x) => x.id === cur.id))
  }, [cur, allFiles, playlist])

  const nav = useCallback((dir: number) => {
    setIdx((i) => {
      if (siblings.length < 2) return i
      const ni = (i + dir + siblings.length) % siblings.length
      setCur(siblings[ni])
      return ni
    })
  }, [siblings])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      else if (e.key === 'ArrowLeft') nav(-1)
      else if (e.key === 'ArrowRight') nav(1)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [nav, onClose])

  useEffect(() => {
    let dead = false
    setMedia(null); setError(''); setDlPct(0)
    const kind0 = previewKindOf(cur.fileName)
    const onProg = (d: any) => {
      if (d && d.preview && d.fileName === cur.fileName && !d.finished && d.percent > 0) setDlPct(d.percent)
    }
    api.on?.('telegram-download-progress', onProg)
    ;(async () => {
      // Vídeo/áudio: tenta stream direto da nuvem (Range local, toca quase na hora)
      if ((kind0 === 'vid' || kind0 === 'aud') && api.telegramStreamUrl) {
        try {
          const sr = await api.telegramStreamUrl(cur.id)
          if (sr?.success && sr.url) { if (!dead) setMedia({ kind: kind0, url: sr.url }); return }
        } catch {}
      }
      const res: any = await api.telegramPreviewFile(cur.id)
      if (dead) return
      if (!res || !res.success) { setError(res?.message || 'Não foi possível pré-visualizar.'); return }
      const ext = (res.ext || '').toLowerCase()
      const k = kind0 || previewKindOf(cur.fileName) ||
        (AUD_EXT.includes(ext.replace('.', '')) ? 'aud' :
         VID_EXT.includes(ext.replace('.', '')) ? 'vid' :
         IMG_EXT.includes(ext.replace('.', '')) ? 'img' : null)
      setMedia({ kind: k, url: fileUrl(res.path) })
    })().finally(() => api.off?.('telegram-download-progress', onProg))
    return () => { dead = true; api.off?.('telegram-download-progress', onProg) }
  }, [cur])

  const multi = siblings.length > 1
  return (
    <div className="tg-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="tg-preview-box">
        <div className="tg-mv-top">
          <button className={`tg-mv-nav ${multi ? '' : 'invisible'}`} onClick={() => nav(-1)} title="Anterior">‹</button>
          <div className="tg-mv-title" title={cur.fileName}>{cur.fileName}</div>
          <button className={`tg-mv-nav ${multi ? '' : 'invisible'}`} onClick={() => nav(1)} title="Próximo">›</button>
        </div>
        <div className="tg-mv-body">
          {!media && !error && <div className="tg-empty">Baixando da nuvem...{dlPct > 0 ? ` ${dlPct}%` : ''}</div>}
          {error && (
            <div className="tg-empty">
              {error}
              <button className="tg-btn-primary" onClick={() => onDownload(cur)}>⬇ Baixar</button>
            </div>
          )}
          {media?.kind === 'aud' && <audio controls src={media.url} className="tg-mv-audio" onEnded={() => nav(1)} />}
          {media?.kind === 'vid' && <video controls src={media.url} className="tg-mv-video" onEnded={() => nav(1)} />}
          {media?.kind === 'img' && <img src={media.url} className="tg-mv-img" alt={cur.fileName} onClick={(e) => e.currentTarget.classList.toggle('zoom')} />}
          {media && !media.kind && (
            <div className="tg-empty">
              Pré-visualização não disponível para este tipo.
              <button className="tg-btn-primary" onClick={() => onDownload(cur)}>⬇ Baixar</button>
            </div>
          )}
        </div>
        {multi && <div className="tg-mv-counter">{idx + 1} / {siblings.length}</div>}
      </div>
    </div>
  )
}

// ── Componente principal ────────────────────────────────────────────────────
export function Nuvem() {
  const [files, setFiles] = useState<TgFile[]>([])
  const [foldersMeta, setFoldersMeta] = useState<{ icons: Record<string, string>; colors: Record<string, string>; favs: { folders: string[]; files: string[] }; folderList: string[] }>({ icons: {}, colors: {}, favs: { folders: [], files: [] }, folderList: [] })
  const [watchFolders, setWatchFolders] = useState<string[]>([])
  const [config, setConfig] = useState<TgConfig | null>(null)
  const [view, setView] = useState<TgView>('drive')
  const [folderPath, setFolderPath] = useState('')
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState('')
  const [sort, setSort] = useState('date')
  const [folderSort, setFolderSort] = useState('name')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [showConfig, setShowConfig] = useState(false)
  const [prompt, setPrompt] = useState<{ msg: string; def?: string; cb: (v: string | null) => void } | null>(null)
  const [styleFor, setStyleFor] = useState<string | null>(null)
  const [preview, setPreview] = useState<{ f: TgFile; list: TgFile[] | null } | null>(null)
  const [dropActive, setDropActive] = useState(false)
  const [uploadingFolder, setUploadingFolder] = useState(false)
  // Progresso do upload (eventos telegram-upload-event)
  const [cloud, setCloud] = useState({ pct: 0, label: 'Nuvem Telegram', hue: 210 })
  const cloudRef = useRef({ total: 0, done: 0, inflight: {} as Record<string, { loaded: number; size: number }>, name: '' })
  // Progresso do download da nuvem (eventos telegram-download-progress)
  const [dl, setDl] = useState({ pct: 0, label: '' })
  const wrapRef = useRef<HTMLDivElement>(null)

  const ask = useCallback((msg: string, def = '') => new Promise<string | null>((resolve) => {
    setPrompt({ msg, def, cb: resolve })
  }), [])

  const load = useCallback(async () => {
    try {
      const [all, icons, colors, favs, flist, wfolders, cfg] = await Promise.all([
        api.telegramGetFiles(), api.telegramGetFolderIcons?.(), api.telegramGetFolderColors?.(),
        api.telegramGetFavorites?.(), api.telegramGetFolders?.(), api.telegramGetWatchFolders?.(), api.getTelegramConfig?.(),
      ])
      setFiles(all || [])
      setFoldersMeta({
        icons: icons || {}, colors: colors || {},
        favs: favs || { folders: [], files: [] }, folderList: flist || [],
      })
      setWatchFolders(wfolders || [])
      setConfig(cfg || null)
    } catch { /* sem conexão */ }
  }, [])

  useEffect(() => { load() }, [load])
  useEffect(() => api.on?.('telegram-files-changed', load), [load])

  // Eventos de upload → barra de progresso da nuvem
  useEffect(() => api.on?.('telegram-upload-event', (d: UploadEvent) => {
    const c = cloudRef.current
    if (d.type === 'start') { c.total++; }
    else if (d.type === 'progress') { c.inflight[d.fileName || '_'] = { loaded: d.loaded || 0, size: d.size || 0 }; c.name = d.fileName || c.name }
    else if (d.type === 'done' || d.type === 'error') { c.done++; c.inflight = {} }
    const inflightBytes = Object.values(c.inflight).reduce((s, e) => s + e.loaded, 0)
    const inflightSize = Object.values(c.inflight).reduce((s, e) => s + e.size, 0)
    // Proporção por arquivos + fração do arquivo em andamento (como a UI legada)
    const frac = inflightSize > 0 ? inflightBytes / inflightSize : 0
    const pct2 = c.total > 0
      ? Math.min(100, Math.round(((c.done + (c.done < c.total ? frac : 0)) / c.total) * 100))
      : (inflightSize > 0 ? Math.round(frac * 100) : 0)
    const hue = 210 - (pct2 / 100) * 190
    setCloud({
      pct: pct2, hue,
      label: c.total > 0
        ? (c.done >= c.total ? `Concluído — ${c.done} arquivo(s)` : `Enviando ${c.done + 1}/${c.total}${c.name ? ` — ${c.name}` : ''}`)
        : (Object.keys(c.inflight).length ? `Enviando${c.name ? ` — ${c.name}` : ''} — ${pct2}%` : 'Nuvem Telegram'),
    })
  }), [])

  // Eventos de download → barra de progresso da nuvem
  useEffect(() => api.on?.('telegram-download-progress', (d: any) => {
    if (!d) return
    if (d.finished) {
      setDl({ pct: 100, label: `Concluído — ${d.fileName || 'arquivo'}` })
      setTimeout(() => setDl({ pct: 0, label: '' }), 4000)
      return
    }
    const pct = d.percent || 0
    const name = d.fileName ? ` — ${d.fileName}` : ''
    const label = d.total && d.total > 1
      ? `Baixando ${(d.done || 0) + 1}/${d.total}${name} — ${pct}%`
      : `Baixando${name} — ${pct}%`
    setDl({ pct, label })
  }), [])

  // ── Dados derivados ──
  const allFolderStrings = useMemo(() => {
    const s = new Set<string>()
    files.forEach((f) => { if (f.folder) s.add(f.folder) })
    foldersMeta.folderList.forEach((cf) => s.add(cf))
    return s
  }, [files, foldersMeta.folderList])

  const childrenFolders = useMemo(() => {
    const prefix = folderPath ? folderPath + '/' : ''
    const children = new Set<string>()
    allFolderStrings.forEach((fo) => {
      if (folderPath === '') children.add(fo.split('/')[0])
      else if (fo.startsWith(prefix)) {
        const seg = fo.slice(prefix.length).split('/')[0]
        if (seg) children.add(prefix + seg)
      }
    })
    return [...children]
  }, [allFolderStrings, folderPath])

  const folderStats = useCallback((fp: string) => {
    const fs = files.filter((f) => { const fo = f.folder || ''; return (fo === fp || fo.startsWith(fp + '/')) && !f.trashDate })
    return { count: fs.length, size: fs.reduce((a, f) => a + (f.size || 0), 0), recent: fs.reduce((a, f) => Math.max(a, f.date || 0), 0) }
  }, [files])

  const sortedFolders = useMemo(() => {
    const arr = [...childrenFolders]
    arr.sort((a, b) => {
      if (folderSort === 'size') return folderStats(b).size - folderStats(a).size
      if (folderSort === 'count') return folderStats(b).count - folderStats(a).count
      if (folderSort === 'recent') return folderStats(b).recent - folderStats(a).recent
      return a.localeCompare(b)
    })
    return arr
  }, [childrenFolders, folderSort, folderStats])

  const visibleFiles = useMemo(() => {
    const q = search.trim().toLowerCase()
    const favFileIds = new Set(foldersMeta.favs.files)
    const favFolders = foldersMeta.favs.folders
    let list: TgFile[]
    if (view === 'trash') list = files.filter((f) => f.trashDate)
    else if (view === 'starred') list = files.filter((f) => {
      if (f.trashDate) return false
      if (favFileIds.has(f.id)) return true
      const fo = f.folder || ''
      return favFolders.some((fp) => fo === fp || fo.startsWith(fp + '/'))
    })
    else if (view === 'recent') list = files.filter((f) => !f.trashDate)
    else if (view === 'archived') {
      const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000
      list = files.filter((f) => !f.trashDate && f.date && f.date < cutoff && !favFileIds.has(f.id))
    }
    else if (view === 'backups') list = files.filter((f) => !f.trashDate && f.source === 'watch')
    else if (q) list = files.filter((f) => !f.trashDate && ((f.fileName || '').toLowerCase().includes(q) || (f.title || '').toLowerCase().includes(q)))
    else list = files.filter((f) => !f.trashDate && (f.folder || '') === folderPath)

    if (typeFilter && view !== 'trash') {
      list = list.filter((f) => {
        const e = (f.fileName.split('.').pop() || '').toLowerCase()
        if (typeFilter === 'img') return IMG_EXT.includes(e)
        if (typeFilter === 'vid') return VID_EXT.includes(e)
        if (typeFilter === 'aud') return AUD_EXT.includes(e)
        if (typeFilter === 'zip') return ZIP_EXT.includes(e)
        if (typeFilter === 'doc') return !DOC_ALL.includes(e)
        return true
      })
    }
    const arr = [...list]
    arr.sort((a, b) => {
      if (sort === 'name') return (a.fileName || '').localeCompare(b.fileName || '')
      if (sort === 'size') return (b.size || 0) - (a.size || 0)
      if (sort === 'type') return (a.fileName || '').split('.').pop()!.localeCompare((b.fileName || '').split('.').pop()!)
      return new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime()
    })
    return arr
  }, [files, view, folderPath, search, typeFilter, sort, foldersMeta.favs])

  const storage = useMemo(() => {
    const used = files.filter((f) => !f.trashDate).reduce((a, f) => a + (f.size || 0), 0)
    const count = files.filter((f) => !f.trashDate).length
    return { used, count }
  }, [files])

  const setViewSafe = (v: TgView) => {
    setView(v)
    if (v !== 'drive') setFolderPath('')
    if (v === 'trash' || v === 'backups') setFolderPath('')
    setSelected(new Set())
  }

  // ── Ações ──
  const downloadFile = async (f: TgFile) => {
    const r = await api.telegramDownloadFile(f.id)
    if (r?.success) alert(`Salvo em: ${r.path}`)
    else if (!r?.canceled) alert(r?.message || 'Falha')
  }
  const shareFile = async (f: TgFile) => {
    const cfg = config || await api.getTelegramConfig?.()
    if (cfg && (cfg.chatType === 'group' || cfg.chatType === 'supergroup')) {
      const internal = String(cfg.chatId || '').replace(/^-100/, '')
      const link = `https://t.me/c/${internal}/${f.messageId}`
      try { await navigator.clipboard.writeText(link); alert('Link copiado!') } catch { window.prompt('Copie o link:', link) }
    } else {
      alert('Links públicos só funcionam quando os arquivos estão em um GRUPO do Telegram.\nPara compartilhar, mova os arquivos para uma pasta e envie /start no grupo do bot.')
    }
  }
  const bulkMove = async () => {
    const dest = await ask('Mover para a pasta (vazio = Sem pasta):')
    if (dest === null) return
    await api.telegramMoveFiles([...selected], dest.trim())
    setSelected(new Set()); load()
  }
  const bulkTrash = async () => {
    if (!confirm(`Mover ${selected.size} arquivo(s) para a lixeira?`)) return
    for (const id of [...selected]) await api.telegramDeleteFile(id)
    setSelected(new Set()); load()
  }

  // Drag & drop de arquivos/pastas do PC (mantém estrutura de subpastas)
  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault(); setDropActive(false)
    const items = e.dataTransfer.items
    const groups: { name: string; files: { path: string; rel: string }[] }[] = []
    const readDir = (entry: any, base: string, out: { path: string; rel: string }[]): Promise<void> => new Promise((resolve) => {
      const reader = entry.createReader()
      const batch = () => reader.readEntries((entries: any[]) => {
        if (!entries.length) return resolve()
        let pending = entries.length
        const next = () => { if (--pending === 0) batch() }
        for (const en of entries) {
          if (en.isFile) {
            en.file((file: File) => {
              const p = api.tdGetPathForFile?.(file)
              if (p) out.push({ path: p, rel: (en.fullPath || '').startsWith(base) ? en.fullPath.slice(base.length) : (en.fullPath || '') })
              next()
            }, next)
          } else if (en.isDirectory) {
            readDir(en, base, out).then(next)
          } else next()
        }
      })
      batch()
    })
    for (let i = 0; i < items.length; i++) {
      const entry: any = items[i].webkitGetAsEntry?.()
      if (!entry) continue
      if (entry.isFile) {
        entry.file((file: File) => {
          const p = api.tdGetPathForFile?.(file)
          if (p) groups.push({ name: '', files: [{ path: p, rel: '' }] })
        })
      } else if (entry.isDirectory) {
        const fs: { path: string; rel: string }[] = []
        await readDir(entry, entry.fullPath, fs)
        if (fs.length) groups.push({ name: entry.name, files: fs })
      }
    }
    if (!groups.length) {
      for (const f of Array.from(e.dataTransfer.files)) {
        const p = api.tdGetPathForFile?.(f)
        if (p) groups.push({ name: '', files: [{ path: p, rel: '' }] })
      }
    }
    if (!groups.length) { alert('Não foi possível ler os itens soltos.'); return }
    const res = await api.telegramUploadDropped(groups, folderPath)
    if (res?.message && !res.success) alert(res.message)
    else if (res) alert(`Upload concluído: ${res.ok} enviado(s), ${res.fail} falha(s)`)
    load()
  }

  const cloudPct = cloud.pct
  const cloudHue = cloud.hue

  return (
    <div ref={wrapRef}
      className={`tg-wrap ${dropActive ? 'tg-drop-active' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setDropActive(true) }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDropActive(false) }}
      onDrop={onDrop}>

      {/* Header */}
      <div className="tg-header">
        <h2 className="tg-title">☁️ Nuvem Telegram</h2>
        <button className="tg-btn-ghost" onClick={() => setShowConfig(true)}><SettingsIcon size={13} /> Configurações</button>
      </div>

      {/* Progresso do upload */}
      <div className="tg-cloud-card">
        <div className="tg-cloud-head">
          <Cloud size={18} className="text-sky-400" />
          <div className="tg-cloud-info">
            <div className="tg-cloud-label">{cloud.label}</div>
            <div className="tg-cloud-bar">
              <div className="tg-cloud-fill" style={{ width: `${cloudPct}%`, background: `linear-gradient(90deg, hsl(${cloudHue},85%,55%), hsl(${cloudHue + 40},90%,60%))` }} />
            </div>
          </div>
          <span className="tg-cloud-pct">{cloudPct}%</span>
        </div>
        {dl.label && (
          <div style={{ marginTop: 8 }}>
            <div className="tg-cloud-label">{dl.label}</div>
            <div className="tg-cloud-bar">
              <div className="tg-cloud-fill" style={{ width: `${dl.pct}%`, background: 'linear-gradient(90deg, hsl(160,85%,55%), hsl(200,90%,60%))' }} />
            </div>
          </div>
        )}
        <div className="tg-cloud-actions">
          <button className="tg-btn-secondary" onClick={async () => {
            const r = await api.telegramPickUploadFile(folderPath)
            if (r?.message) alert(r.message); else if (r?.success) load()
          }}>📄 Enviar arquivo</button>
          <button className="tg-btn-secondary" disabled={uploadingFolder} onClick={async () => {
            setUploadingFolder(true)
            try {
              const r = await api.telegramPickUploadFolder(folderPath)
              if (r?.success && r.total !== undefined) { alert(`${r.uploaded} enviado(s), ${r.failed} falha(s) de ${r.total} arquivo(s).`); load() }
              else if (r?.message) alert(r.message)
            } finally { setUploadingFolder(false) }
          }}>{uploadingFolder ? '⏳ Enviando...' : '📁 Enviar pasta'}</button>
          <button className="tg-btn-ghost" onClick={async () => {
            const r = await api.telegramPickWatchFolder()
            if (r?.folders) setWatchFolders(r.folders); else if (r?.message) alert(r.message)
          }}>＋ Pasta vigiada</button>
          <button className="tg-btn-ghost" title="Atualizar" onClick={load}><RefreshCw size={13} /></button>
        </div>
        {watchFolders.length > 0 && (
          <div className="tg-watch-list">
            {watchFolders.map((f) => (
              <div key={f} className="tg-watch-row">
                <span className="tg-watch-path" title={f}>📁 {f}</span>
                <button className="tg-btn-ghost tg-xs" title="Remover" onClick={async () => {
                  await api.telegramRemoveWatchFolder(f)
                  setWatchFolders(await api.telegramGetWatchFolders() || [])
                }}><X size={11} /></button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Painel de arquivos */}
      <div className="tg-panel">
        <div className="tg-files-header">
          <span className="tg-files-title">☁️ Arquivos na nuvem</span>
          <div className="tg-tools">
            <input className="tg-search" placeholder="🔍 Buscar..." value={search} onChange={(e) => setSearch(e.target.value)} />
            <select className="tg-sort" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
              {TYPE_FILTERS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
            <select className="tg-sort" value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="date">Recentes</option>
              <option value="name">Nome</option>
              <option value="size">Tamanho</option>
            </select>
            <select className="tg-sort" value={folderSort} onChange={(e) => setFolderSort(e.target.value)} title="Ordenar pastas">
              <option value="name">Pastas: Nome</option>
              <option value="size">Pastas: Tamanho</option>
              <option value="count">Pastas: Itens</option>
              <option value="recent">Pastas: Recentes</option>
            </select>
            <button className="tg-btn-ghost tg-xs" title="Backup do índice na nuvem" onClick={async () => {
              const r = await api.telegramBackupIndex()
              if (r?.success) alert('Índice da nuvem salvo no Telegram (turbodown-indice.json).')
              else alert(r?.message || 'Falha ao salvar índice')
            }}>💾</button>
            <button className="tg-btn-ghost tg-xs" title="Limpar índice" onClick={async () => {
              if (!confirm('Limpar o índice local? Os arquivos continuam no Telegram, mas saem desta lista.')) return
              await api.telegramClearIndex(); load()
            }}>🧹</button>
          </div>
        </div>

        <div className="tg-drive-layout">
          {/* Sidebar de views */}
          <aside className="tg-sidebar">
            {VIEWS.map((v) => (
              <button key={v.id} className={`tg-side-item ${view === v.id ? 'active' : ''}`} onClick={() => setViewSafe(v.id)}>
                <span className="tg-side-ico">{v.icon}</span> {v.label}
              </button>
            ))}
          </aside>

          <div className="tg-drive-main">
            {/* Breadcrumb */}
            {view === 'drive' && (
              <div className="tg-breadcrumb">
                <button className={`tg-bc-seg ${folderPath === '' ? 'active' : ''}`} onClick={() => { setFolderPath(''); setView('drive') }}>🏠 Nuvem</button>
                {folderPath.split('/').filter(Boolean).map((seg, i, arr) => {
                  const p = arr.slice(0, i + 1).join('/')
                  return (
                    <span key={p} className="tg-bc-wrap">
                      <span className="tg-bc-sep"> › </span>
                      <button className={`tg-bc-seg ${p === folderPath ? 'active' : ''}`} onClick={() => { setFolderPath(p); setView('drive') }}>{seg}</button>
                    </span>
                  )
                })}
              </div>
            )}

            {/* Cards de pastas */}
            {view === 'drive' && (
              <div className="tg-folders-bar">
                <div className={`tg-folder-card ${folderPath === '' ? 'active' : ''}`}
                  onClick={() => { setFolderPath(''); setView('drive') }}>
                  <div className="tg-fc-icon">🏠</div>
                  <div className="tg-fc-name">Início</div>
                  <div className="tg-fc-sub">{files.filter((f) => !f.trashDate).length} itens</div>
                </div>
                {sortedFolders.map((cp) => {
                  const seg = cp.split('/').pop()!
                  const icon = foldersMeta.icons[cp] || '📁'
                  const color = foldersMeta.colors[cp]
                  const countUnder = files.filter((f) => { const fo = f.folder || ''; return fo === cp || fo.startsWith(cp + '/') }).length
                  return (
                    <div key={cp}
                      className={`tg-folder-card ${folderPath === cp ? 'active' : ''}`}
                      style={color ? ({ '--fc-color': color } as React.CSSProperties) : undefined}
                      draggable
                      onDragStart={(e) => e.dataTransfer.setData('application/x-tg-folder', cp)}
                      onDragOver={(e) => { e.preventDefault(); e.currentTarget.classList.add('tg-drop-target') }}
                      onDragLeave={(e) => e.currentTarget.classList.remove('tg-drop-target')}
                      onDrop={async (e) => {
                        e.preventDefault(); e.stopPropagation(); e.currentTarget.classList.remove('tg-drop-target')
                        if (e.dataTransfer.files?.length) {
                          const paths = Array.from(e.dataTransfer.files)
                            .map((f) => api.tdGetPathForFile?.(f))
                            .filter((p): p is string => !!p)
                          if (paths.length) { await api.telegramUploadDropped([{ name: '', files: paths.map((p: string) => ({ path: p, rel: '' })) }], cp); load() }
                          return
                        }
                        const fid = e.dataTransfer.getData('application/x-tg-file')
                        const fdrop = e.dataTransfer.getData('application/x-tg-folder')
                        if (fid) { await api.telegramMoveFile(fid, cp); load() }
                        else if (fdrop && fdrop !== cp && !cp.startsWith(fdrop + '/')) {
                          const r = await api.telegramMoveFolder(fdrop, cp)
                          if (r?.success) load(); else if (r?.message) alert(r.message)
                        }
                      }}
                      onClick={() => { setFolderPath(cp); setView('drive') }}>
                      <div className="tg-fc-icon">{icon}</div>
                      <div className="tg-fc-name" title={`Pasta: ${cp}`}>{seg}</div>
                      <div className="tg-fc-sub">{countUnder} itens</div>
                      <div className="tg-fc-actions" onClick={(e) => e.stopPropagation()}>
                        <button className="tg-folder-act" title="Baixar pasta como .zip" onClick={async () => {
                          const r = await api.telegramDownloadFolder(cp)
                          if (r?.success) alert(`Pasta salva em:\n${r.path}`); else if (!r?.canceled) alert(r?.message || 'Falha')
                        }}>⬇</button>
                        <button className="tg-folder-act" title="Renomear" onClick={async () => {
                          const nn = await ask('Novo nome:', seg)
                          if (nn?.trim()) { await api.telegramRenameFolder(cp, cp.slice(0, cp.length - seg.length) + nn.trim()); load() }
                        }}>✎</button>
                        <button className="tg-folder-act" title="Estilo (cor/ícone)" onClick={() => setStyleFor(cp)}>🎨</button>
                        <button className="tg-folder-act" title="Favoritar" onClick={async () => { await api.telegramToggleFavorite('folder', cp); load() }}>
                          {foldersMeta.favs.folders.includes(cp) ? '★' : '☆'}
                        </button>
                        <button className="tg-folder-act tg-danger" title="Excluir pasta" onClick={async () => {
                          if (confirm(`Excluir "${cp}" e todos os arquivos?`)) {
                            await api.telegramDeleteFolder(cp)
                            if (folderPath.startsWith(cp)) setFolderPath('')
                            load()
                          }
                        }}>🗑</button>
                      </div>
                    </div>
                  )
                })}
                {/* Favoritos + Lixeira + Nova pasta */}
                <div className={`tg-folder-card ${(view as string) === 'starred' ? 'active' : ''}`}
                  onClick={() => setViewSafe((view as string) === 'starred' ? 'drive' : 'starred')}>
                  <div className="tg-fc-icon">⭐</div>
                  <div className="tg-fc-name">Favoritos</div>
                  <div className="tg-fc-sub">{foldersMeta.favs.folders.length + foldersMeta.favs.files.length} itens</div>
                </div>
                <div className={`tg-folder-card ${(view as string) === 'trash' ? 'active' : ''}`}
                  onClick={() => setViewSafe((view as string) === 'trash' ? 'drive' : 'trash')}>
                  <div className="tg-fc-icon">🗑️</div>
                  <div className="tg-fc-name">Lixeira</div>
                  <div className="tg-fc-sub">{files.filter((f) => f.trashDate).length} itens</div>
                </div>
                <div className="tg-folder-card tg-folder-new"
                  onClick={async () => {
                    const name = await ask(`Nome da nova pasta:${folderPath ? ` (em ${folderPath})` : ''}`)
                    if (!name?.trim()) return
                    const full = folderPath ? `${folderPath}/${name.trim()}` : name.trim()
                    const res = await api.telegramCreateFolder(full)
                    if (res?.success) load(); else alert(res?.message || 'Falha ao criar pasta')
                  }}>
                  <div className="tg-fc-icon">＋</div>
                  <div className="tg-fc-name">Nova pasta</div>
                  <div className="tg-fc-sub">criar</div>
                </div>
              </div>
            )}

            {/* Lista de arquivos */}
            <div className="tg-files-list">
              {visibleFiles.length === 0 && (
                <div className="tg-empty">
                  {view === 'trash' ? 'Lixeira vazia.' : search ? 'Nenhum arquivo encontrado.' : 'Nenhum arquivo nesta pasta.'}
                </div>
              )}
              {visibleFiles.map((f) => {
                const inTrash = view === 'trash'
                const isSel = selected.has(f.id)
                const kind = previewKindOf(f.fileName)
                const srcLabel = f.source === 'download' ? 'Download' : f.source === 'watch' ? 'Pasta vigiada' : 'Manual'
                const folderLabel = f.folder && !search ? '' : (f.folder ? ` • 📁 ${f.folder}` : '')
                return (
                  <div key={f.id}
                    className={`tg-file-row ${isSel ? 'selected' : ''} ${kind ? 'tg-previewable-row' : ''}`}
                    draggable={!inTrash}
                    onDragStart={(e) => { e.dataTransfer.setData('application/x-tg-file', f.id); e.dataTransfer.effectAllowed = 'move' }}
                    onClick={(e) => {
                      if (kind && !(e.target as HTMLElement).closest('button, input, a, .tg-row-acts')) setPreview({ f, list: null })
                    }}>
                    {!inTrash && (
                      <input type="checkbox" className="tg-row-check" checked={isSel}
                        onClick={(e) => e.stopPropagation()}
                        onChange={() => {
                          const s = new Set(selected)
                          if (isSel) s.delete(f.id); else s.add(f.id)
                          setSelected(s)
                        }} />
                    )}
                    <span className="tg-file-icon">{fileEmoji(f.fileName)}</span>
                    <div className="tg-file-info">
                      <div className="tg-file-name" title={kind ? 'Clique para pré-visualizar' : undefined}
                        onClick={(e) => { e.stopPropagation(); if (kind) setPreview({ f, list: null }) }}>{f.fileName}</div>
                      <div className="tg-file-meta">
                        {formatBytes(f.size || 0)} • {new Date(f.date || 0).toLocaleDateString('pt-BR')} • {srcLabel}{folderLabel}
                      </div>
                    </div>
                    <div className="tg-row-acts">
                      {inTrash ? (
                        <>
                          <button className="tg-btn-ghost tg-xs" title="Restaurar" onClick={async (e) => { e.stopPropagation(); await api.telegramRestoreFile(f.id); load() }}>↩</button>
                          <button className="tg-btn-ghost tg-xs tg-danger" title="Excluir para sempre" onClick={async (e) => {
                            e.stopPropagation()
                            if (confirm(`Excluir "${f.fileName}" permanentemente?`)) { await api.telegramDeleteForever(f.id); load() }
                          }}>✖</button>
                        </>
                      ) : (
                        <>
                          {kind && <button className="tg-btn-ghost tg-xs" title="Pré-visualizar" onClick={(e) => { e.stopPropagation(); setPreview({ f, list: null }) }}>👁</button>}
                          <button className="tg-btn-ghost tg-xs" title="Baixar da nuvem" onClick={(e) => { e.stopPropagation(); downloadFile(f) }}>⬇</button>
                          <button className="tg-btn-ghost tg-xs" title="Favoritar" onClick={async (e) => { e.stopPropagation(); await api.telegramToggleFavorite('file', f.id); load() }}>
                            {foldersMeta.favs.files.includes(f.id) ? '★' : '☆'}
                          </button>
                          <button className="tg-btn-ghost tg-xs" title="Copiar link do Telegram" onClick={(e) => { e.stopPropagation(); shareFile(f) }}>🔗</button>
                          <button className="tg-btn-ghost tg-xs tg-danger" title="Mover para lixeira" onClick={async (e) => {
                            e.stopPropagation()
                            await api.telegramDeleteFile(f.id)
                            setSelected((s) => { const n = new Set(s); n.delete(f.id); return n })
                            load()
                          }}>🗑</button>
                        </>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Barra de armazenamento */}
            <div className="tg-storage-bar">
              <div className="tg-storage-head"><span>☁️ Armazenamento</span><span>{formatBytes(storage.used)}</span></div>
              <div className="tg-storage-sub">{storage.count} arquivo(s) na nuvem • sem limite fixo</div>
            </div>
          </div>
        </div>
      </div>

      {/* Barra de ações em massa */}
      {selected.size > 0 && (
        <div className="tg-bulkbar">
          <span className="tg-bulk-count">{selected.size} selecionado(s)</span>
          <button className="tg-btn-secondary tg-xs" onClick={() => {
            const media = files.filter((f) => selected.has(f.id) && previewKindOf(f.fileName))
            if (media.length) setPreview({ f: media[0], list: media })
          }}>▶ Assistir</button>
          <button className="tg-btn-secondary tg-xs" onClick={bulkMove}>📁 Mover</button>
          <button className="tg-btn-secondary tg-xs" onClick={bulkTrash}>🗑 Lixeira</button>
          <button className="tg-btn-ghost tg-xs" onClick={() => setSelected(new Set())}><X size={11} /></button>
        </div>
      )}

      {/* Modal de configurações da nuvem */}
      {showConfig && (
        <div className="tg-overlay" onClick={(e) => { if (e.target === e.currentTarget) setShowConfig(false) }}>
          <div className="tg-config-box">
            <div className="tg-config-head">
              <span>Configurações da nuvem</span>
              <button className="tg-btn-ghost tg-xs" onClick={() => setShowConfig(false)}><X size={12} /></button>
            </div>
            <div className="tg-config-grid">
              <label className="tg-check"><input type="checkbox" checked={!!config?.enabled}
                onChange={async (e) => { const c = { ...config, enabled: e.target.checked }; setConfig(c); await api.saveTelegramConfig({ ...c, botToken: c.botToken || '' }) }} />
                Habilitar upload automático</label>
              <label className="tg-label">Token do Bot</label>
              <input className="tg-input" placeholder="Cole o token do @BotFather" value={config?.botToken || ''}
                onChange={(e) => setConfig({ ...config, botToken: e.target.value })}
                onBlur={async () => { if (config) await api.saveTelegramConfig({ ...config, botToken: (config.botToken || '').trim() }) }} />
              <label className="tg-label">Status de conexão</label>
              <span className={`tg-status ${config?.chatId ? 'ok' : ''}`}>{config?.chatId ? 'Conectado' : 'Não conectado'}</span>
              <div className="tg-config-btns">
                <button className="tg-btn-primary" onClick={async () => {
                  if (!config?.botToken?.trim()) { alert('Cole o token do bot primeiro.'); return }
                  await api.saveTelegramConfig({ ...config, enabled: true })
                  const r = await api.startTelegramWait()
                  if (!r?.success) alert(r?.message || 'Falha ao iniciar espera')
                }}>Conectar com Telegram</button>
                <button className="tg-btn-ghost" onClick={() => api.cancelTelegramWait?.()}>Cancelar</button>
              </div>
              <label className="tg-check"><input type="checkbox" checked={!!config?.autoUpload}
                onChange={async (e) => { const c = { ...config, autoUpload: e.target.checked }; setConfig(c); await api.saveTelegramConfig({ ...c, botToken: c.botToken || '' }) }} />
                Enviar downloads automaticamente</label>
              <label className="tg-check"><input type="checkbox" checked={!!config?.deleteAfterUpload}
                onChange={async (e) => { const c = { ...config, deleteAfterUpload: e.target.checked }; setConfig(c); await api.saveTelegramConfig({ ...c, botToken: c.botToken || '' }) }} />
                Deletar arquivo local após upload (modo nuvem)</label>
            </div>
            <button className="tg-btn-primary" style={{ marginTop: 14 }} onClick={() => setShowConfig(false)}>Fechar</button>
          </div>
        </div>
      )}

      {/* Modal de prompt */}
      {prompt && (() => { const p = prompt; return <PromptModal message={p.msg} def={p.def} onDone={(v) => { p.cb(v); setPrompt(null) }} /> })()}

      {/* Seletor de estilo da pasta */}
      {styleFor && <StylePicker folderPath={styleFor} currentIcon={foldersMeta.icons[styleFor] || '📁'}
        onClose={() => { setStyleFor(null); load() }} />}

      {/* Preview de mídia */}
      {preview && <PreviewModal file={preview.f} playlist={preview.list} allFiles={files} onClose={() => setPreview(null)} onDownload={downloadFile} />}
    </div>
  )
}
