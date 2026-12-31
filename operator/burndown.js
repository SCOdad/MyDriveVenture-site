(()=>{'use strict';
const root=document.getElementById('operator-burndown');if(!root)return;
const $=id=>document.getElementById(id),cfg=window.DV_APP_CONFIG||{},env=window.DV_ENVIRONMENT_CONFIG;
let client,roster=[],states=new Set(),driverIds=new Set(),allDrivers=true,allStates=true,series=new Map(),generation=0,loading=false;
const classification=()=>$('operator-driver-classification')?.value||'REAL';
const status=t=>{$('bd-status').textContent=t};
const fmt=m=>Number.isFinite(m)?Math.floor(Math.round(m)/60)+'h '+String(Math.round(m)%60).padStart(2,'0')+'m':'—';
const signed=(v,unit)=>Number.isFinite(v)?(v>0?'+':v<0?'−':'')+(unit==='minutes'?fmt(Math.abs(v)):Math.round(Math.abs(v))+'d'):'—';
const months=(date,target)=>(Date.parse(target+'T12:00:00Z')-Date.parse(date+'T12:00:00Z'))/86400000/30.4375;
const selected=()=>roster.filter(d=>(allStates||states.has(d.state))&&(allDrivers||driverIds.has(d.id)));
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const color=id=>{let h=0;for(const c of id)h=(Math.imul(h,31)+c.charCodeAt(0))|0;return 'hsl('+((h>>>0)%360)+' 68% 43%)'};
function labelCheck(host,value,label,checked,change){const l=document.createElement('label'),i=document.createElement('input');i.type='checkbox';i.value=value;i.checked=checked;i.addEventListener('change',()=>change(i.checked));l.append(i,document.createTextNode(label));host.append(l)}
function redrawFilters(){const stateHost=$('bd-states'),driverHost=$('bd-drivers');stateHost.replaceChildren();driverHost.replaceChildren();const sQuery=$('bd-state-search').value.toLowerCase(),dQuery=$('bd-driver-search').value.toLowerCase(),all=[...new Set(roster.map(d=>d.state))].sort();const stateName=s=>{const codes={MI:'Michigan',OH:'Ohio',KS:'Kansas',PA:'Pennsylvania',FL:'Florida'};return codes[s]||s}; // displays state codes for other geographies
 for(const s of all){const label=stateName(s);if(!(s+' '+label).toLowerCase().includes(sQuery))continue;labelCheck(stateHost,s,label,allStates||states.has(s),on=>{if(allStates){states=new Set(all);allStates=false}on?states.add(s):states.delete(s);redrawFilters();loadSeries()})}
 const matching=roster.filter(d=>allStates||states.has(d.state)).sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
 for(const d of matching){const label=d.name+' · '+d.state;if(!label.toLowerCase().includes(dQuery))continue;labelCheck(driverHost,d.id,label,allDrivers||driverIds.has(d.id),on=>{if(allDrivers){driverIds=new Set(roster.map(r=>r.id));allDrivers=false}on?driverIds.add(d.id):driverIds.delete(d.id);redrawFilters();loadSeries()})}
 $('bd-state-count').textContent=allStates?'(all)':'('+states.size+')';$('bd-driver-count').textContent='('+selected().length+' selected)';
}
async function api(body,retry=true){if(!client)client=window.supabase.createClient(cfg.supabaseUrl,cfg.publishableKey,{auth:{persistSession:true,autoRefreshToken:true}});const {data}=await client.auth.getSession();if(!data.session?.access_token)throw Error('Operator sign-in required');const r=await fetch(env.functionUrl('operator-driver-burndown'),{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+data.session.access_token,apikey:cfg.publishableKey},body:JSON.stringify({...body,driver_classification:classification()})});if(r.status===401&&retry){const {error}=await client.auth.refreshSession();if(!error)return api(body,false)}const out=await r.json().catch(()=>({}));if(!r.ok||!out.ok)throw Error(out.error||'Burndown unavailable ('+r.status+')');return out}
async function refresh(){const g=++generation;series.clear();roster=[];redrawFilters();render();status('Loading driver roster…');try{const r=await api({action:'roster'});if(g!==generation)return;roster=r.drivers;driverIds=new Set([...driverIds].filter(id=>roster.some(d=>d.id===id)));states=new Set([...states].filter(s=>roster.some(d=>d.state===s)));redrawFilters();await loadSeries()}catch(e){if(g===generation)status(e.message)}}
async function loadSeries(){const g=++generation,ids=selected().map(d=>d.id),missing=ids.filter(id=>!series.has(id));loading=true;render();try{for(let i=0;i<missing.length;i+=10){if(g!==generation)return;status('Loading '+Math.min(i+10,missing.length)+' of '+missing.length+' driver histories…');const r=await api({action:'series',driver_ids:missing.slice(i,i+10)});if(g!==generation)return;for(const s of r.series)series.set(s.id,s);render()}if(g===generation){loading=false;status(ids.length+' selected · '+ids.filter(id=>series.get(id)?.available).length+' with calculable milestone · Current canonical history');render()}}catch(e){if(g===generation){loading=false;status(e.message);render()}}}
function clipped(points,key,required){if(!points?.length||!required)return [];if(points.at(-1)[key]<required)return points;let lastIncomplete=-1;for(let i=0;i<points.length;i++)if(points[i][key]<required)lastIncomplete=i;return points.slice(0,lastIncomplete+2)}
function sharedDomain(rows){
 let hi=15,lo=0;
 for(const {s} of rows)if(s?.available)for(const k of ['total','night']){
  const req=s[k+'_required'];if(!req)continue;
  hi=Math.max(hi,s.benchmark_months||0);
  for(const p of clipped(s.points,k,req)){const m=months(p.date,s.milestone_date);if(Number.isFinite(m)){hi=Math.max(hi,m);lo=Math.min(lo,m)}}
 }
 // Round outward, preserving exact shared axis endpoints and zero tick.
 const step=hi-lo>36?6:hi-lo>15?3:1;
 return {hi:hi<=15?15:Math.ceil(hi/step)*step,lo:Math.floor(lo/step)*step,step};
}
function chart(key,rows,domain){const host=document.createElement('section');host.className='bd-chart bd-chart--'+key;const title=document.createElement('h3');title.textContent=key==='total'?'Total qualifying practice remaining':'Night qualifying practice remaining';host.append(title);const show=$('bd-completed').checked;
 const data=rows.filter(({s})=>s?.available&&s[key+'_required']>0&&s.points?.length&&(show||s.points.at(-1)[key]<s[key+'_required']));
 if(!data.length){const p=document.createElement('p');p.className='meta';p.textContent=loading?'Loading…':rows.some(({s})=>s?.available&&s[key+'_required']>0)?'No matching incomplete requirements. Select Show completed requirements to inspect completed histories.':'No calculable '+(key==='total'?'total':'night')+' requirements for this selection.';host.append(p)}
 const W=900,H=330,L=60,R=25,T=20,B=48,hi=domain.hi,lo=domain.lo;const x=m=>L+(hi-m)/(hi-lo)*(W-L-R),y=v=>T+(100-v)/100*(H-T-B);const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 '+W+' '+H);svg.setAttribute('role','group');svg.setAttribute('aria-label',title.textContent+' by months until milestone');
 const el=(tag,attrs={},text)=>{const e=document.createElementNS(svg.namespaceURI,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));if(text!=null)e.textContent=text;svg.append(e);return e};
 for(const v of [0,25,50,75,100]){el('line',{x1:L,x2:W-R,y1:y(v),y2:y(v),stroke:'currentColor',opacity:.14});el('text',{x:L-9,y:y(v)+4,'text-anchor':'end'},v+'%')}
 const step=domain.step,ticks=[hi];for(let m=Math.floor((hi-1)/step)*step;m>=lo;m-=step)ticks.push(m);for(const m of ticks){el('line',{x1:x(m),x2:x(m),y1:T,y2:H-B,stroke:'currentColor',opacity:m===0?.5:.08});el('text',{x:x(m),y:H-B+18,'text-anchor':'middle'},m<0?'+'+(-m):String(m))}
 el('text',{x:W/2,y:H-6,'text-anchor':'middle'},'Months until milestone (+ = overdue)');
 const legend=document.createElement('div');legend.className='bd-legend';const addLegend=(label,c,dash=false)=>{const span=document.createElement('span'),sw=document.createElement('i');sw.className='bd-swatch';sw.style.background=dash?'repeating-linear-gradient(to right,'+c+' 0 5px,transparent 5px 8px)':c;span.append(sw,document.createTextNode(label));legend.append(span)};
 const tooltip=document.createElement('p');tooltip.className='bd-tooltip';tooltip.setAttribute('aria-live','polite');tooltip.textContent='Hover or focus a line to identify it; data points show exact hours.';
 const bubble=document.createElement('div');bubble.className='bd-hover-tooltip';bubble.hidden=true;bubble.setAttribute('aria-hidden','true');
 const metric=key==='total'?'Total practice':'Night practice';
 function showBubble(event,message){if(tooltip.textContent!==message)tooltip.textContent=message;if(bubble.textContent!==message)bubble.textContent=message;bubble.hidden=false;const rect=host.getBoundingClientRect();const left=event.clientX-rect.left+12,top=event.clientY-rect.top+12;bubble.style.left=Math.max(4,Math.min(left,host.clientWidth-bubble.offsetWidth-4))+'px';bubble.style.top=Math.max(4,Math.min(top,host.clientHeight-bubble.offsetHeight-4))+'px'}
 function identifyLine(tag,geometry,message){
  const hit=el(tag,{...geometry,class:'bd-line-hit',fill:'none',stroke:'transparent','stroke-width':12,'vector-effect':'non-scaling-stroke','pointer-events':'stroke',tabindex:0,'aria-label':message});
  hit.addEventListener('pointerenter',e=>showBubble(e,message));hit.addEventListener('pointermove',e=>showBubble(e,message));hit.addEventListener('pointerleave',()=>{bubble.hidden=true});hit.addEventListener('focus',()=>{tooltip.textContent=message});hit.addEventListener('blur',()=>{bubble.hidden=true});
  return hit;
 }
 const bases=new Map();for(const {d,s} of data)if(s.benchmark_months>0)bases.set(d.state+' '+s.target_stage,{m:s.benchmark_months,label:d.state+' '+s.target_label});
 let idx=0;for(const [k,b] of bases){const c=['#687786','#a16b27','#7c6b9c','#547d78','#847754'][idx++%5];const geometry={x1:x(b.m),x2:x(0),y1:y(100),y2:y(0)};el('line',{...geometry,stroke:c,'stroke-width':2,'stroke-dasharray':'6 5'});identifyLine('line',geometry,b.label+' benchmark · '+metric+' · '+b.m+' months to 0% remaining');addLegend(b.label+' benchmark',c,true)}
 for(const {d,s} of data){const req=s[key+'_required'],pts=clipped(s.points,key,req);const c=color(d.id);let path='';for(let i=0;i<pts.length;i++){const p=pts[i],px=x(months(p.date,s.milestone_date)),py=y(Math.max(0,100*(req-p[key])/req));path+=(i?' H'+px+' V'+py:'M'+px+' '+py)}el('path',{d:path,fill:'none',stroke:c,'stroke-width':2.5,'stroke-linejoin':'round'});if(pts.length>1)identifyLine('path',{d:path},d.name+' · '+d.state+' · '+metric+' history');for(let i=0;i<pts.length;i++){const p=pts[i],px=x(months(p.date,s.milestone_date)),py=y(Math.max(0,100*(req-p[key])/req)),last=i===pts.length-1;const m=s.metrics?.[key];const endpoint=last&&m?' · '+signed(m.benchmark_variance_minutes,'minutes')+' vs benchmark (+: ahead) · Baseline '+fmt(m.baseline_minutes_per_week)+'/wk · Catch-up '+fmt(m.catchup_minutes_per_week)+'/wk · Recent '+fmt(m.recent_minutes_per_week)+'/wk':'';const msg=d.name+' · '+d.state+' · '+p.date+' · '+fmt(p[key])+' credited · '+fmt(Math.max(0,req-p[key]))+' remaining'+endpoint;const dot=el('circle',{cx:px,cy:py,r:last?4:2.3,fill:c,tabindex:last?0:-1,'aria-label':msg});const tt=document.createElementNS(svg.namespaceURI,'title');tt.textContent=msg;dot.append(tt);dot.addEventListener('mouseenter',()=>{bubble.hidden=true;tooltip.textContent=msg});dot.addEventListener('focus',()=>tooltip.textContent=msg)}addLegend(d.name+' · '+d.state,c)}
 if(data.length)host.append(legend);host.append(svg);if(data.length)host.append(tooltip,bubble);return host
}
function render(){const rows=selected().map(d=>({d,s:series.get(d.id)})),domain=sharedDomain(rows);$('bd-charts').replaceChildren(chart('total',rows,domain),chart('night',rows,domain));renderMetrics(rows)}
const columns=[['driver','Driver'],['state','State'],['kind','Requirement'],['target','Milestone'],['milestone','Target date'],['credited_minutes','Credited'],['remaining_minutes','Remaining'],['benchmark_variance_minutes','Ahead / behind'],['baseline_minutes_per_week','Baseline / wk'],['catchup_minutes_per_week','Catch-up / wk'],['encouragement_ceiling_minutes_per_week','2× Baseline / wk'],['recent_minutes_per_week','Recent / wk'],['historical_minutes_per_week','Historical / wk'],['forecast_minutes_per_week','Forecast / wk'],['attainment_date','Attainment'],['attainment_variance_days','Variance'],['combined','Combined attainment'],['status','Status']];
let metricSort={key:'driver',direction:1};
function metricRows(rows,show){
 const out=[];
 for(const {d,s} of rows){
  const common={driver:d.name,state:d.state,target:s?.target_label||d.stage,milestone:s?.milestone_date||null,combined:s?.combined_attainment_date||null};
  if(!s?.available){out.push({...common,kind:'—',status:s?.reason||'Loading…'});continue}
  for(const key of ['total','night']){
   const req=s[key+'_required'];if(!(req>0))continue;
   const m=s.metrics?.[key],p=s.points?.at(-1);
   if(!show&&(m?.remaining_minutes===0||(!m&&p&&p[key]>=req)))continue;
   const status=m?({PROJECTED:'Projected',COMPLETE:'Complete',INSUFFICIENT_HISTORY:'Insufficient history',NO_RECENT_ACTIVITY:'No recent activity',COMPLETION_DATE_UNAVAILABLE:'Completion date unavailable',NOT_REQUIRED:'Not required'}[m.status]||'Unavailable'):'Metrics unavailable';
   const flags=[status,s.milestone_date<s.as_of?'Time milestone passed':'',s.pending_minutes>0?fmt(s.pending_minutes)+' pending credit':'',s.prohibited_minutes>0?fmt(s.prohibited_minutes)+' excluded credit':''].filter(Boolean).join(' · ');
   out.push({...common,kind:key==='total'?'Total':'Night',...m,credited_minutes:m?.credited_minutes??p?.[key],remaining_minutes:m?.remaining_minutes??(p?Math.max(0,req-p[key]):null),status:flags});
  }
 }
 return out;
}
function sortMetrics(rows,key,direction){
 return rows.slice().sort((a,b)=>{
  const x=a[key],y=b[key];if(x==null&&y==null)return a.driver.localeCompare(b.driver);if(x==null)return 1;if(y==null)return -1;
  return direction*(typeof x==='number'&&typeof y==='number'?x-y:String(x).localeCompare(String(y)))||a.driver.localeCompare(b.driver);
 });
}
function renderMetrics(rows){
 const head=$('bd-metrics-head');head.replaceChildren();
 for(const [key,label] of columns){const th=document.createElement('th'),btn=document.createElement('button');btn.type='button';btn.textContent=label+(metricSort.key===key?(metricSort.direction===1?' ▲':' ▼'):'');th.setAttribute('scope','col');th.setAttribute('aria-sort',metricSort.key===key?(metricSort.direction===1?'ascending':'descending'):'none');btn.onclick=()=>{metricSort={key,direction:metricSort.key===key?-metricSort.direction:1};renderMetrics(rows);head.children[columns.findIndex(c=>c[0]===key)]?.querySelector('button')?.focus()};th.append(btn);head.append(th)}
 const body=$('bd-table'),all=sortMetrics(metricRows(rows,$('bd-completed').checked),metricSort.key,metricSort.direction);
 body.innerHTML=all.length?all.map(r=>'<tr class="bd-metric-row bd-metric-'+(r.kind==='Total'?'total':r.kind==='Night'?'night':'unavailable')+'">'+columns.map(([key])=>{
 const value=key==='benchmark_variance_minutes'?signed(r[key],'minutes'):key==='attainment_variance_days'?signed(r[key],'days'):key.endsWith('_minutes')||key.endsWith('_per_week')?fmt(r[key]):r[key]??'—';
 return '<td'+(key==='status'?' class="bd-table-status"':'')+'>'+esc(value)+'</td>';
 }).join('')+'</tr>').join(''):'<tr><td colspan="'+columns.length+'">'+(loading?'Loading…':'No matching requirements. Select Show completed requirements to include completed requirements.')+'</td></tr>';
}
 $('bd-state-search').addEventListener('input',redrawFilters);$('bd-driver-search').addEventListener('input',redrawFilters);
 $('bd-all-states').onclick=()=>{allStates=true;states.clear();redrawFilters();loadSeries()};$('bd-clear-states').onclick=()=>{allStates=false;states.clear();redrawFilters();loadSeries()};$('bd-all-drivers').onclick=()=>{allDrivers=true;driverIds.clear();redrawFilters();loadSeries()};$('bd-clear-drivers').onclick=()=>{allDrivers=false;driverIds.clear();redrawFilters();loadSeries()};
 $('bd-completed').addEventListener('change',render);$('bd-refresh').onclick=refresh;$('operator-driver-classification')?.addEventListener('change',refresh);$('refresh-dashboard')?.addEventListener('click',refresh);
 const dashboard=$('operator-dashboard');let started=false;const start=()=>{if(!dashboard.hidden&&!started){started=true;refresh()}};new MutationObserver(start).observe(dashboard,{attributes:true,attributeFilter:['hidden']});start();
})();