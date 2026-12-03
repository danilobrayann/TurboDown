import { lazy, type ComponentType } from 'react'

// ── Registry de interfaces ──────────────────────────────────────────────────
// Cada interface é um app completo (shell + abas). Pra adicionar uma nova:
//   1. Crie o componente em src/interfaces/<nome>.tsx (ou components/)
//   2. Registre aqui com id único + label
//   3. Ela aparece automaticamente no select de Configurações → Interface

export interface InterfaceDef {
  id: string
  label: string
  description: string
  component: ComponentType
}

export const INTERFACES: InterfaceDef[] = [
  {
    id: 'turbo-glass',
    label: 'TurboDown Glass',
    description: 'Interface atual — vidro, gradientes e temas customizáveis',
    component: lazy(() => import('@/App')),
  },
  {
    id: 'aurora',
    label: 'TurboDown Aurora',
    description: 'Rail de ícones, orbes de luz e superfícies neon — visual alternativo',
    component: lazy(() => import('@/interfaces/Aurora')),
  },
  {
    id: 'prisma',
    label: 'TurboDown Prisma',
    description: 'Material Design (MUI) com vidro — drawer lateral e app bar',
    component: lazy(() => import('@/interfaces/Prisma')),
  },
  {
    id: 'nexus',
    label: 'TurboDown Nexus',
    description: 'MUI + shadcn/ui — navegação por abas no topo, visual limpo',
    component: lazy(() => import('@/interfaces/Nexus')),
  },
  {
    id: 'orbit',
    label: 'TurboDown Orbit',
    description: 'Dock flutuante embaixo (MUI BottomNavigation) — sem sidebar, visual limpo',
    component: lazy(() => import('@/interfaces/Orbit')),
  },
  {
    id: 'studio',
    label: 'TurboDown Studio',
    description: 'Do zero com MUI + shadcn — telas reconstruídas, navegação por SpeedDial',
    component: lazy(() => import('@/interfaces/studio/Studio')),
  },
]

const STORAGE_KEY = 'td-ui-interface'

export function getInterfaceId(): string {
  try {
    const id = localStorage.getItem(STORAGE_KEY)
    return INTERFACES.some((i) => i.id === id) ? (id as string) : 'turbo-glass'
  } catch {
    return 'turbo-glass'
  }
}

export function getInterface(id: string): InterfaceDef {
  return INTERFACES.find((i) => i.id === id) || INTERFACES[0]
}

// Troca de interface → recarrega o app (mesmo modelo do uiMode legado/react)
export function setInterfaceId(id: string) {
  try { localStorage.setItem(STORAGE_KEY, id) } catch {}
  window.location.reload()
}
