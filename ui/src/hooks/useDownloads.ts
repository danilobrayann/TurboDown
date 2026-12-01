import { useCallback, useSyncExternalStore } from 'react'
import {
  downloadEngine,
  loadHistory,
  saveHistory,
  type DlItem,
  type DlPrefs,
} from '@/lib/downloadEngine'

export type { DlItem, DlStatus, DlPrefs, HistoryItem } from '@/lib/downloadEngine'

// Wrapper React sobre o motor singleton — a aba Downloads e a aba
// YouTube compartilham a mesma fila e o mesmo estado.
export function useDownloads() {
  useSyncExternalStore(downloadEngine.subscribe, downloadEngine.getVersion)

  const items: DlItem[] = downloadEngine.list()
  const prefs: DlPrefs = downloadEngine.prefs
  const downloadPath = downloadEngine.downloadPath

  const setDownloadPath = useCallback(async (p?: string) => {
    try {
      const np = p ?? (await (window as any).api?.setDownloadPath?.())
      if (np) downloadEngine.downloadPath = np
    } catch {}
  }, [])

  return {
    items,
    prefs,
    downloadPath,
    setDownloadPath,
    startDownload: downloadEngine.startDownload.bind(downloadEngine),
    pause: downloadEngine.pause.bind(downloadEngine),
    resume: downloadEngine.resume.bind(downloadEngine),
    retry: downloadEngine.retry.bind(downloadEngine),
    cancel: downloadEngine.cancel.bind(downloadEngine),
    remove: downloadEngine.remove.bind(downloadEngine),
    clearFinished: downloadEngine.clearFinished.bind(downloadEngine),
  }
}

export function useHistory() {
  // Re-lê quando a fila muda (download concluído grava no localStorage)
  useSyncExternalStore(downloadEngine.subscribe, downloadEngine.getVersion)
  const reload = useCallback(() => {}, [])
  const history = loadHistory()
  const clear = useCallback(() => { saveHistory([]) }, [])
  return { history, reload, clear }
}
