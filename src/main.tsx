import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './index.css'
import { registerOffline } from './pwa'

/**
 * Keeps dialogs above the iPad keyboard. The browser's "visible height" is used only while a
 * field is really being typed in: iPadOS can keep reporting the small height after the keyboard
 * has closed or while the page is zoomed, and dialogs would be squeezed for no reason.
 */
function trackVisibleArea() {
  const v = window.visualViewport
  if (!v) return
  const root = document.documentElement.style
  const set = () => {
    const el = document.activeElement
    const typing = el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && el.inputMode !== 'none' && !/^(checkbox|radio|file|button|submit|date)$/.test(el.type))
    if (typing && Math.abs(v.scale - 1) < 0.01 && window.innerHeight - v.height > 40) {
      root.setProperty('--vvh', `${Math.round(v.height)}px`)
      root.setProperty('--vvo', `${Math.round(v.offsetTop)}px`)
    } else {
      // Back to the defaults in index.css: the whole screen
      root.removeProperty('--vvh')
      root.removeProperty('--vvo')
    }
  }
  const settle = () => { setTimeout(set, 0); setTimeout(set, 400) }
  v.addEventListener('resize', set)
  v.addEventListener('scroll', set)
  document.addEventListener('focusin', settle)
  document.addEventListener('focusout', settle)
  window.addEventListener('orientationchange', settle)
  set()
}

trackVisibleArea()
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
void registerOffline()
