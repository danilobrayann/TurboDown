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

// Cor estável derivada do seed — fallback quando a imagem não pode ser lida
// via canvas (CORS) ou falha ao carregar.
export function hashTintColor(seed: string): { r: number; g: number; b: number } {
  let h = 0
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0
  const hue = h % 360, s = 0.62, l = 0.55
  const c = (1 - Math.abs(2 * l - 1)) * s
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1))
  const m = l - c / 2
  let r = 0, g = 0, b = 0
  if (hue < 60) { r = c; g = x }
  else if (hue < 120) { r = x; g = c }
  else if (hue < 180) { g = c; b = x }
  else if (hue < 240) { g = x; b = c }
  else if (hue < 300) { r = x; b = c }
  else { r = c; b = x }
  return { r: Math.round((r + m) * 255), g: Math.round((g + m) * 255), b: Math.round((b + m) * 255) }
}
