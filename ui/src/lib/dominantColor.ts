// Extrai a cor dominante de uma imagem (port de applyDominantColor do player.js)
// Retorna { r, g, b } saturados ou null se a imagem não puder ser lida (CORS).
export function dominantColor(imgUrl: string): Promise<{ r: number; g: number; b: number } | null> {
  return new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      try {
        const size = 48
        const canvas = document.createElement('canvas')
        canvas.width = size
        canvas.height = size
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        if (!ctx) return resolve(null)
        ctx.drawImage(img, 0, 0, size, size)
        const d = ctx.getImageData(0, 0, size, size).data
        let r = 0, g = 0, b = 0, n = 0
        for (let i = 0; i < d.length; i += 4) {
          const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]
          if (lum > 30 && lum < 235) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++ }
        }
        if (!n) return resolve(null)
        const f = 1.35 // satura pra ficar vibrante
        resolve({
          r: Math.min(255, Math.round((r / n) * f)),
          g: Math.min(255, Math.round((g / n) * f)),
          b: Math.min(255, Math.round((b / n) * f)),
        })
      } catch {
        resolve(null)
      }
    }
    img.onerror = () => resolve(null)
    img.src = imgUrl
  })
}
