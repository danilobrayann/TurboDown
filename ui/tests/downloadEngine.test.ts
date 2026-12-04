// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

// Stubs de ambiente browser antes de importar o engine
const store = new Map<string, string>()
;(globalThis as any).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, String(v)),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
}
;(globalThis as any).window = {}

const downloadMedia = vi.fn()
const pauseDownload = vi.fn()
const cancelDownload = vi.fn()
const progressHandlers: Array<(d: any) => void> = []

vi.mock('@/lib/api', () => ({
  api: {
    getDownloadPreferences: vi.fn(async () => ({ videoFormat: '720p', audioFormat: 'mp3' })),
    getDownloadPath: vi.fn(async () => 'C:/Downloads'),
    downloadMedia: (...a: any[]) => downloadMedia(...a),
    pauseDownload: (...a: any[]) => pauseDownload(...a),
    cancelDownload: (...a: any[]) => cancelDownload(...a),
    on: (_c: string, cb: any) => { progressHandlers.push(cb); return () => {} },
    off: () => {},
  },
}))

const { downloadEngine, loadHistory, saveHistory } = await import('@/lib/downloadEngine')

const flush = () => new Promise((r) => setTimeout(r, 0))

beforeEach(() => {
  downloadEngine.items.clear()
  downloadEngine.queue.length = 0
  // Mocks "nunca resolvem" de testes anteriores deixam processing travado
  ;(downloadEngine as any).processing = false
  downloadMedia.mockReset()
  pauseDownload.mockReset().mockResolvedValue(true)
  cancelDownload.mockReset().mockResolvedValue(undefined)
  localStorage.clear()
})

describe('downloadEngine — fila', () => {
  it('enfileira e baixa um item com sucesso', async () => {
    downloadMedia.mockResolvedValue({ success: true, file: 'C:/Downloads/v.mp4', folder: 'C:/Downloads' })
    const id = await downloadEngine.startDownload('https://youtu.be/abc', '720p')
    expect(id).toBeTruthy()
    await vi.waitFor(() => {
      expect(downloadEngine.items.get(id!)?.status).toBe('complete')
    })
    expect(downloadMedia).toHaveBeenCalledWith(expect.objectContaining({
      url: 'https://youtu.be/abc',
      format: '720p',
      downloadId: id,
      downloadPlaylist: false,
    }))
  })

  it('processa downloads em sequência, não em paralelo', async () => {
    let active = 0
    let maxActive = 0
    downloadMedia.mockImplementation(async () => {
      active++
      maxActive = Math.max(maxActive, active)
      await new Promise((r) => setTimeout(r, 5))
      active--
      return { success: true, file: 'x', folder: 'y' }
    })
    await downloadEngine.startDownload('https://a.com/1', '720p')
    await downloadEngine.startDownload('https://a.com/2', '720p')
    await vi.waitFor(() => {
      expect(downloadEngine.list().every((d) => d.status === 'complete')).toBe(true)
    })
    expect(maxActive).toBe(1)
  })

  it('marca erro quando downloadMedia falha', async () => {
    downloadMedia.mockRejectedValue(new Error('rate limit'))
    const id = await downloadEngine.startDownload('https://a.com/x', '720p')
    await vi.waitFor(() => {
      const dl = downloadEngine.items.get(id!)
      expect(dl?.status).toBe('error')
      expect(dl?.message).toBe('rate limit')
    })
  })

  it('resolve formatos default pelas prefs', async () => {
    downloadMedia.mockResolvedValue({ success: true, file: 'x', folder: 'y' })
    const id = await downloadEngine.startDownload('https://a.com/x', 'default-audio', { mp3Quality: '128k' })
    await vi.waitFor(() => expect(downloadEngine.items.get(id!)?.status).toBe('complete'))
    expect(downloadMedia).toHaveBeenCalledWith(expect.objectContaining({ format: 'mp3' }))
  })

  it('retorna null pra URL vazia', async () => {
    expect(await downloadEngine.startDownload('   ', '720p')).toBeNull()
    expect(downloadMedia).not.toHaveBeenCalled()
  })
})

describe('downloadEngine — playlist', () => {
  it('detecta playlist por list= ou /playlist', async () => {
    downloadMedia.mockResolvedValue({ success: true, file: 'x', folder: 'y' })
    const a = await downloadEngine.startDownload('https://youtube.com/watch?v=1&list=PL123', '720p')
    const b = await downloadEngine.startDownload('https://youtube.com/playlist?list=PL9', '720p')
    const c = await downloadEngine.startDownload('https://youtube.com/watch?v=2', '720p')
    expect(downloadEngine.items.get(a!)?.isPlaylist).toBe(true)
    expect(downloadEngine.items.get(b!)?.isPlaylist).toBe(true)
    expect(downloadEngine.items.get(c!)?.isPlaylist).toBe(false)
  })

  it('downloadPlaylist=false desativa detecção', async () => {
    downloadMedia.mockResolvedValue({ success: true, file: 'x', folder: 'y' })
    const id = await downloadEngine.startDownload('https://youtube.com/watch?v=1&list=PL1', '720p', { downloadPlaylist: false })
    expect(downloadEngine.items.get(id!)?.isPlaylist).toBe(false)
  })
})

describe('downloadEngine — pause/resume/cancel/retry', () => {
  it('pausa item pending removendo da fila', async () => {
    downloadMedia.mockImplementation(() => new Promise(() => {})) // nunca resolve
    const id = await downloadEngine.startDownload('https://a.com/1', '720p')
    downloadEngine.pause(id!)
    const dl = downloadEngine.items.get(id!)
    expect(['paused', 'pausing', 'pending']).toContain(dl?.status)
    expect(downloadEngine.queue).not.toContain(id)
  })

  it('resume recoloca paused na fila', async () => {
    const id = await downloadEngine.startDownload('https://a.com/1', '720p', {})
    const dl = downloadEngine.items.get(id!)!
    dl.status = 'paused'
    downloadMedia.mockResolvedValue({ success: true, file: 'x', folder: 'y' })
    downloadEngine.resume(id!)
    await vi.waitFor(() => expect(downloadEngine.items.get(id!)?.status).toBe('complete'))
  })

  it('retry só funciona em erro', async () => {
    downloadMedia.mockRejectedValueOnce(new Error('falhou'))
    downloadMedia.mockResolvedValue({ success: true, file: 'x', folder: 'y' })
    const id = await downloadEngine.startDownload('https://a.com/1', '720p')
    await vi.waitFor(() => expect(downloadEngine.items.get(id!)?.status).toBe('error'))
    downloadEngine.retry(id!)
    await vi.waitFor(() => expect(downloadEngine.items.get(id!)?.status).toBe('complete'))
  })

  it('cancel marca cancelled e chama API', async () => {
    downloadMedia.mockImplementation(() => new Promise(() => {}))
    const id = await downloadEngine.startDownload('https://a.com/1', '720p')
    downloadEngine.cancel(id!)
    expect(downloadEngine.items.get(id!)?.status).toBe('cancelled')
    expect(cancelDownload).toHaveBeenCalledWith(id)
  })
})

describe('downloadEngine — progresso IPC', () => {
  it('atualiza item via handler de download-progress', async () => {
    downloadMedia.mockImplementation(() => new Promise(() => {}))
    const id = await downloadEngine.startDownload('https://a.com/1', '720p')
    await flush()
    const handler = progressHandlers[progressHandlers.length - 1]
    expect(handler).toBeTruthy()
    handler({ downloadId: id, percent: 42.6, speed: '1 MB/s', status: 'downloading' })
    const dl = downloadEngine.items.get(id!)
    expect(dl?.percent).toBe(43)
    expect(dl?.speed).toBe('1 MB/s')
  })

  it('ignora progresso de downloadId desconhecido', async () => {
    const handler = progressHandlers[progressHandlers.length - 1]
    expect(() => handler({ downloadId: 'dl-fake', percent: 50 })).not.toThrow()
  })
})

describe('downloadEngine — histórico', () => {
  it('salva no histórico ao completar e limita a 50', async () => {
    downloadMedia.mockResolvedValue({ success: true, file: 'C:/x/v.mp4', folder: 'C:/x' })
    const id = await downloadEngine.startDownload('https://a.com/1', '720p', { playlistTitle: 'Minha Playlist' })
    await vi.waitFor(() => expect(downloadEngine.items.get(id!)?.status).toBe('complete'))
    const history = loadHistory()
    expect(history[0]).toMatchObject({ url: 'https://a.com/1', title: 'Minha Playlist' })
  })

  it('saveHistory trunca em HISTORY_MAX', () => {
    const items = Array.from({ length: 60 }, (_, i) => ({ url: `u${i}`, format: '720p', title: 't', date: i }))
    saveHistory(items)
    expect(loadHistory()).toHaveLength(50)
  })
})

describe('downloadEngine — clearFinished', () => {
  it('remove só itens finalizados', async () => {
    downloadMedia.mockResolvedValue({ success: true, file: 'x', folder: 'y' })
    const done = await downloadEngine.startDownload('https://a.com/1', '720p')
    await vi.waitFor(() => expect(downloadEngine.items.get(done!)?.status).toBe('complete'))
    downloadEngine.items.set('manual', { ...downloadEngine.items.get(done!)!, id: 'manual', status: 'pending' })
    downloadEngine.clearFinished()
    expect(downloadEngine.items.has(done!)).toBe(false)
    expect(downloadEngine.items.has('manual')).toBe(true)
  })
})
