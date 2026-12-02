// Liquify — filtro SVG de "vidro líquido" (estilo Liquefy UI)
// Renderize <LiquifyDefs/> uma vez no app; use className="liquify" em superfícies.
export function LiquifyDefs({ id = 'td-liquify' }: { id?: string }) {
  return (
    <svg width="0" height="0" className="absolute" aria-hidden="true">
      <defs>
        <filter id={id} x="-20%" y="-20%" width="140%" height="140%">
          <feTurbulence type="fractalNoise" baseFrequency="0.008 0.008" numOctaves="2" seed="3" result="noise">
            <animate attributeName="baseFrequency" dur="14s" values="0.008 0.008;0.012 0.012;0.008 0.008" repeatCount="indefinite" />
          </feTurbulence>
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="14" xChannelSelector="R" yChannelSelector="G" />
        </filter>
        <filter id={`${id}-soft`} x="-20%" y="-20%" width="140%" height="140%">
          <feTurbulence type="fractalNoise" baseFrequency="0.015 0.015" numOctaves="2" seed="7" result="noise">
            <animate attributeName="baseFrequency" dur="18s" values="0.015 0.015;0.01 0.01;0.015 0.015" repeatCount="indefinite" />
          </feTurbulence>
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="8" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </defs>
    </svg>
  )
}
