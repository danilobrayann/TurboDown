import { BrowserPane } from './BrowserPane'

export function Wallpapers() {
  return (
    <BrowserPane
      src="https://hdqwalls.com/"
      partition="persist:wallpapers"
      siteName="HDQwalls"
      siteSub="Best Source For HD, 4K, 5K, 8K Wallpapers"
      loadingLabel="Carregando HDQwalls..."
    />
  )
}
