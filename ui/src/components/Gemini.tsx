import { BrowserPane } from './BrowserPane'

export function Gemini() {
  return (
    <BrowserPane
      src="https://gemini.google.com/app"
      partition="persist:gemini"
      siteName="Gemini"
      siteSub="Assistente de IA do Google"
      loadingLabel="Carregando Gemini..."
    />
  )
}
