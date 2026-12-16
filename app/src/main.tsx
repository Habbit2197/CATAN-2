import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/cormorant-garamond/latin-600.css'
import '@fontsource/cormorant-garamond/latin-700.css'
import './index.css'
import App from './App.tsx'
import { preloadPanels } from './components/lazyPanels.tsx'
import { registerServiceWorker } from './utils/pwa.ts'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// Neither competes with the first paint
window.addEventListener('load', () => {
  void registerServiceWorker()
  window.setTimeout(preloadPanels, 1200)
})
