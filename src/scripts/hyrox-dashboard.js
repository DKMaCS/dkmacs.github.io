import { projectRace } from './hyrox-projection.js';
// Public, aggregate-only performance charts. No raw health records.
let plotlyPromise;
let cleanup;
let mounted;
function loadPlotly() {
  if (window.Plotly) return Promise.resolve(window.Plotly);
  if (!plotlyPromise) plotlyPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://cdn.plot.ly/plotly-2.35.2.min.js';
    script.onload = () => window.Plotly ? resolve(window.Plotly) : reject(new Error('Plotly unavailable'));
    script.onerror = () => { script.remove(); reject(new Error('Plotly unavailable')); };
    document.head.append(script);
  }).catch(error => { plotlyPromise = undefined; throw error; });
  return plotlyPromise;
}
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
  let active = true, timer, generation = 0;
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
  function empty(el,message) { window.Plotly?.purge(el); el.dataset.empty=''; el.textContent=message; }
  function attachTap(el) {
        el.removeAllListeners?.('plotly_click');
        el.on?.('plotly_click', event=>{
          const detail=event.points?.[0]?.text; if(typeof detail!=='string') return;
          const card=el.parentElement; card.querySelector('.plot-tap-detail')?.remove();
          const popup=document.createElement('div'); popup.className='plot-tap-detail';
          Object.assign(popup.style,{position:'absolute',right:'12px',top:'58px',zIndex:'5',background:'#20252c',color:'#fff',padding:'12px',borderRadius:'8px',fontSize:'.8rem',whiteSpace:'pre-line',maxWidth:'85%'});
          const close=document.createElement('button'); close.type='button'; close.textContent='Close'; close.style.cssText='display:block;color:white;margin-bottom:6px;font-size:.75rem'; close.onclick=()=>popup.remove();
          const content=document.createElement('div'); content.textContent=detail.replace(/<br>/g,'\n'); popup.append(close,content); card.append(popup);
        });
  }
  async function render() {
    const token=++generation; root.querySelectorAll('.plot-tap-detail').forEach(el=>el.remove());
    const specs=plots.map(el=>[el,spec(el.dataset.plot)]);
    for(const [el,s] of specs) if(!s.rows.length) empty(el,s.projection?'Awaiting jogging pace and all eight station records.':'Awaiting recorded performance data.');
    if(!specs.some(([,s])=>s.rows.length)) return;
    let P; try { P=await loadPlotly(); } catch { if(active&&token===generation) for(const [el,s] of specs) if(s.rows.length) empty(el,'Chart library unavailable. Please reload.'); return; }
    if(!active||token!==generation) return;
    for(const [el,s] of specs) {
      if(!s.rows.length) continue;
      if(s.projection){
        if(el.hasAttribute('data-empty')){delete el.dataset.empty;el.textContent='';}
        const ink=getComputedStyle(el).color;
        const tip=(r,key)=>`Week ${r.week}<br>${key==='potential'?'PR-based potential':'Adjusted scenario'}: ${time(r[key])}<br>Base running: ${time(r.runSeconds)}<br>Station PR sum: ${time(r.stationSeconds)}<br>Assumed Roxzone: ${time(r.roxzoneSeconds)}<br>Weighted jogging pace: ${time(r.pace)} /km<br>Longest jog: ${r.longest.toFixed(3)} km<br>${r.ready?'1 km milestone recorded (not proof of race readiness)':'Short intervals: optimistic scenario only'}<br>Calibration simulations: ${r.calibrationCount}${r.calibrationCount?`<br>Calibration coverage: ${r.calibrationCoverages.map(c=>Math.round(c*100)+'%').join(', ')}`:''}`;
        const traces=['potential','expected'].map((key,i)=>({type:'scatter',mode:'lines+markers',name:i?'Adjusted scenario':'PR-based potential',x:s.rows.map(r=>r.week),y:s.rows.map(r=>r[key]===null?null:r[key]/60),text:s.rows.map(r=>r[key]===null?'':tip(r,key)),hovertemplate:'%{text}<extra></extra>',connectgaps:false,line:{color:i?recordColor:color,dash:i?'solid':'dot'},marker:{size:8}}));
        const target=data.race.targetMinutes;
        try{await P.react(el,traces,{autosize:true,paper_bgcolor:'transparent',plot_bgcolor:'transparent',font:{color:ink,size:12},margin:{l:65,r:20,t:20,b:80},xaxis:{title:{text:'Training<br>Week'},dtick:1},yaxis:{title:{text:'Finish Time<br>(minutes)'},autorange:true},legend:{orientation:'h',y:-.25},shapes:[{type:'line',xref:'paper',x0:0,x1:1,y0:target,y1:target,line:{color:recordColor,dash:'dash'}}],annotations:[{xref:'paper',x:1,y:target,text:`Sub-${target} target`,showarrow:false,yshift:12,xanchor:'right'}],hoverlabel:{bgcolor:'#20252c',font:{color:'#fff'}}},{responsive:true,displaylogo:false,scrollZoom:true});attachTap(el);}catch{empty(el,'Unable to render projected finish times.');}
        continue;
      }
      const rows=s.rows.filter(r=>r.z!==null);
      if(!rows.length) { empty(el,'Awaiting performance records with heart rate data.'); continue; }
      if(el.hasAttribute('data-empty')) {delete el.dataset.empty;el.textContent='';}
      const ink=getComputedStyle(el).color, grid=document.documentElement.dataset.theme==='dark'?'#ffffff25':'#00000025';
      const axis=(title,reverse=false)=>({title:{text:title,font:{size:12}},autorange:reverse?'reversed':true,gridcolor:grid,zeroline:false,color:ink});
      const ticks=values=>{let min=Math.min(...values),max=Math.max(...values);if(min===max){min=Math.max(0,min-15);max+=15;} const step=Math.max(1,Math.ceil((max-min)/4));const vals=Array.from({length:5},(_,i)=>Math.floor(min)+i*step);return {tickvals:vals,ticktext:vals.map(time)};};
      const xa={...axis('Training<br>Week'),dtick:1,tickformat:'d'}, ya={...axis(s.y,s.reverseY),...(!s.volume?ticks([...rows.map(r=>r.y),...(s.target?[s.target]:[])]):{})}, za={...axis(s.z,s.reverseZ),...(s.volume?ticks(rows.map(r=>r.z)):{})};
      const marker={color:rows.map(r=>r.record?recordColor:color),size:s.volume?rows.map(r=>r.size):7,opacity:.85,...(s.volume?{sizemode:'area',sizeref:2*Math.max(...rows.map(r=>r.size))/(30**2),sizemin:4}:{})};
      const trace={type:'scatter3d',mode:'lines+markers',x:rows.map(r=>r.x),y:rows.map(r=>r.y),z:rows.map(r=>r.z),marker,line:{color,width:2},text:rows.map(r=>r.tip),hovertemplate:'%{text}<extra></extra>',showlegend:false};
      const traces=[trace];
      const layout={autosize:true,margin:{l:0,r:15,t:15,b:0},paper_bgcolor:'transparent',plot_bgcolor:'transparent',font:{color:ink,size:12},hoverlabel:{bgcolor:'#20252c',font:{color:'#fff'}},uirevision:`${el.dataset.plot}-${s.mode}-${root.querySelector(`[data-selector="${el.dataset.plot}"]`)?.value||''}`, scene:{xaxis:xa,yaxis:ya,zaxis:za,aspectmode:'cube'}};
      try {await P.react(el,traces,layout,{responsive:true,displaylogo:false,scrollZoom:true});
        attachTap(el);
      } catch {empty(el,'Unable to render this 3D chart. Please check WebGL support.');}
      if(!active||token!==generation) return;
    }
  }
  const onChange=()=>void render();root.addEventListener('change',onChange);
  const observer=new MutationObserver(onChange);observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
  cleanup=()=>{active=false;clearInterval(timer);observer.disconnect();root.removeEventListener('change',onChange);plots.forEach(el=>window.Plotly?.purge(el));mounted=undefined;};
  document.addEventListener('astro:before-swap',()=>cleanup?.(),{once:true});
  void render();
}
