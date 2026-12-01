// Ponte com o preload do Electron — window.api expõe invoke/on/off
export const api = (window as any).api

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
}
