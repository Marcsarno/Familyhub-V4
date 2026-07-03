// Sarno demo seed data — the mock "database snapshot" the app boots from.
// Extracted verbatim from the prototype state so nothing lives hard-coded in
// app logic. Dates are generated relative to today so the demo stays current;
// once the app runs, changes persist to localStorage like a live app
// (Settings -> "Reset demo data" restores this snapshot).

export const SEED_VERSION = 2
export const STORAGE_KEY = 'sarno_state_v' + SEED_VERSION

// Data that persists across launches. UI state (open sheets, active tab,
// toasts) always boots fresh.
export const PERSISTED_KEYS = [
  'currentUser', 'roles', 'gmOn',
  'events', 'inviteResp', 'dateNight', 'dateNightIso', 'addedCal',
  'log', 'notes', 'kidsLog', 'kidItems', 'dayNotes',
  'diapersResolved', 'shop', 'stock', 'stockFlag', 'resolvedStock', 'customSupplies',
  'workHours', 'handoffs', 'exceptions', 'sched', 'schedOverrides',
  'travelItems', 'travelChecks',
  'logged', 'messages', 'doneTs', 'readNotifs', 'dismissed',
]

export function buildSeedState() {
  return {
    tab:'home',
    flowOpen:false, expandedA:false, expandedL:false,
    kid:'arianna',
    log:{
      arianna:{ dinner:false, bath:false, hair:false, bedtime:false, meds:false },
      lilah:{ nap:true, lunch:true, dinner:false, bath:false, bedtime:false, meds:false },
    },
    notes:{ arianna:'', lilah:'' },
    period:'week', periodOffset:0,
    dateNight:'pending',
    // Yola's proposal targets the Friday of next week (from today, Fri Jul 10)
    dateNightIso:(()=>{ const d=new Date(); const toMon=((8-d.getDay())%7)||7; d.setDate(d.getDate()+toMon+4); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); })(),
    
    diapersResolved:false,
    shop:{ goggles:false, pacifiers:false, snacks:false },
    stock:{ diapers:'low', wipes:'ok', clothes:'ok', sunscreen:'ok' },
    stockFlag:{ diapers:{ by:'babcia', ts:Date.now()-10800000 } },   // id -> { by, ts }
    resolvedStock:{}, // id -> { by, ts, label } : who restocked it and when (shows ~24h)
    events:(()=>{ const iso=(n)=>{ const d=new Date(); d.setDate(d.getDate()+n); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }; const dow=new Date().getDay(); const toSat=(6-dow+7)%7; const toSun=(0-dow+7)%7||7; return [
      { id:1, title:"Family dinner with Grammy", person:'family', by:'yola', kids:[], iso:iso(toSat), time24:'17:30', sub:"Grammy's joining us" },
      { id:2, title:"Lunch — Marc & Yola", person:'marc', by:'marc', kids:[], iso:iso(toSat), time24:'12:30', sub:'Grammy watching the girls' },
      { id:3, title:"Family dinner with Babcia & Kayla", person:'family', by:'marc', kids:[], iso:iso(toSun), time24:'18:00', sub:'Babcia & Kayla over' },
    ]; })(),
    inviteResp:{},   // eventId_user -> { resp:'confirmed'|'declined', ts }
    dismissed:{},    // notifId_user -> ts (swipe-to-delete)
    modalOpen:false, modalMode:'add',
    form:{ id:null, title:'', people:['family'], kids:[], date:'', time:'', notes:'' },
    addMenuOpen:false,
    flagOpen:false, flagType:'reminder', flagKid:'arianna', flagText:'',
    schedPickOpen:false, schedPickOffset:0,
    schedOpen:false, schedKid:'arianna', schedExpand:null, sched:null,
    personOpen:false, personKey:'marc', currentUser:'marc', roles:{ marc:'admin', yola:'admin', babcia:'sitter', kayla:'sitter', grammy:'sitter' }, loggedOut:false, gmOn:false, monthSel:{ mode:null, who:null, kids:[], house:null, start:'07:00', end:'15:30', monthIdx:0 }, schedView:'month', wkKid:'lilah', schedExpandIso:null, calView:'weekly', calMonthIdx:0,  gmTab:'today', gmMonthIdx:0, schedOverrides:{}, schedPickKid:'lilah', schedPickSitter:'babcia', personActionKind:'reminder', personNoteKid:'both',
    workHours:{
      marc:{ Mon:{start:'08:30',end:'16:30'}, Tue:{start:'08:30',end:'16:30'}, Wed:{start:'08:30',end:'16:30'}, Thu:{start:'08:30',end:'16:30'}, Fri:{start:'08:30',end:'16:30'} },
      yola:{ Mon:{start:'08:00',end:'17:00'}, Tue:{start:'08:00',end:'17:00'}, Thu:{start:'07:30',end:'15:00'}, Fri:{start:'07:30',end:'15:00'} }
    }, workMode:false, handoffs:{}, exceptions:{},
    travelItems:{ arianna:['Water bottle'], lilah:['Diaper bag','Water bottle'] }, travelChecks:{}, travelEditOpen:false, travelEditKid:'lilah', travelNewItem:'',
    excOpen:false, excKid:'arianna', excIso:null, excOffset:0,
    supplyAddOpen:false, supplyForm:{ name:'', cat:'household' }, customSupplies:[],
    logOpen:false, logForm:{ who:'babcia', date:'', start:'07:00', end:'15:30' }, logged:(()=>{
      const iso=(n)=>{ const d=new Date(); d.setDate(d.getDate()+n); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); };
      const dow=(new Date().getDay()+6)%7; // 0=Mon
      const today=iso(0);
      const mk=(off,who,start,end,hours,approved,paid)=>({ id:'log_seed_'+off+'_'+who, who, date:iso(off), start, end, hours, pay:hours*25, approved, paid });
      const entries=[
        mk(-dow-7,'babcia','07:00','18:00',11,true,true),
        mk(-dow-6,'babcia','07:00','18:00',11,true,true),
        mk(-dow-4,'kayla','07:00','15:30',8.5,true,false),
        mk(-dow-3,'kayla','07:00','15:30',8.5,true,false),
        mk(-dow,'babcia','07:00','18:00',11,true,false),
        mk(-dow+1,'babcia','07:00','18:00',11,false,false),
      ];
      return entries.filter(e=>e.date<=today);
    })(),
    notifOpen:false, readNotifs:[], personMsg:'', toast:'',
    messages:[
      { id:'m_seed_slip', kind:'reminder', from:'marc', to:'babcia', broadcast:false, text:'Sign permission slip for camp', ts:Date.now()-3600000, confirmed:false, confirmedAt:0 },
      { id:'m_seed_stroller', kind:'reminder', gear:true, from:'babcia', to:'marc', broadcast:false, text:'Bring the stroller', ts:Date.now()-1800000, confirmed:false, confirmedAt:0 }
    ], doneTs:{}, workEditOpen:false,
    myEventsOpen:false, myEventsWho:'marc', addedCal:[],
    dayNotes:[
      { id:'note_seed1', text:'Slept great last night, woke up happy. Ate a full breakfast.', kid:'lilah', author:'babcia', ts:Date.now()-3600000*4 },
      { id:'note_seed2', text:'Made a new friend at camp named Sophie! Talked about her the whole way home.', kid:'arianna', author:'marc', ts:Date.now()-3600000*20 },
      { id:'note_seed3', text:'Both kids loved the park this weekend \u2014 ask them about the big slide.', kid:'both', author:'yola', ts:Date.now()-3600000*30 },
      { id:'note_seed4', text:'Running low on size 4 diapers, down to about half a pack.', kid:'lilah', author:'kayla', ts:Date.now()-3600000*26 },
    ], noteOpen:false, noteEditId:null, noteForm:{ kid:'arianna', text:'' }, gearPick:null, gearTo:null, kidsLog:'daily', kidItems:[{ id:'ki_seed_note', kid:'arianna', type:'note', text:'Loved the new picture books at bedtime', ts:Date.now()-5400000 }], draftA:'', draftL:'',
    pickupsOpen:false,
  };
}

export function loadPersisted() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? JSON.parse(raw) : null
  } catch { return null }
}

let _t = null
export function schedulePersist(state) {
  clearTimeout(_t)
  _t = setTimeout(() => {
    try {
      const out = {}
      for (const k of PERSISTED_KEYS) if (k in state) out[k] = state[k]
      localStorage.setItem(STORAGE_KEY, JSON.stringify(out))
    } catch { /* storage full/unavailable: demo keeps running in memory */ }
  }, 250)
}

export function clearPersisted() {
  try { clearTimeout(_t); localStorage.removeItem(STORAGE_KEY) } catch {}
}
