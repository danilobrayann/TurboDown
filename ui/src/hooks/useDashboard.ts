import { useEffect, useRef, useState } from 'react'
import { api, type DownloadProgress, type NowPlaying, type TelegramUploadEvent } from '@/lib/api'
import { formatBytes } from '@/lib/format'

// ── Stats da nuvem ──────────────────────────────────────────────────────────
export function useCloudStats() {
  const [stats, setStats] = useState({ size: '—', count: '—' })
  useEffect(() => {
    let alive = true
    const load = async () => {
      try {
        const files = await api.telegramGetFiles()
        const cloud = (files || []).filter((f: any) => !f.trashDate)
        if (!alive) return
        setStats({
          size: formatBytes(cloud.reduce((a: number, f: any) => a + (f.size || 0), 0)),
          count: String(cloud.length),
        })
      } catch {}
    }
    load()
    api.on?.('telegram-files-changed', load)
    return () => { alive = false; api.off?.('telegram-files-changed', load) }
  }, [])
  return stats
}

// ── Downloads ativos (eventos download-progress do main) ────────────────────
const FINAL_STATES = new Set(['complete', 'completed', 'error', 'cancelled', 'paused'])
export function useActiveDownloads(): number {
  const [count, setCount] = useState(0)
  const mapRef = useRef(new Map<string, string>())
  useEffect(() => {
    if (!api.on) return
    const handler = (data: DownloadProgress) => {
      if (!data || !data.downloadId) return
      const m = mapRef.current
      if (FINAL_STATES.has(String(data.status || ''))) m.delete(data.downloadId)
      else m.set(data.downloadId, String(data.status || 'active'))
      setCount(m.size)
    }
    api.on('download-progress', handler)
    return () => api.off?.('download-progress', handler)
  }, [])
  return count
}

// ── Upload para a nuvem (port da lógica tgCloud do nuvem.js) ────────────────
export interface UploadState {
  active: boolean
  pct: number
  name: string
  title: string
}

export function useUploadProgress(): UploadState {
  const bag = useRef({
    bytesTotal: 0, bytesDone: 0, filesTotal: 0, filesDone: 0,
    inflight: {} as Record<string, { loaded: number; size: number }>,
    currentName: '', idleTimer: null as ReturnType<typeof setTimeout> | null,
  })
  const [state, setState] = useState<UploadState>({ active: false, pct: 0, name: '', title: '' })

  useEffect(() => {
    if (!api.on) return
    const b = bag.current
    const publish = () => {
      const inflightEntries = Object.values(b.inflight)
      const inflightBytes = inflightEntries.reduce((s, e) => s + (e.loaded || 0), 0)
      const inflightSize = inflightEntries.reduce((s, e) => s + (e.size || 0), 0)
      const active = b.filesTotal > b.filesDone || inflightEntries.length > 0
      const pct = b.bytesTotal > 0
        ? Math.min(100, Math.round(((b.bytesDone + inflightBytes) / b.bytesTotal) * 100))
        : inflightSize > 0
          ? Math.min(100, Math.round((inflightBytes / inflightSize) * 100))
          : 0
      setState({
        active,
        pct,
        name: b.currentName,
        title: b.filesTotal > 1 ? `Enviando ${b.filesDone + 1}/${b.filesTotal} arquivos` : 'Enviando para a nuvem',
      })
    }
    const reset = () => {
      if (b.idleTimer) clearTimeout(b.idleTimer)
      b.idleTimer = setTimeout(() => {
        b.bytesTotal = b.bytesDone = b.filesTotal = b.filesDone = 0
        b.inflight = {}
        b.currentName = ''
        publish()
      }, 4000)
    }
    const handler = (data: TelegramUploadEvent) => {
      if (!data) return
      if (data.type === 'start') {
        b.filesTotal++
        b.bytesTotal += data.size || 0
        b.currentName = data.fileName || ''
      } else if (data.type === 'progress') {
        const key = data.fileName || '_'
        b.inflight[key] = { loaded: data.loaded || 0, size: data.size || 0 }
        if (data.fileName) b.currentName = data.fileName
      } else if (data.type === 'done' || data.type === 'error') {
        b.filesDone++
        b.bytesDone += data.size || 0
        b.inflight = {}
        if (b.filesDone >= b.filesTotal) b.currentName = ''
        reset()
      }
      publish()
    }
    api.on('telegram-upload-event', handler)
    return () => api.off?.('telegram-upload-event', handler)
  }, [])

  return state
}

// ── Now playing (CustomEvent emitido por player.js) ─────────────────────────
export function useNowPlaying(): NowPlaying | null {
  const [track, setTrack] = useState<NowPlaying | null>(null)
  useEffect(() => {
    const handler = (e: Event) => setTrack((e as CustomEvent<NowPlaying>).detail)
    window.addEventListener('td-nowplaying', handler)
    return () => window.removeEventListener('td-nowplaying', handler)
  }, [])
  return track
}
