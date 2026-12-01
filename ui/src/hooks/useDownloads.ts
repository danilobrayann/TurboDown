import { useCallback, useEffect, useRef, useState } from 'react'
import { api, type DownloadProgress } from '@/lib/api'

export type DlStatus =
  | 'pending' | 'downloading' | 'processing' | 'pausing'
  | 'paused' | 'complete' | 'error' | 'cancelled'

export interface DlItem {
  id: string
  url: string
  format: string
  isPlaylist: boolean
  playlistTitle?: string
  subs: boolean
  thumbnail: boolean
  sponsorblock: boolean
  mp3Quality: string
  speedLimit?: string | null
  status: DlStatus
  percent: number
  speed: string
  eta: string
  size: string
  message?: string
  errorDetails?: string
  title?: string
  filePath?: string
  targetFolder?: string
  currentItem?: number
  totalItems?: number
  notifiedComplete?: boolean
}

export interface DlPrefs {
  videoFormat: string
  audioFormat: string
}

export interface HistoryItem {
  url: string
  format: string
  isPlaylist?: boolean
  title: string
  filePath?: string
  targetFolder?: string
  date: number
}

const HISTORY_KEY = 'turbodown-download-history'
const HISTORY_MAX = 50
const FINAL = new Set<DlStatus>(['complete', 'error', 'cancelled', 'paused'])

const genId = () => `dl-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

function loadHistory(): HistoryItem[] {
  try { return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]') } catch { return [] }
}
function saveHistory(items: HistoryItem[]) {
  localStorage.setItem(HISTORY_KEY, JSON.stringify(items.slice(0, HISTORY_MAX)))
}

export function useDownloads() {
  const [items, setItems] = useState<DlItem[]>([])
  const [prefs, setPrefs] = useState<DlPrefs>({ videoFormat: '720p', audioFormat: 'mp3' })
  const [downloadPath, setDownloadPath] = useState('')
  const mapRef = useRef(new Map<string, DlItem>())
  const queueRef = useRef<string[]>([])
  const processingRef = useRef(false)
  const prefsRef = useRef(prefs)
  prefsRef.current = prefs
  const pathRef = useRef(downloadPath)
  pathRef.current = downloadPath

  const sync = useCallback(() => setItems([...mapRef.current.values()]), [])

  const update = useCallback((id: string, patch: Partial<DlItem>) => {
    const dl = mapRef.current.get(id)
    if (!dl) return
    Object.assign(dl, patch)
    sync()
  }, [sync])

  // ── Fila serial (port de processDownloadQueue) ──────────────────────────
  const processQueue = useCallback(async () => {
    if (processingRef.current) return
    processingRef.current = true
    try {
      while (queueRef.current.length) {
        const id = queueRef.current.shift()!
        const dl = mapRef.current.get(id)
        if (!dl || dl.status !== 'pending') continue
        update(id, { status: 'downloading', message: 'Iniciando download...' })
        try {
          const result: any = await api.downloadMedia({
            url: dl.url,
            format: dl.format,
            outputPath: pathRef.current,
            downloadId: id,
            downloadPlaylist: dl.isPlaylist,
            subs: dl.subs,
            thumbnail: dl.thumbnail,
            sponsorblock: dl.sponsorblock,
            mp3Quality: dl.mp3Quality,
            speedLimit: dl.speedLimit || undefined,
          })
          if (result?.paused) {
            update(id, { status: 'paused', message: 'Download pausado. O progresso parcial foi mantido.' })
          } else if (result?.cancelled) {
            update(id, { status: 'cancelled' })
          } else if (result?.success) {
            update(id, { status: 'complete', targetFolder: result.folder, filePath: result.file, percent: 100 })
            const history = loadHistory().filter((h) => h.url !== dl.url)
            history.unshift({
              url: dl.url, format: dl.format, isPlaylist: dl.isPlaylist,
              title: dl.playlistTitle || dl.title || dl.url,
              filePath: result.file, targetFolder: result.folder, date: Date.now(),
            })
            saveHistory(history)
          } else if (result && result.message) {
            update(id, { status: 'error', message: result.message })
          }
        } catch (error: any) {
          update(id, { status: 'error', message: error?.message || 'Falha no download' })
        }
      }
    } finally {
      processingRef.current = false
    }
  }, [update])

  // ── Progresso via IPC ────────────────────────────────────────────────────
  useEffect(() => {
    if (!api.on) return
    const handler = (data: DownloadProgress) => {
      if (!data?.downloadId) return
      const dl = mapRef.current.get(data.downloadId)
      if (!dl) return
      const patch: Partial<DlItem> = { ...data } as any
      if (data.percent !== undefined) patch.percent = Math.min(100, Math.round(data.percent))
      update(data.downloadId, patch)
      // Notificação de conclusão (uma vez por download)
      if (data.status === 'complete' && !dl.notifiedComplete) {
        dl.notifiedComplete = true
        try {
          new Notification('TurboDown', {
            body: dl.playlistTitle || data.title || 'Download concluído',
          })
        } catch {}
      }
    }
    api.on('download-progress', handler)
    return () => api.off?.('download-progress', handler)
  }, [update])

  // ── Init: prefs + path ───────────────────────────────────────────────────
  useEffect(() => {
    ;(async () => {
      try {
        const p = await api.getDownloadPreferences()
        if (p) setPrefs({ videoFormat: p.videoFormat || '720p', audioFormat: p.audioFormat || 'mp3' })
      } catch {}
      try {
        const p = await api.getDownloadPath()
        if (p) setDownloadPath(p)
      } catch {}
    })()
  }, [])

  // ── Ações ────────────────────────────────────────────────────────────────
  const resolveFormat = useCallback((f: string) => {
    if (f === 'default-audio') return prefsRef.current.audioFormat
    if (f === 'default-video') return prefsRef.current.videoFormat
    return f
  }, [])

  const startDownload = useCallback(async (
    url: string,
    formatKey: string,
    opts: { downloadPlaylist?: boolean; subs?: boolean; thumbnail?: boolean; sponsorblock?: boolean; mp3Quality?: string; playlistTitle?: string } = {},
  ) => {
    const u = (url || '').trim()
    if (!u) return null
    const format = resolveFormat(formatKey || 'default-video')
    const id = genId()
    const isPlaylist = (opts.downloadPlaylist ?? true) && (u.includes('list=') || u.includes('/playlist'))
    const dl: DlItem = {
      id, url: u, format, isPlaylist,
      playlistTitle: opts.playlistTitle,
      subs: !!opts.subs, thumbnail: !!opts.thumbnail, sponsorblock: !!opts.sponsorblock,
      mp3Quality: opts.mp3Quality || '320k',
      status: 'pending', percent: 0, speed: '', eta: '', size: '',
    }
    mapRef.current.set(id, dl)
    queueRef.current.push(id)
    sync()
    processQueue()
    return id
  }, [processQueue, resolveFormat, sync])

  const pause = useCallback((id: string) => {
    const dl = mapRef.current.get(id)
    if (!dl) return
    if (dl.status === 'pending') {
      queueRef.current = queueRef.current.filter((q) => q !== id)
      update(id, { status: 'paused', message: 'Aguardando retomada.' })
      return
    }
    if (dl.status !== 'downloading' && dl.status !== 'processing') return
    update(id, { status: 'pausing', message: 'Salvando progresso para retomar...' })
    api.pauseDownload?.(id).then((accepted: boolean) => {
      if (!accepted && mapRef.current.get(id)?.status === 'pausing') {
        update(id, { status: 'downloading', message: 'Não foi possível pausar este download.' })
      }
    }).catch(() => {})
  }, [update])

  const resume = useCallback((id: string) => {
    const dl = mapRef.current.get(id)
    if (!dl || dl.status !== 'paused') return
    dl.message = ''
    queueRef.current.unshift(id)
    update(id, { status: 'pending', message: 'Aguardando retomada...', percent: dl.percent })
    processQueue()
  }, [processQueue, update])

  const retry = useCallback((id: string) => {
    const dl = mapRef.current.get(id)
    if (!dl || dl.status !== 'error') return
    dl.message = ''
    dl.errorDetails = ''
    queueRef.current.unshift(id)
    update(id, { status: 'pending', percent: 0, message: 'Aguardando nova tentativa...' })
    processQueue()
  }, [processQueue, update])

  const cancel = useCallback((id: string) => {
    const dl = mapRef.current.get(id)
    if (!dl) return
    queueRef.current = queueRef.current.filter((q) => q !== id)
    api.cancelDownload?.(id).catch(() => {})
    update(id, { status: 'cancelled' })
  }, [update])

  const remove = useCallback((id: string) => {
    mapRef.current.delete(id)
    queueRef.current = queueRef.current.filter((q) => q !== id)
    sync()
  }, [sync])

  const clearFinished = useCallback(() => {
    for (const [id, dl] of mapRef.current) {
      if (FINAL.has(dl.status)) mapRef.current.delete(id)
    }
    sync()
  }, [sync])

  return {
    items, prefs, downloadPath, setDownloadPath,
    startDownload, pause, resume, retry, cancel, remove, clearFinished,
  }
}

// ── Histórico (localStorage compartilhado com a UI legada) ──────────────────
export function useHistory() {
  const [history, setHistory] = useState<HistoryItem[]>(() => loadHistory())
  const reload = useCallback(() => setHistory(loadHistory()), [])
  const clear = useCallback(() => { saveHistory([]); setHistory([]) }, [])
  return { history, reload, clear }
}
