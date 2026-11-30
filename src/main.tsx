import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import './index.css'

// Remove cached data from the retired vocabulary feature.
try {
  localStorage.removeItem('tower-defence-study-progress-v1')
  for (let index = localStorage.length - 1; index >= 0; index--) {
    const key = localStorage.key(index)
    if (key?.startsWith('td_practice_run:')) localStorage.removeItem(key)
  }
} catch { /* Storage may be unavailable in private or embedded browsers. */ }

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// Keep optional webfonts out of the render-blocking stylesheet and initial requests.
requestAnimationFrame(() => {
  void import('./styles/game-font.css').catch(error => {
    console.warn('Webfont styles could not be loaded; using system fonts.', error)
  })
})

