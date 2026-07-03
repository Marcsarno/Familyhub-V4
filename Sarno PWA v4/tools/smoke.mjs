// Runtime smoke test: render the whole app under jsdom, walk every tab,
// every sheet, Grandma Mode, View-As for all five users, and a full
// recipient-confirms reminder round-trip. Any React error = hard fail.
import { JSDOM } from 'jsdom'
import fs from 'fs'

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'https://sarno.app/', pretendToBeVisual: true,
})
for (const k of ['window','document','navigator','HTMLElement','Node','Element','getComputedStyle','requestAnimationFrame','cancelAnimationFrame','Blob','URL','CustomEvent','MouseEvent','Event','localStorage'])
  if (dom.window[k] !== undefined) { try { globalThis[k] = dom.window[k] } catch { /* read-only global (e.g. navigator) */ } }

let failures = 0
const ok = (name, cond, extra='') => {
  console.log((cond ? '  ok  ' : '  FAIL') + ' ' + name + (extra ? ' — ' + extra : ''))
  if (!cond) failures++
}
const text = () => document.getElementById('root').textContent

// surface React/render errors loudly
dom.window.addEventListener('error', (e) => { console.log('  WINDOW ERROR:', e.message); failures++ })

new Function(fs.readFileSync('/tmp/smoke.bundle.js', 'utf8'))()
const logic = dom.window.__logic
const flush = dom.window.__flush

dom.window.__mount()
ok('initial render (Home)', text().includes('Arianna') && text().includes('Lilah'))

// --- every tab renders for the admin ---
for (const tab of ['kids','calendar','payments','settings','home']) {
  flush(() => logic.go(tab))
  ok(`tab: ${tab}`, text().length > 100)
}
flush(() => logic.go('settings'))
ok('settings shows roster', ['Marc','Yola','Babcia','Kayla','Grammy'].every(n => text().includes(n)))

// --- every sheet opens and closes ---
const sheets = [
  ['notifications', () => logic.openNotif(), 'notifOpen'],
  ['add-menu', () => logic.openAddMenu(), 'addMenuOpen'],
  ['flag composer', () => logic.openFlag(), 'flagOpen'],
  ['person sheet', () => logic.openPerson('babcia'), 'personOpen'],
  ['event modal', () => logic.openAdd(), 'modalOpen'],
  ['supply add', () => logic.openSupplyAdd(), 'supplyAddOpen'],
  ['log hours', () => logic.openLogHours(), 'logOpen'],
  ['work editor', () => logic.openWorkEdit('marc'), 'workEditOpen'],
  ['schedule editor', () => logic.openSched('arianna'), 'schedOpen'],
  ['exceptions editor', () => logic.openExc('arianna', 1), 'excOpen'],
  ['travel editor', () => logic.openTravelEdit('lilah'), 'travelEditOpen'],
  ['my events', () => logic.openMyEvents('marc'), 'myEventsOpen'],
  ['pickups', () => logic.openPickups(), 'pickupsOpen'],
  ['note composer', () => logic.openNote(), 'noteOpen'],
  ['notes log', () => logic.openNotesLog(), 'notesLogOpen'],
]
for (const [name, open, key] of sheets) {
  try {
    flush(open)
    ok(`sheet opens: ${name}`, logic.state[key] === true && text().length > 100)
    flush(() => logic.setState(logic._allClosed()))
  } catch (e) { ok(`sheet opens: ${name}`, false, e.message) }
}

// --- Grandma Mode, all four gm tabs ---
flush(() => logic.viewAsUser('grammy'))
flush(() => logic.toggleGm())
for (const t of ['today','week','month','notes']) {
  flush(() => logic.setGmTab(t))
  ok(`grandma mode tab: ${t}`, logic.state.gmOn && text().length > 50)
}
flush(() => logic.toggleGm())

// --- View-As every user on every tab (privacy paths all render) ---
// Payments is an admin-only tab in the prototype (isPayments requires isAdmin());
// sitters have no Payments nav button and the route must render blank for them.
for (const u of ['marc','yola','babcia','kayla','grammy']) {
  flush(() => logic.viewAsUser(u))
  const admin = logic.isAdmin(u)
  for (const tab of ['home','kids','calendar','payments','settings']) {
    try {
      flush(() => logic.go(tab))
      if (tab === 'payments' && !admin) {
        ok(`view-as ${u} / payments correctly blank (admin-only)`, !text().includes('Outstanding'))
        ok(`view-as ${u} / nav hides Payments`, !text().includes('Payments'))
      } else {
        ok(`view-as ${u} / ${tab}`, text().length > 80)
      }
    } catch (e) { ok(`view-as ${u} / ${tab}`, false, e.message) }
  }
}

// --- privacy spot-checks ---
flush(() => logic.viewAsUser('marc')); flush(() => logic.go('calendar'))
flush(() => { if (logic._calView() !== 'month') logic.calGoMonth() })
ok('admin sees work toggle', text().includes(logic.renderVals().workToggleLabel))
const adminToggleLabel = logic.renderVals().workToggleLabel
flush(() => logic.viewAsUser('kayla')); flush(() => logic.go('calendar'))
flush(() => { if (logic._calView() !== 'month') logic.calGoMonth() })
ok('sitter never sees work toggle', !text().includes(adminToggleLabel))
ok('isAdmin() privacy fn', logic.isAdmin('marc') === true && logic.isAdmin('kayla') === false)

// --- recipient-confirms round trip: marc sends babcia a reminder ---
flush(() => logic.viewAsUser('marc'))
const before = logic.state.messages.length
flush(() => logic.openPerson('babcia'))
flush(() => logic.setPersonMsg('Pack sunscreen tomorrow'))
flush(() => logic.sendPersonAction())
ok('reminder created', logic.state.messages.length === before + 1)
const msg = logic.state.messages[logic.state.messages.length - 1]
ok('reminder addressed to babcia', msg.to === 'babcia' && msg.from === 'marc')
flush(() => logic.viewAsUser('babcia'))
flush(() => logic.confirmReminder(msg.id))
ok('recipient confirmed', logic.state.messages.find(m => m.id === msg.id).confirmed === true)

// --- supply flag → restock cycle ---
flush(() => logic.viewAsUser('babcia'))
flush(() => logic.flagLow('wipes'))
ok('sitter flags wipes low', logic.state.stock.wipes === 'low' && !!logic.state.stockFlag.wipes)
flush(() => logic.viewAsUser('marc'))
flush(() => logic.restockItem('wipes'))
ok('admin restocks wipes', logic.state.stock.wipes === 'ok' && !!logic.state.resolvedStock.wipes)

// --- log hours → approve → mark paid ---
flush(() => logic.viewAsUser('babcia'))
flush(() => logic.openLogHours())
flush(() => logic.setLog('date', logic.todayISO()))
flush(() => logic.saveLoggedHours())
const entry = logic.state.logged[logic.state.logged.length - 1]
ok('hours logged', !!entry && entry.who === 'babcia' && entry.approved === false)
flush(() => logic.viewAsUser('marc'))
flush(() => logic.approveLog(entry.id))
flush(() => logic.markEntryPaid(entry.id))
const done = logic.state.logged.find(e => e.id === entry.id)
ok('approved + paid at $25/hr', done.approved && done.paid && done.pay === done.hours * 25)

// --- controlled input typing (note composer) keeps focus semantics ---
flush(() => logic.viewAsUser('marc'))
flush(() => logic.go('kids'))
flush(() => logic.openNote())
flush(() => logic.setNoteText('Great day at the park'))
ok('note text controlled', logic.state.noteForm.text === 'Great day at the park')
flush(() => logic.saveNote())
ok('note saved to log', logic.state.dayNotes.some(n => n.text === 'Great day at the park'))

// --- event invites: home card + confirm + creation targeting ---
flush(() => logic.resetDemoData())
flush(() => logic.viewAsUser('babcia')); flush(() => logic.go('home'))
ok('invite cards on invitee home', text().includes('invited you') && text().includes('Family dinner with Grammy'))
const inv = logic.renderVals().inviteCards
ok('babcia has 2 seeded invites', inv.length === 2)
flush(() => inv[0].confirm())
ok('confirm removes card', logic.renderVals().inviteCards.length === 1)
flush(() => logic.viewAsUser('marc'))
flush(() => { logic.openAdd(); logic.setForm('title','Zoo trip'); logic.setForm('date', logic.isoForOffset(2)); logic.setForm('time','10:00') })
flush(() => { logic.state.form.people = ['yola','babcia']; logic.saveEventMulti() })
flush(() => logic.viewAsUser('yola')); flush(() => logic.go('home'))
ok('new event pops for invitee', text().includes('Zoo trip') && logic.pendingInvites().some(e => e.title === 'Zoo trip'))
flush(() => logic.viewAsUser('kayla'))
ok('uninvited user gets no card', !logic.pendingInvites().some(e => e.title === 'Zoo trip'))
flush(() => logic.viewAsUser('yola')); flush(() => logic.openNotif())
ok('invite appears in bell', text().includes('Invite: Zoo trip'))
flush(() => logic.setState(logic._allClosed()))

// --- persistence: state survives a "relaunch", reset restores the seed ---
flush(() => logic.viewAsUser('marc'))
await new Promise(r => setTimeout(r, 400)) // let the debounced persist flush
const stored = JSON.parse(dom.window.localStorage.getItem((await import('../src/seed.js').catch(()=>null), 'sarno_state_v2')) || 'null')
ok('state persisted to localStorage', !!stored && stored.events.some(e => e.title === 'Zoo trip'))
flush(() => logic.resetDemoData())
await new Promise(r => setTimeout(r, 400))
ok('reset restores seed', !logic.state.events.some(e => e.title === 'Zoo trip') && logic.state.events.length === 3)

// --- date night: proposal targets Friday of next week; confirm auto-RSVPs ---
flush(() => logic.resetDemoData())
const dn = new Date(logic.state.dateNightIso + 'T00:00:00')
const daysOut = Math.round((dn - new Date().setHours(0,0,0,0)) / 86400000)
ok('date night is a Friday', dn.getDay() === 5, logic.state.dateNightIso)
ok('date night is next week (5-11 days out)', daysOut >= 5 && daysOut <= 11, String(daysOut))
ok('date night label matches seed', logic.dnDateLabel().startsWith('Fri'))
flush(() => logic.viewAsUser('marc'))
flush(() => logic.confirmDateNight())
const dnEv = logic.state.events.find(e => String(e.id).startsWith('ev_dn'))
ok('confirmed date night lands on seeded date', dnEv.iso === logic.state.dateNightIso)
ok('confirm auto-RSVPs marc (no re-ask)', !logic.pendingInvites('marc').some(e => e.id === dnEv.id))

// --- creator-side RSVP visibility in the day-detail sheet ---
flush(() => logic.resetDemoData())
flush(() => logic.viewAsUser('marc'))
flush(() => { logic.openAdd(); logic.setForm('title','Picnic'); logic.setForm('date', logic.isoForOffset(3)); logic.setForm('time','12:00') })
flush(() => { logic.state.form.people = ['yola','babcia']; logic.saveEventMulti() })
const picnic = logic.state.events.find(e => e.title === 'Picnic')
flush(() => logic.viewAsUser('yola'))
flush(() => logic.respondInvite(picnic.id, 'confirmed'))
flush(() => logic.viewAsUser('babcia'))
flush(() => logic.respondInvite(picnic.id, 'declined'))
flush(() => logic.viewAsUser('marc')); flush(() => logic.go('calendar'))
flush(() => { if (logic._calView() !== 'month') logic.calGoMonth() })
flush(() => logic.setState({ calSelDay: picnic.iso }))
const dEv = logic.renderVals().calDetail.events.find(e => e.title === 'Picnic')
ok('creator sees RSVP chips', dEv && dEv.showRsvp && dEv.rsvps.length === 2)
ok('RSVP states correct', dEv.rsvps.some(r => r.name === 'Yola' && r.icon.includes('check')) && dEv.rsvps.some(r => r.name === 'Babcia' && r.icon.includes('x-circle')))
ok('chips render in sheet', text().includes('Yola') && text().includes('Babcia'))
flush(() => logic.viewAsUser('yola'))
flush(() => logic.setState({ calSelDay: picnic.iso }))
const dEv2 = logic.renderVals().calDetail.events.find(e => e.title === 'Picnic')
ok('non-creator sees no RSVP list', !dEv2 || !dEv2.showRsvp)
flush(() => logic.resetDemoData())

// --- mock iPhone chrome is gone; sheets are swipe-enabled ---
ok('no fake status bar', !text().includes('9:41') && !document.querySelector('.fh-statusbar'))
ok('safe-area spacer present', !!document.querySelector('.fh-sbspacer'))
flush(() => logic.openLogHours())
ok('bottom sheets carry swipe class', !!document.querySelector('.fh-sheet:not(.fh-sheet-down)'))
flush(() => logic.setState(logic._allClosed()))
flush(() => logic.openNotif())
ok('top drawer carries swipe-up class', !!document.querySelector('.fh-sheet-down'))
flush(() => logic.setState(logic._allClosed()))

// --- person sheet: Note mode removed; supply quick-chips work ---
flush(() => logic.resetDemoData())
flush(() => logic.viewAsUser('marc'))
flush(() => logic.openPerson('grammy'))
ok('person sheet has no Note option', !text().includes('Write a note for the family log'))
flush(() => logic.setState({ personActionKind: 'supply' }))
const chips = logic.renderVals().personSupplyChips
ok('supply quick chips present', chips.length >= 3, chips.map(c=>c.label).join(','))
flush(() => chips.find(c => c.label === 'Diapers').toggle())
flush(() => chips.find(c => c.label === 'Wipes').toggle())
flush(() => logic.setPersonMsg('for the weekend'))
const beforeMsg = logic.state.messages.length
flush(() => logic.sendPersonAction(false))
const sent = logic.state.messages[logic.state.messages.length - 1]
ok('chip selection builds the request', logic.state.messages.length === beforeMsg + 1 && sent.text.includes('Diapers') && sent.text.includes('Wipes') && sent.text.includes('weekend'))
ok('request addressed to Grammy', sent.to === 'grammy' && sent.kind === 'supply')
flush(() => logic.viewAsUser('grammy'))
ok('lands in Grammy inbox AND bell', logic._inboxItems().some(i => i.id === sent.id) && logic.notifList().some(n => (n.id||'').includes(sent.id) || (n.body||'').includes('Diapers') || (n.title||'').includes('Supply')))

// --- swipe-to-delete: dismissal is per-person and persistent ---
flush(() => logic.dismissNotif(sent.id))
ok('dismissed row leaves Grammy inbox', !logic._inboxItems().some(i => i.id === sent.id))
flush(() => logic.viewAsUser('marc'))
ok('creator still sees their sent item', logic._inboxItems().some(i => i.id === sent.id))
const bellBefore = logic.notifList().length
if (bellBefore > 0) {
  const first = logic.notifList()[0]
  flush(() => first.dismiss())
  ok('bell row dismissible', logic.notifList().length === bellBefore - 1)
} else { ok('bell row dismissible (skipped: empty)', true) }
ok('dismiss handlers on every row', logic.notifList().every(n => typeof n.dismiss === 'function') && logic._inboxItems().every(i => typeof i.dismiss === 'function'))

// --- notes: admin delete everywhere; sitters cannot ---
flush(() => logic.resetDemoData())
flush(() => logic.viewAsUser('babcia'))
flush(() => { logic.openNote(); logic.setNoteText('Snack went great'); logic.saveNote() })
flush(() => logic.viewAsUser('marc'))
const noteRow = logic.allNotes().find(n => n.text === 'Snack went great')
ok('admin sees delete on any note', noteRow && noteRow.canDelete && noteRow.canEdit)
flush(() => logic.viewAsUser('babcia'))
const own = logic.allNotes().find(n => n.text === 'Snack went great')
ok('sitter: edit own, no delete', own.canEdit && !own.canDelete)
flush(() => logic.viewAsUser('marc'))
flush(() => noteRow.del())
ok('note deleted', !logic.allNotes().some(n => n.text === 'Snack went great'))

// --- grandma mode: bell + invites + sheets above the overlay ---
flush(() => logic.resetDemoData())
flush(() => logic.viewAsUser('grammy'))
flush(() => logic.toggleGm())
ok('gm shows invite card', text().includes('invited you'))
flush(() => logic.openNotif())
ok('bell opens over grandma mode', logic.state.notifOpen && !!document.querySelector('.fh-sheet-down'))
flush(() => logic.setState(logic._allClosed()))
flush(() => logic.openAddMenu()) // sitters' + routes to the note composer, same as regular mode
ok('+ works over grandma mode (sitter -> note composer)', logic.state.noteOpen)
flush(() => logic.setState(logic._allClosed()))
flush(() => logic.toggleGm())
flush(() => logic.viewAsUser('marc'))
flush(() => logic.toggleGm())
flush(() => logic.openAddMenu())
ok('+ works over grandma mode (admin -> add menu)', logic.state.addMenuOpen)
flush(() => logic.setState(logic._allClosed()))
flush(() => logic.toggleGm())

// --- ghost fix: no tappable scrims in the generated view ---
const jsx = fs.readFileSync('src/AppView.jsx', 'utf8')
const stopTap = [...jsx.matchAll(/fh-tap[^\n]*onClick=\{v\.stop\}/g)].length + [...jsx.matchAll(/onClick=\{v\.stop\}[^\n]*fh-tap/g)].length
ok('no fh-tap on scrims or sheet bodies (ghost fix)', stopTap === 0)
ok('scrims not tappable', ![...jsx.matchAll(/fh-tap[^\n]*"inset": "0"/g)].length)
ok('sheets render above grandma overlay', jsx.includes('"zIndex": "1600"') || jsx.includes("zIndex\": \"1600") || jsx.includes('zIndex: "1600"') || /zIndex["']?\s*:\s*["']1600/.test(jsx))

// --- calendar visual pass: behaviors ---
flush(() => logic.resetDemoData())
flush(() => logic.viewAsUser('marc'))
flush(() => logic.go('calendar'))
ok("today's detail auto-opens on calendar", logic.state.calSelDay === logic.isoForOffset(0))
flush(() => { if (logic._calView() !== 'month') logic.calGoMonth() })
const det = logic.renderVals().calDetail
ok('detail is open and marked today', det.open === true && det.isToday === true)
ok('TODAY pill renders in detail', text().includes('TODAY'))
ok('settingsMeName now defined', logic.renderVals().settingsMeName === 'Marc')
ok('subtitle has no stray leading dot', !text().includes('  · pickups'))
const jsx2 = fs.readFileSync('src/AppView.jsx', 'utf8')
ok('one-line legend (split glyph present)', jsx2.includes('3px 1px 1px 3px'))
ok('work toggle after detail card', jsx2.indexOf('v.toggleWorkMode') > jsx2.indexOf('v.calDetail.dateLabel'))
ok('nav at standard height', jsx2.includes('"height": "58px"') && !jsx2.includes('"height": "80px"'))
ok('calendar header matches Home padding', !jsx2.includes('"padding": "18px 20px 12px"'))
flush(() => det.close())
ok('detail closable', logic.renderVals().calDetail.open !== true)

// --- ICS export path (Blob/URL under jsdom) ---
try {
  globalThis.URL.createObjectURL = () => 'blob:mock'
  globalThis.URL.revokeObjectURL = () => {}
  flush(() => logic.addDayToCal(logic.isoForOffset(1)))
  ok('ICS export runs', true)
} catch (e) { ok('ICS export runs', false, e.message) }

console.log(failures === 0 ? '\nSMOKE: ALL PASS' : `\nSMOKE: ${failures} FAILURES`)
process.exit(failures ? 1 : 0)
