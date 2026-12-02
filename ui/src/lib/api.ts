// Ponte com o preload do Electron — window.api expõe invoke/on/off.
// Fora do Electron (dev server no browser) vira proxy de no-ops pra não quebrar.
const rawApi: any = (window as any).api
const noop = () => Promise.resolve(null)
export const api: any = rawApi ?? new Proxy({}, {
  get: (_t, prop) => (prop === 'on' || prop === 'off' ? () => {} : noop),
})

export interface DownloadProgress {
  downloadId: string
  percent?: number
  speed?: string
  eta?: string
  size?: number
  status?: string
  message?: string
  title?: string
  [k: string]: any
}

export interface TelegramUploadEvent {
  type: 'start' | 'progress' | 'done' | 'error'
  fileName?: string
  size?: number
  loaded?: number
  [k: string]: any
}

export interface NowPlaying {
  title: string
  artist: string
  cover: string
  coverHQ: string
  videoId?: string
  playing?: boolean
}
