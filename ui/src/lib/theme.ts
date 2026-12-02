// ── TurboDown Theme Engine (port de renderer.js applyTheme) ─────────────────

export interface Theme {
  accentColor: string
  bgColor: string
  gradientEnabled: boolean
  gradientAngle: number
  gradientColor1: string
  gradientColor2: string
  glassBlur: number
  glassOpacity: number
  transparencyEnabled: boolean
  backgroundImage: string | null
  preset: string
  name?: string // nome de exibição do tema
  textColor?: string // '' = automático (segue o tema)
}

export const PRESET_NAMES: Record<string, string> = {
  dark: 'Padrão TurboDown',
  amoled: 'AMOLED',
  midnight: 'Meia-Noite',
  ocean: 'Oceano',
  forest: 'Floresta',
  sunset: 'Pôr do Sol',
  light: 'Claro',
}

export function presetName(id: string): string {
  return PRESET_NAMES[id] || id
}

export const PRESETS: Record<string, Theme> = {
  dark: {
    accentColor: '#ff4444', bgColor: '#0f0f1a', gradientEnabled: true,
    gradientAngle: 135, gradientColor1: '#0f0f1a', gradientColor2: '#1a1a2e',
    glassBlur: 12, glassOpacity: 15, transparencyEnabled: true,
    backgroundImage: null, preset: 'dark', name: 'Padrão TurboDown',
  },
  amoled: {
    accentColor: '#ff4444', bgColor: '#000000', gradientEnabled: false,
    gradientAngle: 135, gradientColor1: '#000000', gradientColor2: '#0a0a0a',
    glassBlur: 10, glassOpacity: 10, transparencyEnabled: true,
    backgroundImage: null, preset: 'amoled', name: 'AMOLED',
  },
  midnight: {
    accentColor: '#a855f7', bgColor: '#0d0d2b', gradientEnabled: true,
    gradientAngle: 135, gradientColor1: '#0d0d2b', gradientColor2: '#1a0533',
    glassBlur: 14, glassOpacity: 12, transparencyEnabled: true,
    backgroundImage: null, preset: 'midnight', name: 'Meia-Noite',
  },
  ocean: {
    accentColor: '#00b4d8', bgColor: '#0a192f', gradientEnabled: true,
    gradientAngle: 160, gradientColor1: '#0a192f', gradientColor2: '#112240',
    glassBlur: 12, glassOpacity: 15, transparencyEnabled: true,
    backgroundImage: null, preset: 'ocean', name: 'Oceano',
  },
  forest: {
    accentColor: '#10b981', bgColor: '#0a1628', gradientEnabled: true,
    gradientAngle: 150, gradientColor1: '#0a1628', gradientColor2: '#0d2137',
    glassBlur: 12, glassOpacity: 15, transparencyEnabled: true,
    backgroundImage: null, preset: 'forest', name: 'Floresta',
  },
  sunset: {
    accentColor: '#f97316', bgColor: '#1a0a0f', gradientEnabled: true,
    gradientAngle: 120, gradientColor1: '#1a0a0f', gradientColor2: '#2d1b1b',
    glassBlur: 12, glassOpacity: 15, transparencyEnabled: true,
    backgroundImage: null, preset: 'sunset', name: 'Pôr do Sol',
  },
  light: {
    accentColor: '#e63946', bgColor: '#f0f0f5', gradientEnabled: true,
    gradientAngle: 135, gradientColor1: '#f0f0f5', gradientColor2: '#e8e8f0',
    glassBlur: 10, glassOpacity: 40, transparencyEnabled: false,
    backgroundImage: null, preset: 'light', name: 'Claro',
  },
}

// ── Color utils ─────────────────────────────────────────────────────────────
export function hexToRgba(hex: string | null | undefined, alpha: number): string {
  if (!hex || hex === 'none') return `rgba(255,255,255,${alpha})`
  const clean = hex.replace('#', '')
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean
  const r = parseInt(full.substring(0, 2), 16)
  const g = parseInt(full.substring(2, 4), 16)
  const b = parseInt(full.substring(4, 6), 16)
  if ([r, g, b].some(Number.isNaN)) return `rgba(255,255,255,${alpha})`
  return `rgba(${r},${g},${b},${alpha})`
}

export function lightenColor(hex: string, amount: number): string {
  const clean = (hex || '#888888').replace('#', '')
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean
  const r = Math.min(255, (parseInt(full.substring(0, 2), 16) || 0) + amount)
  const g = Math.min(255, (parseInt(full.substring(2, 4), 16) || 0) + amount)
  const b = Math.min(255, (parseInt(full.substring(4, 6), 16) || 0) + amount)
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`
}

export function isLightColor(hex: string | null | undefined): boolean {
  if (!hex) return false
  const clean = hex.replace('#', '')
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean
  const r = parseInt(full.substring(0, 2), 16) || 0
  const g = parseInt(full.substring(2, 4), 16) || 0
  const b = parseInt(full.substring(4, 6), 16) || 0
  return r * 0.299 + g * 0.587 + b * 0.114 > 180
}

// ── applyTheme — seta CSS vars no :root e no body ───────────────────────────
export function applyTheme(theme: Theme) {
  const root = document.documentElement
  const accent = theme.accentColor || '#ff4444'
  const isLight = isLightColor(theme.bgColor || '#0f0f1a')

  // Marca light/dark pro Tailwind (componentes usam tokens shadcn)
  root.classList.toggle('light', isLight)
  root.classList.toggle('dark', !isLight)

  // Accent → tokens shadcn + vars legadas
  root.style.setProperty('--accent', accent)
  root.style.setProperty('--accent-hover', lightenColor(accent, 20))
  root.style.setProperty('--accent-dim', hexToRgba(accent, 0.2))
  root.style.setProperty('--td-accent', accent)
  root.style.setProperty('--td-accent-hover', lightenColor(accent, 20))
  root.style.setProperty('--td-accent-dim', hexToRgba(accent, 0.2))
  // Gradiente de marca: accent → tom secundário (fúcsia suave por padrão)
  root.style.setProperty('--td-brand-a', accent)
  root.style.setProperty('--td-brand-b', lightenColor(accent, 40))
  root.style.setProperty('--primary', accent)
  root.style.setProperty('--ring', accent)
  root.style.setProperty('--sidebar-primary', accent)
  root.style.setProperty('--sidebar-ring', accent)
  // O fundo (imagem/gradiente/sólido) fica no <body> — o root do app fica
  // transparente pra imagem de fundo e o modo transparent aparecerem.
  root.style.setProperty('--background', 'transparent')

  // Glass
  const blur = theme.glassBlur !== undefined ? theme.glassBlur : 12
  const opacity = theme.glassOpacity !== undefined ? theme.glassOpacity : 15
  root.style.setProperty('--glass-blur', `${blur}px`)
  root.style.setProperty('--glass-opacity', (opacity / 100).toFixed(2))

  // Texto / bordas conforme claro/escuro
  if (isLight) {
    root.style.setProperty('--text-primary', '#1a1a2e')
    root.style.setProperty('--text-secondary', 'rgba(26,26,46,0.75)')
    root.style.setProperty('--text-muted', 'rgba(26,26,46,0.45)')
    root.style.setProperty('--glass-border', 'rgba(26,26,46,0.12)')
    root.style.setProperty('--td-glass-bg', 'rgba(255,255,255,0.72)')
    root.style.setProperty('--td-glass-bg-strong', 'rgba(255,255,255,0.88)')
    root.style.setProperty('--scrollbar-thumb', 'rgba(26,26,46,0.2)')
  } else {
    root.style.setProperty('--text-primary', '#ffffff')
    root.style.setProperty('--text-secondary', 'rgba(255,255,255,0.65)')
    root.style.setProperty('--text-muted', 'rgba(255,255,255,0.35)')
    root.style.setProperty('--glass-border', 'rgba(255,255,255,0.1)')
    // Pisos de opacidade — painéis nunca ficam transparentes demais ("vidro líquido")
    const glassA = Math.max(0.14, (opacity / 100) * 0.5)
    const strongA = Math.min(0.94, Math.max(0.78, opacity / 100 + 0.5))
    root.style.setProperty('--td-glass-bg', `rgba(255,255,255,${glassA.toFixed(2)})`)
    root.style.setProperty('--td-glass-bg-strong', `rgba(22,22,38,${strongA.toFixed(2)})`)
    root.style.setProperty('--scrollbar-thumb', 'rgba(255,255,255,0.15)')
  }

  // Tinta dos painéis de vidro — cards/sidebar/topbar refletem a cor do
  // tema em vez de ficarem só com branco translúcido
  root.style.setProperty('--td-glass-tint', hexToRgba(accent, isLight ? 0.1 : 0.16))
  root.style.setProperty('--td-glass-tint-strong', hexToRgba(accent, isLight ? 0.06 : 0.1))

  // Alias pro CSS legado (.tg-*) que usa --glass-bg
  root.style.setProperty('--glass-bg', 'var(--td-glass-bg)')

  // Cor do texto customizada (opcional) — deriva secundária/secundária da cor
  if (theme.textColor) {
    const c = theme.textColor
    root.style.setProperty('--foreground', c)
    root.style.setProperty('--text-primary', c)
    root.style.setProperty('--text-secondary', hexToRgba(c, 0.7))
    root.style.setProperty('--text-muted', hexToRgba(c, 0.45))
    // Tokens shadcn — cobre menu, cards, popovers e sidebar
    root.style.setProperty('--card-foreground', c)
    root.style.setProperty('--popover-foreground', c)
    root.style.setProperty('--muted-foreground', hexToRgba(c, 0.65))
    root.style.setProperty('--secondary-foreground', hexToRgba(c, 0.8))
    root.style.setProperty('--accent-foreground', hexToRgba(c, 0.85))
    root.style.setProperty('--sidebar-foreground', c)
    root.style.setProperty('--sidebar-accent-foreground', hexToRgba(c, 0.8))
  } else {
    // Remove overrides pra voltar aos tokens do preset
    for (const v of ['--foreground', '--text-primary', '--text-secondary', '--text-muted',
      '--card-foreground', '--popover-foreground', '--muted-foreground', '--secondary-foreground',
      '--accent-foreground', '--sidebar-foreground', '--sidebar-accent-foreground']) {
      root.style.removeProperty(v)
    }
  }

  // Modo transparente
  document.body.classList.toggle('transparent-mode', theme.transparencyEnabled !== false)

  // Fundo: imagem > gradiente > sólido
  if (theme.backgroundImage) {
    document.body.style.backgroundImage = `url('${theme.backgroundImage.replace(/\\/g, '/')}')`
    document.body.classList.add('has-bg-image')
    document.body.style.backgroundColor = 'transparent'
    root.style.setProperty('--td-bg-gradient', 'none')
  } else {
    document.body.classList.remove('has-bg-image')
    document.body.style.backgroundImage = ''
    if (theme.gradientEnabled) {
      const angle = theme.gradientAngle !== undefined ? theme.gradientAngle : 135
      const c1 = theme.gradientColor1 || theme.bgColor || '#0f0f1a'
      const c2 = theme.gradientColor2 || '#1a1a2e'
      const transparent = theme.transparencyEnabled !== false
      const a = transparent ? 0.55 : 1
      const g1 = transparent ? hexToRgba(c1, a) : c1
      const g2 = transparent ? hexToRgba(c2, a * 0.9) : c2
      const grad = `linear-gradient(${angle}deg, ${g1} 0%, ${g2} 100%)`
      document.body.style.background = grad
      root.style.setProperty('--td-bg-gradient', grad)
    } else {
      const bg = theme.transparencyEnabled !== false
        ? hexToRgba(theme.bgColor || '#0f0f1a', 0.55)
        : theme.bgColor || '#0f0f1a'
      document.body.style.background = bg
      root.style.setProperty('--td-bg-gradient', theme.bgColor || '#0f0f1a')
    }
  }
}
