// iPhone touch behavior for Sarno.
//
// Three gestures, one delegated state machine:
//  1. press feedback  — .fh-pressed on the nearest .fh-tap only (never
//     ancestors, so scrims/sheets don't ghost on press-and-hold)
//  2. sheet dismissal — bottom sheets (.fh-sheet) swipe down; the top drawer
//     (.fh-sheet-down) swipes up. Closing clicks the sheet's own scrim.
//  3. row deletion    — notification rows (.fh-swipe) swipe left past the
//     threshold, slide out, and click their hidden .fh-swipe-del action.

const SHEET_CLOSE_PX = 110
const SHEET_CLOSE_V = 0.55
const ROW_DELETE_PX = 90
const ROW_DELETE_V = 0.5
const INTENT_PX = 9

let mode = null // null | 'undecided' | 'sheet' | 'row' | 'scroll'
let sheet = null
let row = null
let pressed = null
let x0 = 0, y0 = 0, lastX = 0, lastY = 0, lastT = 0
let dx = 0, dy = 0, vx = 0, vy = 0

function clearPressed() {
  if (pressed) { pressed.classList.remove('fh-pressed'); pressed = null }
}

function onTouchStart(e) {
  const t = e.touches[0]
  x0 = lastX = t.clientX; y0 = lastY = t.clientY; lastT = e.timeStamp
  dx = dy = vx = vy = 0
  row = e.target.closest && e.target.closest('.fh-swipe')
  sheet = e.target.closest && e.target.closest('.fh-sheet')
  mode = (row || sheet) ? 'undecided' : null
  if (sheet) sheet.style.transition = ''
  if (row) row.style.transition = ''
  pressed = e.target.closest && e.target.closest('.fh-tap')
  if (pressed) pressed.classList.add('fh-pressed')
}

function onTouchMove(e) {
  const t = e.touches[0]
  const nx = t.clientX, ny = t.clientY
  const dt = Math.max(1, e.timeStamp - lastT)
  vx = (nx - lastX) / dt; vy = (ny - lastY) / dt
  lastX = nx; lastY = ny; lastT = e.timeStamp
  dx = nx - x0; dy = ny - y0

  if (pressed && Math.hypot(dx, dy) > 10) clearPressed()
  if (!mode || mode === 'scroll') return

  if (mode === 'undecided') {
    const ax = Math.abs(dx), ay = Math.abs(dy)
    if (ax < INTENT_PX && ay < INTENT_PX) return
    if (row && ax > ay * 1.4 && dx < 0) {
      mode = 'row'
    } else if (sheet && ay > ax) {
      const down = sheet.classList.contains('fh-sheet-down')
      const atTop = sheet.scrollTop <= 0
      const atBottom = sheet.scrollTop >= sheet.scrollHeight - sheet.clientHeight - 1
      if ((!down && dy > 0 && atTop) || (down && dy < 0 && atBottom)) mode = 'sheet'
      else mode = 'scroll'
    } else {
      mode = 'scroll'
    }
    if (mode === 'scroll') return
  }

  e.preventDefault()
  if (mode === 'row') {
    row.style.transform = 'translateX(' + Math.min(0, dx) + 'px)'
  } else if (mode === 'sheet') {
    const down = sheet.classList.contains('fh-sheet-down')
    const d = down ? Math.max(0, -dy) : Math.max(0, dy)
    sheet.style.transform = 'translateY(' + (down ? -d : d) + 'px)'
  }
}

function onTouchEnd() {
  clearPressed()
  const m = mode; mode = null
  if (m === 'row' && row) {
    const r = row; row = null
    if (dx < -ROW_DELETE_PX || vx < -ROW_DELETE_V) {
      r.style.transition = 'transform .18s ease-out, opacity .18s ease-out'
      r.style.transform = 'translateX(-112%)'
      r.style.opacity = '0'
      setTimeout(() => {
        const del = r.querySelector('.fh-swipe-del')
        if (del) del.click()
        r.style.transition = ''; r.style.transform = ''; r.style.opacity = ''
      }, 170)
    } else {
      r.style.transition = 'transform .2s cubic-bezier(.2,.85,.25,1)'
      r.style.transform = 'translateX(0)'
      setTimeout(() => { r.style.transition = '' }, 220)
    }
    return
  }
  if (m === 'sheet' && sheet) {
    const s = sheet; sheet = null
    const down = s.classList.contains('fh-sheet-down')
    const d = down ? -dy : dy
    const v = down ? -vy : vy
    if (d > SHEET_CLOSE_PX || v > SHEET_CLOSE_V) {
      s.style.transition = 'transform .2s cubic-bezier(.3,.7,.4,1)'
      s.style.transform = 'translateY(' + (down ? '-105%' : '105%') + ')'
      const scrim = s.parentElement
      setTimeout(() => {
        if (scrim) scrim.click()
        s.style.transition = ''; s.style.transform = ''
      }, 190)
    } else {
      s.style.transition = 'transform .22s cubic-bezier(.2,.85,.25,1)'
      s.style.transform = 'translateY(0)'
      setTimeout(() => { s.style.transition = '' }, 240)
    }
    return
  }
  row = null; sheet = null
}

export function initTouch() {
  document.addEventListener('touchstart', onTouchStart, { passive: true })
  document.addEventListener('touchmove', onTouchMove, { passive: false })
  document.addEventListener('touchend', onTouchEnd, { passive: true })
  document.addEventListener('touchcancel', onTouchEnd, { passive: true })
  // portrait lock where the API exists (Android installed PWAs; iOS uses the CSS overlay)
  try { screen.orientation && screen.orientation.lock && screen.orientation.lock('portrait').catch(() => {}) } catch { /* unsupported */ }
}
