import { useState } from 'react'
import { Box, List, ListItemButton, ListSubheader, Typography } from '@mui/material'
import groups from '@/lib/social-links.json'
import { StudioWebPane } from './WebPane'

interface SocialLink { url: string; name: string; icon: string }
interface SocialGroup { label: string; links: SocialLink[] }

const TINTS = [
  '#38bdf8', '#34d399', '#fbbf24', '#fb7185',
  '#a78bfa', '#22d3ee', '#fb923c', '#2dd4bf',
]

export function StudioWallpapers() {
  return (
    <StudioWebPane
      src="https://hdqwalls.com/"
      partition="persist:wallpapers"
      siteName="HDQwalls"
      loadingLabel="Carregando HDQwalls..."
    />
  )
}

export function StudioGemini() {
  return (
    <StudioWebPane
      src="https://gemini.google.com/app"
      partition="persist:gemini"
      siteName="Gemini"
      siteSub="Assistente de IA do Google"
      loadingLabel="Carregando Gemini..."
    />
  )
}

export function StudioSocial() {
  const first = (groups as SocialGroup[]).flatMap((g) => g.links)[0]
  const [current, setCurrent] = useState<SocialLink>(first)
  const [src, setSrc] = useState(first.url)

  const open = (link: SocialLink) => {
    setCurrent(link)
    setSrc(link.url)
  }

  return (
    <StudioWebPane
      src={src}
      partition="persist:social"
      homeUrl={current.url}
      siteName={current.name}
      loadingLabel={`Carregando ${current.name}...`}
    >
      {/* Rail de sites — MUI List */}
      <Box
        sx={{
          width: 208, flexShrink: 0, overflowY: 'auto', borderRadius: '16px',
          background: 'rgba(255,255,255,.045)', border: '1px solid rgba(139,92,246,.14)',
          backdropFilter: 'blur(18px)', py: 1,
          display: { xs: 'none', md: 'block' },
        }}
      >
        <List dense disablePadding sx={{ px: 1 }}>
          {(groups as SocialGroup[]).map((g) => (
            <li key={g.label}>
              <ListSubheader sx={{ bgcolor: 'transparent', color: 'text.secondary', fontSize: 9.5, fontWeight: 800, letterSpacing: '.12em', textTransform: 'uppercase', lineHeight: '30px' }}>
                {g.label}
              </ListSubheader>
              {g.links.map((l) => {
                const active = current.url === l.url
                const idx = g.links.indexOf(l)
                const tint = TINTS[idx % TINTS.length]
                return (
                  <ListItemButton
                    key={l.url}
                    onClick={() => open(l)}
                    selected={active}
                    sx={{
                      borderRadius: '10px', mb: 0.25, py: 0.75, px: 1,
                      '&.Mui-selected': {
                        bgcolor: 'rgba(139,92,246,.22)',
                        '&:hover': { bgcolor: 'rgba(139,92,246,.3)' },
                      },
                    }}
                  >
                    <Box
                      sx={{
                        width: 28, height: 28, borderRadius: '8px', mr: 1.25,
                        display: 'grid', placeItems: 'center', flexShrink: 0,
                        fontSize: 11, fontWeight: 800,
                        color: active ? '#fff' : tint,
                        bgcolor: active ? 'rgba(255,255,255,.18)' : `${tint}22`,
                      }}
                    >
                      {l.icon || l.name[0]}
                    </Box>
                    <Typography variant="body2" sx={{ fontSize: 13, fontWeight: active ? 700 : 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {l.name}
                    </Typography>
                  </ListItemButton>
                )
              })}
            </li>
          ))}
        </List>
      </Box>
    </StudioWebPane>
  )
}
