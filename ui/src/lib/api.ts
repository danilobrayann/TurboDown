// Ponte com o preload do Electron — window.api expõe invoke/on/off.
// Fora do Electron (dev server no browser) vira proxy de no-ops pra não quebrar.
import type { Theme } from '@/lib/theme'

const rawApi: any = (window as any).api
const noop = () => Promise.resolve(null)

// ── Tipos dos payloads IPC ──────────────────────────────────────────────────

export interface DownloadMediaOptions {
  url: string
  format: string
  outputPath?: string
  downloadId?: string
  downloadPlaylist?: boolean
  subs?: boolean
  thumbnail?: boolean
  sponsorblock?: boolean
  mp3Quality?: string
  speedLimit?: string
  playlistItems?: string
}

export interface DownloadMediaResult {
  success?: boolean
  paused?: boolean
  cancelled?: boolean
  file?: string
  folder?: string
  message?: string
}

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

export interface TelegramFile {
  id: string
  fileName?: string
  title?: string
  size?: number
  date?: number
  folder?: string
  mimeType?: string
  [k: string]: any
}

export interface ScheduleItem {
  id: string
  url: string
  format?: string
  time?: string
  enabled?: boolean
  [k: string]: any
}

export interface GoogleShieldStatus {
  enabled: boolean
  blockedCount?: number
  [k: string]: any
}

export interface AppUpdateStatus {
  status?: 'idle' | 'checking' | 'available' | 'downloading' | 'ready' | 'error'
  version?: string
  progress?: number
  message?: string
  [k: string]: any
}

// Mapa canal → payload dos eventos main → renderer
export interface IpcEvents {
  'download-progress': DownloadProgress
  'app-update-status': AppUpdateStatus
  'google-shield-status': GoogleShieldStatus
  'window-maximized': boolean
  'telegram-upload-status': any
  'telegram-login-success': any
  'telegram-login-timeout': any
  'telegram-upload-event': TelegramUploadEvent
  'telegram-files-changed': any
  'telegram-download-progress': any
}

// ── Contrato da API ─────────────────────────────────────────────────────────
// Métodos agrupados por domínio. Assinaturas seguem o preload.js;
// payloads complexos ficam `any` até serem tipados um a um.

export interface YtVideo {
  id: string
  title: string
  channel: string
  views: string
  length: string
  published: string
  thumb: string
}

export interface YtFeedResult {
  success: boolean
  videos: YtVideo[]
  message?: string
}

export interface AppIconVariant {
  variantId: string
  variants: { id: string; name: string; color: string; glow: string }[]
  relativePng?: string
}

export interface Api {
  // Window controls
  minimizeWindow(): void
  maximizeWindow(): void
  closeWindow(): void

  // Theme / aparência
  getTheme(): Promise<Theme | null>
  saveTheme(theme: Theme): Promise<any>
  getAppIconVariant(): Promise<AppIconVariant | null>
  setAppIconVariant(variantId: string): Promise<any>

  // Download path / preferências
  getDownloadPath(): Promise<string | null>
  setDownloadPath(path?: string): Promise<any>
  getDownloadSpace(): Promise<any>
  selectBackgroundImage(): Promise<string | null>
  getDownloadPreferences(): Promise<{ videoFormat?: string; audioFormat?: string } | null>
  saveDownloadPreferences(prefs: any): Promise<any>
  checkDownloadTools(): Promise<any>
  updateYtDlp(): Promise<any>
  getFfmpegPath(): Promise<string | null>
  getYtDlpPath(): Promise<string | null>
  getCustomUserAgent(): Promise<string | null>
  setCustomUserAgent(userAgent: string): Promise<any>
  getDownloadAdvanced(): Promise<any>
  saveDownloadAdvanced(options: any): Promise<any>

  // Download media
  downloadMedia(opts: DownloadMediaOptions): Promise<DownloadMediaResult | null>
  pauseDownload(id: string): Promise<boolean>
  cancelDownload(id: string): Promise<any>
  inspectPlaylist(url: string): Promise<any>

  // YouTube feed/busca (Innertube)
  ytFeed(): Promise<YtFeedResult>
  ytSearch(query: string): Promise<YtFeedResult>
  ytTrending(): Promise<YtFeedResult>

  // Arquivos / pastas
  openFile(path: string): Promise<any>
  openFolder(path: string): Promise<any>
  revealPath(path: string): Promise<any>
  openCategoryFolder(category: string, basePath?: string): Promise<any>
  openCategoryFolder(opts: { category: string; basePath?: string }): Promise<any>
  openLogsFolder(): Promise<any>
  getRecentLogs(): Promise<any>
  exportSettings(): Promise<any>
  importSettings(): Promise<any>

  // Discord / sugestões / schedules
  getDiscordSettings(): Promise<any>
  saveDiscordSettings(options: any): Promise<any>
  setDiscordMusicState(state: any): Promise<any>
  getSuggestions(query: string): Promise<string[]>
  getSchedules(): Promise<ScheduleItem[]>
  addSchedule(data: any): Promise<any>
  updateSchedule(id: string, data: any): Promise<any>
  removeSchedule(id: string): Promise<any>

  // Onboarding / privacidade
  getOnboardingDone(): Promise<boolean>
  setOnboardingDone(done?: boolean): Promise<any>
  getYoutubeAnonymous(): Promise<boolean>
  setYoutubeAnonymous(enabled: boolean): Promise<any>
  getSponsorblock(): Promise<boolean>
  setSponsorblock(enabled: boolean): Promise<any>
  sponsorblockSegments(videoId: string): Promise<any>

  // Updates
  getAppVersion(): Promise<string>
  getAppUpdateStatus(): Promise<AppUpdateStatus | null>
  checkAppUpdate(): Promise<any>
  installAppUpdate(): Promise<any>

  // Google shield / adblock
  getGoogleShieldStatus(): Promise<GoogleShieldStatus | null>
  setGoogleShields(enabled: boolean): Promise<any>
  getAdblockStatus(): Promise<any>
  setAdblock(enabled: boolean): Promise<any>
  clearGooglePrivateData(): Promise<any>
  getGoogleAccountStatus(): Promise<any>
  googleLogout(): Promise<any>

  // Telegram / nuvem
  getTelegramConfig(): Promise<any>
  saveTelegramConfig(config: any): Promise<any>
  startTelegramWait(): Promise<any>
  cancelTelegramWait(): Promise<any>
  uploadFileTelegram(opts: any): Promise<any>
  telegramGetFiles(): Promise<any[]>
  telegramClearIndex(): Promise<any>
  telegramDownloadFile(id: string): Promise<any>
  telegramGetFolders(): Promise<any>
  telegramCreateFolder(name: string): Promise<any>
  telegramMoveFile(id: string, folder: string): Promise<any>
  telegramDownloadFolder(folder: string): Promise<any>
  telegramRenameFolder(oldName: string, newName: string): Promise<any>
  telegramDeleteFolder(folder: string): Promise<any>
  telegramRestoreFile(id: string): Promise<any>
  telegramDeleteForever(id: string): Promise<any>
  telegramMoveFiles(ids: string[], folder: string): Promise<any>
  telegramSetFolderIcon(path: string, icon: string): Promise<any>
  telegramGetFolderIcons(): Promise<Record<string, string>>
  telegramSetFolderColor(path: string, color: string): Promise<any>
  telegramGetFolderColors(): Promise<Record<string, string>>
  telegramPreviewFile(id: string): Promise<any>
  telegramStreamUrl(id: string): Promise<any>
  telegramGetFavorites(): Promise<any>
  telegramToggleFavorite(type: string, value: string): Promise<any>
  telegramUploadDropped(groups: any[], targetFolder?: string): Promise<any>
  telegramDeleteFile(id: string): Promise<any>
  telegramUploadPath(filePath: string): Promise<any>
  telegramPickUploadFile(targetFolder?: string): Promise<any>
  telegramPickUploadFolder(targetFolder?: string): Promise<any>
  telegramMoveFolder(from: string, to: string): Promise<any>
  telegramGetWatchFolder(): Promise<string>
  telegramPickWatchFolder(): Promise<any>
  telegramGetWatchFolders(): Promise<string[]>
  telegramAddWatchFolder(folderPath: string): Promise<any>
  telegramRemoveWatchFolder(folderPath: string): Promise<any>
  telegramBackupIndex(): Promise<any>

  // Interface
  setUiMode(mode: 'legacy' | 'classic' | 'react'): Promise<any>
  resolveNavigationTarget(input: string): string
  tdGetPathForFile(file: File): string | null

  // Eventos main → renderer
  on<K extends keyof IpcEvents>(channel: K, callback: (payload: IpcEvents[K]) => void): void
  on(channel: string, callback: (...args: any[]) => void): void
  off(channel: string, callback: (...args: any[]) => void): void
}

export const api: Api = rawApi ?? (new Proxy({}, {
  get: (_t, prop) => (prop === 'on' || prop === 'off' ? () => {} : noop),
}) as Api)
