// Native SVG, no canvas, WebGL, external library, or network requests.
const NS='http://www.w3.org/2000/svg';
const orange='#e94e16', green='#258b77';
function node(tag,attrs={},text){const e=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);if(text!==undefined)e.textContent=text;return e;}
const fmt=s=>{s=Math.round(s);return `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;};
const extent=(values,pad=0)=>{let a=Math.min(...values),b=Math.max(...values);if(a===b){a-=pad||1;b+=pad||1;}return [a,b];};
const ticks=(a,b,n=4)=>Array.from({length:n+1},(_,i)=>a+(b-a)*i/n);
const decode=s=>s.replace(/<br>/g,'\n').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');
export function drawChart(el,s,target){
  el.replaceChildren();delete el.dataset.empty;
  const host=document.createElement('div');host.className='hyrox-svg-host';host.style.cssText='position:relative;width:100%;height:100%;display:flex;flex-direction:column;min-height:0';
  const svg=node('svg',{width:'100%',role:'group','aria-label':el.getAttribute('aria-label')||'Performance chart'});svg.style.cssText='display:block;flex:1;min-height:0;width:100%;overflow:visible;touch-action:pan-y';
  const tip=document.createElement('div');tip.hidden=true;tip.setAttribute('role','status');tip.style.cssText='position:absolute;z-index:4;pointer-events:none;max-width:95%;background:#20252c;color:#fff;padding:9px 12px;border-radius:7px;font-size:12px;line-height:1.5;white-space:pre-line;box-shadow:0 3px 12px #0004';
  const controls=document.createElement('div');controls.style.cssText='display:flex;justify-content:center;gap:7px;align-items:center;flex-wrap:wrap;font-size:12px';
  host.append(svg,controls,tip);el.append(host);
  let yaw=-.55,pitch=.38,zoom=1,drag=null,locked=false,frame=0;
  function hide(){tip.hidden=true;locked=false;}
  function show(e,text){tip.textContent=decode(text);tip.hidden=false;const r=host.getBoundingClientRect(),p=e.getBoundingClientRect();tip.style.left=`${Math.max(0,Math.min(r.width-tip.offsetWidth,p.left-r.left+12))}px`;tip.style.top=`${Math.max(0,Math.min(r.height-tip.offsetHeight,p.top-r.top-tip.offsetHeight-6))}px`;}
  function button(label,action){const b=document.createElement('button');b.type='button';b.textContent=label;b.style.cssText='border:1px solid var(--line);border-radius:6px;padding:3px 9px;background:var(--bg);color:var(--ink);font:inherit;min-height:30px';b.onclick=()=>{action();hide();draw();};controls.append(b);}
  if(!s.projection){button('↶',()=>yaw-=.25);button('↷',()=>yaw+=.25);button('−',()=>zoom=Math.max(.6,zoom-.15));button('+',()=>zoom=Math.min(1.5,zoom+.15));button('Reset view',()=>{yaw=-.55;pitch=.38;zoom=1;});svg.style.touchAction='none';svg.style.cursor='grab';}
  const label=(x,y,t,anchor='middle',size=12)=>svg.append(node('text',{x,y,fill:'currentColor','text-anchor':anchor,'font-size':size,'font-family':'system-ui,sans-serif'},t));
  function multi(x,y,t){const a=t.split('<br>');const e=node('text',{x,y,fill:'currentColor','text-anchor':'middle','font-size':12,'font-family':'system-ui,sans-serif'});a.forEach((v,i)=>e.append(node('tspan',{x,dy:i?14:0},v)));svg.append(e);}
  function line(a,b,stroke='currentColor',opacity=.16,dash='',width=1){svg.append(node('line',{x1:a[0],y1:a[1],x2:b[0],y2:b[1],stroke,'stroke-opacity':opacity,'stroke-width':width,...(dash?{'stroke-dasharray':dash}:{})}));}
  function point(p,r,color,text,record=false){const e=node('circle',{cx:p[0],cy:p[1],r,fill:color,'fill-opacity':.85,stroke:record?'currentColor':color,'stroke-width':record?2:1,tabindex:0,role:'button','aria-label':decode(text)});e.style.cursor='pointer';e.addEventListener('pointerenter',()=>{if(!locked&&!drag)show(e,text);});e.addEventListener('pointerleave',()=>{if(!locked)tip.hidden=true;});e.addEventListener('focus',()=>show(e,text));e.addEventListener('blur',()=>{if(!locked)tip.hidden=true;});e.addEventListener('click',event=>{event.stopPropagation();locked=true;show(e,text);});e.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();locked=true;show(e,text);}if(event.key==='Escape')hide();});svg.append(e);}
  function draw(){
    if(!host.isConnected)return;svg.replaceChildren();const W=Math.max(240,svg.clientWidth),H=Math.max(220,svg.clientHeight);svg.setAttribute('viewBox',`0 0 ${W} ${H}`);
    if(s.projection){
      const rows=s.rows;const [xmin,xmax]=extent(rows.map(r=>r.week));const values=[target,...rows.flatMap(r=>[r.potential/60,...(r.expected==null?[]:[r.expected/60])])];const [lo,hi]=extent(values);const ymin=Math.floor((lo-2)/5)*5,ymax=Math.ceil((hi+2)/5)*5;
      const X=x=>58+(W-80)*(x-xmin)/(xmax-xmin),Y=y=>H-60-(H-90)*(y-ymin)/(ymax-ymin);
      for(const y of ticks(ymin,ymax)){line([58,Y(y)],[W-22,Y(y)]);label(49,Y(y)+4,String(Math.round(y)),'end',11);}
      const weeks=[...new Set(rows.map(r=>r.week))];weeks.filter((_,i)=>i%Math.max(1,Math.ceil(weeks.length/8))===0||i===weeks.length-1).forEach(w=>label(X(w),H-39,`W${w}`,'middle',11));
      line([58,Y(target)],[W-22,Y(target)],green,.9,'6 4',1.5);label(W-24,Y(target)-7,`Sub-${target} target`,'end',11);multi(22,H/2,'Finish Time<br>(min)');label(W/2,H-11,'Training week');
      for(const [key,c] of [['potential',orange],['expected',green]]){let prev=null;for(const r of rows){if(r[key]==null){prev=null;continue;}const p=[X(r.week),Y(r[key]/60)];if(prev)line(prev,p,c,.9,key==='potential'?'4 3':'',2);prev=p;}for(const r of rows){if(r[key]==null)continue;const detail=`Week ${r.week}<br>${key==='potential'?'PR-based potential':'Adjusted scenario'}: ${fmt(r[key])}<br>Base running: ${fmt(r.runSeconds)}<br>Station PR sum: ${fmt(r.stationSeconds)}<br>Roxzone: ${fmt(r.roxzoneSeconds)}<br>Weighted jogging pace: ${fmt(r.pace)} /km<br>Longest jog: ${r.longest.toFixed(3)} km<br>Calibration simulations: ${r.calibrationCount}${r.calibrationCount?`<br>Calibration factor: ${r.calibration.toFixed(3)}×<br>Coverage: ${r.calibrationCoverages.map(c=>Math.round(c*100)+'%').join(', ')}`:''}`;point([X(r.week),Y(r[key]/60)],5,c,detail);}}
      return;
    }
    const rows=s.rows.filter(r=>r.z!==null);if(!rows.length)return;
    const [xmin,xmax]=extent(rows.map(r=>r.x));const [ymin,ymax]=extent(rows.map(r=>r.y),s.volume?.1:15);const [zmin,zmax]=extent(rows.map(r=>r.z),s.volume?15:5);
    const norm=(v,a,b,rev)=>rev?1-(v-a)/(b-a):(v-a)/(b-a);
    const scale=Math.min(W*.48,H*.52)*zoom;const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
    function p(x,y,z){x-=.5;y-=.5;z-=.5;const a=x*cy-z*sy,b=x*sy+z*cy;return [W/2+a*scale,H/2+(-y*cp+b*sp)*scale,b*cp+y*sp];}
    for(const t of ticks(0,1)){line(p(t,0,0),p(t,0,1));line(p(0,0,t),p(1,0,t));line(p(0,t,0),p(1,t,0));line(p(0,t,0),p(0,t,1));}
    const origin=p(0,0,0);for(const end of [p(1,0,0),p(0,1,0),p(0,0,1)])line(origin,end,'currentColor',.7,'',1.3);
    const weeks=[...new Set(rows.map(r=>r.x))];for(const w of weeks.filter((_,i)=>i%Math.max(1,Math.ceil(weeks.length/6))===0||i===weeks.length-1)){const q=p(norm(w,xmin,xmax,false),0,0);label(q[0],q[1]+16,`W${w}`,'middle',10);}
    for(const t of ticks(0,1,3)){let q=p(0,t,0),v=ymin+(s.reverseY?1-t:t)*(ymax-ymin);label(q[0]-7,q[1]+3,s.volume?v.toFixed(2):fmt(v),'end',10);q=p(0,0,t);v=zmin+(s.reverseZ?1-t:t)*(zmax-zmin);label(q[0]-5,q[1]+15,s.volume?fmt(v):String(Math.round(v)),'end',10);}
    let q=p(.5,0,0);multi(q[0]+15,q[1]+35,'Training<br>Week');q=p(0,1,0);multi(q[0],q[1]-24,s.y);q=p(0,0,1);multi(q[0]-12,q[1]+33,s.z);
    const points=rows.map(r=>({r,p:p(norm(r.x,xmin,xmax,false),norm(r.y,ymin,ymax,s.reverseY),norm(r.z,zmin,zmax,s.reverseZ))}));for(let i=1;i<points.length;i++)line(points[i-1].p,points[i].p,orange,.65,'',2);
    const max=Math.max(...rows.map(r=>r.size||1));for(const o of points.sort((a,b)=>a.p[2]-b.p[2]))point(o.p,s.volume?Math.max(3,13*Math.sqrt(o.r.size/max)):6,o.r.record?green:orange,o.r.tip,o.r.record);
  }
  if(s.projection){for(const [name,c] of [['PR-based potential',orange],['Adjusted scenario',green]]){const item=document.createElement('span');item.style.color=c;item.textContent='● '+name;controls.append(item);}}
  svg.addEventListener('click',hide);if(!s.projection){svg.addEventListener('pointerdown',e=>{if(e.target.tagName==='circle')return;drag={x:e.clientX,y:e.clientY};svg.setPointerCapture(e.pointerId);hide();});svg.addEventListener('pointermove',e=>{if(!drag)return;yaw+=(e.clientX-drag.x)*.009;pitch=Math.max(-1.1,Math.min(1.1,pitch+(e.clientY-drag.y)*.009));drag={x:e.clientX,y:e.clientY};if(!frame)frame=requestAnimationFrame(()=>{frame=0;draw();});});for(const ev of ['pointerup','pointercancel','lostpointercapture'])svg.addEventListener(ev,()=>drag=null);}
  const observer=new ResizeObserver(()=>{hide();draw();});observer.observe(svg);draw();return ()=>{observer.disconnect();if(frame)cancelAnimationFrame(frame);host.remove();};
}
