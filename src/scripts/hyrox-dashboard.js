import { projectRace } from './hyrox-projection.js';
import { drawChart } from './hyrox-svg.js';
let cleanup, mounted;
const valid = n => typeof n === 'number' && Number.isFinite(n) && n > 0;
const time = n => { const s = Math.round(n); return `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`; };
const dateOK = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d));
const safe = s => String(s).replace(/[&<>]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
export function mountHyrox() {
  const source = document.getElementById('hyrox-chart-data');
  if (!source || mounted === source) return;
  cleanup?.(); mounted = source;
  const root = source.parentElement, data = JSON.parse(source.dataset.config);
  const plots = [...root.querySelectorAll('[data-plot]')];
  let active = true, timer;
  const disposers = new Map();
  const week = date => 1 + Math.floor((Date.parse(date)-Date.parse(data.training.startDate))/604800000);
  const color = '#FC4C02', recordColor = '#2e9f8b';
  function countdown() {
    const el = root.querySelector('#race-countdown'); if (!el) return;
    const now = new Date(), today = Date.UTC(now.getFullYear(),now.getMonth(),now.getDate());
    const days = Math.round((Date.parse(el.dataset.date)-today)/86400000);
    el.textContent = String(Math.max(0,days));
    root.querySelector('#race-countdown-label').textContent = days > 0 ? 'DAYS TO RACE DAY' : days === 0 ? 'RACE DAY' : 'RACE DATE PASSED';
  }
  countdown(); timer = setInterval(countdown,60000);
  function spec(kind) {
    if(kind==='projection') return {mode:'2d', rows:projectRace(data), projection:true};
    const mode = '3d';
    if (kind === 'aerobic') {
      const rows = data.training.weekly.filter(r=>Number.isInteger(r.week)&&r.week>0&&valid(r.joggingKm)&&valid(r.longestJogKm)&&valid(r.longestJogSeconds)&&r.longestJogKm<=r.joggingKm).sort((a,b)=>a.week-b.week);
      return {mode, rows:rows.map(r=>({x:r.week,y:r.longestJogKm,z:r.longestJogSeconds/r.longestJogKm,size:r.joggingKm,tip:`Week ${r.week}<br>Longest jog: ${r.longestJogKm.toFixed(3)} km<br>Duration: ${time(r.longestJogSeconds)}<br>Pace: ${time(r.longestJogSeconds/r.longestJogKm)} /km<br>Weekly jogging: ${r.joggingKm.toFixed(2)} km`+(valid(r.joggingSeconds)?`<br>Weekly pace: ${time(r.joggingSeconds/r.joggingKm)} /km`:'')})), y:'Continuous Jog<br>(km)',z:'Pace<br>(min/km)',reverseY:false,reverseZ:true,volume:true};
    }
    const station = data.stations[Number(root.querySelector('[data-selector="station"]').value)];
    const protocol = null;
    root.querySelector('[data-workload="station"]').textContent=station?.workload||'';
    const efforts = (kind==='station' ? station?.efforts||[] : data.simulations.filter(r=>r.protocolId===protocol?.id)).filter(r=>dateOK(r.date)&&valid(r.seconds)&&week(r.date)>0).sort((a,b)=>a.date.localeCompare(b.date));
    const best = Math.min(...efforts.map(r=>r.seconds));
    return {mode,rows:efforts.map(r=>({x:week(r.date),y:r.seconds,z:valid(r.avgBpm)?r.avgBpm:null,record:kind==='station'&&r.seconds===best,tip:`${safe(r.date)} · Week ${week(r.date)}<br>Elapsed: ${time(r.seconds)}<br>Average HR: ${valid(r.avgBpm)?Math.round(r.avgBpm)+' BPM':'Not recorded'}`})),y:'Completion Time<br>(min:sec)',z:'Average HR<br>(BPM)',reverseY:true,reverseZ:false,target:kind==='simulation'&&protocol?.fullRace?data.race.targetMinutes*60:null};
  }
  function render(el) {
    disposers.get(el)?.(); disposers.delete(el);
    const s=spec(el.dataset.plot);
    if(!s.rows.length || (!s.projection && !s.rows.some(r=>r.z!==null))) {
      el.dataset.empty=''; el.textContent=s.projection?'Awaiting jogging pace and all eight station records.':'Awaiting recorded performance data with required measurements.'; return;
    }
    try { disposers.set(el,drawChart(el,s,data.race.targetMinutes)); }
    catch(error){console.error('[HYROX] Chart rendering failed',error);el.dataset.empty='';el.textContent='Unable to render this chart.';}
  }
  const onChange=event=>{if(event.target.matches('[data-selector="station"]'))render(root.querySelector('[data-plot="station"]'));};
  root.addEventListener('change',onChange);
  plots.forEach(render);
  function dispose(){if(!active)return;active=false;clearInterval(timer);disposers.forEach(fn=>fn());root.removeEventListener('change',onChange);document.removeEventListener('astro:before-swap',dispose);window.removeEventListener('pagehide',onPageHide);if(mounted===source)mounted=undefined;if(cleanup===dispose)cleanup=undefined;}
  function onPageHide(e){if(!e.persisted)dispose();}
  cleanup=dispose;document.addEventListener('astro:before-swap',dispose,{once:true});window.addEventListener('pagehide',onPageHide);
}
if(import.meta.hot)import.meta.hot.dispose(()=>cleanup?.());
