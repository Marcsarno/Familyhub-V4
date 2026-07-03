import React, { useState, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import './index.css'
import './phosphor.css'
import logic from './logic.js'
import AppView from './AppView.jsx'
import { initTouch } from './touch.js'

// ---- update prompt: new builds surface a tap-to-refresh banner ----
let requestRefresh = () => {}
const updateSW = registerSW({
  onNeedRefresh() { requestRefresh() },
  onOfflineReady() {},
})

function UpdateBanner() {
  const [show, setShow] = useState(false)
  requestRefresh = () => setShow(true)
  if (!show) return null
  return (
    <div
      onClick={() => updateSW(true)}
      style={{
        position: 'fixed', left: '50%', transform: 'translateX(-50%)',
        bottom: 'calc(96px + env(safe-area-inset-bottom))', zIndex: 5000,
        display: 'flex', alignItems: 'center', gap: 9,
        background: '#2a2520', borderRadius: 999, padding: '11px 18px',
        boxShadow: '0 10px 26px -10px rgba(42,37,32,.6)', cursor: 'pointer',
        animation: 'fhDrop .25s cubic-bezier(.2,.7,.3,1)',
      }}
    >
      <i className="ph-fill ph-sparkle" style={{ fontSize: 15, color: '#f0b08a' }} />
      <span style={{ fontFamily: "'Nunito',sans-serif", fontSize: 13.5, fontWeight: 800, color: '#fff' }}>
        Update ready {'\u00b7'} Tap to refresh
      </span>
    </div>
  )
}

function RotateLock() {
  return (
    <div className="fh-rotate-lock">
      <i className="ph-fill ph-device-mobile" style={{ fontSize: 46, color: '#ef6c41' }} />
      <div style={{ fontFamily: "'Nunito',sans-serif", fontSize: 19, fontWeight: 800, color: '#2a2520' }}>
        Sarno works in portrait
      </div>
      <div style={{ fontSize: 14, fontWeight: 600, color: '#8a7f70' }}>
        Rotate your phone back to keep going
      </div>
    </div>
  )
}

function App() {
  useSyncExternalStore(logic.subscribe, logic.getVersion)
  const v = logic.renderVals()
  return (
    <>
      <AppView v={v} />
      <UpdateBanner />
      <RotateLock />
    </>
  )
}

createRoot(document.getElementById('root')).render(<App />)
initTouch()

// Live-app clock: time-derived UI refreshes every minute and on foreground.
setInterval(() => logic.setState({}), 60000)
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) logic.setState({})
})
