import { useCallback, useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { applyTheme, PRESETS, type Theme } from '@/lib/theme'

const FALLBACK: Theme = PRESETS.dark

export function useTheme() {
  const [theme, setThemeState] = useState<Theme>(FALLBACK)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const t = await api.getTheme?.()
        const merged = { ...FALLBACK, ...(t || {}) }
        if (alive) {
          setThemeState(merged)
          applyTheme(merged)
        }
      } catch {
        applyTheme(FALLBACK)
      } finally {
        if (alive) setLoaded(true)
      }
    })()
    return () => { alive = false }
  }, [])

  const apply = useCallback(async (t: Partial<Theme>) => {
    const merged = { ...theme, ...t }
    setThemeState(merged)
    applyTheme(merged)
    try { await api.saveTheme?.(merged) } catch {}
    return merged
  }, [theme])

  const applyPreset = useCallback((name: string) => {
    const p = PRESETS[name]
    if (p) apply({ ...p })
  }, [apply])

  return { theme, loaded, apply, applyPreset }
}
