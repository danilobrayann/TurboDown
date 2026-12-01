// Motor de downloads compartilhado — singleton fora do React.
// A aba Downloads e o "Baixar" da aba YouTube enfileiram na MESMA fila.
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

export interface DlPrefs { videoFormat: string; audioFormat: string }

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

export function loadHistory(): HistoryItem[] {
  try { return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]') } catch { return [] }
}
export function saveHistory(items: HistoryItem[]) {
  localStorage.setItem(HISTORY_KEY, JSON.stringify(items.slice(0, HISTORY_MAX)))
}

class DownloadEngine {
  items = new Map<string, DlItem>()
  queue: string[] = []
  prefs: DlPrefs = { videoFormat: '720p', audioFormat: 'mp3' }
  downloadPath = ''
  private processing = false
  private listeners = new Set<() => void>()
  private version = 0

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }
  getVersion = () => this.version
  private emit() { this.version++; this.listeners.forEach((f) => f()) }
  list(): DlItem[] { return [...this.items.values()] }

  private update(id: string, patch: Partial<DlItem>) {
    const dl = this.items.get(id)
    if (!dl) return
    Object.assign(dl, patch)
    this.emit()
  }

  private resolveFormat(f: string) {
    if (f === 'default-audio') return this.prefs.audioFormat
    if (f === 'default-video') return this.prefs.videoFormat
    return f
  }

  async init() {
    try {
      const p = await api.getDownloadPreferences()
      if (p) this.prefs = { videoFormat: p.videoFormat || '720p', audioFormat: p.audioFormat || 'mp3' }
    } catch {}
    try {
      const p = await api.getDownloadPath()
      if (p) this.downloadPath = p
    } catch {}
    // Progresso via IPC
    api.on?.('download-progress', (data: DownloadProgress) => {
      if (!data?.downloadId) return
      const dl = this.items.get(data.downloadId)
      if (!dl) return
      const patch = { ...data } as Partial<DlItem>
      if (data.percent !== undefined) patch.percent = Math.min(100, Math.round(data.percent))
      this.update(data.downloadId, patch)
      if (data.status === 'complete' && !dl.notifiedComplete) {
        dl.notifiedComplete = true
        try { new Notification('TurboDown', { body: dl.playlistTitle || data.title || 'Download concluído' }) } catch {}
      }
    })
  }

  private async processQueue() {
    if (this.processing) return
    this.processing = true
    try {
      while (this.queue.length) {
        const id = this.queue.shift()!
        const dl = this.items.get(id)
        if (!dl || dl.status !== 'pending') continue
        this.update(id, { status: 'downloading', message: 'Iniciando download...' })
        try {
          const result: any = await api.downloadMedia({
            url: dl.url,
            format: dl.format,
            outputPath: this.downloadPath,
            downloadId: id,
            downloadPlaylist: dl.isPlaylist,
            subs: dl.subs,
            thumbnail: dl.thumbnail,
            sponsorblock: dl.sponsorblock,
            mp3Quality: dl.mp3Quality,
            speedLimit: dl.speedLimit || undefined,
          })
          if (result?.paused) {
            this.update(id, { status: 'paused', message: 'Download pausado. O progresso parcial foi mantido.' })
          } else if (result?.cancelled) {
            this.update(id, { status: 'cancelled' })
          } else if (result?.success) {
            this.update(id, { status: 'complete', targetFolder: result.folder, filePath: result.file, percent: 100 })
            const history = loadHistory().filter((h) => h.url !== dl.url)
            history.unshift({
              url: dl.url, format: dl.format, isPlaylist: dl.isPlaylist,
              title: dl.playlistTitle || dl.title || dl.url,
              filePath: result.file, targetFolder: result.folder, date: Date.now(),
            })
            saveHistory(history)
          } else if (result && result.message) {
            this.update(id, { status: 'error', message: result.message })
          }
        } catch (error: any) {
          this.update(id, { status: 'error', message: error?.message || 'Falha no download' })
        }
      }
    } finally {
      this.processing = false
    }
  }

  async startDownload(
    url: string,
    formatKey: string,
    opts: { downloadPlaylist?: boolean; subs?: boolean; thumbnail?: boolean; sponsorblock?: boolean; mp3Quality?: string; playlistTitle?: string; speedLimit?: string } = {},
  ): Promise<string | null> {
    const u = (url || '').trim()
    if (!u) return null
    const format = this.resolveFormat(formatKey || 'default-video')
    const id = genId()
    const isPlaylist = (opts.downloadPlaylist ?? true) && (u.includes('list=') || u.includes('/playlist'))
    this.items.set(id, {
      id, url: u, format, isPlaylist,
      playlistTitle: opts.playlistTitle,
      subs: !!opts.subs, thumbnail: !!opts.thumbnail, sponsorblock: !!opts.sponsorblock,
      mp3Quality: opts.mp3Quality || '320k',
      speedLimit: opts.speedLimit || null,
      status: 'pending', percent: 0, speed: '', eta: '', size: '',
    })
    this.queue.push(id)
    this.emit()
    this.processQueue()
    return id
  }

  pause(id: string) {
    const dl = this.items.get(id)
    if (!dl) return
    if (dl.status === 'pending') {
      this.queue = this.queue.filter((q) => q !== id)
      this.update(id, { status: 'paused', message: 'Aguardando retomada.' })
      return
    }
    if (dl.status !== 'downloading' && dl.status !== 'processing') return
    this.update(id, { status: 'pausing', message: 'Salvando progresso para retomar...' })
    api.pauseDownload?.(id).then((accepted: boolean) => {
      if (!accepted && this.items.get(id)?.status === 'pausing') {
        this.update(id, { status: 'downloading', message: 'Não foi possível pausar este download.' })
      }
    }).catch(() => {})
  }

  resume(id: string) {
    const dl = this.items.get(id)
    if (!dl || dl.status !== 'paused') return
    dl.message = ''
    this.queue.unshift(id)
    this.update(id, { status: 'pending', message: 'Aguardando retomada...', percent: dl.percent })
    this.processQueue()
  }

  retry(id: string) {
    const dl = this.items.get(id)
    if (!dl || dl.status !== 'error') return
    dl.message = ''
    dl.errorDetails = ''
    this.queue.unshift(id)
    this.update(id, { status: 'pending', percent: 0, message: 'Aguardando nova tentativa...' })
    this.processQueue()
  }

  cancel(id: string) {
    const dl = this.items.get(id)
    if (!dl) return
    this.queue = this.queue.filter((q) => q !== id)
    api.cancelDownload?.(id).catch(() => {})
    this.update(id, { status: 'cancelled' })
  }

  remove(id: string) {
    this.items.delete(id)
    this.queue = this.queue.filter((q) => q !== id)
    this.emit()
  }

  clearFinished() {
    for (const [id, dl] of this.items) {
      if (FINAL.has(dl.status)) this.items.delete(id)
    }
    this.emit()
  }
}

export const downloadEngine = new DownloadEngine()
downloadEngine.init()
