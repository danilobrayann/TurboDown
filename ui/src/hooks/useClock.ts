import { useEffect, useState } from 'react'

export interface ClockState {
  time: string
  date: string
  greeting: string
  uptime: string
}

// Paleta do relógio: gradiente muda suavemente conforme a hora do dia
// (port de renderer.js initDashboard)
const hexRgb = (h: string): [number, number, number] => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
]
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

const STOPS: [number, [number, number, number][]][] = [
  [0, ['#4a6cf7', '#8b5cf6', '#c084fc'].map(hexRgb)],
  [5, ['#3730a3', '#7c3aed', '#e879f9'].map(hexRgb)],
  [7, ['#f59e0b', '#fb923c', '#fda4af'].map(hexRgb)],
  [10, ['#38bdf8', '#818cf8', '#c084fc'].map(hexRgb)],
  [14, ['#22d3ee', '#34d399', '#a3e635'].map(hexRgb)],
  [17, ['#fbbf24', '#f97316', '#ec4899'].map(hexRgb)],
  [19, ['#fb7185', '#a78bfa', '#6366f1'].map(hexRgb)],
  [22, ['#818cf8', '#c084fc', '#f0abfc'].map(hexRgb)],
  [24, ['#4a6cf7', '#8b5cf6', '#c084fc'].map(hexRgb)],
]

export function clockGradient(hour: number): string {
  let i = 0
  while (i < STOPS.length - 2 && STOPS[i + 1][0] <= hour) i++
  const [h0, c0] = STOPS[i]
  const [h1, c1] = STOPS[i + 1]
  const t = Math.min(1, Math.max(0, (hour - h0) / (h1 - h0)))
  const cols = c0.map((stop, j) => stop.map((v, k) => lerp(v, c1[j][k], t)))
  return `linear-gradient(90deg,${cols.map((c) => `rgb(${c.map(Math.round).join(',')})`).join(',')})`
}

const sessionStart = Date.now()

export function useClock(): ClockState {
  const [state, setState] = useState<ClockState>({ time: '--:--', date: '', greeting: '', uptime: '0m 0s' })

  useEffect(() => {
    const tick = () => {
      const now = new Date()
      const h = now.getHours()
      setState({
        time: now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
        date: now.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }),
        greeting: h < 6 ? 'Boa madrugada' : h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite',
        uptime: (() => {
          const s = Math.floor((Date.now() - sessionStart) / 1000)
          return `${Math.floor(s / 60)}m ${s % 60}s`
        })(),
      })
    }
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [])

  return state
}

export function useClockGradient(): string {
  const [grad, setGrad] = useState('')
  useEffect(() => {
    const update = () => {
      const now = new Date()
      setGrad(clockGradient(now.getHours() + now.getMinutes() / 60))
    }
    update()
    const id = setInterval(update, 30000)
    return () => clearInterval(id)
  }, [])
  return grad
}
