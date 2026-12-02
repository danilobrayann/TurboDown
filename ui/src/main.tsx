import { StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { getInterface, getInterfaceId } from './lib/interfaces'

const iface = getInterface(getInterfaceId())
const Component = iface.component

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense fallback={null}>
      <Component />
    </Suspense>
  </StrictMode>,
)
