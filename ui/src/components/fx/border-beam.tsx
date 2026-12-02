import type { ReactNode } from 'react'

// BorderBeam — borda com feixe de luz animado (estilo Magic UI)
// Uso: <BorderBeam><div className="...">card</div></BorderBeam>
export function BorderBeam({
  children,
  size = 120,
  duration = 8,
  colorFrom = 'var(--td-brand-a, #8b5cf6)',
  colorTo = 'var(--td-brand-b, #d946ef)',
}: {
  children: ReactNode
  size?: number
  duration?: number
  colorFrom?: string
  colorTo?: string
}) {
  return (
    <div className="relative rounded-2xl p-px">
      <div
        className="pointer-events-none absolute -inset-px rounded-2xl"
        style={{
          padding: 1,
          background: `conic-gradient(from var(--bb-angle, 0deg), transparent 0%, transparent 70%, ${colorFrom} 82%, ${colorTo} 92%, transparent 100%)`,
          animation: `bb-spin ${duration}s linear infinite`,
          ['--bb-size' as string]: `${size}px`,
        }}
      />
      <div className="relative rounded-2xl">{children}</div>
      <style>{`
        @property --bb-angle { syntax: '<angle>'; initial-value: 0deg; inherits: false; }
        @keyframes bb-spin { to { --bb-angle: 360deg; } }
      `}</style>
    </div>
  )
}
