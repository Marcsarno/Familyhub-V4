// Sarno app logic — ported VERBATIM from the Sarno_9 prototype's x-dc script.
// Do not "clean up" methods here: 1:1 behavioral fidelity is the contract.
// Only changes vs the prototype:
//   1. DCLogic base class replaced by the minimal Store below (same setState semantics).
//   2. FH_AVATARS / KID_FACES / KID_BODIES data-URI constants replaced by bundled imports.
//   3. The setH() viewport IIFE moved to index.html.

import avArianna from './assets/fh_avatars_arianna.png'
import avMarc from './assets/fh_avatars_marc.png'
import avLilah from './assets/fh_avatars_lilah.png'
import avYola from './assets/fh_avatars_yola.png'
import avBabcia from './assets/fh_avatars_babcia.png'
import avGrammy from './assets/fh_avatars_grammy.png'
import avKayla from './assets/fh_avatars_kayla.png'
import faceArianna from './assets/kid_faces_arianna.png'
import faceLilah from './assets/kid_faces_lilah.png'
import bodyArianna from './assets/kid_bodies_arianna.png'
import bodyLilah from './assets/kid_bodies_lilah.png'

const FH_AVATARS = { arianna: avArianna, marc: avMarc, lilah: avLilah, yola: avYola, babcia: avBabcia, grammy: avGrammy, kayla: avKayla };
const KID_FACES = { arianna: faceArianna, lilah: faceLilah };
const KID_BODIES = { arianna: bodyArianna, lilah: bodyLilah };

import { buildSeedState, loadPersisted, schedulePersist, clearPersisted } from './seed.js'

// Live-app boot: seed snapshot overlaid with whatever this device has persisted.
function hydrate(seedState) {
  const stored = loadPersisted()
  return stored ? { ...seedState, ...stored } : seedState
}

// Minimal reactive store replicating the prototype runtime's setState contract:
// setState(objectPatch) or setState(fn(state) -> patch); shallow top-level merge; notify.
class Store {
  constructor() { this._subs = new Set(); this._version = 0; }
  setState(patch) {
    const p = (typeof patch === 'function') ? patch(this.state) : patch;
    this.state = { ...this.state, ...p };
    this._version++;
    this._subs.forEach((fn) => fn());
    schedulePersist(this.state);
  }
  subscribe = (fn) => { this._subs.add(fn); return () => this._subs.delete(fn); };
  getVersion = () => this._version;
}

export class AppLogic extends Store {
  state = hydrate(buildSeedState());

  go(t){
    // Calendar opens with today's detail already expanded.
    const extra = t==='calendar' ? { calSelDay:this.isoForOffset(0) } : {};
    this.setState({...this._allClosed(), tab:t, ...extra});
  }
  _allClosed(){ return { modalOpen:false, supplyAddOpen:false, logOpen:false, schedOpen:false, notifOpen:false, personOpen:false, selfOpen:false, excOpen:false, travelEditOpen:false, pickupsOpen:false, myEventsOpen:false, workEditOpen:false, addMenuOpen:false, flagOpen:false, schedPickOpen:false, noteOpen:false, notesLogOpen:false }; }
  toggleLog(kid,id){ this.setState(s=>({ log:{...s.log,[kid]:{...s.log[kid],[id]:!s.log[kid][id]}} })); }
  setNote(kid,v){ this.setState(s=>({ notes:{...s.notes,[kid]:v} })); }
  markEntryPaid(id){ this.setState(s=>({ logged:s.logged.map(e=>e.id===id?{...e,paid:true}:e) })); }
  // Current period bounds as ISO strings (inclusive).
  _periodBounds(){
    const d=new Date(); d.setHours(0,0,0,0);
    const off=this.state.periodOffset||0;
    const iso=(x)=>x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0');
    if(this.state.period==='month'){
      const start=new Date(d.getFullYear(), d.getMonth()+off, 1);
      const end=new Date(d.getFullYear(), d.getMonth()+off+1, 0);
      return { start:iso(start), end:iso(end) };
    }
    // week: Monday–Sunday containing today, shifted by off weeks
    const dow=(d.getDay()+6)%7; // 0=Mon
    const start=new Date(d); start.setDate(d.getDate()-dow+(off*7));
    const end=new Date(start); end.setDate(start.getDate()+6);
    return { start:iso(start), end:iso(end) };
  }
  periodPrev(){ this.setState(s=>({ periodOffset:(s.periodOffset||0)-1 })); }
  periodNext(){ this.setState(s=>({ periodOffset:Math.min(0,(s.periodOffset||0)+1) })); }
  _setPeriod(p){ this.setState({ period:p, periodOffset:0 }); }
  periodCanNext(){ return (this.state.periodOffset||0) < 0; }
  periodIsCurrent(){ return (this.state.periodOffset||0) === 0; }
  _inPeriod(dateIso){ if(!dateIso) return false; const b=this._periodBounds(); return dateIso>=b.start && dateIso<=b.end; }
  periodLabel(){
    const b=this._periodBounds();
    const mon=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    const fmt=(iso)=>{ const p=iso.split('-').map(Number); return mon[p[1]-1]+' '+p[2]; };
    if(this.state.period==='month'){ const p=b.start.split('-').map(Number); return mon[p[1]-1].toUpperCase()+' '+p[0]; }
    return (fmt(b.start)+' \u2013 '+fmt(b.end)).toUpperCase();
  }
  // Approved entries become payable rows (each separate). Unpaid first, then paid, newest first.
  payRows(){
    const appr=(this.state.logged||[]).filter(e=>e.approved&&this._canSeePay(e) && this._inPeriod(e.date));
    const rows=appr.map(e=>({
      id:e.id, who:this.personName(e.who), whoColor:this.pcolor(e.who), whoTint:this.ptint(e.who), whoInit:this.personName(e.who)[0],
      dateStr:this.shortDate(e.date), span:this.fmt(e.start)+' \u2013 '+this.fmt(e.end),
      hrs:e.hours.toFixed(1)+' hrs', pay:this.money(e.pay),
      paid:!!e.paid, unpaid:!e.paid,
      unpaidAdmin:(!e.paid)&&this.isAdmin(), unpaidSitter:(!e.paid)&&!this.isAdmin(),
      markPaid:()=>this.markEntryPaid(e.id),
      ts:e.ts||0, sort:(e.paid?1:0),
    }));
    // unpaid (0) before paid (1); within each, newest first by id
    rows.sort((a,b)=> a.sort-b.sort || (b.id<a.id?-1:1));
    return rows;
  }
  payEmpty(){ return (this.state.logged||[]).filter(e=>e.approved&&this._canSeePay(e) && this._inPeriod(e.date)).length===0; }
  payUnpaidTotal(){ const t=(this.state.logged||[]).filter(e=>e.approved&&this._canSeePay(e)&&!e.paid&&this._inPeriod(e.date)).reduce((s,e)=>s+e.pay,0); return this.money(t); }
  payEarnedTotal(){ const t=(this.state.logged||[]).filter(e=>e.approved&&this._canSeePay(e)&&this._inPeriod(e.date)).reduce((s,e)=>s+e.pay,0); return this.money(t); }
  payPaidTotal(){ const t=(this.state.logged||[]).filter(e=>e.approved&&this._canSeePay(e)&&e.paid&&this._inPeriod(e.date)).reduce((s,e)=>s+e.pay,0); return this.money(t); }
  money(n){ return '$'+n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}); }
  fmt(t){ if(!t) return ''; const [H,M]=t.split(':').map(Number); const ap=H>=12?'PM':'AM'; const h=((H+11)%12)+1; return `${h}:${String(M).padStart(2,'0')} ${ap}`; }
  pcolor(p){ return ({ marc:'#3f6fb8', yola:'#5fb06e', babcia:'#0f9d9d', kayla:'#a84432', grammy:'#d28fa0', family:'#ef8a4d', arianna:'#9b80c9', lilah:'#e0a93a' })[p] || '#ef8a4d'; }
  ptint(p){ return ({ marc:'#dde7f5', yola:'#dcecdf', babcia:'#d9f0ef', kayla:'#f4e1db', grammy:'#f7e0e6', family:'#fde7d8', arianna:'#efe9f7', lilah:'#fdf3df' })[p] || '#fde7d8'; }
  kcolor(k){ return k==='arianna'?'#9b80c9':(k==='lilah'?'#e0a93a':'#ef6c41'); }
  ktint(k){ return k==='arianna'?'#efe9f7':(k==='lilah'?'#fdf3df':'#fdeadf'); }

  toggleShop(id){ this.setState(s=>({ shop:{...s.shop,[id]:!s.shop[id]} })); }
  flagLow(id){ this.setState(s=>({ stock:{...s.stock,[id]:'low'}, stockFlag:{...(s.stockFlag||{}),[id]:{by:s.currentUser,ts:Date.now()}} })); }
  supplyShop(){
    const meta={ goggles:{label:'New goggles · camp',icon:'ph-sunglasses'}, pacifiers:{label:'Pacifiers',icon:'ph-baby'}, snacks:{label:'Toddler snacks',icon:'ph-cookie'} };
    return ['goggles','pacifiers','snacks'].map(id=>({ id, label:meta[id].label, icon:meta[id].icon, done:this.state.shop[id], notDone:!this.state.shop[id], toggle:()=>this.toggleShop(id) }));
  }
  supplyStock(){
    const meta={ diapers:{label:'Diapers',icon:'ph-baby'}, wipes:{label:'Wipes',icon:'ph-stack'}, clothes:{label:'Spare clothes',icon:'ph-t-shirt'}, sunscreen:{label:'Sunscreen',icon:'ph-sun'} };
    return ['diapers','wipes','clothes','sunscreen'].map(id=>{ const st=this.state.stock[id]; return { id, label:meta[id].label, icon:meta[id].icon, low:st==='low', ok:st==='ok', flag:()=>this.flagLow(id), restock:()=>this.restockItem(id) }; });
  }
  // Gear/task chips -> become a reminder addressed to a chosen person.
  gearChips(){
    const items=[ {id:'stroller',label:'Stroller',icon:'ph-baby-carriage'}, {id:'bathingsuit',label:'Bathing suit',icon:'ph-swimming-pool'}, {id:'bottles',label:'Water bottle',icon:'ph-drop'} ];
    return items.map(g=>({ id:g.id, label:g.label, icon:g.icon, pick:()=>this.pickGear(g) }));
  }
  pickGear(g){ this.setState({ gearPick:g, gearTo:this.state.currentUser }); }
  cancelGear(){ this.setState({ gearPick:null, gearTo:null }); }
  setGearTo(p){ this.setState({ gearTo:p }); }
  gearPickPeople(){
    const me=this.state.currentUser;
    return this.personOrder().map(p=>({ key:p, name:this.personName(p), color:this.pcolor(p),
      sel:(this.state.gearTo||me)===p, notSel:(this.state.gearTo||me)!==p, pick:()=>this.setGearTo(p) }));
  }
  confirmGear(){
    const g=this.state.gearPick; if(!g) return;
    const me=this.state.currentUser; const to=this.state.gearTo||me;
    const m={ id:'m_'+Date.now(), kind:'reminder', gear:true, from:me, to, broadcast:false,
      text:'Bring the '+g.label.toLowerCase(), ts:Date.now(), confirmed:false, confirmedAt:0 };
    this.setState(s=>({ messages:[...(s.messages||[]), m], gearPick:null, gearTo:null, noteOpen:false,
      toast:'Reminder sent to '+this.personName(to) }));
    setTimeout(()=>{ try{ this.setState({toast:''}); }catch(e){} },2200);
  }
  confirmReminder(id){
    this.setState(s=>({ messages:(s.messages||[]).map(m=>m.id===id?{...m, confirmed:true, confirmedAt:Date.now()}:m) }));
  }

  _stockLabels(){ return {diapers:'Diapers',wipes:'Wipes',clothes:'Spare clothes',sunscreen:'Sunscreen'}; }
  restockItem(id){
    if(!this.isAdmin()) return; // only Marc & Yola settle supplies
    const label=this._stockLabels()[id]||'Supplies';
    this.setState(s=>{
      const sf={...(s.stockFlag||{})}; delete sf[id];
      return {
        stock:{...s.stock,[id]:'ok'},
        stockFlag:sf,
        resolvedStock:{...(s.resolvedStock||{}),[id]:{ by:s.currentUser, ts:Date.now(), label }},
        toast:this.personName(s.currentUser)+' restocked '+label.toLowerCase(),
      };
    });
    setTimeout(()=>{ try{ this.setState({toast:''}); }catch(e){} },2200);
  }
  // ===== ONE notification model. Bell and My Page are both lenses on this. =====
  // Returns { alerts:[...], resolved:[...] } already privacy-scoped for the current user.
  _systemNotifs(){
    const out=[]; const resolved=[];
    const admin=this.isAdmin();
    const labels=this._stockLabels();
    // Date night (admins only)
    if(admin && this.state.dateNight==='pending'){
      out.push({ id:'n_date', kind:'date', canDone:false, icon:'ph-fill ph-wine', tint:'#3f6fb8', bg:'#e7eefb',
        title:'Date night request', body:'Yola proposed '+this.dnDateLabel()+' \u00b7 7:00 PM. Tap to respond.',
        ts:Date.now()-7200000, act:()=>{ this.go('home'); this.closeNotif(); } });
    }
    // Supplies low — visible to everyone; only admins can settle them.
    // Event invites (recipient-confirms): whoever is invited sees it in the bell too.
    this.pendingInvites().forEach(ev=>{
      out.push({ id:'n_inv_'+ev.id, kind:'invite', canDone:false, icon:'ph-fill ph-star', tint:this.pcolor(ev.by), bg:this.ptint(ev.by),
        title:'Invite: '+ev.title,
        body:this.personName(ev.by)+' invited you \u00b7 '+this._whenLabel(ev.iso, ev.time24, '')+'. Respond on Home.',
        ts:ev.ts||Date.now(), act:()=>{ this.go('home'); this.closeNotif(); } });
    });
    const flags=this.state.stockFlag||{};
    Object.keys(this.state.stock||{}).forEach(k=>{
      if(this.state.stock[k]==='low'){
        const f=flags[k]||{}; const byName=f.by?this.personName(f.by):null;
        out.push({ id:'n_stock_'+k, kind:'supply', stockId:k, canDone:admin,
          icon:'ph-fill ph-shopping-cart-simple', tint:'#ef6c41', bg:'#fdeadf',
          title:(labels[k]||'Supplies')+' running low',
          body:(byName?('Flagged by '+byName+'. '):'')+(admin?'Mark bought when restocked.':'Marc or Yola will restock.'),
          ts:f.ts||Date.now(), doneLabel:'Mark bought',
          done:()=>this.restockItem(k), act:()=>{ this.closeNotif(); this.openNotesLog(); } });
      }
    });
    // Hours to review (admins only) — informational
    const pend=(this.state.logged||[]).filter(e=>!e.approved);
    if(admin && pend.length){
      out.push({ id:'n_hours', kind:'hours', canDone:false, icon:'ph-fill ph-clock-user', tint:'#5fb06e', bg:'#e7f0e9',
        title:pend.length+' hours entr'+(pend.length>1?'ies':'y')+' to review',
        body:this.personName(pend[0].who)+' logged '+pend[0].hours.toFixed(1)+' hrs. Tap to approve.',
        ts:Date.now()-1800000, act:()=>{ this.go('payments'); this.closeNotif(); } });
    }
    // Resolved supply confirmations — everyone sees, ~24h TTL.
    const rs=this.state.resolvedStock||{}; const DAY=86400000;
    Object.keys(rs).forEach(k=>{ const r=rs[k]; if(Date.now()-r.ts>DAY) return;
      resolved.push({ id:'n_done_'+k, icon:'ph-fill ph-check-circle', tint:'#5fb06e', bg:'#e7f0e9',
        title:this.personName(r.by)+' restocked '+(r.label||'supplies').toLowerCase(),
        body:'Marked bought \u00b7 '+this._timeAgo(r.ts), ts:r.ts });
    });
    return { alerts:out, resolved };
  }
  logItems(kid){
    const meta={
      dinner:{label:'Dinner',icon:'ph-fork-knife'}, bath:{label:'Bath',icon:'ph-bathtub'},
      hair:{label:'Hair wash',icon:'ph-drop'}, bedtime:{label:'Bedtime',icon:'ph-moon'},
      meds:{label:'Medication',icon:'ph-pill'}, nap:{label:'Nap',icon:'ph-moon'}, lunch:{label:'Lunch',icon:'ph-fork-knife'},
    };
    const order={ arianna:['dinner','bath','hair','bedtime','meds'], lilah:['nap','lunch','dinner','bath','bedtime','meds'] };
    return order[kid].map(id=>({ id, label:meta[id].label, icon:meta[id].icon, done:this.state.log[kid][id], notDone:!this.state.log[kid][id], toggle:()=>this.toggleLog(kid,id) }));
  }

  /* old openAdd replaced */
  /* old openEdit replaced */
  closeModal(){ this.setState({ modalOpen:false }); }
  setForm(k,v){ this.setState(s=>({ form:{...s.form,[k]:v} })); }
  deleteEvent(){ const id=this.state.form.id; this.setState(s=>({ events:s.events.filter(e=>e.id!==id), modalOpen:false })); }


  // ---- WEEKLY SCHEDULE: data model ----
  schedInit(){
    const days=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
    const ho=(type,who,time)=>({type,who,time});
    // Arianna — camp Mon–Fri. Mon/Tue/Wed she sleeps at Babcia's, so Marc fetches her there first.
    const aDays={
      Mon:{ where:'camp', handoffs:[ho('drop','marc','07:00'),ho('pick','marc','17:00')], sleeps:'babcia' },
      Tue:{ where:'camp', handoffs:[ho('drop','marc','07:00'),ho('pick','marc','17:00')], sleeps:'babcia' },
      Wed:{ where:'camp', handoffs:[ho('drop','marc','07:00'),ho('pick','marc','17:00')], sleeps:'marc' },
      Thu:{ where:'camp', handoffs:[ho('drop','marc','07:30'),ho('pick','marc','17:00')], sleeps:'marc' },
      Fri:{ where:'camp', handoffs:[ho('drop','marc','07:30'),ho('pick','marc','17:00')], sleeps:'marc' },
      Sat:{ where:'marc', handoffs:[], sleeps:'marc' },
      Sun:{ where:'marc', handoffs:[], sleeps:'marc' },
    };
    // Lilah — Babcia Mon/Tue; Wed with Yola (day off); Kayla Thu/Fri; weekends with Marc.
    const lDays={
      Mon:{ where:'babcia', handoffs:[ho('drop','yola','07:00')], sleeps:'babcia' },
      Tue:{ where:'babcia', handoffs:[ho('drop','yola','07:00')], sleeps:'babcia' },
      Wed:{ where:'yola', handoffs:[ho('pick','marc','18:00')], sleeps:'marc' },
      Thu:{ where:'kayla', handoffs:[ho('drop','marc','07:00'),ho('pick','yola','15:30'),ho('pick','marc','18:00')], sleeps:'marc' },
      Fri:{ where:'kayla', handoffs:[ho('drop','marc','07:00'),ho('pick','yola','15:30'),ho('pick','marc','18:00')], sleeps:'marc' },
      Sat:{ where:'marc', handoffs:[], sleeps:'marc' },
      Sun:{ where:'marc', handoffs:[], sleeps:'marc' },
    };
    const clone=(o)=>({where:o.where, handoffs:o.handoffs.map(h=>({...h})), sleeps:o.sleeps});
    return {
      arianna:{ label:'Camp', days:Object.fromEntries(days.map(d=>[d, clone(aDays[d])])) },
      lilah:{ label:'', days:Object.fromEntries(days.map(d=>[d, clone(lDays[d])])) },
    };
  }
  _drops(day){ return (day.handoffs||[]).filter(h=>h.type==='drop'); }
  _picks(day){ return (day.handoffs||[]).filter(h=>h.type==='pick'); }
  _firstDrop(day){ return this._drops(day)[0]||null; }
  _lastPick(day){ const p=this._picks(day); return p[p.length-1]||null; }
  _isOut(day){ return (day.handoffs||[]).length>0 && !day._off; }
  _dDrop(day){ const h=this._firstDrop(day); return h?h.time:''; }
  _dPick(day){ const h=this._lastPick(day); return h?h.time:''; }
  _dDropBy(day){ const h=this._firstDrop(day); return h?h.who:'marc'; }
  _dPickBy(day){ const h=this._lastPick(day); return h?h.who:'marc'; }
  _whereKey(day){ return day.where||'marc'; }
  _placeName(kid,day){ if(kid==='arianna' && day.where==='camp') return this.state.sched.arianna.label||'Camp'; return this.houseName(day.where); }
  _chain(day){ const hs=day.handoffs||[]; if(!hs.length) return 'Home day'; return hs.map(h=>(h.type==='drop'?'\u2193':'\u2191')+' '+this.personName(h.who)+' '+this.fmt(h.time)).join('  ·  '); }

  openSched(kid){ this.setState({ ...this._allClosed(), schedOpen:true, schedKid:kid, schedExpand:this.todayKey(), schedExpandIso:this.isoForOffset(0) }); }
  closeSched(){ this.setState({ schedOpen:false }); }
  setSchedLabel(v){ this.setState(s=>({ sched:{...s.sched, arianna:{...s.sched.arianna, label:v}} })); }
  expandDay(day){ this.setState(s=>({ schedExpand: s.schedExpand===day ? null : day })); }
  setSchedWhere(kid,day,val){ this.setState(s=>({ sched:{...s.sched, [kid]:{...s.sched[kid], days:{...s.sched[kid].days, [day]:{...s.sched[kid].days[day], where:val}}}} })); }
  setSchedSleeps(kid,day,val){ this.setState(s=>({ sched:{...s.sched, [kid]:{...s.sched[kid], days:{...s.sched[kid].days, [day]:{...s.sched[kid].days[day], sleeps:val}}}} })); }
  setHandoffField(kid,day,idx,field,val){
    this.setState(s=>{ const hs=s.sched[kid].days[day].handoffs.map((h,i)=>i===idx?{...h,[field]:val}:h);
      return { sched:{...s.sched, [kid]:{...s.sched[kid], days:{...s.sched[kid].days, [day]:{...s.sched[kid].days[day], handoffs:hs}}}} }; });
  }
  addHandoff(kid,day,type){
    this.setState(s=>{ const cur=s.sched[kid].days[day].handoffs||[]; const hs=[...cur, {type, who:s.currentUser||'marc', time:type==='drop'?'08:00':'17:00'}];
      return { sched:{...s.sched, [kid]:{...s.sched[kid], days:{...s.sched[kid].days, [day]:{...s.sched[kid].days[day], handoffs:hs}}}} }; });
  }
  removeHandoff(kid,day,idx){
    this.setState(s=>{ const hs=(s.sched[kid].days[day].handoffs||[]).filter((_,i)=>i!==idx);
      return { sched:{...s.sched, [kid]:{...s.sched[kid], days:{...s.sched[kid].days, [day]:{...s.sched[kid].days[day], handoffs:hs}}}} }; });
  }
  houseName(h){ return ({marc:"Marc's", yola:"Yola's", babcia:"Babcia's", kayla:"Kayla's", grammy:"Grammy's", camp:'Camp', school:'School'})[h]||(h?(h.charAt(0).toUpperCase()+h.slice(1)):"Marc's"); }
  personName(p){ return ({marc:'Marc', yola:'Yola', babcia:'Babcia', kayla:'Kayla', grammy:'Grammy'})[p]||p; }
  todayKey(){ return ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][new Date().getDay()]; }
  dayFull(d){ return ({Mon:'Monday',Tue:'Tuesday',Wed:'Wednesday',Thu:'Thursday',Fri:'Friday',Sat:'Saturday',Sun:'Sunday'})[d]||d; }

  // Apply Mon's where + handoffs to Tue–Fri (copies location + times, per spec).
  applyWhereToWeekdays(kid){
    this.setState(s=>{
      const mon=s.sched[kid].days.Mon; const nd={...s.sched[kid].days};
      ['Tue','Wed','Thu','Fri'].forEach(d=>{ nd[d]={...nd[d], where:mon.where, handoffs:(mon.handoffs||[]).map(h=>({...h}))}; });
      return { sched:{...s.sched, [kid]:{...s.sched[kid], days:nd}} };
    });
  }

  _schedRows(kid){
    const days=['Mon','Tue','Wed','Thu','Fri','Sat','Sun']; const today=this.todayKey(); const exp=this.state.schedExpand;
    return days.map(d=>{
      const x=this.state.sched[kid].days[d];
      const handoffRows=(x.handoffs||[]).map((h,idx)=>({
        idx, isDrop:h.type==='drop', isPick:h.type==='pick', who:h.who, time:h.time,
        typeLabel:h.type==='drop'?'Drop-off':'Pickup',
        onWho:(e)=>this.setHandoffField(kid,d,idx,'who',e.target.value),
        onTime:(e)=>this.setHandoffField(kid,d,idx,'time',e.target.value),
        remove:()=>this.removeHandoff(kid,d,idx),
        conflict:false, conflictName:this.personName(h.who),
      }));
      return {
        day:d, dayFull:this.dayFull(d), isToday:d===today, open:exp===d, closed:exp!==d,
        expand:()=>this.expandDay(d),
        out:this._isOut(x), home:!this._isOut(x),
        summary:this._isOut(x)?this._chain(x):'Home day',
        where:x.where, onWhere:(e)=>this.setSchedWhere(kid,d,e.target.value),
        handoffRows, hasHandoffs:handoffRows.length>0,
        addDrop:()=>this.addHandoff(kid,d,'drop'), addPick:()=>this.addHandoff(kid,d,'pick'),
        sleeps:x.sleeps, onSleeps:(e)=>this.setSchedSleeps(kid,d,e.target.value),
        openExcDay:()=>this.openExc(kid,this.offsetForWeekday(d)),
      };
    });
  }
  schedRowsA(){ return this._schedRows('arianna'); }
  schedRowsL(){ return this._schedRows('lilah'); }

  // ---- WHO'S HELPING TODAY (derived from schedule) ----
  isAdmin(p){ p=p||this.state.currentUser; return (this.state.roles && this.state.roles[p])==='admin'; }
  _canSeeEvent(ev){ if(this.isAdmin()) return true; if(!ev) return true; const me=this.state.currentUser; const ppl=(Array.isArray(ev.people)&&ev.people.length)?ev.people:(ev.person?[ev.person]:['family']); return ppl.indexOf('family')>=0 || ppl.indexOf(me)>=0; }
  _isSitter(p){ p=p||this.state.currentUser; return ['babcia','kayla','grammy'].indexOf(p)>=0; }
  _assignedOn(iso){ if(this.isAdmin()) return true; const me=this.state.currentUser; if(!this._isSitter(me)) return true; if(!this.state.sched) this.state.sched=this.schedInit(); const dk=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][(new Date(iso+'T00:00:00').getDay()+6)%7]; let inv=false; ['arianna','lilah'].forEach(kid=>{ if(this._watcherOf(kid,iso)===me) inv=true; const day=this.resolveDay(kid,iso,this.state.sched[kid].days[dk]); (day.handoffs||[]).forEach(h=>{ if(h.who===me) inv=true; }); }); return inv; }
  _canSeePay(e){ if(this.isAdmin()) return true; return e && e.who===this.state.currentUser; }
  setRole(p,role){ this.setState(s=>({ roles:{...s.roles, [p]:role} })); }
  viewAsUser(p){ this.setState({ ...this._allClosed(), currentUser:p, tab:'home', workMode:false, calSelDay:null }); }
  doLogout(){ this.setState({ loggedOut:true }); }
  doLogin(){ this.setState({ loggedOut:false, currentUser:'marc', tab:'home' }); }
  personOrder(){ const all=['marc','yola','babcia','kayla','grammy']; const me=this.state.currentUser; return [me, ...all.filter(p=>p!==me)]; }

  helpersToday(){
    if(!this.state.sched) this.state.sched = this.schedInit();
    const tdy=this.todayKey();
    const a=this.state.sched.arianna.days[tdy];
    const l=this.state.sched.lilah.days[tdy];
    // Build a role per person for today.
    const roles={ marc:[], yola:[], babcia:[], kayla:[], grammy:[] };
    // Whoever's house each kid is AT is "watching" them
    const lWhere=this._whereKey(l); if(roles[lWhere]) roles[lWhere].push('Has Lilah');
    const aWhere=this._whereKey(a); if(this._isOut(a) && roles[aWhere]) roles[aWhere].push('Has Arianna');
    // People doing handoffs are on duty
    [['Arianna',a],['Lilah',l]].forEach(([nm,day])=>{
      (day.handoffs||[]).forEach(h=>{
        if(!roles[h.who]) return;
        const tag=nm+(h.type==='drop'?' drop':' pickup');
        if(!roles[h.who].includes(tag)) roles[h.who].push(tag);
      });
    });
    const order=this.personOrder();
    const canSeeCover=this.isAdmin()||this._assignedOn(this.isoForOffset(0));
    return order.map(p=>{
      const tasks=canSeeCover?roles[p]:[];
      const on=tasks.length>0;
      let status=canSeeCover?'Off today':'Family';
      if(on){
        const has=tasks.find(t=>t.startsWith('Has '));
        status = has ? has : tasks[0];
      }
      const uri=this.avatarUri(p);
      const isAdmin=(p==='marc'||p==='yola');
      const wn=isAdmin?this.workingNow(p):null;
      return { key:p, name:this.personName(p), avatar:uri, bg:'url("'+uri+'")',
        me:p===this.state.currentUser, notMe:p!==this.state.currentUser,
        meOn:p===this.state.currentUser && on, meOff:p===this.state.currentUser && !on,
        otherOn:p!==this.state.currentUser && on, otherOff:p!==this.state.currentUser && !on,
        on, off:!on, status, color:this.pcolor(p),
        working:!!wn, workNote:wn||'',
        imgPos:this.avatarPos(p),
        open:()=>this.openPerson(p) };
    });
  }
  // Is this admin currently within their entered work hours today? Returns 'Working' / 'Working until 5:00 PM' or null.
  workingNow(person){
    const wh=(this.state.workHours||{})[person]; if(!wh) return null;
    const tdy=this.todayKey(); const slot=wh[tdy]; if(!slot||!slot.start||!slot.end) return null;
    // respect a day-off toggle (availability false = day off / not working)
    const av=(this.state.availability||{})[person]||{}; if(av[tdy]===false) return null;
    const now=new Date(); const nowMin=now.getHours()*60+now.getMinutes();
    const toMin=(t)=>{ const p=t.split(':').map(Number); return p[0]*60+p[1]; };
    const s=toMin(slot.start), e=toMin(slot.end);
    if(nowMin>=s && nowMin<e) return 'Working til '+this.fmt(slot.end);
    return null;
  }
  avatarUri(p){ return (typeof FH_AVATARS!=='undefined' && FH_AVATARS[p]) || ''; }
  avatarPos(p){ var z='scale(1.3)'; return ({ marc:z+' translate(6%,0)', yola:z+' translate(9%,0)', babcia:z+' translate(0,0)', kayla:z+' translate(16%,0)', grammy:z+' translate(13%,0)', arianna:z+' translate(10%,0)', lilah:z+' translate(-15%,-12%)' })[p] || z+' translate(0,0)'; }
  handoffKey(kid,type){ return kid+'_'+type+'_'+this.todayKey(); }
  confirmHandoff(kid,type){ const key=this.handoffKey(kid,type); const now=new Date(); const hh=String(now.getHours()).padStart(2,'0'); const mm=String(now.getMinutes()).padStart(2,'0'); const who=this.state.currentUser; this.setState(s=>({ handoffs:{...(s.handoffs||{}), [key]:{ who, time:hh+':'+mm } } })); const verb=type==='drop'?'Dropped off':'Picked up'; const kidName=kid.charAt(0).toUpperCase()+kid.slice(1); this.setState({ toast:verb+' \u2014 '+kidName }); setTimeout(()=>{ try{ this.setState({ toast:'' }); }catch(e){} }, 2600); }
  undoHandoff(kid,type){ const key=this.handoffKey(kid,type); this.setState(s=>{ const h={...(s.handoffs||{})}; delete h[key]; return { handoffs:h }; }); }
  handoffInfo(kid,type){ const key=this.handoffKey(kid,type); const h=(this.state.handoffs||{})[key]; if(!h) return { done:false, notDone:true }; return { done:true, notDone:false, who:this.personName(h.who), timeStr:this.fmt(h.time) }; }
  isoForOffset(offset){ const d=new Date(); d.setDate(d.getDate()+offset); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
  kidStatus(kid){ if(!this.state.sched) this.state.sched=this.schedInit(); const tdy=this.todayKey(); const iso=this.isoForOffset(0); const tmpl=this.state.sched[kid].days[tdy]; const day=this.resolveDay(kid,iso,tmpl); const name=(kid==='arianna'?'Arianna':'Lilah'); const color=this.pcolor(kid); const place=this._placeName(kid,day); const canSeeK=this.isAdmin()||this._assignedOn(iso); if(!canSeeK){ return { kid, name, color, icon:'ph-house', tint:this.ptint(kid), text:'With family today', sub:'', isExc:false }; } const dropDone=this.handoffInfo(kid,'drop').done; const pickDone=this.handoffInfo(kid,'pick').done; const pickWho=this.handoffInfo(kid,'pick').who; const pickTime=this.handoffInfo(kid,'pick').timeStr; const fd=this._firstDrop(day); const lp=this._lastPick(day);
    if(day._off || !this._isOut(day)){ return { kid, name, color, icon:'ph-house-line', tint:this.ptint(kid), text:'Home today', sub:'No drop-off or pickup', isExc:day._exc }; }
    if(pickDone){ return { kid, name, color, icon:'ph-check-circle', tint:'#e7f1e6', text:'Picked up · with '+pickWho, sub:'Confirmed '+pickTime, isExc:day._exc }; }
    if(dropDone){ return { kid, name, color, icon:'ph-map-pin', tint:this.ptint(kid), text:'At '+place, sub:(lp?('Pickup '+this.fmt(lp.time)+' · '+this.personName(lp.who)):'No pickup set'), isExc:day._exc }; }
    return { kid, name, color, icon:'ph-clock', tint:this.ptint(kid), text:(fd?('Drop-off '+this.fmt(fd.time)+' · '+this.personName(fd.who)):'No drop-off set'), sub:place+(lp?(' until '+this.fmt(lp.time)):''), isExc:day._exc }; }
  kidStatuses(){ return [this.kidStatus('arianna'), this.kidStatus('lilah')]; }
  travelCheckKey(kid,item){ return kid+'|'+item+'|'+this.todayKey(); }
  toggleTravel(kid,item){ const key=this.travelCheckKey(kid,item); this.setState(s=>{ const tc={...(s.travelChecks||{})}; tc[key]=!tc[key]; return { travelChecks:tc }; }); }
  isTravelChecked(kid,item){ return !!(this.state.travelChecks||{})[this.travelCheckKey(kid,item)]; }
  travelList(kid){ const items=(this.state.travelItems||{})[kid]||[]; return items.map(it=>({ kid, item:it, checked:this.isTravelChecked(kid,it), unchecked:!this.isTravelChecked(kid,it), toggle:()=>this.toggleTravel(kid,it), remove:()=>this.removeTravelItem(kid,it) })); }
  travelToBring(kid){ const items=(this.state.travelItems||{})[kid]||[]; return items.filter(it=>this.isTravelChecked(kid,it)); }
  addTravelItem(kid){ const v=(this.state.travelNewItem||'').trim(); if(!v) return; this.setState(s=>{ const ti={...(s.travelItems||{})}; const list=[...(ti[kid]||[])]; if(!list.includes(v)) list.push(v); ti[kid]=list; return { travelItems:ti, travelNewItem:'' }; }); }
  removeTravelItem(kid,item){ this.setState(s=>{ const ti={...(s.travelItems||{})}; ti[kid]=(ti[kid]||[]).filter(x=>x!==item); return { travelItems:ti }; }); }
  openTravelEdit(kid){ this.setState({ ...this._allClosed(), travelEditOpen:true, travelEditKid:kid, travelNewItem:'' }); }
  closeTravelEdit(){ this.setState({ travelEditOpen:false }); }
  setTravelNewItem(v){ this.setState({ travelNewItem:v }); }
  greetWord(){ const h=new Date().getHours(); if(h<12) return 'Good morning'; if(h<17) return 'Good afternoon'; return 'Good evening'; }
  offsetForWeekday(dayKey){ const keys=['Sun','Mon','Tue','Wed','Thu','Fri','Sat']; const target=keys.indexOf(dayKey); const today=new Date().getDay(); let off=(target-today+7)%7; return off; }
  excKey(kid,iso){ return kid+'_'+iso; }
  getException(kid,iso){ return (this.state.exceptions||{})[this.excKey(kid,iso)]||null; }
  setExceptionField(kid,iso,field,v){ this.setState(s=>{ const ex={...(s.exceptions||{})}; const key=kid+'_'+iso; const cur={...(ex[key]||{})}; if(v===''||v===null||v===undefined){ delete cur[field]; } else { cur[field]=v; } if(Object.keys(cur).length===0){ delete ex[key]; } else { ex[key]=cur; } return { exceptions:ex }; }); }
  clearException(kid,iso){ this.setState(s=>{ const ex={...(s.exceptions||{})}; delete ex[kid+'_'+iso]; return { exceptions:ex }; }); }
  openExc(kid,offset){ if(!this.state.sched) this.state.sched=this.schedInit(); const iso=this.isoForOffset(offset); this.setState({ ...this._allClosed(), excOpen:true, excKid:kid, excIso:iso, excOffset:offset, pickupsOpen:false }); }
  closeExc(){ this.setState({ excOpen:false }); }
  excView(){ const kid=this.state.excKid; const iso=this.state.excIso; if(!iso) return { ready:false }; const keys=['Sun','Mon','Tue','Wed','Thu','Fri','Sat']; const parts=iso.split('-'); const dt=new Date(Number(parts[0]),Number(parts[1])-1,Number(parts[2])); const k=keys[dt.getDay()]; const tmpl=this.state.sched[kid].days[k]; const merged=this.resolveDay(kid,iso,tmpl); const ex=this.getException(kid,iso)||{}; const dateStr=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][dt.getDay()]+', '+['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][dt.getMonth()]+' '+dt.getDate(); const isLilah=(kid==='lilah');
    const handoffRows=(merged.handoffs||[]).map((h,idx)=>({
      idx, isDrop:h.type==='drop', isPick:h.type==='pick', who:h.who, time:h.time, typeLabel:h.type==='drop'?'Drop-off':'Pickup',
      onWho:(e)=>this.setExcHandoff(kid,iso,k,idx,'who',e.target.value),
      onTime:(e)=>this.setExcHandoff(kid,iso,k,idx,'time',e.target.value),
      remove:()=>this.removeExcHandoff(kid,iso,k,idx),
    }));
    return { ready:true, kidName:(kid==='arianna'?'Arianna':'Lilah'), kidColor:this.pcolor(kid==='arianna'?'arianna':'lilah'), dateStr, hasExc:!!this.getException(kid,iso), isOff:merged._off, notOff:!merged._off, isLilah, isArianna:!isLilah,
      where:merged.where||'marc', onWhere:(e)=>this.setExceptionField(kid,iso,'where',e.target.value),
      chain:this._chain(merged), handoffRows, hasHandoffs:handoffRows.length>0,
      addDrop:()=>this.addExcHandoff(kid,iso,k,'drop'), addPick:()=>this.addExcHandoff(kid,iso,k,'pick'),
      toggleOff:()=>this.setExceptionField(kid,iso,'off', merged._off?'':true),
      clear:()=>{ this.clearException(kid,iso); this.setState({ excOpen:false, toast:'Exception cleared' }); setTimeout(()=>{ try{ this.setState({toast:''}); }catch(e){} },2200); } }; }
  // Exception handoff editing: seed from template on first edit, then mutate the exception's handoffs array.
  _excHandoffsSeed(kid,iso,dayKey){ const ex=this.getException(kid,iso)||{}; if(Array.isArray(ex.handoffs)) return ex.handoffs.map(h=>({...h})); return (this.state.sched[kid].days[dayKey].handoffs||[]).map(h=>({...h})); }
  setExcHandoff(kid,iso,dayKey,idx,field,val){ const hs=this._excHandoffsSeed(kid,iso,dayKey); if(hs[idx]) hs[idx]={...hs[idx],[field]:val}; this.setExceptionField(kid,iso,'handoffs',hs); }
  addExcHandoff(kid,iso,dayKey,type){ const hs=this._excHandoffsSeed(kid,iso,dayKey); hs.push({type, who:this.state.currentUser||'marc', time:type==='drop'?'08:00':'17:00'}); this.setExceptionField(kid,iso,'handoffs',hs); }
  removeExcHandoff(kid,iso,dayKey,idx){ const hs=this._excHandoffsSeed(kid,iso,dayKey).filter((_,i)=>i!==idx); this.setExceptionField(kid,iso,'handoffs',hs); }
  resolveDay(kid,iso,tmpl){ const ex=this.getException(kid,iso); if(!ex) return {...tmpl, handoffs:(tmpl.handoffs||[]).map(h=>({...h})), _exc:false, _off:false}; const merged={...tmpl, handoffs:(tmpl.handoffs||[]).map(h=>({...h}))}; if(ex.where!==undefined) merged.where=(ex.where==="__none__"?"":ex.where); if(ex.sleeps!==undefined) merged.sleeps=(ex.sleeps==="__none__"?"":ex.sleeps); if(Array.isArray(ex.handoffs)) merged.handoffs=ex.handoffs.map(h=>({...h})); merged._exc=true; merged._off=(ex.off===true); if(ex.off===true) merged.handoffs=[]; return merged; }
  closePerson(){ this.setState({ personOpen:false }); }

  // ===== MULTI-PERSON EVENTS =====
  openAdd(){ this.setState({ ...this._allClosed(), modalOpen:true, modalMode:'add', form:{ id:null, title:'', people:['family'], kids:[], date:'', time:'', notes:'' } }); }
  // ---- Day notes ----
  openNote(kid){ this.setState({ ...this._allClosed(), noteOpen:true, noteEditId:null, noteForm:{ kid:kid||'arianna', text:'' } }); }
  openNoteEdit(n){ this.setState({ ...this._allClosed(), noteOpen:true, noteEditId:n.id, noteForm:{ kid:n.kid, text:n.text } }); }
  closeNote(){ this.setState({ noteOpen:false }); }
  setNoteKid(k){ this.setState(s=>({ noteForm:{...s.noteForm, kid:k} })); }
  setNoteText(v){ this.setState(s=>({ noteForm:{...s.noteForm, text:v} })); }
  saveNote(){
    const f=this.state.noteForm; const text=(f.text||'').trim(); if(!text) return;
    if(this.state.noteEditId){
      const eid=this.state.noteEditId;
      this.setState(s=>({ dayNotes:(s.dayNotes||[]).map(n=>n.id===eid?{...n, text, kid:f.kid}:n), noteOpen:false, noteEditId:null, toast:'Note updated' }));
      setTimeout(()=>{ try{ this.setState({toast:''}); }catch(e){} },2200);
      return;
    }
    const note={ id:'note_'+Date.now(), text, kid:f.kid, author:this.state.currentUser||'marc', ts:Date.now() };
    this.setState(s=>({ dayNotes:[note,...(s.dayNotes||[])], noteOpen:false, toast:'Note added' }));
    setTimeout(()=>{ try{ this.setState({toast:''}); }catch(e){} },2000);
  }
  notesFor(kid){
    const cutoff=Date.now()-7*24*60*60*1000;
    return (this.state.dayNotes||[]).filter(n=>n.ts>=cutoff && (n.kid===kid||n.kid==='both'))
      .sort((a,b)=>b.ts-a.ts)
      .map(n=>({
        id:n.id, text:n.text, kid:n.kid,
        authorName:this.personName(n.author), authorColor:this.pcolor(n.author), authorInit:this.personName(n.author)[0],
        kidLabel: n.kid==='both'?'Both kids':(n.kid==='arianna'?'Arianna':'Lilah'),
        isBoth:n.kid==='both', timeAgo:this._timeAgo(n.ts),
      }));
  }
  _timeAgo(ts){
    const d=Date.now()-ts; const m=Math.floor(d/60000);
    if(m<1) return 'just now'; if(m<60) return m+'m ago';
    const h=Math.floor(m/60); if(h<24) return h+'h ago';
    const dy=Math.floor(h/24); return dy+'d ago';
  }
  // Build today's chronological flow from the real schedule: every handoff across both kids, plus bedtime.
  dayFlow(){
    if(!this.state.sched) this.state.sched=this.schedInit();
    const tdy=this.todayKey();
    const a=this.resolveDay('arianna', this.isoForOffset(0), this.state.sched.arianna.days[tdy]);
    const l=this.resolveDay('lilah', this.isoForOffset(0), this.state.sched.lilah.days[tdy]);
    const now=new Date(); const nowMin=now.getHours()*60+now.getMinutes();
    const toMin=(t)=>{ if(!t) return 0; const p=t.split(':').map(Number); return p[0]*60+p[1]; };
    const rows=[];
    [['arianna','Arianna',a],['lilah','Lilah',l]].forEach(([kid,nm,day])=>{
      const place=this._placeName(kid,day);
      (day.handoffs||[]).forEach(h=>{
        const who=this.personName(h.who);
        const isDrop=h.type==='drop';
        const text = isDrop ? (who+' drops '+nm+' at '+place) : (who+' picks up '+nm+(kid==='lilah'?(' from '+this.houseName(day.where)):''));
        rows.push({ min:toMin(h.time), time:h.time, kid, who:h.who, color:this.pcolor(h.who), text });
      });
    });
    // sort chronologically
    rows.sort((x,y)=>x.min-y.min);
    // mark done / up-next: first future item is "up next"; past items "done" (only if today)
    let upNextSet=false;
    const out=rows.map(r=>{
      const past = r.min < nowMin;
      let tag='';
      if(past){ tag='done'; }
      else if(!upNextSet){ tag='upnext'; upNextSet=true; }
      const hh=(r.min/60|0), mm=r.min%60; let H=hh%12||12; const ap=hh<12?'a':'p';
      return {
        time:H+':'+String(mm).padStart(2,'0')+ap, dotColor:r.color, text:r.text,
        done:tag==='done', upNext:tag==='upnext',
        sub: tag==='done' ? 'Done' : (tag==='upnext' ? 'Up next' : ''),
        hasSub: tag!=='', hollow:false, notHollow:true,
      };
    });
    // bedtime row (from sleeps) — both kids; show once
    const sleepsA=this.houseName(a.sleeps);
    out.push({ time:'8:00p', dotColor:'', text:'Bedtime · both at '+sleepsA, done:false, upNext:false, sub:'', hasSub:false, hollow:true, notHollow:false });
    return out;
  }
  openAddMenu(){ if(!this.isAdmin()){ this.openNote('arianna'); return; } this.setState({ ...this._allClosed(), addMenuOpen:true }); }
  closeAddMenu(){ this.setState({ addMenuOpen:false }); }
  // --- Flag something (combined reminder / supply / note) ---
  openFlag(){ this.setState({ ...this._allClosed(), flagOpen:true, flagType:'reminder', flagKid:'arianna', flagText:'' }); }
  closeFlag(){ this.setState({ flagOpen:false }); }
  setFlagType(t){ this.setState({ flagType:t }); }
  setFlagKid(k){ this.setState({ flagKid:k }); }
  setFlagText(v){ this.setState({ flagText:v }); }
  saveFlag(){
    const text=(this.state.flagText||'').trim(); if(!text) return;
    const item={ id:'ki_'+Date.now(), kid:this.state.flagKid, type:this.state.flagType, text, ts:Date.now() };
    this.setState(s=>({ kidItems:[item, ...(s.kidItems||[])], flagOpen:false, flagText:'', toast:'Posted' }));
    setTimeout(()=>{ try{ this.setState({toast:''}); }catch(e){} },2000);
  }
  // --- Adjust schedule: pick kid + day, then open the one-off editor ---
  openSchedPick(){ this.setState({ ...this._allClosed(), schedPickOpen:true, schedPickKid:'arianna', schedPickOffset:0 }); }
  closeSchedPick(){ this.setState({ schedPickOpen:false }); }
  setSchedPickOffset(o){ this.setState({ schedPickOffset:Number(o) }); }
  confirmSchedPick(){ const kid=this.state.schedPickKid, off=this.state.schedPickOffset; this.setState({ schedPickOpen:false }); this.openExc(kid, off); }
  openEdit(ev){
    const people = Array.isArray(ev.people) ? ev.people.slice() : (ev.person ? [ev.person] : ['family']);
    this.setState({ ...this._allClosed(), modalOpen:true, modalMode:'edit', form:{ id:ev.id, title:ev.title, people, kids:(ev.kids||[]), date:ev.iso||'', time:ev.time24||'', notes:ev.sub||'' } });
  }
  togglePerson(key){
    this.setState(s=>{
      let people = (s.form.people||[]).slice();
      if(key==='family'){ people=['family']; }
      else {
        people = people.filter(x=>x!=='family');
        if(people.includes(key)) people = people.filter(x=>x!==key);
        else people.push(key);
        if(people.length===0) people=['family'];
      }
      return { form:{...s.form, people} };
    });
  }
  openEvent(id){
    if(!this.isAdmin()) return;
    const ev=(this.state.events||[]).find(e=>String(e.id)===String(id));
    if(!ev) return;
    this.setState({ ...this._allClosed(), modalOpen:true, modalMode:'edit',
      form:{ id:ev.id, title:ev.title||'', people:(ev.people&&ev.people.length?ev.people:(ev.person?[ev.person]:['family'])),
             kids:(ev.kids||[]), date:ev.iso||'', time:ev.time24||'', notes:ev.sub||'' } });
  }
  saveEventMulti(){
    const f=this.state.form;
    const people = (f.people&&f.people.length)?f.people:['family'];
    const prev = (this.state.modalMode==='edit') ? (this.state.events||[]).find(e=>e.id===f.id) : null;
    const ev={ id:f.id||Date.now(), title:(f.title||'').trim()||'Untitled event', people, person:people[0], kids:(f.kids||[]), iso:f.date, time24:f.time, sub:f.notes,
      by:(prev&&prev.by)||this.state.currentUser, ts:(prev&&prev.ts)||Date.now() };
    this.setState(s=>{
      const events = s.modalMode==='edit' ? s.events.map(e=>e.id===f.id?ev:e) : [...s.events, ev];
      return { events, modalOpen:false };
    });
  }
  peoplePills(){
    const all=['marc','yola','babcia','kayla','grammy','family'];
    const sel=this.state.form.people||['family'];
    return all.map(k=>({ key:k, name:this.personName2(k), color:this.pcolor(k),
      on:sel.includes(k), off:!sel.includes(k), toggle:()=>this.togglePerson(k) }));
  }
  personName2(p){ return ({marc:'Marc',yola:'Yola',babcia:'Babcia',kayla:'Kayla',grammy:'Grammy',family:'Whole family'})[p]||p; }

  // ===== EVENT INVITES (recipient-confirms, mirrors the date-night card) =====
  _eventInvitees(ev){
    const ppl=(Array.isArray(ev.people)&&ev.people.length)?ev.people:(ev.person?[ev.person]:['family']);
    const all=['marc','yola','babcia','kayla','grammy'];
    const set=ppl.indexOf('family')>=0 ? all : ppl.filter(p=>all.indexOf(p)>=0);
    return set.filter(p=>p!==ev.by);
  }
  _inviteKey(evId,user){ return evId+'_'+user; }
  pendingInvites(user){
    user=user||this.state.currentUser;
    const today=this.isoForOffset(0);
    return (this.state.events||[])
      .filter(ev=>ev.by && ev.by!==user && (ev.iso||'')>=today)
      .filter(ev=>this._eventInvitees(ev).indexOf(user)>=0)
      .filter(ev=>!(this.state.inviteResp||{})[this._inviteKey(ev.id,user)])
      .sort((a,b)=>((a.iso||'')+(a.time24||'')) < ((b.iso||'')+(b.time24||'')) ? -1 : 1);
  }
  respondInvite(evId,resp){
    const me=this.state.currentUser;
    this.setState(st=>({ inviteResp:{ ...(st.inviteResp||{}), [this._inviteKey(evId,me)]:{ resp, ts:Date.now() } },
      toast: resp==='confirmed' ? 'Confirmed \u2014 see you there' : 'Invite declined' }));
    this._clearToast();
  }
  inviteCards(){
    return this.pendingInvites().map(ev=>({
      id:ev.id, title:ev.title,
      byName:this.personName(ev.by), byColor:this.pcolor(ev.by), byTint:this.ptint(ev.by),
      whenStr:this._whenLabel(ev.iso, ev.time24, ''),
      confirm:()=>this.respondInvite(ev.id,'confirmed'),
      decline:()=>this.respondInvite(ev.id,'declined'),
    }));
  }
  // Creator-side RSVP visibility: the event's creator sees who's in.
  _rsvpView(ev){
    if(!ev.by || ev.by!==this.state.currentUser) return { showRsvp:false, rsvps:[] };
    const inv=this._eventInvitees(ev);
    if(!inv.length) return { showRsvp:false, rsvps:[] };
    const resp=this.state.inviteResp||{};
    const rsvps=inv.map(p=>{
      const r=resp[this._inviteKey(ev.id,p)];
      const state=r?r.resp:'pending';
      return {
        name:this.personName(p),
        icon: state==='confirmed'?'ph-fill ph-check-circle':(state==='declined'?'ph-fill ph-x-circle':'ph ph-circle-dashed'),
        color: state==='confirmed'?'#4f9e63':(state==='declined'?'#c0584a':'#9a8e7e'),
        bg: state==='confirmed'?'#e7f3ea':(state==='declined'?'#f9e8e4':'#f2ece2'),
      };
    });
    return { showRsvp:true, rsvps };
  }

  // ===== NOTIFICATION DISMISSAL (swipe-left-to-delete, per person) =====
  _isDismissed(id){ return !!((this.state.dismissed||{})[id+'_'+this.state.currentUser]); }
  dismissNotif(id){
    const me=this.state.currentUser;
    this.setState(s=>({ dismissed:{ ...(s.dismissed||{}), [id+'_'+me]:Date.now() } }));
  }
  _withDismiss(items){
    return items.filter(x=>!this._isDismissed(x.id)).map(x=>({ ...x, dismiss:()=>this.dismissNotif(x.id) }));
  }

  resetDemoData(){
    clearPersisted();
    this.setState(()=>({ ...buildSeedState(), toast:'Demo data reset' }));
    this._clearToast();
  }

  // ===== SUPPLY ADD (separate sheet) =====
  openSupplyAdd(){ this.setState({ ...this._allClosed(), supplyAddOpen:true, supplyForm:{ name:'', cat:'household' } }); }
  closeSupplyAdd(){ this.setState({ supplyAddOpen:false }); }
  setSupplyName(v){ this.setState(s=>({ supplyForm:{...s.supplyForm, name:v} })); }
  setSupplyCat(v){ this.setState(s=>({ supplyForm:{...s.supplyForm, cat:v} })); }
  saveSupply(){
    const sf=this.state.supplyForm; const name=(sf.name||'').trim();
    if(!name){ this.setState({ supplyAddOpen:false }); return; }
    const id='cust_'+Date.now();
    this.setState(s=>{
      const customSupplies=[...(s.customSupplies||[]), { id, label:name, cat:sf.cat }];
      const shop={...s.shop, [id]:false};
      return { customSupplies, shop, supplyAddOpen:false };
    });
  }
  customShopItems(){
    return (this.state.customSupplies||[]).map(c=>({
      id:c.id, label:c.label, done:!!this.state.shop[c.id], notDone:!this.state.shop[c.id], toggle:()=>this.toggleShop(c.id)
    }));
  }

  // ===== LOG MY HOURS (caregivers) =====
  openLogHours(){ const t=this.todayISO(); this.setState({ ...this._allClosed(), logOpen:true, logForm:{ who:'babcia', date:t, start:'07:00', end:'15:30' } }); }
  closeLogHours(){ this.setState({ logOpen:false }); }
  setLog(k,v){ this.setState(s=>({ logForm:{...s.logForm,[k]:v} })); }
  todayISO(){ const d=new Date(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
  hoursBetween(a,b){
    if(!a||!b) return 0;
    const pa=a.split(':').map(Number), pb=b.split(':').map(Number);
    let mins=(pb[0]*60+pb[1])-(pa[0]*60+pa[1]);
    if(mins<0) mins+=24*60;
    return Math.round((mins/60)*100)/100;
  }
  logFormHours(){ return this.hoursBetween(this.state.logForm.start, this.state.logForm.end); }
  saveLoggedHours(){
    const f=this.state.logForm;
    const hrs=this.hoursBetween(f.start,f.end);
    if(hrs<=0){ this.setState({ logOpen:false }); return; }
    const entry={ id:'log_'+Date.now(), who:f.who, date:f.date, start:f.start, end:f.end, hours:hrs, pay:hrs*25, approved:false, paid:false };
    this.setState(s=>({ logged:[entry,...(s.logged||[])], logOpen:false }));
  }
  loggedRows(){
    return (this.state.logged||[]).filter(e=>this._canSeePay(e)).map(e=>({
      id:e.id, who:this.personName(e.who), whoColor:this.pcolor(e.who), whoInit:this.personName(e.who)[0],
      dateStr:this.shortDate(e.date), span:this.fmt(e.start)+' – '+this.fmt(e.end),
      hrs:e.hours.toFixed(2)+' hrs', pay:this.money(e.pay),
      pending:!e.approved, approved:e.approved,
      canApprove:this.isAdmin(), pendingForAdmin:(!e.approved)&&this.isAdmin(), pendingForSitter:(!e.approved)&&!this.isAdmin(),
      approve:()=>this.approveLog(e.id), remove:()=>this.removeLog(e.id),
    }));
  }
  approveLog(id){ this.setState(s=>({ logged:s.logged.map(e=>e.id===id?{...e,approved:true}:e) })); }
  removeLog(id){ this.setState(s=>({ logged:s.logged.filter(e=>e.id!==id) })); }
  loggedPendingTotal(){ return (this.state.logged||[]).filter(e=>!e.approved).reduce((t,e)=>t+e.pay,0); }
  shortDate(iso){ if(!iso) return ''; const d=new Date(iso+'T00:00:00'); if(isNaN(d)) return iso; return ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][d.getDay()]+' '+['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][d.getMonth()]+' '+d.getDate(); }

  // ===== REAL NOTIFICATIONS (derived from live state) =====
  // ===== PERSONAL MODE (Ink) =====
  _dnDate(){
    if(this.state.dateNightIso){ const d=new Date(this.state.dateNightIso+'T00:00:00'); if(!isNaN(d)) return d; }
    const d=new Date(); const toFri=(5-d.getDay()+7)%7; d.setDate(d.getDate()+(toFri===0?7:toFri)); return d;
  }
  _dnIso(){ const d=this._dnDate(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
  dnDateLabel(){ const d=this._dnDate(); const mon=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']; return 'Fri '+mon[d.getMonth()]+' '+d.getDate(); }
  confirmDateNight(){
    const me=this.state.currentUser;
    const ev={ id:'ev_dn_'+Date.now(), title:'Date night — Marc & Yola', person:'marc', people:['marc','yola'], by:'yola', ts:Date.now(), iso:this._dnIso(), time24:'19:00', sub:'' };
    this.setState(s=>({ dateNight:'confirmed', events:[...(s.events||[]), ev],
      inviteResp:{ ...(s.inviteResp||{}), [ev.id+'_'+me]:{ resp:'confirmed', ts:Date.now() } },
      toast:'Date night added to calendar' }));
    setTimeout(()=>{ try{ this.setState({toast:''}); }catch(e){} },2200);
  }
  declineDateNight(){
    this.setState({ dateNight:'declined', toast:'Request declined' });
    setTimeout(()=>{ try{ this.setState({toast:''}); }catch(e){} },2000);
  }
  openWorkEdit(){ if(!this.isAdmin()) return; this.setState({ ...this._allClosed(), workEditOpen:true }); }
  closeWorkEdit(){ this.setState({ workEditOpen:false }); }
  toggleWorkDay(dk){
    const me=this.state.currentUser;
    this.setState(s=>{ const wh={...(s.workHours||{})}; const mine={...(wh[me]||{})};
      if(mine[dk]&&mine[dk].start){ delete mine[dk]; } else { mine[dk]={start:'08:30',end:'16:30'}; }
      wh[me]=mine; return { workHours:wh }; });
  }
  setWorkTime(dk,field,v){
    const me=this.state.currentUser;
    this.setState(s=>{ const wh={...(s.workHours||{})}; const mine={...(wh[me]||{})};
      const slot={...(mine[dk]||{start:'08:30',end:'16:30'})}; slot[field]=v; mine[dk]=slot;
      wh[me]=mine; return { workHours:wh }; });
  }
  workEditRows(){
    const days=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
    const full={Mon:'Monday',Tue:'Tuesday',Wed:'Wednesday',Thu:'Thursday',Fri:'Friday',Sat:'Saturday',Sun:'Sunday'};
    const me=this.state.currentUser;
    const wh=(this.state.workHours||{})[me]||{};
    return days.map(dk=>{ const slot=wh[dk]; const on=!!(slot&&slot.start&&slot.end);
      return { dk, day:full[dk], on, off:!on,
        start:on?slot.start:'08:30', end:on?slot.end:'16:30',
        toggle:()=>this.toggleWorkDay(dk),
        onStart:(e)=>this.setWorkTime(dk,'start',e.target.value),
        onEnd:(e)=>this.setWorkTime(dk,'end',e.target.value) }; });
  }
  personWorkView(){
    if(!this.isAdmin()) return { show:false, rows:[] }; // work schedules visible to admins only
    const p=this.state.personKey;
    if(p!=='marc' && p!=='yola') return { show:false, rows:[] };
    const days=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
    const full={Mon:'Monday',Tue:'Tuesday',Wed:'Wednesday',Thu:'Thursday',Fri:'Friday',Sat:'Saturday',Sun:'Sunday'};
    const tdy=this.todayKey();
    return { show:true, rows: days.map(d=>{ const off=!this._workOn(p,d); const isToday=d===tdy;
      return { day:full[d], hours:this._workLabel(p,d), off, isToday,
        rowBg: isToday? '#fdeede':'transparent', dayWeight: isToday? '800':'700',
        hoursColor: off? '#b3a89a':'#6a6055' }; }) };
  }
  notifList(){
    const sys=this._systemNotifs();
    const out=sys.alerts.map(a=>({
      id:a.id, icon:a.icon, tint:a.tint, bg:a.bg, title:a.title, body:a.body,
      time:this._timeAgo(a.ts), unread:!this.isRead(a.id),
      canDone:!!a.canDone, done:false, notDone:true,
      doDone:()=>{ this.markRead(a.id); if(a.done) a.done(); },
      act:()=>{ this.markRead(a.id); if(a.act) a.act(); } }));
    // Resolved supply confirmations also surface in the bell (~24h)
    sys.resolved.forEach(r=>{ out.push({ id:r.id, icon:r.icon, tint:r.tint, bg:r.bg,
      title:r.title, body:r.body, time:this._timeAgo(r.ts), unread:!this.isRead(r.id),
      canDone:false, done:true, notDone:false, doDone:()=>{},
      act:()=>{ this.markRead(r.id); } }); });
    // (legacy hand-rolled block removed — single source is _systemNotifs)
    const _me=this.state.currentUser;
    const _msgs=(this.state.messages||[]).filter(m=>(m.kind==='reminder'||m.kind==='supply') && (m.broadcast || m.to===_me || m.from===_me));
    _msgs.slice().reverse().forEach(m=>{
      const meta={ reminder:{icon:'ph ph-bell-ringing',tint:'#ef6c41',bg:'#fdeadf',label:'Reminder'}, supply:{icon:'ph ph-shopping-cart-simple',tint:'#5fb06e',bg:'#e7f0e9',label:'Supply request'} }[m.kind]||{icon:'ph ph-bell-ringing',tint:'#ef6c41',bg:'#fdeadf',label:'Reminder'};
      const to = m.broadcast ? 'everyone' : this.personName(m.to);
      const title = (m.from===_me) ? (meta.label+' \u2192 '+to) : (meta.label+' from '+this.personName(m.from));
      const confirmed=!!m.confirmed;
      if(confirmed && m.confirmedAt && (Date.now()-m.confirmedAt)>=86400000) return;
      const amRecipient=(m.to===_me); const amCreator=(m.from===_me);
      let title2=title;
      if(!confirmed && amCreator && !amRecipient) title2=title+' \u00b7 pending';
      out.push({ id:'n_msg_'+m.id, icon:meta.icon, tint:meta.tint, bg:meta.bg,
        title:title2, body:(m.text||'(no text)'), time:this.timeAgo(m.ts||Date.now()), unread:!this.isRead('n_msg_'+m.id),
        canDone:amRecipient, done:confirmed, notDone:!confirmed,
        doDone:()=>{ this.markRead('n_msg_'+m.id); if(amRecipient) this.confirmReminder(m.id); },
        act:()=>{ this.markRead('n_msg_'+m.id); } });
    });
    const _ho=this.state.handoffs||{}; const _tk=this.todayKey();
    Object.keys(_ho).forEach(k=>{ if(!k.endsWith('_'+_tk)) return; const parts=k.split('_'); const kid=parts[0], type=parts[1]; const h=_ho[k]; const verb=type==='drop'?'Dropped off':'Picked up'; const kidName=kid.charAt(0).toUpperCase()+kid.slice(1); out.push({ id:'n_ho_'+k, icon:'ph ph-check-circle', tint:'#4f8a58', bg:'#e7f1e6', title:verb+' \u2014 '+kidName, body:this.personName(h.who)+' confirmed at '+this.fmt(h.time)+'.', time:'just now', unread:!this.isRead('n_ho_'+k), canDone:false, done:false, notDone:false, doDone:()=>{}, act:()=>{ this.markRead('n_ho_'+k); } }); });

    return this._withDismiss(out);
  }
  isRead(id){ return (this.state.readNotifs||[]).includes(id); }
  markRead(id){ this.setState(s=>({ readNotifs:[...new Set([...(s.readNotifs||[]),id])] })); }
  unreadCount(){ return this.notifList().filter(n=>n.unread).length; }
  hasUnread(){ return this.unreadCount()>0; }
  openNotif(){ this.setState({ ...this._allClosed(), notifOpen:true }); }
  closeNotif(){ this.setState({ notifOpen:false }); }

  // ===== UP NEXT (derived from today's schedule) =====
  upNext(){
    if(!this.state.sched) this.state.sched=this.schedInit();
    const tdy=this.todayKey();
    const a=this.state.sched.arianna.days[tdy];
    const l=this.state.sched.lilah.days[tdy];
    const now=new Date(); const nowMin=now.getHours()*60+now.getMinutes();
    const toMin=(t)=>{ if(!t) return 9999; const p=t.split(':').map(Number); return p[0]*60+p[1]; };
    const items=[];
    const canSee=this.isAdmin()||this._assignedOn(this.isoForOffset(0));
    if(canSee) [['arianna',a],['lilah',l]].forEach(([kid,day])=>{
      const nm=kid==='arianna'?'Arianna':'Lilah'; const place=this._placeName(kid,day);
      (day.handoffs||[]).forEach(h=>{
        const verb=h.type==='drop'?'drops':'picks up';
        items.push({ min:toMin(h.time), time:this.fmt(h.time), text:this.personName(h.who)+' '+verb+' '+nm+(h.type==='drop'?' at '+place:'') });
      });
    });
    // fold in today's events
    const todayIso=this.isoForOffset(0);
    (this.state.events||[]).forEach(ev=>{
      if((ev.iso||'')!==todayIso) return;
      if(!this._canSeeEvent(ev)) return;
      items.push({ min:ev.time24?toMin(ev.time24):9998, time:ev.time24?this.fmt(ev.time24):'', text:ev.title });
    });
    const upcoming=items.filter(x=>x.min>=nowMin).sort((a,b)=>a.min-b.min);
    if(upcoming.length) return upcoming[0];
    // Nothing left today: look ahead for the next visible event or (for sitters) next sitting day.
    const me=this.state.currentUser;
    const WDN=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
    const MONN=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    for(let off=1; off<=30; off++){
      const iso2=this.isoForOffset(off);
      const d2=new Date(iso2+'T00:00:00');
      const dayLabel = off===1 ? 'Tomorrow' : (WDN[d2.getDay()]+', '+MONN[d2.getMonth()]+' '+d2.getDate());
      if(this._isSitter(me) && this._assignedOn(iso2)){
        const kidsW=[]; ['arianna','lilah'].forEach(kid=>{ if(this._watcherOf(kid,iso2)===me) kidsW.push(this.msName(kid)); });
        const txt = kidsW.length===2 ? 'You have both kids' : (kidsW.length===1 ? ('You have '+kidsW[0]) : 'You have a handoff');
        return { time:dayLabel, text:txt };
      }
      const evs=(this.state.events||[]).filter(e=>(e.iso||'')===iso2 && this._canSeeEvent(e)).slice().sort((x,y)=>toMin(x.time24||'23:59')-toMin(y.time24||'23:59'));
      if(evs.length){ const e=evs[0]; return { time:dayLabel+(e.time24?(' · '+this.fmt(e.time24)):''), text:e.title }; }
    }
    if(items.length) return items.slice().sort((a,b)=>b.min-a.min)[0];
    return { time:'', text:'Nothing scheduled' };
  }

  // ===== PERSON ACTION (tap a face) =====
  openPerson(p){ this.setState({ ...this._allClosed(), personOpen:true, personKey:p, personMsg:'', personActionKind:'reminder', personNoteKid:'both', personSupplySel:[] }); }
  setPersonMsg(v){ this.setState(s=>({ personMsg:v })); }
  personSupplyChips(){
    const labels=this._stockLabels();
    const base=Object.keys(this.state.stock||{}).map(k=>labels[k]||k);
    const custom=(this.state.customSupplies||[]).map(c=>c.name||c);
    const all=[...new Set([...base, ...custom])];
    const sel=this.state.personSupplySel||[];
    return all.map(label=>({ label, on:sel.includes(label), off:!sel.includes(label),
      toggle:()=>this.togglePersonSupply(label) }));
  }
  togglePersonSupply(label){
    this.setState(s=>{ const sel=(s.personSupplySel||[]); 
      return { personSupplySel: sel.includes(label) ? sel.filter(x=>x!==label) : [...sel, label] }; });
  }
  composePlaceholder(){ const k=this.state.personActionKind; if(k==='supply') return 'What supply is needed…'; if(k==='note') return 'Write a note for the family log…'; return 'What should they be reminded about…'; }
  sendLabel(){ const k=this.state.personActionKind; const who=this.personName(this.state.personKey); if(k==='supply') return 'Send supply request to '+who; if(k==='note') return 'Save note'; return 'Send reminder to '+who; }
  sendPersonAction(broadcast){
    const kind=this.state.personActionKind||'reminder';
    let msg=(this.state.personMsg||'').trim();
    if(kind==='supply'){
      const sel=this.state.personSupplySel||[];
      if(sel.length) msg = sel.join(', ') + (msg ? ' \u2014 ' + msg : '');
    }
    if(!msg) return;
    if(kind==='note'){
      const note={ id:'note_'+Date.now(), text:msg, kid:this.state.personNoteKid||'both', author:this.state.currentUser, ts:Date.now() };
      this.setState(s=>({ dayNotes:[note,...(s.dayNotes||[])], personOpen:false, personMsg:'', personActionKind:'reminder', toast:'Note added' }));
      setTimeout(()=>{ try{ this.setState({ toast:'' }); }catch(e){} }, 2600);
      return;
    }
    const who=this.personName(this.state.personKey);
    const label={reminder:'Reminder',supply:'Supply request'}[kind]||'Reminder';
    const m={ id:'m_'+Date.now(), kind, to:this.state.personKey, broadcast:!!broadcast, text:msg, from:this.state.currentUser, ts:Date.now() };
    const toast=label+(broadcast?' sent to everyone':' sent to '+who);
    this.setState(s=>({ messages:[...(s.messages||[]), m], personOpen:false, personMsg:'', personActionKind:'reminder', personSupplySel:[], toast }));
    setTimeout(()=>{ try{ this.setState({ toast:'' }); }catch(e){} }, 2600);
  }

  // ===== KIDS SCREEN: notes / reminders / requests / quick alerts =====
  // Per-child note text (passive, shows on Home card)
  setNoteA(v){ this.setState(s=>({ notesArianna:v })); }
  setNoteL(v){ this.setState(s=>({ notesLilah:v })); }

  // Items added per child: {type:'note'|'reminder'|'request', text, who, ts}
  // Reminders + requests also create a notification.
  addKidItem(kid, type){
    const draftKey = kid==='arianna' ? 'draftA' : 'draftL';
    const text=(this.state[draftKey]||'').trim();
    if(!text) return;
    const item={ id:'ki_'+Date.now(), kid, type, text, ts:Date.now() };
    this.setState(s=>{
      const kidItems=[item, ...(s.kidItems||[])];
      const patch={ kidItems, [draftKey]:'' };
      // reminders & requests surface in the bell via notifList() (id n_ki_*), left unread by default
      return patch;
    });
  }
  removeKidItem(id){ this.setState(s=>({ kidItems:(s.kidItems||[]).filter(i=>i.id!==id) })); }
  kidItemsFor(kid){
    return (this.state.kidItems||[]).filter(i=>i.kid===kid).map(i=>({
      id:i.id, text:i.text,
      isNote:i.type==='note', isReminder:i.type==='reminder', isRequest:i.type==='request',
      typeLabel:i.type==='note'?'Note':(i.type==='reminder'?'Reminder':'Request'),
      icon:i.type==='note'?'ph ph-note':(i.type==='reminder'?'ph ph-bell-ringing':'ph ph-hand-heart'),
      tint:i.type==='note'?'#9a8e7e':(i.type==='reminder'?'#ef6c41':'#9b80c9'),
      remove:()=>this.removeKidItem(i.id),
    }));
  }
  notesForCard(kid){
    // For Home card expansion: notes + reminders + requests for that kid
    return this.kidItemsFor(kid);
  }
  hasCardItems(kid){ return (this.state.kidItems||[]).some(i=>i.kid===kid); }

  setDraftA(v){ this.setState({ draftA:v }); }
  setDraftL(v){ this.setState({ draftL:v }); }

  // Lilah quick alerts -> flag low stock (fires the same low-stock notification path)
  alertLowDiapers(){ this.setState(s=>({ diapersResolved:false, toast:'Low diapers alert sent' })); this._clearToast(); }
  alertLowWipes(){ this.setState(s=>({ stock:{...s.stock, wipes:'low'}, toast:'Low wipes alert sent' })); this._clearToast(); }
  _clearToast(){ setTimeout(()=>{ try{ this.setState({ toast:'' }); }catch(e){} }, 2600); }

  // ===== TODAY + TOMORROW PICKUP DETAIL =====
  openPickups(){ this.setState({ ...this._allClosed(), pickupsOpen:true }); }
  closePickups(){ this.setState({ pickupsOpen:false }); }
  _pAvatar(p){ return (typeof FH_AVATARS!=='undefined' && FH_AVATARS[p]) ? FH_AVATARS[p] : ''; }
  dayPlan(offset){
    if(!this.state.sched) this.state.sched=this.schedInit();
    const keys=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
    const d=new Date(); d.setDate(d.getDate()+offset);
    const k=keys[d.getDay()];
    const label = offset===0 ? 'Today' : 'Tomorrow';
    const dateStr = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][d.getDay()]+', '+['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][d.getMonth()]+' '+d.getDate();
    const _iso=this.isoForOffset(offset);
    const rows=[];
    [['arianna','Arianna','#9b80c9','#efe9f7'],['lilah','Lilah','#e0a93a','#fdf3df']].forEach(([kid,kidName,kidColor,kidTint])=>{
      const day=this.resolveDay(kid,_iso,this.state.sched[kid].days[k]);
      const canSeeP=this.isAdmin()||this._assignedOn(_iso);
      if(!canSeeP){
        rows.push({ kid:kidName, kidColor, kidTint, avatar:this._pAvatar(kid),
          going:false, off:false, priv:true, place:'\u2014', sleeps:'' });
        return;
      }
      if(!this._isOut(day)){
        rows.push({ kid:kidName, kidColor, kidTint, avatar:this._pAvatar(kid),
          going:false, off:true, place:'Home day', sleeps:this.houseName(day.sleeps) });
        return;
      }
      const fd=this._firstDrop(day), lp=this._lastPick(day);
      const dp=fd?fd.who:'marc', pk=lp?lp.who:'marc';
      // full chain rows for inline display
      const chainRows=(day.handoffs||[]).map(h=>({ isDrop:h.type==='drop', isPick:h.type==='pick', who:this.personName(h.who), whoInit:this.personName(h.who)[0], color:this.pcolor(h.who), tint:this.ptint(h.who), avatar:this._pAvatar(h.who), time:this.fmt(h.time), verb:h.type==='drop'?'drops':'picks up' }));
      rows.push({ kid:kidName, kidColor, kidTint, avatar:this._pAvatar(kid),
        going:true, off:false,
        place:this._placeName(kid,day),
        chainRows, multiHandoff:chainRows.length>2,
        dropTime:this.fmt(fd?fd.time:''), dropBy:this.personName(dp), dropByInit:this.personName(dp)[0], dropColor:this.pcolor(dp), dropTint:this.ptint(dp), dropAvatar:this._pAvatar(dp), dropHasAv:(dp!=='family'), dropNoAv:(dp==='family'),
        pickTime:this.fmt(lp?lp.time:''), pickBy:this.personName(pk), pickByInit:this.personName(pk)[0], pickColor:this.pcolor(pk), pickTint:this.ptint(pk), pickAvatar:this._pAvatar(pk), pickHasAv:(pk!=='family'), pickNoAv:(pk==='family'),
        sleeps:this.houseName(day.sleeps), kidKey:kid, canHandoff:(offset===0),
        dropDone:this.handoffInfo(kid,'drop').done, dropDoneWho:this.handoffInfo(kid,'drop').who, dropDoneTime:this.handoffInfo(kid,'drop').timeStr,
        pickDone:this.handoffInfo(kid,'pick').done, pickDoneWho:this.handoffInfo(kid,'pick').who, pickDoneTime:this.handoffInfo(kid,'pick').timeStr,
        confirmDrop:()=>this.confirmHandoff(kid,'drop'), confirmPick:()=>this.confirmHandoff(kid,'pick'),
        undoDrop:()=>this.undoHandoff(kid,'drop'), undoPick:()=>this.undoHandoff(kid,'pick'),
        dropNotDone:!this.handoffInfo(kid,'drop').done, pickNotDone:!this.handoffInfo(kid,'pick').done, openExc:()=>this.openExc(kid,offset), isExc:!!this.getException(kid,this.isoForOffset(offset)), travelItems:this.travelList(kid), travelBring:this.travelToBring(kid), travelHasBring:this.travelToBring(kid).length>0, editTravel:()=>this.openTravelEdit(kid) });
    });
    return { label, dateStr, isToday:(offset===0), rows };
  }
  pickupDaysData(){ return [this.dayPlan(0), this.dayPlan(1)]; }

  // ===== KID WEEK VISUAL (modern week-at-a-glance) =====
  weekVisA(){
    const days=['Mon','Tue','Wed','Thu','Fri','Sat','Sun']; const today=this.todayKey();
    return days.map(d=>{
      const x=this.state.sched.arianna.days[d]; const out=this._isOut(x); const lp=this._lastPick(x); const fd=this._firstDrop(x); const pk=lp?lp.who:'marc';
      return {
        day:d, isToday:d===today, notToday:d!==today,
        going:out, off:!out,
        place: out?this._placeName('arianna',x):'Home day',
        time: out?((fd?this.fmt(fd.time):'')+' – '+(lp?this.fmt(lp.time):'')):'Home',
        pickBy: out?this.personName(pk):'—',
        pickColor:this.pcolor(pk), pickInit:this.personName(pk)[0],
        sleeps:this.houseName(x.sleeps),
      };
    });
  }
  weekVisL(){
    const days=['Mon','Tue','Wed','Thu','Fri','Sat','Sun']; const today=this.todayKey();
    return days.map(d=>{
      const x=this.state.sched.lilah.days[d]; const out=this._isOut(x); const lp=this._lastPick(x); const fd=this._firstDrop(x); const pk=lp?lp.who:'marc';
      return {
        day:d, isToday:d===today, notToday:d!==today,
        going:out, off:!out,
        place: out?('At '+this.houseName(x.where)):'Home day',
        time: out?((fd?this.fmt(fd.time):'')+' – '+(lp?this.fmt(lp.time):'')):'Home',
        pickBy:this.personName(pk), pickColor:this.pcolor(pk), pickInit:this.personName(pk)[0],
        houseColor:this.pcolor(this._houseToPerson(x.where)), houseTint:this.ptint(this._houseToPerson(x.where)),
        sleeps:this.houseName(x.sleeps),
      };
    });
  }
  _houseToPerson(h){ return ({marc:'marc',yola:'yola',babcia:'babcia',kayla:'kayla',grammy:'grammy'})[h]||'family'; }

  // ===== CALENDAR: sort by closest upcoming, show month =====
  calEvents(){
    const DOW=['SUN','MON','TUE','WED','THU','FRI','SAT'];
    const MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    const today=new Date(); today.setHours(0,0,0,0);
    const withSort=this.state.events.filter(ev=>this._canSeeEvent(ev)).map(ev=>{
      let sortKey=Infinity, dow='TBD', day='·', mon='';
      if(ev.iso){ const d=new Date(ev.iso+'T00:00:00'); if(!isNaN(d)){ dow=DOW[d.getDay()]; day=String(d.getDate()).padStart(2,'0'); mon=MON[d.getMonth()]; sortKey=d.getTime(); } }
      return {ev, sortKey, dow, day, mon};
    });
    // upcoming (today or later) first, ascending; then past; then undated
    withSort.sort((a,b)=>{
      const aP=a.sortKey<today.getTime(), bP=b.sortKey<today.getTime();
      if(aP!==bP) return aP?1:-1;       // past goes after upcoming
      return a.sortKey-b.sortKey;        // closest first
    });
    return withSort.map(({ev,dow,day,mon})=>{
      const t=this.fmt(ev.time24);
      const timeSub = t ? (ev.sub ? t+' · '+ev.sub : t) : (ev.sub||'');
      const kidDots=this.eventKidDots(ev);
      return { id:ev.id, title:ev.title, dow, day, mon, color:this.pcolor(ev.person), timeSub,
        kidA:kidDots.a, kidL:kidDots.l, hasKids:kidDots.a||kidDots.l,
        edit:()=>this.openEdit(ev) };
    });
  }
  eventKidDots(ev){
    const kids=ev.kids||[];
    return { a:kids.includes('arianna'), l:kids.includes('lilah') };
  }

  // ===== EVENT MODAL: kid selection (separate from adults) =====
  toggleKid(kid){
    this.setState(s=>{
      let kids=(s.form.kids||[]).slice();
      if(kids.includes(kid)) kids=kids.filter(k=>k!==kid); else kids.push(kid);
      return { form:{...s.form, kids} };
    });
  }
  kidPills(){
    const sel=this.state.form.kids||[];
    return [
      { key:'arianna', name:'Arianna', color:'#9b80c9', tint:'#efe9f7', avatar:(typeof FH_AVATARS!=='undefined'?FH_AVATARS.arianna:''), on:sel.includes('arianna'), off:!sel.includes('arianna'), toggle:()=>this.toggleKid('arianna') },
      { key:'lilah', name:'Lilah', color:'#e0a93a', tint:'#fdf3df', avatar:(typeof FH_AVATARS!=='undefined'?FH_AVATARS.lilah:''), on:sel.includes('lilah'), off:!sel.includes('lilah'), toggle:()=>this.toggleKid('lilah') },
    ];
  }
  adultPills(){
    const all=['marc','yola','babcia','kayla','grammy','family'];
    const sel=this.state.form.people||['family'];
    return all.map(k=>({ key:k, name:this.personName2(k), color:this.pcolor(k), tint:this.ptint(k),
      avatar:(typeof FH_AVATARS!=='undefined'?FH_AVATARS[k]:''), hasAvatar:(k!=='family'),
      on:sel.includes(k), off:!sel.includes(k), toggle:()=>this.togglePerson(k) }));
  }

  // ===== PERSISTENT FACE-TAP ACTIONS (message / nudge / ask to cover) =====
  timeAgo(ts){ const s=Math.floor((Date.now()-ts)/1000); if(s<60)return 'just now'; const m=Math.floor(s/60); if(m<60)return m+'m ago'; const h=Math.floor(m/60); if(h<24)return h+'h ago'; return Math.floor(h/24)+'d ago'; }

  markAllRead(){
    const baseIds=this.notifList().map(n=>n.id);
    const msgIds=(this.state.messages||[]).map(m=>'n_msg_'+m.id);
    this.setState(s=>({ readNotifs:[...new Set([...(s.readNotifs||[]),...baseIds,...msgIds])] }));
  }

  // ===== MY EVENTS (per-person upcoming, with Apple Calendar export) =====
  openMyEvents(){ this.setState({ ...this._allClosed(), myEventsOpen:true, myEventsWho:'marc' }); }
  closeMyEvents(){ this.setState({ myEventsOpen:false }); }
  setMyEventsWho(p){ this.setState({ myEventsWho:p }); }
  myEventsList(){
    const who=this.state.myEventsWho||'marc';
    const items=[];
    const today=new Date(); today.setHours(0,0,0,0);
    // 1) Calendar events where this person is in people[]
    (this.state.events||[]).forEach(ev=>{
      const ppl = Array.isArray(ev.people)?ev.people:(ev.person?[ev.person]:[]);
      const involved = ppl.includes(who) || ppl.includes('family');
      if(!involved) return;
      let ms=Infinity; if(ev.iso){ const d=new Date(ev.iso+'T00:00:00'); if(!isNaN(d)) ms=d.getTime(); }
      if(ms!==Infinity && ms<today.getTime()) return; // upcoming only
      items.push({ kind:'event', id:'ev_'+ev.id, title:ev.title, iso:ev.iso||'', time24:ev.time24||'', sub:ev.sub||'', ms, color:this.pcolor(ev.person||'family') });
    });
    // 2) Pickups/drop-offs from this week's schedule where this person is the one doing it
    if(!this.state.sched) this.state.sched=this.schedInit();
    const dayKeys=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
    const todayIdx=(new Date().getDay()+6)%7; // Mon=0
    for(let off=0; off<7; off++){
      const di=(todayIdx+off)%7; const dk=dayKeys[di];
      const d=new Date(); d.setDate(d.getDate()+off); d.setHours(0,0,0,0);
      const dateStr=this.shortDate(d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'));
      const isoD=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
      const a=this.state.sched.arianna.days[dk], l=this.state.sched.lilah.days[dk];
      [['arianna','Arianna',a,'#9b80c9'],['lilah','Lilah',l,'#e0a93a']].forEach(([kid,nm,day,color])=>{
        const place=this._placeName(kid,day);
        (day.handoffs||[]).forEach((h,hi)=>{
          if(h.who!==who) return;
          const title=(h.type==='drop'?('Drop '+nm+' at '+place):('Pick up '+nm+(kid==='lilah'?(' from '+this.houseName(day.where)):'')));
          items.push({ kind:'task', id:kid[0]+h.type+'_'+off+'_'+hi, title, iso:isoD, time24:h.time, sub:dateStr, ms:d.getTime()+this._minOf(h.time)*60000, color });
        });
      });
    }
    items.sort((x,y)=>x.ms-y.ms);
    return items.map(it=>({
      id:it.id, title:it.title, color:it.color,
      when:this._whenLabel(it.iso, it.time24, it.sub),
      added:(this.state.addedCal||[]).includes(it.id),
      notAdded:!(this.state.addedCal||[]).includes(it.id),
      add:()=>this.addToCal(it),
    }));
  }
  _whenLabel(iso,time24,sub){
    let s='';
    if(iso){ const d=new Date(iso+'T00:00:00'); if(!isNaN(d)) s=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][d.getDay()]+' '+['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][d.getMonth()]+' '+d.getDate(); }
    const t=this.fmt(time24);
    if(t) s += (s?' · ':'')+t;
    return s||sub||'TBD';
  }
  myEventsName(){ return this.personName(this.state.myEventsWho||this.state.currentUser||'marc'); }
  myEventsPills(){
    return ['marc','yola','babcia','kayla','grammy'].map(k=>({
      key:k, name:this.personName(k), color:this.pcolor(k), tint:this.ptint(k),
      on:(this.state.myEventsWho||'marc')===k, off:(this.state.myEventsWho||'marc')!==k,
      pick:()=>this.setMyEventsWho(k)
    }));
  }
  // ===== Daily schedule cards: one card per day, both kids combined =====
  _kidEventsForDay(kid, day, viewer, admin){
    // Returns {involved:[...], others:[...]} handoff descriptors for a kid on a given resolved day.
    const nm = kid==='arianna'?'Arianna':'Lilah';
    const place=this._placeName(kid,day);
    const all=(day.handoffs||[]).map(h=>({
      type:h.type, who:h.who, whoName:this.personName(h.who), time:h.time, timeStr:this.fmt(h.time),
      color:this.pcolor(h.who), tint:this.ptint(h.who), init:this.personName(h.who)[0],
      isDrop:h.type==='drop', isPick:h.type==='pick',
      label:(h.type==='drop'?'Drop':'Pick')+' '+this.fmt(h.time),
      line:(h.type==='drop'? (this.personName(h.who)+' drops at '+place) : (this.personName(h.who)+' picks up'+(kid==='lilah'?(' from '+this.houseName(day.where)):''))),
    }));
    const involved = all.filter(h=>h.who===viewer);
    const others = all.filter(h=>h.who!==viewer);
    return { nm, place, all, involved, others, isOut:this._isOut(day), sleeps:this.houseName(day.sleeps) };
  }
  // Events on a given day, split by kid, with privacy. Returns {aEvents, lEvents, bothEvents}.
  _eventsForDay(iso, viewer, admin){
    const out={ aEvents:[], lEvents:[], bothEvents:[] };
    (this.state.events||[]).forEach(ev=>{
      if((ev.iso||'')!==iso) return;
      // privacy: non-admins only see events involving them (people[] / person / 'family')
      const ppl = Array.isArray(ev.people)?ev.people:(ev.person?[ev.person]:[]);
      const involved = ppl.includes(viewer) || ppl.includes('family');
      if(!admin && !involved) return;
      // which kid(s)? prefer explicit kids[], else infer from title
      let kids = Array.isArray(ev.kids)?ev.kids.slice():[];
      if(!kids.length){
        const t=(ev.title||'').toLowerCase();
        if(t.includes('arianna')) kids.push('arianna');
        if(t.includes('lilah')) kids.push('lilah');
      }
      const row={ id:'ev_'+ev.id, title:ev.title, sub:ev.sub||'', timeStr:ev.time24?this.fmt(ev.time24):'', color:this.pcolor(ev.person||'family') };
      if(kids.length===1 && kids[0]==='arianna') out.aEvents.push(row);
      else if(kids.length===1 && kids[0]==='lilah') out.lEvents.push(row);
      else out.bothEvents.push(row); // both kids, or family/unspecified
    });
    return out;
  }
  // ===== Branching daily timeline (Kids tab Daily view) =====
  // Builds a chronological set of "stops": where each kid is across the day, with merge/split detection.
  dayBranch(offset){
    if(!this.state.sched) this.state.sched=this.schedInit();
    offset=offset||0;
    const iso=this.isoForOffset(offset);
    const d=new Date(iso+'T00:00:00'); const di=(d.getDay()+6)%7;
    const dk=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][di];
    const aDay=this.resolveDay('arianna', iso, this.state.sched.arianna.days[dk]);
    const lDay=this.resolveDay('lilah', iso, this.state.sched.lilah.days[dk]);
    const _min=(t)=>{ if(!t) return 0; const p=t.split(':').map(Number); return p[0]*60+p[1]; };
    const nowMin=(new Date()).getHours()*60+(new Date()).getMinutes();
    const isToday=offset===0;

    // For each kid, build an ordered list of timeline events: morning location, each handoff, bedtime.
    const kidEvents=(kid,day)=>{
      const placeName=this._placeName(kid,day);
      const home=this.houseName(day.sleeps);
      const evs=[];
      const hs=(day.handoffs||[]).slice().sort((a,b)=>_min(a.time)-_min(b.time));
      // start: where they begin the day (home)
      evs.push({ t:0, kind:'start', place:'Home', who:null });
      hs.forEach(h=>{
        if(h.type==='drop') evs.push({ t:_min(h.time), kind:'drop', place:placeName, who:h.who, time:h.time });
        else evs.push({ t:_min(h.time), kind:'pick', place:'Home', who:h.who, time:h.time });
      });
      // bedtime
      evs.push({ t:_min('20:00'), kind:'bed', place:home, who:null, time:'20:00' });
      return { kid, name:(kid==='arianna'?'Arianna':'Lilah'), color:this.pcolor(kid), tint:this.ptint(kid),
               avatar:this._pAvatar(kid), evs, isOut:this._isOut(day), placeName, home };
    };
    const A=kidEvents('arianna',aDay);
    const L=kidEvents('lilah',lDay);

    // Merge into chronological "rows", each row = one event for one kid.
    const rows=[];
    A.evs.forEach(e=>{ if(e.kind!=='start') rows.push({...e, kid:'arianna', name:'Arianna', color:A.color, tint:A.tint, avatar:A.avatar}); });
    L.evs.forEach(e=>{ if(e.kind!=='start') rows.push({...e, kid:'lilah', name:'Lilah', color:L.color, tint:L.tint, avatar:L.avatar}); });
    rows.sort((x,y)=> x.t-y.t);
    // Dedupe shared bedtime: if both kids have a 'bed' row at the same place+time, keep one (rejoined).
    const seenBed=new Set();
    const dedup=[];
    rows.forEach(r=>{
      if(r.kind==='bed'){ const key='bed|'+r.t+'|'+r.place; if(seenBed.has(key)){ return; } seenBed.add(key); r.shared=true; }
      dedup.push(r);
    });
    const rows2=dedup;

    // ---- Fold in calendar events for this day ----
    (this.state.events||[]).forEach(ev=>{
      if((ev.iso||'')!==iso) return;
      const kids=Array.isArray(ev.kids)?ev.kids:[];
      let kid=null;
      if(kids.length===1) kid=kids[0];
      else { const t=(ev.title||'').toLowerCase(); const inA=t.includes('arianna'), inL=t.includes('lilah'); if(inA&&!inL)kid='arianna'; else if(inL&&!inA)kid='lilah'; }
      const col = kid?this.pcolor(kid):'#ef6c41';
      const tnt = kid?this.ptint(kid):'#fdeadf';
      const av = kid?this._pAvatar(kid):'';
      const nm = kid?(kid==='arianna'?'Arianna':'Lilah'):'Family';
      rows2.push({ t:_min(ev.time24||'12:00'), kind:'event', time:ev.time24||'', place:ev.title,
        kid:kid||'family', name:nm, color:col, tint:tnt, avatar:av, who:null, title:ev.title, sub:ev.sub||'', noTime:!ev.time24 });
    });
    rows2.sort((x,y)=> x.t-y.t);

    // ---- Merge "together" moments: if both kids have a drop to the SAME place at the same time, show one node ----
    const merged=[];
    const usedTogether=new Set();
    rows2.forEach((r,i)=>{
      if(usedTogether.has(i)) return;
      if(r.kind==='drop'){
        const j=rows2.findIndex((o,k)=>k>i && !usedTogether.has(k) && o.kind==='drop' && o.t===r.t && o.place===r.place && o.kid!==r.kid);
        if(j!==-1){ usedTogether.add(j); merged.push({...r, kind:'drop', together:true, place:r.place, who:r.who, time:r.time}); return; }
      }
      merged.push(r);
    });
    const rows3=merged;

    // Turn each row into a display line.
    const fmtT=(m)=>{ const hh=(m/60|0), mm=m%60; let H=hh%12||12; return H+(mm?(':'+String(mm).padStart(2,'0')):'')+(hh<12?' AM':' PM'); };
    const lines=rows3.map((r,idx)=>{
      const past = isToday && r.t<nowMin;
      const tog = r.together || r.kind==='bed' || (r.kind==='event' && r.kid==='family');
      const kc = tog ? '#ef6c41' : (r.kid==='arianna'?this.kcolor('arianna'):(r.kid==='lilah'?this.kcolor('lilah'):'#ef6c41'));
      const kt = tog ? '#fdeadf' : (r.kid==='arianna'?this.ktint('arianna'):(r.kid==='lilah'?this.ktint('lilah'):'#fdeadf'));
      const lane = tog ? 'both' : (r.kid==='arianna'?'a':(r.kid==='lilah'?'l':'both'));
      const base = {
        idx, kid:r.kid, name:r.name, color:kc, tint:kt, avatar:r.avatar,
        timeStr: (r.kind==='event'&&r.noTime)?'':fmtT(r.t),
        isDrop:r.kind==='drop', isPick:r.kind==='pick', isBed:r.kind==='bed', isEvent:r.kind==='event',
        lane, laneA:lane==='a', laneL:lane==='l', laneBoth:lane==='both',
        past, t:r.t,
      };
      if(r.kind==='event'){ base.text=r.title; base.who=''; base.eventSub=r.sub||''; }
      else if(r.kind==='bed'){ base.text='Bedtime · '+r.place; base.who=''; base.eventSub=''; }
      else if(r.kind==='drop'){ base.text=(r.together?('Both → '+r.place):(r.name+' → '+r.place)); base.who=r.who?this.personName(r.who):''; base.eventSub=''; }
      else { base.text=r.name+' → home'; base.who=r.who?this.personName(r.who):''; base.eventSub=''; }
      // who-with color dot (the caregiver/person at this location) — only for real handoffs
      base.hasWho=!!base.who;
      base.hasEventSub=!!base.eventSub;
      base.whoColor = r.who?this.pcolor(r.who):'#8a7f74';
      base.whoInit = base.who?base.who[0]:'';
      base.kidEyebrow = (lane==='both') ? 'Both kids' : base.name;
      base.eyebrowColor = base.past ? '#b3a89a' : kc;
      base.isPastDone = base.past && (base.isDrop || base.isPick);
      return base;
    });
    if(isToday){ const n=lines.find(l=>!l.past); if(n) n.upNext=true; }
    lines.forEach(l=>{
      l.notUpNext=!l.upNext;
      l.pastColor=l.past?'#b3a89a':'#2a2520';
      // box styling: past -> dimmed/flat; upNext -> stronger; normal -> tinted
      if(l.past){ l.boxBg='#f4f0e8'; l.boxBorder='#e6dccb'; l.boxIcon='#b3a89a'; }
      else if(l.upNext){ l.boxBg=l.tint; l.boxBorder=l.color; l.boxIcon=l.color; }
      else { l.boxBg=l.tint; l.boxBorder=l.color; l.boxIcon=l.color; }
    });

    // "Right now" summary: where is each kid at nowMin
    const whereAt=(kid, day, nowM)=>{
      if(!this._isOut(day)) return 'home';
      const hs=(day.handoffs||[]).slice().sort((a,b)=>_min(a.time)-_min(b.time));
      let loc='home';
      hs.forEach(h=>{ if(_min(h.time)<=nowM){ loc = h.type==='drop'? this._placeName(kid, day) : 'home'; } });
      return loc;
    };
    const aNow = isToday ? whereAt('arianna', aDay, nowMin) : (A.isOut?A.placeName:'home');
    const lNow = isToday ? whereAt('lilah', lDay, nowMin) : (L.isOut?L.placeName:'home');
    const together = aNow===lNow;

    return {
      iso, isToday,
      aName:'Arianna', aColor:this.kcolor('arianna'), aTint:this.ktint('arianna'), aAvatar:A.avatar, aNow, aOut:A.isOut,
      lName:'Lilah', lColor:this.kcolor('lilah'), lTint:this.ktint('lilah'), lAvatar:L.avatar, lNow, lOut:L.isOut,
      together, apart:!together,
      lines, hasLines:lines.length>0,
    };
  }
  setKidsLog(v){ this.setState({ kidsLog:v }); }
  _min12(t){ if(!t) return ''; const p=t.split(':').map(Number); let h=p[0]; const m=p[1]; const ap=h>=12?'PM':'AM'; h=h%12; if(h===0)h=12; return h+(m?(':'+String(m).padStart(2,'0')):'')+' '+ap; }
  // ============================================================
  //  MONTH SCHEDULER (unified caregiver + sleep assignment tool)
  //  Writes to this.state.exceptions (same dated-override store the
  //  weekly editor uses) so Home / My Week / Next / weekly all sync.
  // ============================================================

  // ---- selection state machine ----
  _kidDot(kid,iso){
    const dk=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][(new Date(iso+'T00:00:00').getDay()+6)%7];
    const day=this.resolveDay(kid,iso,this.state.sched[kid].days[dk]);
    const ex=this.getException(kid,iso);
    const watcher=(ex&&ex._watcher)|| (['babcia','kayla','grammy'].indexOf(day.where)>=0?day.where:null);
    const color=watcher?this.pcolor(watcher):this.kcolor(kid);
    return { letter:(kid==='arianna'?'A':'L'), color };
  }
  _ms(){ // ensure monthSel exists with defaults
    return this.state.monthSel || { mode:null, who:null, kids:[], house:null, start:'07:00', end:'15:30', monthIdx:0 };
  }
  msMonthLabel(){
    const ms=this._ms(); const base=new Date(); base.setDate(1);
    const dt=new Date(base.getFullYear(), base.getMonth()+ms.monthIdx, 1);
    const MON=['January','February','March','April','May','June','July','August','September','October','November','December'];
    return MON[dt.getMonth()]+' '+dt.getFullYear();
  }
  msMonthShort(){
    const ms=this._ms(); const base=new Date(); base.setDate(1);
    const dt=new Date(base.getFullYear(), base.getMonth()+ms.monthIdx, 1);
    const MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    return MON[dt.getMonth()];
  }
  msPrevMonth(){ this.setState(s=>({ monthSel:{...this._ms(), monthIdx:this._ms().monthIdx-1} })); }
  msNextMonth(){ this.setState(s=>({ monthSel:{...this._ms(), monthIdx:this._ms().monthIdx+1} })); }

  // Tap an avatar in the selector row. Caregivers -> mode 'sitter'. Kids -> mode 'sleep'.
  msPickWho(who){
    const isKid = (who==='arianna'||who==='lilah');
    this.setState(s=>{
      const cur=this._ms();
      if(isKid){
        // kid tapped: sleep mode. toggle kid in selection.
        let kids = cur.mode==='sleep' ? cur.kids.slice() : [];
        const i=kids.indexOf(who);
        if(i>=0) kids.splice(i,1); else kids.push(who);
        return { monthSel:{...cur, mode:'sleep', who:null, kids, house:cur.mode==='sleep'?cur.house:null } };
      } else {
        // caregiver tapped: sitter mode. selecting a sitter resets kid pick.
        const sameSitter = cur.mode==='sitter' && cur.who===who;
        return { monthSel:{...cur, mode:'sitter', who:sameSitter?null:who, kids:sameSitter?cur.kids:[], house:null } };
      }
    });
  }
  // In sitter mode, pick which kid(s) the sitter is watching (multi).
  msToggleKid(kid){
    this.setState(s=>{
      const cur=this._ms(); if(cur.mode!=='sitter') return {};
      const kids=cur.kids.slice(); const i=kids.indexOf(kid);
      if(i>=0) kids.splice(i,1); else kids.push(kid);
      return { monthSel:{...cur, kids} };
    });
  }
  // In sleep mode, pick the house.
  msPickHouse(h){ this.setState(s=>({ monthSel:{...this._ms(), house:h} })); }
  msSetStart(v){ this.setState(s=>({ monthSel:{...this._ms(), start:v} })); }
  msSetEnd(v){ this.setState(s=>({ monthSel:{...this._ms(), end:v} })); }

  // readiness: can we assign by tapping a day yet?
  msReady(){
    const ms=this._ms();
    if(ms.mode==='sitter') return !!ms.who && ms.kids.length>0;
    if(ms.mode==='sleep')  return ms.kids.length>0 && !!ms.house;
    return false;
  }

  // ---- default handoff generator (per your rules) ----
  // Returns handoffs[] for a sitter watching a kid, given start/end times.
  _defaultHandoffs(sitter, startHHMM, endHHMM){
    const ho=(type,who,time)=>({type,who,time});
    if(sitter==='kayla'){
      // Marc drops to Kayla; Yola picks up from Kayla.
      return [ ho('drop','marc',startHHMM), ho('pick','yola',endHHMM) ];
    }
    if(sitter==='babcia'){
      // Yola drops (kid is in Yola's care until handoff); Yola picks up.
      return [ ho('drop','yola',startHHMM), ho('pick','yola',endHHMM) ];
    }
    if(sitter==='grammy'){
      // Grammy is often a pickup helper; default Marc drops, Grammy picks (overridable).
      return [ ho('drop','marc',startHHMM), ho('pick','grammy',endHHMM) ];
    }
    return [ ho('drop','marc',startHHMM), ho('pick','marc',endHHMM) ];
  }

  // Is a given date currently "assigned" for a kid under the active mode?
  // (Used for the calendar's filled/empty rendering.)
  msDayState(iso, kid){
    const ex=this.getException(kid,iso);
    return ex || null;
  }

  // Tap a day: apply the current selection to that date.
  msTapDay(iso){
    const ms=this._ms();
    if(!this.msReady()){ this.setState({ calSelDay: (this.state.calSelDay===iso? null : iso) }); return; }
    if(ms.mode==='sitter'){
      const sitter=ms.who;
      ms.kids.forEach(kid=>{
        const eff=this._watcherOf(kid,iso); // effective (template + exception)
        const already = eff===sitter;
        if(already){
          // Remove this caregiver from the day: write an override that clears coverage.
          this._writeExc(kid,iso,{ _watcher:'__none__', where:'__none__', handoffs:[] });
        } else {
          if(eff && eff!==sitter){ this.setState({ toast:this.msName(kid)+' was with '+this.personName(eff)+' that day \u2014 switched to '+this.personName(sitter) }); this._clearToast(); }
          const handoffs=this._defaultHandoffs(sitter, ms.start, ms.end);
          this._writeExc(kid,iso,{ _watcher:sitter, where:sitter, handoffs, _hours:{start:ms.start,end:ms.end} });
        }
      });
    } else if(ms.mode==='sleep'){
      const house=ms.house;
      ms.kids.forEach(kid=>{
        const eff=this._sleepsOf(kid,iso); // effective sleep
        const already = eff===house;
        if(already){
          this._writeExc(kid,iso,{ sleeps:'__none__' });
        } else {
          this._writeExc(kid,iso,{ sleeps:house });
        }
      });
    }
  }

  // ---- calendar grid for the unified tool ----
  _watcherOf(kid,iso){
    const dk=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][(new Date(iso+'T00:00:00').getDay()+6)%7];
    const day=this.resolveDay(kid,iso,this.state.sched[kid].days[dk]);
    const ex=this.getException(kid,iso);
    const w=(ex&&ex._watcher!==undefined)?ex._watcher:null;
    if(w==='__none__') return null;
    if(w) return w;
    return (['babcia','kayla','grammy'].indexOf(day.where)>=0?day.where:null);
  }
  _sleepsOf(kid,iso){
    const dk=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][(new Date(iso+'T00:00:00').getDay()+6)%7];
    const day=this.resolveDay(kid,iso,this.state.sched[kid].days[dk]);
    return day.sleeps;
  }
  msGrid(){
    const ms=this._ms();
    const base=new Date(); base.setDate(1);
    const dt=new Date(base.getFullYear(), base.getMonth()+ms.monthIdx, 1);
    const y=dt.getFullYear(), mo=dt.getMonth();
    const first=new Date(y,mo,1).getDay();
    const ndays=new Date(y,mo+1,0).getDate();
    const todayIso=this.isoForOffset(0);
    const selIso=this.state.calSelDay;
    const weeks=[]; let row=[];
    const push=(c)=>{ row.push(c); if(row.length===7){ weeks.push({days:row}); row=[]; } };
    const blank=()=>({ show:false, day:'', iso:'', isToday:false, cellBg:'transparent', ring:'1.5px solid transparent',
      aFillBg:'transparent', lFillBg:'transparent', aSleepColor:'transparent', lSleepColor:'transparent',
      hasDetail:false, starColor:'#c9a94f', numColor2:'#c9bda9' });
    for(let i=0;i<first;i++) push(blank());
    for(let d=1; d<=ndays; d++){
      const iso=y+'-'+String(mo+1).padStart(2,'0')+'-'+String(d).padStart(2,'0');
      const cc=this._calCell(iso);
      const isToday=iso===todayIso;
      push({ show:true, day:String(d), iso, isToday,
             ...cc,
             numColor2: isToday? '#2a2520':'#6a6055',
             ring: (selIso===iso)? '2px solid #ef6c41' : (isToday? '1.5px solid #f0b08a':'1.5px solid #e7dccf'),
             cellBg: (selIso===iso)? '#efe7db' : (isToday? '#fdeede':'#fcfaf5'),
             starColor: cc.hasEvent? '#ef6c41':'#c9a94f',
             tap:()=>this.msTapDay(iso) });
    }
    while(row.length>0 && row.length<7) push(blank());
    return { weeks, monthName:this.msMonthLabel(), monthShort:this.msMonthShort() };
  }

  // selector row: caregivers + kids, with selected flags
  msSelectorRow(){
    const ms=this._ms();
    const sitters=['babcia','kayla','grammy'].map(p=>({
      key:p, name:this.personName(p), avatar:this._pAvatar(p), color:this.pcolor(p),
      sel: ms.mode==='sitter' && ms.who===p, tap:()=>this.msPickWho(p), isKid:false,
    }));
    const kids=['arianna','lilah'].map(k=>({
      key:k, name:this.msName(k), avatar:this._pAvatar(k), color:this.kcolor(k),
      sel: ms.mode==='sleep' && ms.kids.indexOf(k)>=0, tap:()=>this.msPickWho(k), isKid:true,
    }));
    return sitters.concat(kids);
  }
  // kid sub-pills (sitter mode): which kids the sitter watches
  msKidPills(){
    const ms=this._ms();
    return ['arianna','lilah'].map(k=>({
      key:k, name:this.msName(k), color:this.kcolor(k),
      sel: ms.kids.indexOf(k)>=0, tap:()=>this.msToggleKid(k),
    }));
  }
  // house options (sleep mode)
  msHousePills(){
    const ms=this._ms();
    return ['marc','yola','babcia','kayla','grammy'].map(h=>({
      key:h, name:this.houseName(h), color:this.pcolor(h),
      sel: ms.house===h, tap:()=>this.msPickHouse(h),
    }));
  }
  // UI flags
  msIsSitter(){ return this._ms().mode==='sitter'; }
  msIsSleep(){ return this._ms().mode==='sleep'; }
  msHint(){
    const ms=this._ms();
    if(ms.mode==='sitter'){
      if(!ms.who) return 'Tap a caregiver to begin.';
      if(ms.kids.length===0) return 'Now tap which child '+this.personName(ms.who)+' is watching.';
      return 'Tap days to assign '+this.personName(ms.who)+' · '+ms.start.replace(/^0/,'')+'\u2013'+ms.end.replace(/^0/,'')+'.';
    }
    if(ms.mode==='sleep'){
      if(ms.kids.length===0) return 'Tap a child to set where they sleep.';
      if(!ms.house) return 'Choose whose house, then tap the nights.';
      return 'Tap nights '+this.msKidsLabel()+' sleep at '+this.houseName(ms.house)+'.';
    }
    return 'Tap a caregiver to schedule care, or a child to set sleeping.';
  }
  msName(p){ return ({arianna:'Arianna', lilah:'Lilah'})[p] || this.personName(p); }
  msKidsLabel(){ const ms=this._ms(); return ms.kids.map(k=>this.msName(k)).join(' & ')||''; }

  // ============================================================
  //  WEEKLY EDITOR (dated) — shows the actual upcoming 7 days with
  //  month assignments applied; edits write that date's override.
  //  "Last edit wins": weekly fine-tunes whatever the month set.
  // ============================================================

  // The 7 dates the weekly editor shows: today + next 6.
  _weekDates(){ const out=[]; for(let i=0;i<7;i++) out.push(this.isoForOffset(i)); return out; }
  _weekdayKeyForIso(iso){ const d=new Date(iso+'T00:00:00'); return ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][d.getDay()]; }

  // Resolve a date to its effective day record (template + override).
  _effDay(kid,iso){
    const dk=this._weekdayKeyForIso(iso);
    const tmpl=this.state.sched[kid].days[dk];
    return this.resolveDay(kid,iso,tmpl);
  }

  // --- dated write handlers (write into exceptions) ---
  _writeExc(kid,iso,patch){
    this.setState(s=>{
      const ex={...(s.exceptions||{})}; const key=this.excKey(kid,iso);
      const cur={...(ex[key]||{})};
      Object.keys(patch).forEach(f=>{
        const v=patch[f];
        if(v===''||v===null||v===undefined) delete cur[f]; else cur[f]=v;
      });
      if(Object.keys(cur).length===0) delete ex[key]; else ex[key]=cur;
      return { exceptions:ex };
    });
  }
  setSchedWhereD(kid,iso,val){ this._writeExc(kid,iso,{where:val}); }
  setSchedSleepsD(kid,iso,val){ this._writeExc(kid,iso,{sleeps:val}); }
  // editing a handoff field: take the *effective* handoffs, mutate, write whole array as override
  _sortHandoffs(hs){ const m=(t)=>{ if(!t) return 0; const p=t.split(':').map(Number); return p[0]*60+p[1]; }; return hs.slice().sort((a,b)=>m(a.time)-m(b.time)); }
  toggleHandoffTypeD(kid,iso,idx){
    const eff=this._effDay(kid,iso);
    let hs=(eff.handoffs||[]).map((h,i)=>i===idx?{...h, type:(h.type==='drop'?'pick':'drop')}:({...h}));
    hs=this._sortHandoffs(hs);
    this._writeExc(kid,iso,{handoffs:hs});
  }
  setHandoffFieldD(kid,iso,idx,field,val){
    const eff=this._effDay(kid,iso);
    let hs=(eff.handoffs||[]).map((h,i)=>i===idx?{...h,[field]:val}:({...h}));
    if(field==='time') hs=this._sortHandoffs(hs);
    this._writeExc(kid,iso,{handoffs:hs});
  }
  addHandoffD(kid,iso,type){
    const eff=this._effDay(kid,iso);
    const hs=[...(eff.handoffs||[]).map(h=>({...h})), {type, who:type==='drop'?'marc':'yola', time:type==='drop'?'08:00':'15:30'}];
    this._writeExc(kid,iso,{handoffs:hs});
  }
  removeHandoffD(kid,iso,idx){
    const eff=this._effDay(kid,iso);
    const hs=(eff.handoffs||[]).filter((_,i)=>i!==idx).map(h=>({...h}));
    this._writeExc(kid,iso,{handoffs:hs});
  }

  // Rows for the dated weekly editor.
  schedRowsDated(kid){
    const dates=this._weekDates(); const todayIso=this.isoForOffset(0);
    const expIso=this.state.schedExpandIso;
    return dates.map(iso=>{
      const x=this._effDay(kid,iso);
      const dk=this._weekdayKeyForIso(iso);
      const dnum=new Date(iso+'T00:00:00').getDate();
      const handoffRows=(x.handoffs||[]).map((h,idx)=>({
        idx, isDrop:h.type==='drop', isPick:h.type==='pick', who:h.who, time:h.time,
        whoName:this.personName(h.who), whoColor:this.pcolor(h.who), whoTint:this.ptint(h.who),
        timePretty:this.fmt(h.time),
        typeLabel:h.type==='drop'?'Drop-off':'Pickup',
        toggleType:()=>this.toggleHandoffTypeD(kid,iso,idx),
        onWho:(e)=>this.setHandoffFieldD(kid,iso,idx,'who',e.target.value),
        onTime:(e)=>this.setHandoffFieldD(kid,iso,idx,'time',e.target.value),
        remove:()=>this.removeHandoffD(kid,iso,idx),
        conflict:false, conflictName:this.personName(h.who),
      }));
      const out=this._isOut(x);
      const drops=handoffRows.filter(h=>h.isDrop);
      const picks=handoffRows.filter(h=>h.isPick);
      return {
        iso, day:dk, dayFull:this.dayFull(dk), dnum, isToday:iso===todayIso,
        open:expIso===iso, closed:expIso!==iso, expand:()=>this.expandDayIso(iso),
        out, home:!out, dim:(!out && expIso!==iso),
        summary:out?this._chain(x):'Home day',
        firstDrop: drops[0]||null, hasDrop:drops.length>0,
        lastPick: picks[picks.length-1]||null, hasPick:picks.length>0,
        whereLabel:this.houseName(x.where)||'Home',
        edited:!!this.getException(kid,iso),
        where:x.where, onWhere:(e)=>this.setSchedWhereD(kid,iso,e.target.value),
        handoffRows, hasHandoffs:handoffRows.length>0,
        addDrop:()=>this.addHandoffD(kid,iso,'drop'), addPick:()=>this.addHandoffD(kid,iso,'pick'),
        sleeps:x.sleeps, sleepsLabel:this.houseName(x.sleeps)||'\u2014', onSleeps:(e)=>this.setSchedSleepsD(kid,iso,e.target.value),
        clearDay:()=>this.clearDayExc(kid,iso),
      };
    });
  }
  expandDayIso(iso){ this.setState(s=>({ schedExpandIso: s.schedExpandIso===iso ? null : iso })); }
  clearDayExc(kid,iso){ this.setState(s=>{ const ex={...(s.exceptions||{})}; delete ex[this.excKey(kid,iso)]; return { exceptions:ex }; }); }

  // ---- scheduler screen mode + weekly-tab state ----
  schedGoMonth(){ this.setState({ schedView:'month' }); }
  schedGoWeekly(){ this.setState({ schedView:'weekly' }); }
  _schedView(){ return this.state.schedView || 'month'; }
  wkPick(kid){ this.setState({ wkKid:kid }); }
  _wkKid(){ return this.state.wkKid || 'lilah'; }

  // option lists for dropdowns
  _placeOpts(){ return [
    {val:'marc',label:"Marc's"},{val:'yola',label:"Yola's"},{val:'babcia',label:"Babcia's"},
    {val:'kayla',label:"Kayla's"},{val:'grammy',label:"Grammy's"},{val:'camp',label:'Camp'},
    {val:'school',label:'School'},{val:'home',label:'Home'} ]; }
  _personOpts(){ return [
    {val:'marc',label:'Marc'},{val:'yola',label:'Yola'},{val:'babcia',label:'Babcia'},
    {val:'kayla',label:'Kayla'},{val:'grammy',label:'Grammy'} ]; }
  _sleepOpts(){ return [
    {val:'marc',label:"Marc's"},{val:'yola',label:"Yola's"},{val:'babcia',label:"Babcia's"},
    {val:'kayla',label:"Kayla's"},{val:'grammy',label:"Grammy's"} ]; }

  // The full scheduler binding bundle (merged into renderVals).
  schedVals(){
    const view=this._schedView();
    const ms=this._ms();
    // selector row with styling flags
    const sel=this.msSelectorRow().map(p=>({ ...p, notSel:!p.sel }));
    // sitter kid pills with bg/border/col
    const kidPills=this.msKidPills().map(k=>({
      ...k,
      bg: k.sel? (k.key==='arianna'?'#efe9f7':'#fdf3df') : '#f4f0e8',
      border: k.sel? k.color : '#e6dccb',
      col: k.sel? k.color : '#8a7f74',
    }));
    const housePills=this.msHousePills().map(h=>({
      ...h,
      bg: h.sel? '#fbeede':'#f4f0e8',
      border: h.sel? '#ef6c41':'#e6dccb',
      col: h.sel? '#ef6c41':'#8a7f74',
    }));
    // month grid cells with display flags
    const grid=this.msGrid();
    const weeks=grid.weeks;
    const wkKid=this._wkKid();
    const wkRows=this.schedRowsDated(wkKid).map(r=>({
      ...r, caret: r.open?'ph-caret-up':'ph-caret-down',
      whereOpts:this._placeOpts(), sleepOpts:this._sleepOpts(),
      rowOpacity: r.dim ? '0.62' : '1',
      todayRing: r.isToday ? '1.5px solid #f0c9a0' : '1.5px solid transparent',
      badgeBg: r.out ? '#fbeede' : '#f2ece2',
      badgeSub: r.out ? '#d98a4f' : '#b3a89a',
      badgeNum: r.out ? '#c2632f' : '#8a7f70',
      handoffRows: r.handoffRows.map(h=>({ ...h, whoOpts:this._personOpts(),
        chipBg: h.isDrop ? '#eaf5ed' : '#fbe9de',
        chipIcon: h.isDrop ? 'ph-sign-in' : 'ph-sign-out',
        chipColor: h.isDrop ? '#4f9e63' : '#ef6c41',
      })),
    }));
    return {
      // legend
      msShowCaregiverLegend: ms.mode!=='sleep', msIsSleepMode2: ms.mode==='sleep',
      msSleepLegendText: (ms.mode==='sleep' && ms.kids.length && ms.house) ? (ms.kids.map(k=>this.msName(k)).join(' & ')+(ms.kids.length>1?' sleep at ':' sleeps at ')+this.houseName(ms.house)) : ((ms.mode==='sleep')?'Pick a child and a house, then tap the nights':''),
      // toggle
      schedIsMonth: view==='month', schedIsWeekly: view==='weekly', schedGoMonth:()=>this.schedGoMonth(), schedGoWeekly:()=>this.schedGoWeekly(),
      schedMonthBg: view==='month'?'#fff':'transparent', schedMonthCol: view==='month'?'#2a2520':'#8a7f74',
      schedWeekBg: view==='weekly'?'#fff':'transparent', schedWeekCol: view==='weekly'?'#2a2520':'#8a7f74',
      // month tool
      msSelector: sel,
      msSitterMode: this.msIsSitter(), msSleepMode: this.msIsSleep(),
      msKidPills: kidPills, msHousePills: housePills,
      msStart: ms.start, msEnd: ms.end,
      msOnStart:(e)=>this.msSetStart(e.target.value), msOnEnd:(e)=>this.msSetEnd(e.target.value),
      msPrev:()=>this.msPrevMonth(), msNext:()=>this.msNextMonth(),
      msMonthName: this.msMonthLabel(), msWeeks: weeks, msHintText: this.msHint(),
      // weekly fine-tune
      wkPickA:()=>this.wkPick('arianna'), wkPickL:()=>this.wkPick('lilah'),
      wkTabABg: wkKid==='arianna'?'#fff':'transparent', wkTabACol: wkKid==='arianna'?'#9b80c9':'#8a7f74',
      wkTabLBg: wkKid==='lilah'?'#fff':'transparent', wkTabLCol: wkKid==='lilah'?'#e0a93a':'#8a7f74',
      wkRows: wkRows,
    };
  }

  // ============================================================
  //  CALENDAR TAB (view only) — Weekly / Month toggle
  // ============================================================
  _calView(){ return this.state.calView || 'weekly'; }
  calGoWeekly(){ this.setState({ calView:'weekly' }); }
  calGoMonth(){ this.setState({ calView:'month' }); }
  calPrevMonth(){ this.setState(s=>({ calMonthIdx:(s.calMonthIdx||0)-1 })); }
  calNextMonth(){ this.setState(s=>({ calMonthIdx:(s.calMonthIdx||0)+1 })); }
  // read-only month grid: dots per kid where that kid is "out" (scheduled) that day.
  _buildCalGrid(idx, selIso, tapKind){
    const base=new Date(); base.setDate(1);
    const dt=new Date(base.getFullYear(), base.getMonth()+idx, 1);
    const y=dt.getFullYear(), mo=dt.getMonth();
    const MON=['January','February','March','April','May','June','July','August','September','October','November','December'];
    const first=new Date(y,mo,1).getDay();
    const ndays=new Date(y,mo+1,0).getDate();
    const todayIso=this.isoForOffset(0);
    const weeks=[]; let row=[];
    const push=(c)=>{ row.push(c); if(row.length===7){ weeks.push({days:row}); row=[]; } };
    const blank=()=>({ show:false, day:'', iso:'', isToday:false, cellBg:'transparent', ring:'1.5px solid transparent',
      aFillBg:'transparent', lFillBg:'transparent', aSleepColor:'transparent', lSleepColor:'transparent',
      hasDetail:false, starColor:'#c9a94f', numColor2:'#c9bda9' });
    for(let i=0;i<first;i++) push(blank());
    for(let d=1; d<=ndays; d++){
      const iso=y+'-'+String(mo+1).padStart(2,'0')+'-'+String(d).padStart(2,'0');
      const cc=(tapKind==='view' && this.state.workMode && this.isAdmin())? this._workCell(iso) : this._calCell(iso);
      const isToday=iso===todayIso;
      push({ show:true, day:String(d), iso, isToday,
             ...cc,
             numColor2: isToday? '#2a2520':'#6a6055',
             ring: (selIso===iso)? '2px solid #ef6c41' : (isToday? '1.5px solid #f0b08a':'1.5px solid #e7dccf'),
             cellBg: (selIso===iso)? '#efe7db' : (isToday? '#fdeede':'#fcfaf5'),
             starColor: cc.hasEvent? '#ef6c41':'#c9a94f',
             tap:()=>this.setState({ calSelDay: (this.state.calSelDay===iso? null : iso) }) });
    }
    while(row.length>0 && row.length<7) push(blank());
    return { weeks, monthName: MON[mo]+' '+y };
  }
  calMonthGrid(){ return this._buildCalGrid(this.state.calMonthIdx||0, this.state.calSelDay, 'view'); }
  gmCalGrid(){ return this._buildCalGrid(this.state.gmMonthIdx||0, this.state.calSelDay, 'gm'); }
  calVals(){
    const v=this._calView();
    const g=this.calMonthGrid();
    const dd=this.calDayDetail();
    const wm=this.state.workMode===true && this.isAdmin();
    return {
      calDetail: dd, calDetailOpen: dd.open,
      calWorkMode:wm, calNotWorkMode:!wm, canSeeWork:this.isAdmin(),
      toggleWorkMode:()=>this.setState(x=>({ workMode:!x.workMode, calSelDay:null })),
      workToggleLabel: wm? 'Show kids schedule':'Show work schedule',
      calIsWeek: v==='weekly', calIsMonth: v==='month',
      calWeekBg: v==='weekly'?'#fff':'transparent', calWeekCol: v==='weekly'?'#2a2520':'#8a7f74',
      calMonthBg: v==='month'?'#fff':'transparent', calMonthCol: v==='month'?'#2a2520':'#8a7f74',
      calGoWeekly:()=>this.calGoWeekly(), calGoMonth:()=>this.calGoMonth(),
      calPrev:()=>this.calPrevMonth(), calNext:()=>this.calNextMonth(),
      calMonthName: g.monthName, calWeeks: g.weeks,
      calSubtitle: v==='month' ? 'Month overview' : '',
    };
  }

  // ============================================================
  //  GRANDMA MODE — Today view model (calm, read-only)
  // ============================================================
  gmToday(){
    const iso=this.isoForOffset(0);
    const _wd=(i)=>['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][(new Date(i+'T00:00:00').getDay()+6)%7];
    const me=this.state.currentUser;
    const dayOf=(kid)=>this.resolveDay(kid,iso,this.state.sched[kid].days[_wd(iso)]);
    const nowMin=(new Date()).getHours()*60+(new Date()).getMinutes();
    const _min=(t)=>{ if(!t) return 0; const p=t.split(':').map(Number); return p[0]*60+p[1]; };

    // which kids is THIS caregiver responsible for today? (their where === me, or out & watched by me)
    const watched=[];
    ['arianna','lilah'].forEach(kid=>{
      const d=dayOf(kid);
      const ex=this.getException(kid,iso);
      const watcher=(ex&&ex._watcher)|| (['babcia','kayla','grammy','marc','yola'].indexOf(d.where)>=0?d.where:null);
      if(watcher===me || d.where===me) watched.push(kid);
    });
    // fallback: admins previewing GM see both; unassigned sitters see none
    const kids = watched.length? watched : (this.isAdmin()? ['arianna','lilah'] : []);

    // hero color: one kid -> that kid's color; both -> split
    const heroBoth = kids.length>1;
    const heroSolid = kids.length===1 ? this.kcolor(kids[0]) : '#9b80c9';
    const heroColorA = this.kcolor('arianna'), heroColorL = this.kcolor('lilah');

    // are the kids currently with this caregiver (out) right now?
    const isOutNow=(kid)=>{ const d=dayOf(kid); const hs=(d.handoffs||[]).slice().sort((a,b)=>_min(a.time)-_min(b.time)); let out=false; hs.forEach(h=>{ if(_min(h.time)<=nowMin) out=(h.type==='drop'); }); return out; };
    const allWith = kids.every(isOutNow);
    const kidNames = kids.map(k=>this.msName(k));
    let heroTitle;
    if(kids.length===0) heroTitle = 'Kids are with family today';
    else if(kids.length>1) heroTitle = allWith ? 'Both kids are with you' : 'Both kids today';
    else heroTitle = allWith ? (kidNames[0]+' is with you') : (kidNames[0]+' today');

    // pickup sub-line: the last pickup across watched kids
    let pickT='', pickBy='';
    kids.forEach(kid=>{ const d=dayOf(kid); const t=this._dPick(d); if(t && (_min(t)>_min(pickT||'00:00'))){ pickT=t; pickBy=this._dPickBy(d); } });
    const pickupSub = pickT ? (this.personName(pickBy)+' collects '+(kids.length>1?'them':'her')+' at '+this.fmt(pickT)) : '';

    // brought-by / picked-up cards (use the primary watched kid, or arianna)
    const primary=kids[0]||'arianna';
    const pd=dayOf(primary);
    const dropBy=this._dDropBy(pd), dropT=this._dDrop(pd);
    const pickByP=this._dPickBy(pd), pickTP=this._dPick(pd);
    const dropDone = _min(dropT) <= nowMin;
    const pickDone = _min(pickTP) <= nowMin;

    // NEXT UP + reminder line (event sub or a note for that kid)
    const up=this.upNext ? this.upNext() : null;
    const reminder=this.gmNextReminder();

    return {
      gmKidsBoth: heroBoth, gmKidsOne: !heroBoth, gmHeroSolidColor: heroSolid,
      gmHeroColorA: heroColorA, gmHeroColorL: heroColorL,
      gmHeroTitle: heroTitle,
      gmHasPickup: !!pickupSub, gmPickupSub: pickupSub,
      // next up
      gmHasNext: !!(up&&up.text), gmNextTime: up?up.time:'', gmNextTitle: up?up.text:'',
      gmHasKids: kids.length>0, gmNoKids: kids.length===0,
      gmHasReminder: !!reminder, gmReminder: reminder,
      // drop/pick cards
      gmDropName: this.personName(dropBy), gmDropInit: this.personName(dropBy)[0], gmDropAvatar:this._pAvatar(dropBy),
      gmDropColor:this.pcolor(dropBy), gmDropTime: this.fmt(dropT), gmDropDone: dropDone,
      gmPickName: this.personName(pickByP), gmPickInit: this.personName(pickByP)[0], gmPickAvatar:this._pAvatar(pickByP),
      gmPickColor:this.pcolor(pickByP), gmPickTime: this.fmt(pickTP),
    };
  }
  // small reminder text for the NEXT UP card (placeholder for Claude API later)
  gmNextReminder(){
    const up=this.upNext ? this.upNext() : null;
    if(!up) return '';
    // crude: derive a friendly reminder from the title keywords
    const t=(up.text||'').toLowerCase();
    if(t.indexOf('swim')>=0) return 'Pack goggles, towel & swimsuit';
    if(t.indexOf('beach')>=0) return 'Sunscreen, hats & water';
    if(t.indexOf('check-up')>=0||t.indexOf('doctor')>=0||t.indexOf('dr.')>=0) return 'Bring insurance card';
    if(t.indexOf('camp')>=0) return 'Backpack & water bottle';
    if(t.indexOf('dinner')>=0||t.indexOf('pizza')>=0) return '';
    return '';
  }

  gmKidCards(){
    const iso=this.isoForOffset(0);
    const _wd=(i)=>['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][(new Date(i+'T00:00:00').getDay()+6)%7];
    const me=this.state.currentUser;
    const watched=[];
    ['arianna','lilah'].forEach(kid=>{
      const d=this.resolveDay(kid,iso,this.state.sched[kid].days[_wd(iso)]);
      const ex=this.getException(kid,iso);
      const watcher=(ex&&ex._watcher)|| (['babcia','kayla','grammy','marc','yola'].indexOf(d.where)>=0?d.where:null);
      if(watcher===me || d.where===me) watched.push(kid);
    });
    const neutral = !this.isAdmin() && watched.length===0; // unassigned sitter: calm cards, no logistics
    const kids = watched.length? watched : ['arianna','lilah'];
    const grad={ arianna:'linear-gradient(160deg,#ab92db,#9b80c9)', lilah:'linear-gradient(160deg,#f0c95a,#e6ad3a)' };
    const railIcon={ arianna:'ph-sun', lilah:'ph-moon' };
    return kids.map(kid=>{
      if(neutral){
        return {
          kid, name:this.msName(kid),
          color:this.kcolor(kid), tint:this.ktint(kid),
          grad:grad[kid], railIcon:railIcon[kid],
          avatar:this._pAvatar(kid), body:KID_BODIES[kid],
          railGrad: kid==='arianna' ? 'linear-gradient(to top,#ffffff 0%,#ffffff 22%,#ede7f7 55%,#d9ccee 100%)' : 'linear-gradient(to top,#ffffff 0%,#ffffff 22%,#fbf3dd 55%,#f2e2ad 100%)',
          where:'With family today',
          hasNext:false, noNext:true, nextLabel:'',
          nextVerb:'', nextTime:'', nextWho:'', nextPhrase:'', nextWhoInit:'', nextWhoColor:this.kcolor(kid), nextWhoTint:this.ktint(kid),
          sleeps:'', sleepColor:'#c3b8a8', showSleep:false,
        };
      }
      const nx=this.kidNext(kid);
      const dk=_wd(iso);
      const d=this.resolveDay(kid,iso,this.state.sched[kid].days[dk]);
      return {
        kid, name:this.msName(kid),
        color:this.kcolor(kid), tint:this.ktint(kid),
        grad:grad[kid], railIcon:railIcon[kid],
        avatar:this._pAvatar(kid), body:KID_BODIES[kid],
        railGrad: kid==='arianna' ? 'linear-gradient(to top,#ffffff 0%,#ffffff 22%,#ede7f7 55%,#d9ccee 100%)' : 'linear-gradient(to top,#ffffff 0%,#ffffff 22%,#fbf3dd 55%,#f2e2ad 100%)',
        where:this.kidWhere(kid),
        hasNext:!!(nx.has && nx.time), nextVerb:nx.verb||'', nextTime:nx.time||'', nextWho:nx.who||'',
        nextPhrase: (nx.verb==='Drop-off'?'Being dropped off by':'Being picked up by'),
        nextWhoInit:nx.whoInit||'', nextWhoColor:nx.whoColor||this.kcolor(kid), nextWhoTint:nx.whoTint||this.ktint(kid),
        noNext:!(nx.has && nx.time), nextLabel:nx.label||'Home day',
        sleeps:this.houseName(d.sleeps), sleepColor:this.pcolor(d.sleeps), showSleep:true,
      };
    });
  }
  gmCardVals(){ return { gmCards:this.gmKidCards() }; }

  _fromLocation(kid,day,h){
    const m=(t)=>{ if(!t) return 0; const p=t.split(':').map(Number); return p[0]*60+p[1]; };
    const hs=(day.handoffs||[]).slice().sort((a,b)=>m(a.time)-m(b.time));
    const idx=hs.indexOf(h);
    // walk backwards to the previous handoff; the kid is wherever that handoff left them.
    for(let i=idx-1;i>=0;i--){ const p=hs[i]; if(p.type==='drop'){ return this._placeName(kid,day); } else { return this.personName(p.who); } }
    // no prior handoff: pickup is from the day place (or from where they slept)
    return this._placeName(kid,day);
  }
  _fade(hex){
    try{ const h=hex.replace('#',''); const r=parseInt(h.slice(0,2),16),g=parseInt(h.slice(2,4),16),b=parseInt(h.slice(4,6),16);
      const mix=(c)=>Math.round(c+(247-c)*0.88); // toward cream #f7
      const to2=(n)=>('0'+n.toString(16)).slice(-2);
      return '#'+to2(mix(r))+to2(mix(g))+to2(mix(b)); }catch(e){ return '#efe7db'; }
  }
  calDayDetail(){
    const iso=this.state.calSelDay;
    if(!iso) return { open:false };
    const dObj=new Date(iso+'T00:00:00');
    const WD=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
    const MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    const dateLabel=WD[dObj.getDay()]+', '+MON[dObj.getMonth()]+' '+dObj.getDate();
    const admin=this.isAdmin(); const assigned=this._assignedOn(iso);
    const kids=(admin||assigned)?['arianna','lilah'].map(kid=>{
      const eff=this._effDay(kid,iso);
      const w=this._watcherOf(kid,iso);
      const hs=(eff.handoffs||[]).slice().sort((a,b)=>{const m=t=>{const p=(t||'0:0').split(':').map(Number);return p[0]*60+p[1];};return m(a.time)-m(b.time);});
      return {
        kid, name:this.msName(kid), kcolor:this.kcolor(kid), ktint:this.ktint(kid), face:KID_FACES[kid],
        watcher: w? this.personName(w):null, watcherColor: w?this.pcolor(w):'#8a7f70', hasWatcher:!!w,
        whereLabel: this.houseName(eff.where)||'Home',
        sleepsLabel: this.houseName(eff.sleeps)||'\u2014', sleepColor:this.pcolor(eff.sleeps),
        handoffs: hs.map(h=>({ isDrop:h.type==='drop', label:(h.type==='drop'?'Drop-off':'Pickup'), who:this.personName(h.who), whoColor:this.pcolor(h.who), time:this.fmt(h.time) })),
        hasHandoffs: hs.length>0,
      };
    }) : [];
    const events=(this.state.events||[]).filter(e=>e.iso===iso && this._canSeeEvent(e)).map(e=>({
      title:e.title, time:e.time24?this.fmt(e.time24):'', sub:e.sub||'', color:this.pcolor(e.person||'family'),
      edit:()=>this.openEvent(e.id),
      ...this._rsvpView(e),
    }));
    const wdk=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][(dObj.getDay()+6)%7];
    const workRows=[
      { name:'Marc', color:this.pcolor('marc'), hours:this._workLabel('marc',wdk), off:!this._workOn('marc',wdk) },
      { name:'Yola', color:this.pcolor('yola'), hours:this._workLabel('yola',wdk), off:!this._workOn('yola',wdk) },
    ];
    return { open:true, iso, dateLabel, isToday:iso===this.isoForOffset(0), kids, events, hasEvents:events.length>0,
             showKids:(admin||assigned), noKidInfo:!(admin||assigned),
             workShow:this.state.workMode===true && admin, workRows,
             close:()=>this.setState({calSelDay:null}),
             addToApple:()=>{ try{
               const esc=(t)=>String(t||'').replace(/[\\;,]/g,' ');
               const dd=iso.replace(/-/g,'');
               let ics='BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//FamilyHub//Sarno//EN\r\n';
               const stamp=new Date().toISOString().replace(/[-:]/g,'').slice(0,15)+'Z';
               (this.state.events||[]).filter(e=>e.iso===iso&&this._canSeeEvent(e)).forEach((e,ix)=>{
                 const t=((e.time24||'09:00').padStart(5,'0')).replace(':','');
                 ics+='BEGIN:VEVENT\r\nUID:fh-ev-'+iso+'-'+ix+'@sarno.app\r\nDTSTAMP:'+stamp+'\r\nDTSTART:'+dd+'T'+t+'00\r\nSUMMARY:'+esc(e.title)+'\r\nEND:VEVENT\r\n';
               });
               if(admin||assigned) ['arianna','lilah'].forEach(kid=>{
                 const eff=this._effDay(kid,iso);
                 (eff.handoffs||[]).forEach((h,ix)=>{
                   const t=((h.time||'08:00').padStart(5,'0')).replace(':','');
                   ics+='BEGIN:VEVENT\r\nUID:fh-'+kid+'-'+iso+'-'+ix+'@sarno.app\r\nDTSTAMP:'+stamp+'\r\nDTSTART:'+dd+'T'+t+'00\r\nSUMMARY:'+esc((h.type==='drop'?'Drop-off: ':'Pickup: ')+this.msName(kid)+' ('+this.personName(h.who)+')')+'\r\nEND:VEVENT\r\n';
                 });
               });
               ics+='END:VCALENDAR';
               window.open('data:text/calendar;charset=utf-8,'+encodeURIComponent(ics),'_blank');
               this.setState({toast:'Calendar file created'});
               setTimeout(()=>{ try{ this.setState({toast:''}); }catch(e){} },2000);
             }catch(e){} },
             editThis:()=>this.setState({ ...this._allClosed?this._allClosed():{}, tab:'kids', schedOpen:true, schedView:'weekly', schedExpandIso:iso }) };
  }
  _workOn(person, dayKey){
    const wh=(this.state.workHours||{})[person]||{}; const slot=wh[dayKey];
    return (slot&&slot.start&&slot.end)? slot : null;
  }
  _workLabel(person, dayKey){
    const sl=this._workOn(person,dayKey);
    return sl? (this.fmt(sl.start)+' \u2013 '+this.fmt(sl.end)) : 'Off';
  }
  _workCell(iso){
    const wd=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][(new Date(iso+'T00:00:00').getDay()+6)%7];
    const m=this._workOn('marc',wd), y=this._workOn('yola',wd);
    const hasEvent=(this.state.events||[]).some(e=>e.iso===iso && this._canSeeEvent(e));
    return {
      aFillBg: m? '#3f6fb8':'transparent',
      lFillBg: y? '#5fb06e':'transparent',
      hasCover: !!(m||y),
      aSleepColor:'transparent', lSleepColor:'transparent', sleepSplit:false,
      hasEvent, hasDetail:hasEvent,
    };
  }
  // Unified day-cell data for the calendar (both viewer & editor share this shape).
  _calCell(iso){
    const _wd=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][(new Date(iso+'T00:00:00').getDay()+6)%7];
    const SIT=['babcia','kayla','grammy'];
    const aw=this._watcherOf('arianna',iso), lw=this._watcherOf('lilah',iso);
    const aCover=SIT.indexOf(aw)>=0, lCover=SIT.indexOf(lw)>=0;
    // sleep house per kid -> which strip (Marc=left/blue, Yola=right/green). Babcia maps to Yola's house.
    const houseSide=(h)=> (h==='marc')?'marc':(h==='yola'||h==='babcia')?'yola':(h?'yola':null);
    const aSleep=houseSide(this._sleepsOf('arianna',iso));
    const lSleep=houseSide(this._sleepsOf('lilah',iso));
    const hasEvent=(this.state.events||[]).some(e=>e.iso===iso && this._canSeeEvent(e));
    const priv=!this._assignedOn(iso); // sitters see kid logistics only on assigned days
    return {
      aFillBg: (aCover&&!priv)? this.pcolor(aw):'transparent',
      lFillBg: (lCover&&!priv)? this.pcolor(lw):'transparent',
      hasCover: (aCover||lCover)&&!priv,
      aSleepColor: priv?'transparent':(aSleep==='marc'?'#3f6fb8':(aSleep==='yola'?'#5fb06e':'transparent')),
      lSleepColor: priv?'transparent':(lSleep==='marc'?'#3f6fb8':(lSleep==='yola'?'#5fb06e':'transparent')),
      sleepSplit: !priv && (aSleep&&lSleep&&aSleep!==lSleep),
      hasEvent,
      hasDetail: priv ? hasEvent : (hasEvent || (aSleep&&lSleep&&aSleep!==lSleep) || aCover || lCover),
    };
  }
  // Rich per-kid cards for the regular (admin) Home screen.
  homeKidCards(){
    const iso=this.isoForOffset(0);
    const _wd=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][(new Date(iso+'T00:00:00').getDay()+6)%7];
    const railGrad={ arianna:'linear-gradient(to top,#ffffff 0%,#ffffff 22%,#ede7f7 55%,#d9ccee 100%)', lilah:'linear-gradient(to top,#ffffff 0%,#ffffff 22%,#fbf3dd 55%,#f2e2ad 100%)' };
    const canSee=this.isAdmin()||this._assignedOn(iso);
    return ['arianna','lilah'].map(kid=>{
      const day=this._effDay(kid,iso);
      const out=this._isOut(day);
      const dropBy=this._dDropBy(day), dropT=this._dDrop(day);
      const pickBy=this._dPickBy(day), pickT=this._dPick(day);
      const ev=(this.state.events||[]).find(e=>e.iso===iso && (e.kids||[]).indexOf(kid)>=0 && this._canSeeEvent(e));
      return {
        kid, name:this.msName(kid), color:this.kcolor(kid), tint:this.ktint(kid),
        body:KID_BODIES[kid], railGrad:railGrad[kid],
        where: canSee? this.kidWhere(kid) : 'With family today',
        hasDrop: canSee && out && !!dropT, dropWho:this.personName(dropBy), dropWhoColor:this.pcolor(dropBy), dropTime:this.fmt(dropT),
        hasPick: canSee && out && !!pickT, pickWho:this.personName(pickBy), pickWhoColor:this.pcolor(pickBy), pickTime:this.fmt(pickT),
        homeDay: canSee && !out,
        sleeps:this.houseName(day.sleeps), sleepColor:this.pcolor(day.sleeps), showSleep:canSee,
        hasEvent: !!ev, eventTitle: ev?ev.title:'', eventTime: ev&&ev.time24?this.fmt(ev.time24):'',
      };
    });
  }
  kidWhere(kid){
    if(!this.state.sched) this.state.sched=this.schedInit();
    const iso=this.isoForOffset(0);
    const d=new Date(iso+'T00:00:00');
    const di=(d.getDay()+6)%7;
    const dk=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][di];
    const day=this.resolveDay(kid,iso,this.state.sched[kid].days[dk]);
    const _min=(t)=>{ if(!t) return 0; const p=t.split(':').map(Number); return p[0]*60+p[1]; };
    const nowMin=(new Date()).getHours()*60+(new Date()).getMinutes();
    const hs=(day.handoffs||[]).slice().sort((a,b)=>_min(a.time)-_min(b.time));
    if(!hs.length) return 'Home all day';
    let curOut=false;
    hs.forEach(h=>{ if(_min(h.time)<=nowMin){ curOut=(h.type==='drop'); } });
    if(curOut) return 'At '+this._placeName(kid,day);
    const nextDrop=hs.find(h=>h.type==='drop' && _min(h.time)>nowMin);
    if(nextDrop) return 'Home → '+this._placeName(kid,day)+' at '+this._min12(nextDrop.time);
    return 'Home for the night';
  }
  kidNow(kid){
    if(!this.state.sched) this.state.sched=this.schedInit();
    const iso=this.isoForOffset(0);
    const d=new Date(iso+'T00:00:00');
    const di=(d.getDay()+6)%7;
    const dk=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][di];
    const day=this.resolveDay(kid,iso,this.state.sched[kid].days[dk]);
    const _min=(t)=>{ if(!t) return 0; const p=t.split(':').map(Number); return p[0]*60+p[1]; };
    const nowMin=(new Date()).getHours()*60+(new Date()).getMinutes();
    const hs=(day.handoffs||[]).slice().sort((a,b)=>_min(a.time)-_min(b.time));
    let curOut=false;
    hs.forEach(h=>{ if(_min(h.time)<=nowMin){ curOut=(h.type==='drop'); } });
    const place=curOut?this._placeName(kid,day):'Home';
    const next=hs.find(h=>_min(h.time)>nowMin);
    const untilT=next?next.time:null;
    return { place:place, until:untilT?this._min12(untilT):'', hasUntil:!!untilT,
             name:(kid==='arianna'?'Arianna':'Lilah'), color:this.kcolor(kid), tint:this.ktint(kid), avatar:this._pAvatar(kid) };
  }
  kidNext(kid){
    if(!this.state.sched) this.state.sched=this.schedInit();
    const tdy=this.todayKey();
    const iso=this.isoForOffset(0);
    const day=this.resolveDay(kid,iso,this.state.sched[kid].days[tdy]);
    const out=this._isOut(day);
    const dropDone=this.handoffInfo(kid,'drop').done;
    const pickDone=this.handoffInfo(kid,'pick').done;
    if(!out){ return { has:false, label:'Home day', time:'', who:'', whoInit:'', color:this.kcolor(kid) }; }
    // upcoming = first not-done handoff (drop before pick)
    if(!dropDone){
      const by=this._dDropBy(day);
      return { has:true, verb:'Drop-off', time:this.fmt(this._dDrop(day)), who:this.personName(by), whoInit:this.personName(by)[0], whoColor:this.pcolor(by), whoTint:this.ptint(by) };
    }
    if(!pickDone){
      const by=this._dPickBy(day);
      return { has:true, verb:'Pickup', time:this.fmt(this._dPick(day)), who:this.personName(by), whoInit:this.personName(by)[0], whoColor:this.pcolor(by), whoTint:this.ptint(by) };
    }
    return { has:false, label:'All set for today', time:'', who:'', whoInit:'', color:this.kcolor(kid) };
  }
  myWeek(){
    if(!this.state.sched) this.state.sched=this.schedInit();
    const me=this.state.currentUser;
    const admin=this.isAdmin();
    const DK=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
    const DFULL=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
    const MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    const kids=[['arianna','Arianna'],['lilah','Lilah']];
    const out=[];
    for(let off=0; off<7; off++){
      const iso=this.isoForOffset(off);
      const d=new Date(iso+'T00:00:00');
      const dk=DK[d.getDay()];
      const items=[];
      kids.forEach(([kid,kidName])=>{
        const day=this.resolveDay(kid,iso,this.state.sched[kid].days[dk]);
        const kc=this.kcolor(kid), kt=this.ktint(kid);
        const hs=(day.handoffs||[]);
        const sleeps=day.where||day.sleeps;
        hs.forEach(h=>{
          const involved = admin || (h.who===me) || (day.sleeps===me) || (day.where===me);
          if(!involved) return;
          items.push({
            kind:'handoff', kind_handoff:true, kind_event:false, kind_sleep:false, kid:kidName, kidColor:kc, kidTint:kt,
            kidAvatar:this._pAvatar(kid), whoAvatar:this._pAvatar(h.who),
            actionText:(h.type==='drop'?('drops off at '+this._placeName(kid,day)):('picks up '+kidName+' from '+this._fromLocation(kid,day,h))),
            verb: h.type==='drop'?'Drop-off':'Pickup',
            isDrop:h.type==='drop', isPick:h.type==='pick',
            who:this.personName(h.who), whoInit:this.personName(h.who)[0],
            whoColor:this.pcolor(h.who), whoTint:this.ptint(h.who),
            place:this._placeName(kid,day),
            time:this.fmt(h.time), sortT:this._minOf(h.time),
            mine:(h.who===me)
          });
        });
        // overnight: kid sleeps at me
        if((day.sleeps===me) && !admin){
          items.push({ kind:'sleep', kind_handoff:false, kind_event:false, kind_sleep:true, kid:kidName, kidColor:kc, kidTint:kt, kidAvatar:this._pAvatar(kid), kidAvatar:this._pAvatar(kid), verb:'Overnight', who:'', time:'', sortT:9999, place:this.houseName(day.sleeps), mine:true });
        }
      });
      // events that day, filtered by visibility
      (this.state.events||[]).forEach(ev=>{
        if(ev.iso!==iso) return;
        if(!this._canSeeEvent(ev)) return;
        items.push({
          kind:'event', kind_handoff:false, kind_event:true, kind_sleep:false, title:ev.title, sub:ev.sub||'',
          time:ev.time24?this.fmt(ev.time24):'', sortT:ev.time24?this._minOf(ev.time24):8000,
          evColor:this.pcolor(ev.person), evTint:this.ptint(ev.person), mine:(ev.person===me||ev.person==='family')
        });
      });
      items.sort((a,b)=>a.sortT-b.sortT);
      out.push({
        iso, off, isToday:off===0,
        dayName: off===0?'Today':(off===1?'Tomorrow':DFULL[d.getDay()]),
        dateStr: MON[d.getMonth()]+' '+d.getDate(),
        items, hasItems:items.length>0, noItems:items.length===0
      });
    }
    return out;
  }
  _minOf(t){ if(!t) return 0; const p=(''+t).split(':').map(Number); return (p[0]||0)*60+(p[1]||0); }
  // ---- Grandma Mode ----
  toggleGm(){ this.setState(s=>({ gmOn:!s.gmOn, gmTab:'today' })); }
  setGmTab(tb){ this.setState({ gmTab:tb }); }
  gmPrevMonth(){ this.setState(s=>({ gmMonthIdx:s.gmMonthIdx-1 })); }
  gmNextMonth(){ this.setState(s=>({ gmMonthIdx:s.gmMonthIdx+1 })); }
  // schedule override key
  _ovKey(iso,kid){ return iso+'|'+kid; }
  isScheduled(iso,kid){
    const ov=this.state.schedOverrides[this._ovKey(iso,kid)];
    if(ov!==undefined) return ov.on;
    // default pattern from existing sched: resolve the day and see if kid is "out" (has handoffs)
    if(!this.state.sched) this.state.sched=this.schedInit();
    const d=new Date(iso+'T00:00:00'); const dk=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][d.getDay()];
    const day=this.resolveDay(kid,iso,this.state.sched[kid].days[dk]);
    return !!(day && (day.handoffs||[]).length>0);
  }
  schedTimes(iso,kid){
    const ov=this.state.schedOverrides[this._ovKey(iso,kid)];
    if(ov&&ov.on) return { start:ov.start||'7:00', end:ov.end||'15:30' };
    return { start:'7:00', end:'15:30' };
  }
  toggleSchedDay(iso,kid){
    const k=this._ovKey(iso,kid);
    const cur=this.isScheduled(iso,kid);
    this.setState(s=>({ schedOverrides:{...s.schedOverrides, [k]:{ on:!cur, start:'7:00', end:'15:30' }} }));
  }
  adjSchedTime(iso,kid,which,deltaMin){
    const k=this._ovKey(iso,kid);
    const cur=this.schedTimes(iso,kid);
    const toMin=(t)=>{const p=t.split(':').map(Number);return p[0]*60+p[1];};
    const toStr=(m)=>{m=((m%1440)+1440)%1440; const h=(m/60|0), mm=m%60; return h+':'+String(mm).padStart(2,'0');};
    let st=toMin(cur.start), en=toMin(cur.end);
    if(which==='start'){ st=st+deltaMin; if(st>=en) st=en-30; if(st<0)st=0; }
    else { en=en+deltaMin; if(en<=st) en=st+30; if(en>1439)en=1439; }
    this.setState(s=>({ schedOverrides:{...s.schedOverrides, [k]:{ on:true, start:toStr(st), end:toStr(en) }} }));
  }
  setSchedPickKid(kid){ this.setState({ schedPickKid:kid }); }
  setSchedPickSitter(s2){ this.setState({ schedPickSitter:s2 }); }
  // month grid for a kid-aware GM month view (dots per scheduled kid)
  gmMonthGrid(){
    const base=new Date(); base.setDate(1);
    const dt=new Date(base.getFullYear(), base.getMonth()+this.state.gmMonthIdx, 1);
    const y=dt.getFullYear(), mo=dt.getMonth();
    const MON=['January','February','March','April','May','June','July','August','September','October','November','December'];
    const first=new Date(y,mo,1).getDay();
    const days=new Date(y,mo+1,0).getDate();
    const todayIso=this.isoForOffset(0);
    const cells=[]; let count=0;
    for(let i=0;i<first;i++) cells.push({ show:false, day:'', dots:[], isToday:false });
    for(let d=1; d<=days; d++){
      const iso=y+'-'+String(mo+1).padStart(2,'0')+'-'+String(d).padStart(2,'0');
      const dots=[];
      if(this.isScheduled(iso,'arianna')) dots.push({ c:'#9b80c9' });
      if(this.isScheduled(iso,'lilah')) dots.push({ c:'#e0a93a' });
      if(dots.length) count++;
      cells.push({ show:true, day:String(d), iso, dots, hasDots:dots.length>0, noDots:dots.length===0, isToday:iso===todayIso, notToday:iso!==todayIso });
    }
    // build weeks
    const weeks=[]; for(let i=0;i<cells.length;i+=7){ weeks.push({ days:cells.slice(i,i+7) }); }
    // pad last week
    const last=weeks[weeks.length-1]; while(last.days.length<7) last.days.push({ show:false, day:'', dots:[], isToday:false });
    return { weeks, count, monthName:MON[mo]+' '+y, monthShort:MON[mo] };
  }
  gmNotesUnread(){ return (this.state.dayNotes||[]).filter(n=>n.author!==this.state.currentUser && !n.read).length; }
  schedMonthDays(){
    const base=new Date(); base.setDate(1);
    const dt=new Date(base.getFullYear(), base.getMonth()+this.state.gmMonthIdx, 1);
    const y=dt.getFullYear(), mo=dt.getMonth();
    const days=new Date(y,mo+1,0).getDate();
    const kid=this.state.schedPickKid;
    const kc=kid==='lilah'?'#e0a93a':'#9b80c9';
    const kt=kid==='lilah'?'#fdf3df':'#efe9f7';
    const out=[];
    for(let d=1; d<=days; d++){
      const iso=y+'-'+String(mo+1).padStart(2,'0')+'-'+String(d).padStart(2,'0');
      const on=this.isScheduled(iso,kid);
      out.push({ day:String(d), iso,
        bg:on?kc:'#f4efe6', col:on?'#fff':'#8a7f70', border:on?kc:'#e6dccb',
        toggle:(()=>{ const _iso=iso, _kid=kid; return ()=>this.toggleSchedDay(_iso,_kid); })() });
    }
    return out;
  }
  kidsSummary(){
    const d=new Date();
    const days=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
    const mon=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    const dateLong=days[d.getDay()]+', '+mon[d.getMonth()]+' '+d.getDate();
    // NOTE: rule-based summary for now. Same seam as gmNextReminder \u2014 swap this body for a
    // Claude API call later; inputs (schedule, events, requests) are already assembled here.
    const iso=this.isoForOffset(0);
    const me=this.state.currentUser;
    const admin=this.isAdmin();
    const canSee=admin||this._assignedOn(iso);
    const lines=[];
    // A. Who you've got today (sitters) / coverage (admins)
    if(this._isSitter(me)){
      if(canSee){
        const mine=[]; ['arianna','lilah'].forEach(kid=>{ if(this._watcherOf(kid,iso)===me) mine.push(this.msName(kid)); });
        if(mine.length===2) lines.push({ icon:'ph-fill ph-baby', text:'You have both kids today. Check the calendar for drop-off and pickup times.' });
        else if(mine.length===1) lines.push({ icon:'ph-fill ph-baby', text:'You have '+mine[0]+' today. Check the calendar for drop-off and pickup times.' });
        else lines.push({ icon:'ph-fill ph-hand-waving', text:'You\u2019re on for a handoff today \u2014 see the calendar for the details.' });
      } else {
        lines.push({ icon:'ph-fill ph-house', text:'No assignment for you today. The kids are with family.' });
      }
    } else {
      lines.push({ icon:'ph-fill ph-baby', text:'You\u2019re covering the family schedule today. Tap the calendar for the full plan.' });
    }
    // B. Your next visible thing (reuses privacy-aware upNext lookahead)
    const up=this.upNext ? this.upNext() : null;
    if(up && up.text && up.text!=='Nothing scheduled'){
      lines.push({ icon:'ph-fill ph-arrow-right', text:'Next up: '+up.text+(up.time?(' \u00b7 '+up.time):'')+'.' });
    }
    // C. Open reminders/requests waiting on you
    const open=this._inboxItems().filter(x=>!x.done);
    if(open.length){
      const rem=open.filter(x=>x.kind==='reminder').length;
      const sup=open.filter(x=>x.kind==='supply').length;
      const req=open.filter(x=>x.kind==='request').length;
      const bits=[];
      if(rem) bits.push(rem+' reminder'+(rem>1?'s':''));
      if(sup) bits.push(sup+' supply alert'+(sup>1?'s':''));
      if(req) bits.push(req+' request'+(req>1?'s':''));
      if(bits.length) lines.push({ icon:'ph-fill ph-tray', text:bits.join(', ')+' waiting for you below.' });
    }
    if(!lines.length) lines.push({ icon:'ph-fill ph-check-circle', text:'All clear \u2014 nothing needs you right now.' });
    return { dateLong, lines, isMock:true };
  }
  // Reminders & supply requests addressed to the current user (or broadcast). Marked-done items stay, greyed.
  _inboxItems(){
    const me=this.state.currentUser;
    const items=[];
    // Unified system alerts (supplies etc.) — same source the bell uses.
    const sys=this._systemNotifs();
    sys.alerts.forEach(a=>{
      if(a.kind!=='supply') return; // reminders/requests below; hours/date stay bell-only
      items.push({
        id:a.id, kind:'supply', system:true, icon:a.icon, tint:a.tint, bg:a.bg, label:a.title,
        text:a.body, fromName:'', broadcast:true, timeAgo:this._timeAgo(a.ts),
        canDone:!!a.canDone, done:false, notDone:true,
        toggle:()=>{ if(a.canDone && a.done) a.done(); }, // admins settle; others no-op
      });
    });
    sys.resolved.forEach(r=>{
      items.push({ id:r.id, kind:'supply', system:true, resolved:true, icon:r.icon, tint:r.tint, bg:r.bg,
        label:r.title, text:r.body, fromName:'', broadcast:true, timeAgo:this._timeAgo(r.ts),
        canDone:false, done:true, notDone:false, toggle:()=>{} });
    });
    // Reminders/supply-requests I can see: broadcast, or I'm the recipient, or I created it.
    const msgs=(this.state.messages||[])
      .filter(m=>(m.kind==='reminder'||m.kind==='supply') && (m.broadcast || m.to===me || m.from===me))
      .slice().sort((a,b)=>(b.ts||0)-(a.ts||0));
    msgs.forEach(m=>{
      const meta=(m.kind==='supply')
        ? { icon:'ph-fill ph-shopping-cart-simple', tint:'#5fb06e', bg:'#e7f0e9', label:'Supply request' }
        : { icon:'ph-fill ph-bell-ringing', tint:'#ef6c41', bg:'#fdeadf', label:'Reminder' };
      const amRecipient=(m.to===me); const amCreator=(m.from===me);
      const confirmed=!!m.confirmed;
      // 24h retirement measured from confirmation.
      if(confirmed && m.confirmedAt && (Date.now()-m.confirmedAt)>=86400000) return;
      // Label reflects state for the viewer.
      let label=meta.label;
      if(!confirmed && amCreator && !amRecipient) label=meta.label+' \u00b7 pending';
      const fromName=(m.from===me)?'':this.personName(m.from);
      // Recipient confirms; creator watches (pending) until then.
      const canDone=amRecipient;
      items.push({
        id:m.id, kind:m.kind, system:false, icon:meta.icon, tint:meta.tint, bg:meta.bg, label,
        text:m.text||'', fromName, broadcast:!!m.broadcast,
        timeAgo:this._timeAgo(m.ts||Date.now()),
        canDone, done:confirmed, notDone:!confirmed,
        toggle:()=>{ if(amRecipient) this.confirmReminder(m.id); },
      });
    });
    // Open supply alerts first, then messages, resolved confirmations last.
    const rank=(x)=> x.resolved?2 : (x.system?0:1);
    return this._withDismiss(items.sort((a,b)=>rank(a)-rank(b)));
  }
  _doneAt(id){ return (this.state.doneTs||{})[id]||0; }
  _isDone(id){ const t=this._doneAt(id); return t>0 && (Date.now()-t)<86400000; }
  _doneExpired(id){ const t=this._doneAt(id); return t>0 && (Date.now()-t)>=86400000; }
  markDone(id){ this.setState(s=>{ const d={...(s.doneTs||{})}; if(d[id]) delete d[id]; else d[id]=Date.now(); return { doneTs:d }; }); }
  toggleInboxDone(id){ this.markDone(id); }
  openNotesLog(){ this.setState({ ...this._allClosed(), notesLogOpen:true }); }
  closeNotesLog(){ this.setState({ notesLogOpen:false }); }
  deleteNote(id){
    this.setState(s=>({ dayNotes:(s.dayNotes||[]).filter(n=>n.id!==id), toast:'Note deleted' }));
    this._clearToast();
  }
  allNotes(){
    const me=this.state.currentUser; const admin=this.isAdmin();
    return (this.state.dayNotes||[]).slice().sort((a,b)=>b.ts-a.ts).map(n=>({
      id:n.id, text:n.text, kid:n.kid,
      canEdit:(admin || n.author===me), edit:()=>this.openNoteEdit(n),
      canDelete:admin, del:()=>this.deleteNote(n.id),
      authorName:this.personName(n.author), authorColor:this.pcolor(n.author), authorInit:this.personName(n.author)[0],
      kidLabel:n.kid==='both'?'Both kids':(n.kid==='arianna'?'Arianna':'Lilah'),
      kidColor:n.kid==='both'?'#ef6c41':this.kcolor(n.kid),
      isBoth:n.kid==='both', timeAgo:this._timeAgo(n.ts)
    }));
  }
  // Weekly breakdown: per-day, both kids' where + handoff summary.
  weekBreakdown(){
    if(!this.state.sched) this.state.sched=this.schedInit();
    const dayKeys=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
    const full=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
    const todayDi=(new Date().getDay()+6)%7;
    const out=[];
    for(let i=0;i<7;i++){
      const dk=dayKeys[i];
      // offset from today to this weekday (this week's instance)
      const off=i-todayDi;
      const iso=this.isoForOffset(off);
      const aDay=this.resolveDay('arianna', iso, this.state.sched.arianna.days[dk]);
      const lDay=this.resolveDay('lilah', iso, this.state.sched.lilah.days[dk]);
      const aOut=this._isOut(aDay), lOut=this._isOut(lDay);
      const aPlace=aOut?this._placeName('arianna',aDay):'Home';
      const lPlace=lOut?this._placeName('lilah',lDay):'Home';
      const fmtH=(day,kid)=>{ const hs=(day.handoffs||[]).slice().sort((a,b)=>{const pa=a.time.split(':').map(Number),pb=b.time.split(':').map(Number);return (pa[0]*60+pa[1])-(pb[0]*60+pb[1]);}); return hs.map(h=>(h.type==='drop'?'\u2193':'\u2191')+this.fmt(h.time)).join(' '); };
      out.push({
        dayKey:dk, dayFull:full[i], isToday:i===todayDi, notToday:i!==todayDi,
        aPlace, aOut, aTimes:fmtH(aDay,'arianna'), aHasTimes:(aDay.handoffs||[]).length>0,
        lPlace, lOut, lTimes:fmtH(lDay,'lilah'), lHasTimes:(lDay.handoffs||[]).length>0,
      });
    }
    return out;
  }
  dayCards(){
    if(!this.state.sched) this.state.sched=this.schedInit();
    const viewer=this.state.currentUser||'marc';
    const admin=this.isAdmin(viewer);
    const dayKeys=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
    const fullDay=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
    const mon=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    const overrides=this.state.dayCardOverrides||{};
    const cards=[];
    const _min=(t)=>{ if(!t) return 9999; const p=t.split(':').map(Number); return p[0]*60+p[1]; };
    // Rolling 7-day window: yesterday (-1) through +5 days.
    for(let off=-1; off<=5; off++){
      const d=new Date(); d.setDate(d.getDate()+off); d.setHours(0,0,0,0);
      const di=(d.getDay()+6)%7;
      const dk=dayKeys[di];
      const iso=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
      const a=this.resolveDay('arianna', iso, this.state.sched.arianna.days[dk]);
      const l=this.resolveDay('lilah', iso, this.state.sched.lilah.days[dk]);
      const canSee = admin || this._assignedOn(iso);
      const aE=this._kidEventsForDay('arianna', a, viewer, admin);
      const lE=this._kidEventsForDay('lilah', l, viewer, admin);
      const evD=this._eventsForDay(iso, viewer, admin);
      const isToday=off===0, isPast=off<0, isFuture=off>0;
      const dayLabel = off===-1 ? 'Yesterday' : (off===0 ? 'Today' : fullDay[di]);

      // ---- Build ONE unified, chronological list of lines for the day ----
      const lines=[];
      const pushHandoffs=(E, kid, kidNm)=>{
        const src = canSee ? E.all : []; // privacy: sitters see handoffs only on days they're assigned
        src.forEach(h=>{
          lines.push({
            sortT:_min(h.time), timeStr:h.timeStr,
            kidColor:this.pcolor(kid), kidTint:this.ptint(kid), kidAvatar:this._pAvatar(kid), kidNm,
            isDrop:h.isDrop, isPick:h.isPick, isEvent:false,
            // uniform phrasing for everyone: "Drop <kid> at <place> · <who>"
            text:(h.isDrop?('Drop '+kidNm+' at '+E.place):('Pick up '+kidNm)),
            who:h.whoName, whoColor:this.pcolor(h.who), whoTint:this.ptint(h.who), whoInit:h.whoName[0],
          });
        });
      };
      pushHandoffs(aE,'arianna','Arianna');
      pushHandoffs(lE,'lilah','Lilah');
      // events (kid-tagged go with that kid's color; family events use coral/neutral)
      const pushEvents=(arr, kid)=>{ arr.forEach(ev=>{ lines.push({
        sortT:_min((ev.timeStr||'').replace(/[^0-9:].*/,'')||'') , timeStr:ev.timeStr||'', 
        kidColor:kid?this.pcolor(kid):'#ef6c41', kidTint:kid?this.ptint(kid):'#fdeadf', kidAvatar:kid?this._pAvatar(kid):'', kidNm:kid?(kid==='arianna'?'Arianna':'Lilah'):'Family',
        isDrop:false, isPick:false, isEvent:true, text:ev.title, who:ev.sub||'', whoColor:'#8a7f74', whoTint:'#efe9e0', whoInit:'',
      }); }); };
      pushEvents(evD.aEvents,'arianna'); pushEvents(evD.lEvents,'lilah'); pushEvents(evD.bothEvents,null);
      // chronological
      lines.sort((x,y)=>x.sortT-y.sortT);
      const hasLines=lines.length>0;

      // ---- One-line collapsed summary (compact, both kids) ----
      const aWhere = canSee ? (aE.isOut?aE.place:'home') : '\u2014';
      const lWhere = canSee ? (lE.isOut?lE.place:'home') : '\u2014';
      const summaryPlain = 'Arianna '+aWhere+'  ·  Lilah '+lWhere;

      // Default: today + tomorrow expanded; everything else collapsed. Tap overrides.
      const defaultOpen = isToday || off===1;
      const open = (iso in overrides) ? overrides[iso] : defaultOpen;

      cards.push({
        iso, dayKey:dk, dayFull:dayLabel, dayShort:dk, dateLabel:mon[d.getMonth()]+' '+d.getDate(),
        isToday, isPast, isFuture, notToday:!isToday,
        open, closed:!open, toggle:()=>this.toggleDayCard(iso),
        lines, hasLines, noLines:!hasLines,
        summaryPlain,
        // collapsed pills (kept for compact summary)
        aPillText: canSee?(aE.isOut?aE.place:'Home'):'\u2014', lPillText: canSee?(lE.isOut?lE.place:'Home'):'\u2014',
        admin, viewerName:this.personName(viewer),
      });
    }
    return cards;
  }
  toggleDayCard(iso){ this.setState(s=>{ const cur=Object.assign({}, s.dayCardOverrides||{}); let nowOpen; if(iso in cur){ nowOpen=cur[iso]; } else { const todayIso=this.isoForOffset(0); const tomIso=this.isoForOffset(1); nowOpen = (iso===todayIso || iso===tomIso); } cur[iso]=!nowOpen; return { dayCardOverrides:cur }; }); }
  // One calendar entry per day, summarizing coverage.
  // Build a single VEVENT (array of lines) for a day's coverage summary.
  _dayVevent(iso, dayFull){
    const dt=iso.replace(/-/g,'');
    const dayKeys=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
    const d=new Date(iso+'T00:00:00'); const di=(d.getDay()+6)%7; const dk=dayKeys[di];
    const a=this.resolveDay('arianna', iso, this.state.sched.arianna.days[dk]);
    const l=this.resolveDay('lilah', iso, this.state.sched.lilah.days[dk]);
    const aE=this._kidEventsForDay('arianna', a, this.state.currentUser||'marc', true);
    const lE=this._kidEventsForDay('lilah', l, this.state.currentUser||'marc', true);
    const lines=[];
    const canSee=this.isAdmin()||this._assignedOn(iso);
    if(!canSee){ lines.push('Open FamilyHub for your day details'); }
    else {
      if(aE.isOut) lines.push('Arianna: '+aE.all.map(h=>(h.isDrop?'\u2193':'\u2191')+h.whoName+' '+h.timeStr).join(', ')); else lines.push('Arianna: home');
      if(lE.isOut) lines.push('Lilah: '+lE.all.map(h=>(h.isDrop?'\u2193':'\u2191')+h.whoName+' '+h.timeStr).join(', ')); else lines.push('Lilah: home');
    }
    const stamp=new Date().toISOString().replace(/[-:]/g,'').slice(0,15)+'Z';
    return ['BEGIN:VEVENT','UID:day_'+iso+'@familyhub','DTSTAMP:'+stamp,'DTSTART;VALUE=DATE:'+dt,'DTEND;VALUE=DATE:'+dt,
      'SUMMARY:Childcare \u2014 '+dayFull,'DESCRIPTION:'+lines.join('\\n'),'END:VEVENT'];
  }
  _downloadICS(veventLines, fname, toastMsg){
    try{
      const ics=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//FamilyHub//EN'].concat(veventLines).concat(['END:VCALENDAR']).join('\r\n');
      const blob=new Blob([ics],{type:'text/calendar'});
      const url=URL.createObjectURL(blob);
      const a=document.createElement('a'); a.href=url; a.download=fname; document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(()=>URL.revokeObjectURL(url),1000);
      if(toastMsg){ this.setState({ toast:toastMsg }); setTimeout(()=>{ try{ this.setState({toast:''}); }catch(e){} },2000); }
    }catch(e){}
  }
  addDayToCal(iso, dk, aE, lE, dayFull){
    this._downloadICS(this._dayVevent(iso, dayFull), 'familyhub_'+iso+'.ics', 'Added '+dayFull+' to calendar');
  }
  // ---- Multi-day calendar selection ----
  toggleCalSel(iso){ this.setState(s=>{ const sel=Object.assign({}, s.calSelected||{}); if(sel[iso]) delete sel[iso]; else sel[iso]=true; return { calSelected:sel }; }); }
  _windowIsos(){ return this.dayCards().map(c=>c.iso); }
  calSelectAll(){ const all={}; this._windowIsos().forEach(iso=>{ all[iso]=true; }); this.setState({ calSelected:all }); }
  calClearSel(){ this.setState({ calSelected:{} }); }
  calSelCount(){ return Object.keys(this.state.calSelected||{}).length; }
  calAllSelected(){ const isos=this._windowIsos(); const sel=this.state.calSelected||{}; return isos.length>0 && isos.every(iso=>sel[iso]); }
  addSelectedToCal(){
    const sel=this.state.calSelected||{};
    const isos=this._windowIsos().filter(iso=>sel[iso]); // keep window order
    if(!isos.length) return;
    const labelFor=(iso)=>{ const c=this.dayCards().find(x=>x.iso===iso); return c?c.dayFull:iso; };
    let lines=[];
    isos.forEach(iso=>{ lines=lines.concat(this._dayVevent(iso, labelFor(iso))); });
    const msg = isos.length===1 ? 'Added 1 day to calendar' : ('Added '+isos.length+' days to calendar');
    this._downloadICS(lines, 'familyhub_schedule.ics', msg);
    this.setState({ calSelected:{} });
  }
  addToCal(it){
    // Build an ICS file and trigger download (opens in Apple Calendar on iOS)
    try{
      const pad2=(n)=>String(n).padStart(2,'0');
      const fmtICS=(D)=>D.getFullYear()+pad2(D.getMonth()+1)+pad2(D.getDate())+'T'+pad2(D.getHours())+pad2(D.getMinutes())+'00';
      const startD=new Date((it.iso||this.isoForOffset(0))+'T'+(it.time24||'09:00')+':00');
      const endD=new Date(startD.getTime()+3600000); // +1h, safely rolls past midnight
      const esc=(t)=>String(t||'').replace(/[\\;,]/g,' ');
      const stamp=new Date().toISOString().replace(/[-:]/g,'').slice(0,15)+'Z';
      const ics=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//FamilyHub//EN','BEGIN:VEVENT',
        'UID:'+it.id+'@familyhub','DTSTAMP:'+stamp,'DTSTART:'+fmtICS(startD),'DTEND:'+fmtICS(endD),'SUMMARY:'+esc(it.title||'Event'),'END:VEVENT','END:VCALENDAR'].join('\r\n');
      const blob=new Blob([ics],{type:'text/calendar'});
      const url=URL.createObjectURL(blob);
      const a=document.createElement('a'); a.href=url; a.download=(it.title||'event').replace(/[^a-z0-9]/gi,'_')+'.ics'; document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(()=>URL.revokeObjectURL(url), 1000);
    }catch(e){}
    this.setState(s=>({ addedCal:[...new Set([...(s.addedCal||[]), it.id])], toast:'Added to calendar' }));
    setTimeout(()=>{ try{ this.setState({toast:''}); }catch(e){} }, 2400);
  }

  renderVals(){
    const tab=this.state.tab, p=(this.state.form.people&&this.state.form.people[0])||'family';
    if(!this.state.sched){ this.state.sched = this.schedInit(); }
    const sk=this.state.schedKid, tdy=this.todayKey();
    const _isoToday=this.isoForOffset(0);
    const aT=this.resolveDay('arianna',_isoToday,this.state.sched.arianna.days[tdy]), lT=this.resolveDay('lilah',_isoToday,this.state.sched.lilah.days[tdy]);
    const aLabel=this.state.sched.arianna.label;
    return { ...this.schedVals(), ...this.calVals(), ...this.gmToday(), ...this.gmCardVals(), homeCards:this.homeKidCards(),
      homeNext:(()=>{ const u=this.upNext&&this.upNext(); return (u&&u.text)?{ has:true, text:u.text, time:u.time }:{ has:false }; })(),
      flowOpen:this.state.flowOpen, flowCaret:this.state.flowOpen?'ph-caret-up':'ph-caret-down', toggleFlow:()=>this.setState(s=>({flowOpen:!s.flowOpen})),
      expandedA:this.state.expandedA, caretA:this.state.expandedA?'ph-caret-up':'ph-caret-right', toggleA:()=>this.setState(s=>({expandedA:!s.expandedA})),
      expandedL:this.state.expandedL, caretL:this.state.expandedL?'ph-caret-up':'ph-caret-right', toggleL:()=>this.setState(s=>({expandedL:!s.expandedL})),
      isHome:tab==='home', isKids:tab==='kids', isCalendar:tab==='calendar', myWeekData:this.myWeek(),
            todayPlan:this.myWeek()[0],
            goMyWeek:()=>this.go('calendar'),
            gmOn:this.state.gmOn, gmOff:!this.state.gmOn, toggleGm:()=>this.toggleGm(),
            gmIsToday:this.state.gmTab==='today', gmIsWeek:this.state.gmTab==='week', gmIsMonth:this.state.gmTab==='month', gmIsNotes:this.state.gmTab==='notes',
            gmGoToday:()=>this.setGmTab('today'), gmGoWeek:()=>this.setGmTab('week'), gmGoMonth:()=>this.setGmTab('month'), gmGoNotes:()=>this.setGmTab('notes'),
            gmTodayBgT:this.state.gmTab==='today'?'#9b80c9':'transparent', gmTodayCol:this.state.gmTab==='today'?'#fff':'#a89b89',
            gmWeekBgT:this.state.gmTab==='week'?'#9b80c9':'transparent', gmWeekCol:this.state.gmTab==='week'?'#fff':'#a89b89',
            gmMonthBgT:this.state.gmTab==='month'?'#9b80c9':'transparent', gmMonthCol:this.state.gmTab==='month'?'#fff':'#a89b89',
            gmNotesBgT:this.state.gmTab==='notes'?'#9b80c9':'transparent', gmNotesCol:this.state.gmTab==='notes'?'#fff':'#a89b89',
            gmPrevMonth:()=>this.gmPrevMonth(), gmNextMonth:()=>this.gmNextMonth(),
            gmMonth:this.gmMonthGrid(), gmCal:this.gmCalGrid(),
            gmWeekData:this.myWeek(),
            gmNotes:this.allNotes(), gmHasNotes:this.allNotes().length>0,
            gmUnread:this.gmNotesUnread(), gmHasUnread:this.gmNotesUnread()>0,
            gmGreetName:this.personName(this.state.currentUser),
            gmInitial:this.personName(this.state.currentUser)[0],
            gmRightNow:(()=>{ const a=this.kidNow('arianna'), l=this.kidNow('lilah'); if(a.place===l.place&&a.place!=='Home') return 'Both kids are at '+a.place; if(a.place==='Home'&&l.place==='Home') return 'Both kids are home'; return 'Arianna: '+a.place+' · Lilah: '+l.place; })(),
            gmPickupLabel:'Next pickup at',
            gmPickupTime:(()=>{ const a=this.kidNext('arianna'); if(a.has) return a.time; const l=this.kidNext('lilah'); if(l.has) return l.time; return '\u2014'; })(),
            openNoteBoth:()=>this.openNote('both'),
            schedKidLBg:this.state.schedPickKid==='lilah'?'#e0a93a':'#f4efe6', schedKidLCol:this.state.schedPickKid==='lilah'?'#fff':'#8a7f70',
            schedKidABg:this.state.schedPickKid==='arianna'?'#9b80c9':'#f4efe6', schedKidACol:this.state.schedPickKid==='arianna'?'#fff':'#8a7f70',
            schedPickLilah:()=>this.setSchedPickKid('lilah'), schedPickArianna:()=>this.setSchedPickKid('arianna'),
            schedPickKidName:this.state.schedPickKid==='lilah'?'Lilah':'Arianna',
            schedMonthDays:this.schedMonthDays(),
            gmDateLong:(()=>{ const d=new Date(); const days=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday']; const mon=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']; return days[d.getDay()]+', '+mon[d.getMonth()]+' '+d.getDate(); })(), isPayments:tab==='payments'&&this.isAdmin(), isSupplies:false, isSettings:tab==='settings',
      atHome:tab==='home', notHome:tab!=='home', goHome:()=>this.go('home'),
      atKids:tab==='kids', notKids:tab!=='kids', goKids:()=>this.go('kids'),
      atCal:tab==='calendar', notCal:tab!=='calendar', goCal:()=>this.go('calendar'),
      atPay:tab==='payments', notPay:tab!=='payments', goPay:()=>{ if(this.isAdmin()) this.go('payments'); },
      atSup:tab==='supplies', atSet:tab==='settings', notSet:tab!=='settings', notSup:true, goSettings:()=>this.go('settings'),
      isArianna:this.state.kid==='arianna', isLilah:this.state.kid==='lilah',
      selArianna:()=>this.setState({kid:'arianna'}), selLilah:()=>this.setState({kid:'lilah'}),
      ariannaItems:this.logItems('arianna'), lilahItems:this.logItems('lilah'),
      notesArianna:this.state.notes.arianna, notesLilah:this.state.notes.lilah,
      onNoteA:(e)=>this.setNote('arianna', e.target.value), onNoteL:(e)=>this.setNote('lilah', e.target.value),
      doneCountA:Object.values(this.state.log.arianna).filter(Boolean).length,
      doneCountL:Object.values(this.state.log.lilah).filter(Boolean).length,
      outstandingStr:this.payUnpaidTotal(),
      isWeek:this.state.period==='week', isMonth:this.state.period==='month',
      payRows:this.payRows(), payEmpty:this.payEmpty(), payUnpaidTotal:this.payUnpaidTotal(), payEarnedTotal:this.payEarnedTotal(), payPaidTotal:this.payPaidTotal(), periodLabel:this.periodLabel(),
      setWeek:()=>this._setPeriod('week'), setMonth:()=>this._setPeriod('month'),
      periodPrev:()=>this.periodPrev(), periodNext:()=>this.periodNext(),
      periodCanNext:this.periodCanNext(), periodIsCurrentB:this.periodIsCurrent(), periodNotCurrent:!this.periodIsCurrent(),
      hasInvites:this.pendingInvites().length>0, inviteCards:this.inviteCards(),
      resetDemo:()=>this.resetDemoData(),
      dnPending:this.state.dateNight==='pending', dnConfirmed:this.state.dateNight==='confirmed', dnDeclined:this.state.dateNight==='declined',
      confirmDN:()=>this.confirmDateNight(), declineDN:()=>this.declineDateNight(), dnDate:this.dnDateLabel(),
      diapersAlert:!this.state.diapersResolved, diapersDone:this.state.diapersResolved,
      resolveDiapers:()=>this.setState({diapersResolved:true}),
      stockItems:this.supplyStock(),
      modalOpen:this.state.modalOpen, modalTitle:this.state.modalMode==='edit'?'Edit event':'New event',
      addMenuOpen:this.state.addMenuOpen, closeAddMenu:()=>this.closeAddMenu(),
      noteOpen:this.state.noteOpen, closeNote:()=>this.closeNote(),
      noteEditing:!!this.state.noteEditId, notNoteEditing:!this.state.noteEditId,
      gearChips:this.gearChips(), gearPickOpen:!!this.state.gearPick,
      gearPickLabel:(this.state.gearPick?this.state.gearPick.label:''), gearPickPeople:this.gearPickPeople(),
      confirmGear:()=>this.confirmGear(), cancelGear:()=>this.cancelGear(),
      noteKidA:this.state.noteForm.kid==='arianna', noteKidNotA:this.state.noteForm.kid!=='arianna', noteKidL:this.state.noteForm.kid==='lilah', noteKidNotL:this.state.noteForm.kid!=='lilah', noteKidB:this.state.noteForm.kid==='both', noteKidNotB:this.state.noteForm.kid!=='both',
      setNoteKidA:()=>this.setNoteKid('arianna'), setNoteKidL:()=>this.setNoteKid('lilah'), setNoteKidB:()=>this.setNoteKid('both'),
      noteText:this.state.noteForm.text, onNoteText:(e)=>this.setNoteText(e.target.value), saveNote:()=>this.saveNote(),
      openNoteA:()=>this.openNote('arianna'), openNoteL:()=>this.openNote('lilah'), openNote:()=>this.openNote('arianna'),
      notesA:this.notesFor('arianna'), notesL:this.notesFor('lilah'),
      hasNotesA:this.notesFor('arianna').length>0, hasNotesL:this.notesFor('lilah').length>0,
      noNotesA:this.notesFor('arianna').length===0, noNotesL:this.notesFor('lilah').length===0,
            sum_date:this.kidsSummary().dateLong, sum_lines:this.kidsSummary().lines, sum_isMock:this.kidsSummary().isMock,
            meAvatar:this.avatarUri(this.state.currentUser), meName:this.personName(this.state.currentUser), meColor:this.pcolor(this.state.currentUser),
            meGreetLine:(()=>{ const d=new Date(); const days=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday']; const mon=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']; return this.personName(this.state.currentUser)+' \u00b7 '+days[d.getDay()]+', '+mon[d.getMonth()]+' '+d.getDate(); })(),
            inboxItems:this._inboxItems(), hasInbox:this._inboxItems().length>0, noInbox:this._inboxItems().length===0,
            openNotesLog:()=>this.openNotesLog(), notesLogOpen:this.state.notesLogOpen, closeNotesLog:()=>this.closeNotesLog(),
            allNotes:this.allNotes(), hasAllNotes:this.allNotes().length>0, noAllNotes:this.allNotes().length===0,
      isAdminUser:this.isAdmin(),
            notAdminUser:!this.isAdmin(),
            settingsMeName:this.personName(this.state.currentUser),
            settingsMeRole:this.isAdmin()?'Admin':'Sitter',
            settingsMeAvatar:this.avatarUri(this.state.currentUser),
            settingsMeColor:this.pcolor(this.state.currentUser),
            doLogout:()=>this.doLogout(),
            loggedOut:this.state.loggedOut,
            doLogin:()=>this.doLogin(),
            roster:['marc','yola','babcia','kayla','grammy'].map(p=>({
              key:p, name:this.personName(p), avatar:this.avatarUri(p), color:this.pcolor(p),
              role:this.isAdmin(p)?'Admin':'Sitter', isAdminRole:this.isAdmin(p), isSitterRole:!this.isAdmin(p),
              isMe:p===this.state.currentUser,
              adminBg:this.isAdmin(p)?'#2a2520':'transparent', adminColor:this.isAdmin(p)?'#fff':'#9a8e7e',
              sitterBg:!this.isAdmin(p)?'#2a2520':'transparent', sitterColor:!this.isAdmin(p)?'#fff':'#9a8e7e',
              makeAdmin:()=>this.setRole(p,'admin'), makeSitter:()=>this.setRole(p,'sitter'),
              viewAs:()=>this.viewAsUser(p)
            })), notAdminUser:!this.isAdmin(), kidsDateLong:(()=>{const d=new Date();const days=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];const mon=['January','February','March','April','May','June','July','August','September','October','November','December'];return days[d.getDay()]+', '+mon[d.getMonth()]+' '+d.getDate();})(),
      dayFlow:this.dayFlow(),
      menuLeadHours:this.isAdmin()&&(this.state.tab==='kids'||this.state.tab==='payments'),
      menuLeadEvent:!(this.state.tab==='kids'||this.state.tab==='payments'),
      menuNotLeadHours:this.isAdmin()&&!(this.state.tab==='kids'||this.state.tab==='payments'),
      menuNotLeadEvent:(this.state.tab==='kids'||this.state.tab==='payments'),
      pickEvent:()=>this.openAdd(), pickHours:()=>{ if(this.isAdmin()) this.openLogHours(); }, pickSched:()=>{ this.closeAddMenu(); this.go('kids'); }, pickAddNote:()=>{ this.closeAddMenu(); this.openNote('arianna'); }, pickSchedule:()=>{ this.closeAddMenu(); this.openSched('arianna'); },
      flagOpen:this.state.flagOpen, closeFlag:()=>this.closeFlag(),
      flagText:this.state.flagText, onFlagText:(e)=>this.setFlagText(e.target.value), saveFlag:()=>this.saveFlag(),
      flagIsReminder:this.state.flagType==='reminder', flagIsRequest:this.state.flagType==='request', flagIsNote:this.state.flagType==='note',
      flagNotReminder:this.state.flagType!=='reminder', flagNotRequest:this.state.flagType!=='request', flagNotNote:this.state.flagType!=='note',
      setFlagReminder:()=>this.setFlagType('reminder'), setFlagRequest:()=>this.setFlagType('request'), setFlagNote:()=>this.setFlagType('note'),
      flagKidA:this.state.flagKid==='arianna', flagKidL:this.state.flagKid==='lilah',
      setFlagKidA:()=>this.setFlagKid('arianna'), setFlagKidL:()=>this.setFlagKid('lilah'),
      flagAvA:this.avatarUri('arianna'), flagAvL:this.avatarUri('lilah'),
      schedPickOpen:this.state.schedPickOpen, closeSchedPick:()=>this.closeSchedPick(),
      pickKidA:this.state.schedPickKid==='arianna', pickKidL:this.state.schedPickKid==='lilah',
      setPickKidA:()=>this.setSchedPickKid('arianna'), setPickKidL:()=>this.setSchedPickKid('lilah'),
      pickToday:this.state.schedPickOffset===0, pickTomorrow:this.state.schedPickOffset===1,
      setPickToday:()=>this.setSchedPickOffset(0), setPickTomorrow:()=>this.setSchedPickOffset(1),
      confirmSchedPick:()=>this.confirmSchedPick(),
      pickAvA:this.avatarUri('arianna'), pickAvL:this.avatarUri('lilah'),
      isEdit:this.state.modalMode==='edit', saveLabel:this.state.modalMode==='edit'?'Save changes':'Add event',
      openAdd:()=>this.openAdd(), closeModal:()=>this.closeModal(), stop:(e)=>e.stopPropagation(),
      formTitle:this.state.form.title, onTitle:(e)=>this.setForm('title', e.target.value),
      formDate:this.state.form.date, onDate:(e)=>this.setForm('date', e.target.value),
      formTime:this.state.form.time, onTime:(e)=>this.setForm('time', e.target.value),
      formNotes:this.state.form.notes, onNotes:(e)=>this.setForm('notes', e.target.value),
      saveEvent:()=>this.saveEventMulti(), deleteEvent:()=>this.deleteEvent(),
      selPMarc:()=>this.setForm('person','marc'), selPYola:()=>this.setForm('person','yola'), selPBabcia:()=>this.setForm('person','babcia'),
      selPKayla:()=>this.setForm('person','kayla'), selPGrammy:()=>this.setForm('person','grammy'), selPFamily:()=>this.setForm('person','family'),
      peoplePills:this.peoplePills(),
      smartAdd:()=>this.openAddMenu(),

      openSchedA:()=>this.openSched('arianna'), openSchedL:()=>this.openSched('lilah'),
      schedOpen:this.state.schedOpen, closeSched:()=>this.closeSched(),
      schedIsA:sk==='arianna', schedIsL:sk==='lilah',
      schedTabABg: sk==='arianna' ? '#fff' : 'transparent', schedTabAColor: sk==='arianna' ? '#2a2520' : '#9a8e7e',
      schedTabLBg: sk==='lilah' ? '#fff' : 'transparent', schedTabLColor: sk==='lilah' ? '#2a2520' : '#9a8e7e',
      schedTitle: sk==='arianna' ? (aLabel+' schedule') : 'Lilah\u2019s week',
      aLabel:aLabel, onLabel:(e)=>this.setSchedLabel(e.target.value),
      schedRowsA:this.schedRowsA(), schedRowsL:this.schedRowsL(),
      copyWeekdaysA:()=>this.applyWhereToWeekdays('arianna'), copyWeekdaysL:()=>this.applyWhereToWeekdays('lilah'),

      helpers:this.helpersToday(),
      personOpen:this.state.personOpen, closePerson:()=>this.closePerson(), personWork:this.personWorkView(),
      personIsSelfAdmin:(this.state.personKey===this.state.currentUser && this.isAdmin()),
      workEditOpen:this.state.workEditOpen, closeWorkEdit:()=>this.closeWorkEdit(), openWorkEdit:()=>this.openWorkEdit(),
      workEditRows:this.workEditRows(), workEditName:this.personName(this.state.currentUser),
      
      excOpen:this.state.excOpen, closeExc:()=>this.closeExc(), exc:this.excView(),
      travelEditOpen:this.state.travelEditOpen, closeTravelEdit:()=>this.closeTravelEdit(),
      travelEditKidName:(this.state.travelEditKid==='arianna'?'Arianna':'Lilah'), travelEditList:this.travelList(this.state.travelEditKid),
      travelNewItem:this.state.travelNewItem, onTravelNewItem:(e)=>this.setTravelNewItem(e.target.value), addTravelItem:()=>this.addTravelItem(this.state.travelEditKid),
      supplyAddOpen:this.state.supplyAddOpen, openSupplyAdd:()=>this.openSupplyAdd(), closeSupplyAdd:()=>this.closeSupplyAdd(),
      supplyName:this.state.supplyForm.name, onSupplyName:(e)=>this.setSupplyName(e.target.value),
      supplyCat:this.state.supplyForm.cat, onSupplyCat:(e)=>this.setSupplyCat(e.target.value),
      saveSupply:()=>this.saveSupply(), customShopItems:this.customShopItems(),


      logOpen:this.state.logOpen, openLogHours:()=>this.openLogHours(), closeLogHours:()=>this.closeLogHours(),
      logWho:this.state.logForm.who, onLogWho:(e)=>this.setLog('who',e.target.value),
      logDate:this.state.logForm.date, onLogDate:(e)=>this.setLog('date',e.target.value),
      logStart:this.state.logForm.start, onLogStart:(e)=>this.setLog('start',e.target.value),
      logEnd:this.state.logForm.end, onLogEnd:(e)=>this.setLog('end',e.target.value),
      logHoursStr:this.logFormHours().toFixed(2), logPayStr:this.money(this.logFormHours()*25),
      saveLoggedHours:()=>this.saveLoggedHours(), loggedRows:this.loggedRows(), hasLogged:(this.state.logged||[]).length>0,

      notifOpen:this.state.notifOpen, openNotif:()=>this.openNotif(), closeNotif:()=>this.closeNotif(),
      notifList:this.notifList(), hasNotifs:this.notifList().length>0, noNotifs:this.notifList().length===0,
      hasUnread:this.hasUnread(), markAllRead:()=>this.markAllRead(),
      upNextTime:this.upNext().time, upNextText:this.upNext().text,
      personName:this.personName(this.state.personKey), personColor:this.pcolor(this.state.personKey),
      personAvatar:(typeof FH_AVATARS!=='undefined'?FH_AVATARS[this.state.personKey]:''),
      personStatus:(this.helpersToday().find(h=>h.key===this.state.personKey)||{}).status||'Family',
      personMsg:this.state.personMsg, onPersonMsg:(e)=>this.setPersonMsg(e.target.value),
      kindNote:this.state.personActionKind==='note', notKindNote:this.state.personActionKind!=='note',
      kindReminder:this.state.personActionKind==='reminder', notKindReminder:this.state.personActionKind!=='reminder',
      kindSupply:this.state.personActionKind==='supply', notKindSupply:this.state.personActionKind!=='supply',
      pickNote:()=>this.setState({personActionKind:'note'}), pickReminder:()=>this.setState({personActionKind:'reminder'}), pickSupply:()=>this.setState({personActionKind:'supply'}),
      pnKidA:(this.state.personNoteKid==='arianna'), pnKidNotA:(this.state.personNoteKid!=='arianna'),
      pnKidL:(this.state.personNoteKid==='lilah'), pnKidNotL:(this.state.personNoteKid!=='lilah'),
      pnKidB:((this.state.personNoteKid||'both')==='both'), pnKidNotB:((this.state.personNoteKid||'both')!=='both'),
      pnPickA:()=>this.setState({personNoteKid:'arianna'}), pnPickL:()=>this.setState({personNoteKid:'lilah'}), pnPickB:()=>this.setState({personNoteKid:'both'}),
      showBroadcast:this.state.personActionKind!=='note',
      composePlaceholder:this.composePlaceholder(), sendLabel:this.sendLabel(),
      sendMsg:()=>this.sendPersonAction(false), sendBroadcast:()=>this.sendPersonAction(true),
      personSupplyChips:this.personSupplyChips(),
      hasToast:!!this.state.toast, toastMsg:this.state.toast,

      avA:(typeof FH_AVATARS!=='undefined'?FH_AVATARS.arianna:''), avL:(typeof FH_AVATARS!=='undefined'?FH_AVATARS.lilah:''), avAPos:this.avatarPos('arianna'), avLPos:this.avatarPos('lilah'),
      draftA:this.state.draftA, onDraftA:(e)=>this.setDraftA(e.target.value),
      draftL:this.state.draftL, onDraftL:(e)=>this.setDraftL(e.target.value),
      addNoteA:()=>this.addKidItem('arianna','note'), addReminderA:()=>this.addKidItem('arianna','reminder'), addRequestA:()=>this.addKidItem('arianna','request'),
      addNoteL:()=>this.addKidItem('lilah','note'), addReminderL:()=>this.addKidItem('lilah','reminder'), addRequestL:()=>this.addKidItem('lilah','request'),
      itemsA:this.kidItemsFor('arianna'), itemsL:this.kidItemsFor('lilah'),
      cardItemsA:this.notesForCard('arianna'), cardItemsL:this.notesForCard('lilah'),
      hasCardA:this.hasCardItems('arianna'), hasCardL:this.hasCardItems('lilah'),
      noCardA:!this.hasCardItems('arianna'), noCardL:!this.hasCardItems('lilah'),
      alertDiapers:()=>this.alertLowDiapers(), alertWipes:()=>this.alertLowWipes(),
      pickupsOpen:this.state.pickupsOpen, openPickups:()=>this.openPickups(), closePickups:()=>this.closePickups(),
      pickupDays:this.pickupDaysData(),
      weekA:this.weekVisA(), weekL:this.weekVisL(),
      kidPills:this.kidPills(), adultPills:this.adultPills(),
      myEventsOpen:this.state.myEventsOpen, openMyEvents:()=>this.openMyEvents(), closeMyEvents:()=>this.closeMyEvents(),
      myEventsList:this.myEventsList(), hasMyEvents:this.myEventsList().length>0, noMyEvents:this.myEventsList().length===0,
      myEventsName:this.myEventsName(), myEventsPills:this.myEventsPills(), dayCards:this.dayCards(),

      aGoingToday:this._isOut(aT), aOffToday:!this._isOut(aT),
      kidStatuses:this.kidStatuses(), greetName:this.personName(this.state.currentUser), greetWord:this.greetWord(), openTodayPickups:()=>this.openPickups(),
      aDropStr:this.fmt(this._dDrop(aT)), aPickStr:this.fmt(this._dPick(aT)),
      aPickDone:this.handoffInfo('arianna','pick').done, aPickNotDone:!this.handoffInfo('arianna','pick').done, aPickDoneWho:this.handoffInfo('arianna','pick').who, aPickDoneTime:this.handoffInfo('arianna','pick').timeStr, confirmAPick:()=>this.confirmHandoff('arianna','pick'), undoAPick:()=>this.undoHandoff('arianna','pick'),
      aDropDone:this.handoffInfo('arianna','drop').done, aDropNotDone:!this.handoffInfo('arianna','drop').done, aDropDoneWho:this.handoffInfo('arianna','drop').who, aDropDoneTime:this.handoffInfo('arianna','drop').timeStr, confirmADrop:()=>this.confirmHandoff('arianna','drop'), undoADrop:()=>this.undoHandoff('arianna','drop'),
      lDropDone:this.handoffInfo('lilah','drop').done, lDropNotDone:!this.handoffInfo('lilah','drop').done, lDropDoneWho:this.handoffInfo('lilah','drop').who, lDropDoneTime:this.handoffInfo('lilah','drop').timeStr, confirmLDrop:()=>this.confirmHandoff('lilah','drop'), undoLDrop:()=>this.undoHandoff('lilah','drop'),
      lPickDone:this.handoffInfo('lilah','pick').done, lPickNotDone:!this.handoffInfo('lilah','pick').done, lPickDoneWho:this.handoffInfo('lilah','pick').who, lPickDoneTime:this.handoffInfo('lilah','pick').timeStr, confirmLPick:()=>this.confirmHandoff('lilah','pick'), undoLPick:()=>this.undoHandoff('lilah','pick'),
      aChain:this._chain(aT), lChain:this._chain(lT),
      aDropBy:this.personName(this._dDropBy(aT)), aDropByInit:this.personName(this._dDropBy(aT))[0], aDropByColor:this.pcolor(this._dDropBy(aT)), aDropByTint:this.ptint(this._dDropBy(aT)),
      aPickBy:this.personName(this._dPickBy(aT)), aPickByInit:this.personName(this._dPickBy(aT))[0], aPickByColor:this.pcolor(this._dPickBy(aT)), aPickByTint:this.ptint(this._dPickBy(aT)),
      aProgram:this.kidWhere('arianna'), aProgramHours:this.fmt(this._dDrop(aT))+' \u2013 '+this.fmt(this._dPick(aT)),
      aNextHas:this.kidNext('arianna').has, aNextHasNot:!this.kidNext('arianna').has, aNextVerb:this.kidNext('arianna').verb, aNextTime:this.kidNext('arianna').time, aNextWho:this.kidNext('arianna').who, aNextWhoInit:this.kidNext('arianna').whoInit, aNextWhoColor:this.kidNext('arianna').whoColor, aNextWhoTint:this.kidNext('arianna').whoTint, aNextLabel:this.kidNext('arianna').label,
      lNextHas:this.kidNext('lilah').has, lNextHasNot:!this.kidNext('lilah').has, lNextVerb:this.kidNext('lilah').verb, lNextTime:this.kidNext('lilah').time, lNextWho:this.kidNext('lilah').who, lNextWhoInit:this.kidNext('lilah').whoInit, lNextWhoColor:this.kidNext('lilah').whoColor, lNextWhoTint:this.kidNext('lilah').whoTint, lNextLabel:this.kidNext('lilah').label,
      aSleeps:this.houseName(aT.sleeps),
      lHouse:this.kidWhere('lilah'), lHouseInit:this.houseName(this._whereKey(lT))[0],
      lDropStr:this.fmt(this._dDrop(lT)), lPickStr:this.fmt(this._dPick(lT)),
      lPickBy:this.personName(this._dPickBy(lT)), lPickByInit:this.personName(this._dPickBy(lT))[0], lPickByColor:this.pcolor(this._dPickBy(lT)), lPickByTint:this.ptint(this._dPickBy(lT)),
      lHouseColor:'#c9971f', lHouseTint:'#faf1dd',
      lSleeps:this.houseName(lT.sleeps),
    };
  }
}


export const logic = new AppLogic();
export default logic;
