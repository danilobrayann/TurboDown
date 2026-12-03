import type { ReactNode } from 'react'
import { Paper, Typography } from '@mui/material'

// Peças base da interface Studio — MUI Paper com título de seção
export function Section({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <Paper
      elevation={0}
      sx={{
        p: 2.5,
        borderRadius: '18px',
        background: 'rgba(255,255,255,.045)',
        border: '1px solid rgba(139,92,246,.14)',
        backdropFilter: 'blur(20px)',
        WebkitBackdropFilter: 'blur(20px)',
      }}
    >
      <div className="mb-4 flex items-center justify-between">
        <Typography variant="subtitle2" sx={{ fontWeight: 800, letterSpacing: '.01em' }}>
          {title}
        </Typography>
        {action}
      </div>
      <div className="flex flex-col gap-4">{children}</div>
    </Paper>
  )
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: '.06em', fontSize: 10.5 }}>
        {label}
      </Typography>
      {children}
      {hint && <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: 11, lineHeight: 1.5 }}>{hint}</Typography>}
    </div>
  )
}
