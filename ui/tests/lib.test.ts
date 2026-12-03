import { describe, expect, it } from 'vitest'
import {
  hexToRgba, isLightColor, lightenColor, presetName, PRESETS,
} from '../src/lib/theme'
import { formatBytes } from '../src/lib/format'
import { getInterface, getInterfaceId, INTERFACES } from '../src/lib/interfaces'

describe('hexToRgba', () => {
  it('converte hex de 6 dígitos', () => {
    expect(hexToRgba('#ff4444', 0.5)).toBe('rgba(255,68,68,0.5)')
  })
  it('expande hex de 3 dígitos', () => {
    expect(hexToRgba('#f00', 1)).toBe('rgba(255,0,0,1)')
  })
  it('retorna branco pra valores inválidos', () => {
    expect(hexToRgba(null, 0.3)).toBe('rgba(255,255,255,0.3)')
    expect(hexToRgba('none', 0.3)).toBe('rgba(255,255,255,0.3)')
    expect(hexToRgba('#zzz', 0.3)).toBe('rgba(255,255,255,0.3)')
  })
})

describe('lightenColor', () => {
  it('clareia sem estourar 255', () => {
    expect(lightenColor('#000000', 100)).toBe('#646464')
    expect(lightenColor('#ffffff', 50)).toBe('#ffffff')
  })
  it('lida com fallback', () => {
    expect(lightenColor('', 10)).toBe('#929292')
  })
})

describe('isLightColor', () => {
  it('detecta claro vs escuro', () => {
    expect(isLightColor('#ffffff')).toBe(true)
    expect(isLightColor('#0f0f1a')).toBe(false)
    expect(isLightColor('#f0f0f5')).toBe(true)
  })
  it('null/undefined é escuro', () => {
    expect(isLightColor(null)).toBe(false)
    expect(isLightColor(undefined)).toBe(false)
  })
})

describe('presetName', () => {
  it('retorna nome PT-BR do preset', () => {
    expect(presetName('dark')).toBe('Padrão TurboDown')
    expect(presetName('ocean')).toBe('Oceano')
    expect(presetName('desconhecido')).toBe('desconhecido')
  })
})

describe('PRESETS', () => {
  it('todos têm campos obrigatórios', () => {
    for (const [id, t] of Object.entries(PRESETS)) {
      expect(t.preset, id).toBe(id)
      expect(t.accentColor).toMatch(/^#[0-9a-f]{6}$/i)
      expect(t.bgColor).toMatch(/^#[0-9a-f]{6}$/i)
      expect(t.name).toBeTruthy()
    }
  })
})

describe('formatBytes', () => {
  it('formata em unidades certas', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(-5)).toBe('0 B')
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(2048)).toBe('2.0 KB')
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.0 MB')
    expect(formatBytes(2 * 1024 ** 3)).toBe('2.0 GB')
  })
})

describe('interfaces registry', () => {
  it('ids são únicos', () => {
    const ids = INTERFACES.map((i) => i.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('getInterface cai pro default com id inválido', () => {
    expect(getInterface('nao-existe').id).toBe('turbo-glass')
    expect(getInterface('studio').id).toBe('studio')
  })

  it('getInterfaceId retorna default sem localStorage válido', () => {
    // ambiente node: sem localStorage → cai no try/catch
    expect(getInterfaceId()).toBe('turbo-glass')
  })
})
