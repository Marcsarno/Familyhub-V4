// Smoke-test entry: bundled by esbuild, executed under jsdom (tools/smoke.mjs).
import React, { useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import logic from '../src/logic.js'
import AppView from '../src/AppView.jsx'

function App() {
  useSyncExternalStore(logic.subscribe, logic.getVersion)
  const v = logic.renderVals()
  return <AppView v={v} />
}

window.__logic = logic
window.__mount = () => {
  const el = document.getElementById('root')
  const root = createRoot(el)
  flushSync(() => root.render(<App />))
  return el
}
window.__flush = (fn) => flushSync(fn)
