import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './index.css'
import { registerOffline } from './pwa'

/** Keeps dialogs inside the part of the screen the iPad keyboard leaves visible. */
function trackVisibleArea() {
  const v = window.visualViewport
  if (!v) return
  const set = () => {
    document.documentElement.style.setProperty('--vvh', `${Math.round(v.height)}px`)
    document.documentElement.style.setProperty('--vvo', `${Math.round(v.offsetTop)}px`)
  }
  v.addEventListener('resize', set)
  v.addEventListener('scroll', set)
  set()
}

trackVisibleArea()
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
void registerOffline()
