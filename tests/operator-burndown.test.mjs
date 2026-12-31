import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../operator/burndown.js',import.meta.url),'utf8');
const html=readFileSync(new URL('../operator/index.html',import.meta.url),'utf8');
const get=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end));
const clipped=vm.runInNewContext('('+get('function clipped','function sharedDomain').trim()+')');
test('completion clips at first sustained zero of remaining requirement',()=>{const p=[{total:0},{total:50},{total:100},{total:120}];assert.equal(clipped(p,'total',100).length,3)});
test('night completion is independent from total',()=>{const p=[{total:100,night:0},{total:110,night:5},{total:120,night:10},{total:130,night:11}];assert.equal(clipped(p,'total',100).length,1);assert.equal(clipped(p,'night',10).length,3)});
test('reopened requirement preserves history',()=>{const p=[{total:100},{total:80},{total:100},{total:105}];assert.equal(clipped(p,'total',100).length,3);assert.equal(clipped(p.slice(0,2),'total',100).length,2)});
test('zero requirement does not create a chart line',()=>assert.equal(clipped([{night:1}],'night',0).length,0));
test('Operator Home controls and separate endpoint are wired',()=>{for(const id of ['bd-states','bd-drivers','bd-charts','bd-completed','bd-table','bd-status'])assert.ok(html.includes('id="'+id+'"'));assert.match(source,/operator-driver-burndown/);assert.match(source,/driver_classification:classification\(\)/);assert.match(source,/new MutationObserver/);assert.match(html,/burndown\.js\?v=/)});

const months=vm.runInNewContext('('+get('const months=','const selected=').replace('const months=','').trim().replace(/;$/,'')+')');
const sharedDomain=vm.runInNewContext('('+get('function sharedDomain','function chart').trim()+')',{clipped,months});
const shape=x=>JSON.parse(JSON.stringify(x));
test('shared domain defaults to 15 months, even with no series',()=>assert.deepEqual(shape(sharedDomain([])),{hi:15,lo:0,step:1}));
test('nighttime overdue history expands both axes while total completion stays clipped',()=>{
 const s={available:true,benchmark_months:15,milestone_date:'2026-07-15',total_required:100,night_required:10,points:[{date:'2026-01-15',total:0,night:0},{date:'2026-08-15',total:100,night:0},{date:'2026-12-31',total:150,night:0}]};
 assert.deepEqual(shape(sharedDomain([{s}])),{hi:15,lo:-6,step:3});
 assert.equal(clipped(s.points,'total',100).length,2);
});
test('long valid jurisdiction benchmark is not truncated',()=>{
 const s={available:true,benchmark_months:36,milestone_date:'2027-12-31',total_required:100,night_required:0,points:[{date:'2026-12-31',total:0,night:0}]};
 assert.equal(sharedDomain([{s}]).hi,36);
});
test('always renders both chart regions with the same domain and no metric selector',()=>{
 assert.doesNotMatch(html,/name="bd-metric"/);
 assert.doesNotMatch(source,/name=bd-metric/);
 assert.match(source,/replaceChildren\(chart\('total',rows,domain\),chart\('night',rows,domain\)\)/);
 const css=readFileSync(new URL('../assets/css/operator-burndown.css',import.meta.url),'utf8');
 assert.match(css,/\.bd-chart--total\{--bd-accent:#eab308/);
 assert.match(css,/\.bd-chart--night\{--bd-accent:#818cf8/);
});

test('very overdue histories retain the 15-month left edge',()=>{const s={available:true,benchmark_months:15,milestone_date:'2023-01-01',total_required:100,night_required:10,points:[{date:'2026-12-31',total:0,night:0}]};const d=sharedDomain([{s}]);assert.equal(d.hi,15);assert.ok(d.lo<=-47);assert.equal(Math.abs(d.lo%d.step),0)});

test('both empty charts still render matching SVG axes and distinct metric titles',()=>{
 const node=tag=>({tag,children:[],attrs:{},style:{},setAttribute(k,v){this.attrs[k]=v},append(...children){this.children.push(...children)}});
 const document={createElement:node,createElementNS:(_,tag)=>node(tag)};
 const chart=vm.runInNewContext('('+get('function chart','function render').trim()+')',{document,$:()=>({checked:false}),loading:false});
 const domain={hi:15,lo:-6,step:3};
 const total=chart('total',[],domain),night=chart('night',[],domain);
 assert.equal(total.className,'bd-chart bd-chart--total');assert.equal(night.className,'bd-chart bd-chart--night');
 const axis=p=>p.children.find(c=>c.tag==='svg').children.filter(c=>c.tag==='text').map(c=>c.textContent);
 assert.deepEqual(axis(total),axis(night));assert.ok(axis(total).includes('15'));assert.ok(axis(total).includes('0'));assert.ok(axis(total).includes('+6'));
});

test('both charts identify driver and benchmark lines on pointer hover and keyboard focus',()=>{
 const node=tag=>({tag,children:[],attrs:{},style:{},events:{},hidden:false,clientWidth:900,clientHeight:500,offsetWidth:220,offsetHeight:30,setAttribute(k,v){this.attrs[k]=v},append(...children){this.children.push(...children)},addEventListener(k,f){this.events[k]=f},getBoundingClientRect(){return {left:10,top:20}}});
 const document={createElement:node,createElementNS:(_,tag)=>node(tag),createTextNode:value=>({textContent:value})};
 const chart=vm.runInNewContext('('+get('function chart','function render').trim()+')',{document,$:()=>({checked:true}),loading:false,months,clipped,color:()=>'#567',fmt:m=>m+' min'});
 const s={available:true,benchmark_months:15,target_stage:'LEVEL_2',target_label:'Level 2',milestone_date:'2026-12-31',total_required:100,night_required:10,points:[{date:'2026-06-01',total:0,night:0},{date:'2026-12-01',total:50,night:5}]};
 for(const [key,label] of [['total','Total practice'],['night','Night practice']]){
  const panel=chart(key,[{d:{id:'synthetic',name:'Synthetic Driver',state:'MI'},s}],{hi:15,lo:0,step:1});
  const svg=panel.children.find(c=>c.tag==='svg'),bubble=panel.children.find(c=>c.className==='bd-hover-tooltip'),readout=panel.children.find(c=>c.className==='bd-tooltip');
  const hits=svg.children.filter(c=>c.attrs.class==='bd-line-hit');assert.equal(hits.length,2);
  assert.equal(hits[0].tag,'line');assert.match(hits[0].attrs['aria-label'],/MI Level 2 benchmark/);
  assert.equal(hits[1].tag,'path');assert.match(hits[1].attrs['aria-label'],/Synthetic Driver/);
  for(const hit of hits){assert.equal(hit.attrs.tabindex,'0');assert.ok(hit.attrs['aria-label'].includes(label));hit.events.pointerenter({clientX:200,clientY:100});assert.equal(bubble.hidden,false);assert.equal(bubble.textContent,hit.attrs['aria-label']);assert.equal(readout.textContent,hit.attrs['aria-label']);hit.events.pointerleave();assert.equal(bubble.hidden,true);hit.events.focus();assert.equal(readout.textContent,hit.attrs['aria-label'])}
  const dot=svg.children.find(c=>c.tag==='circle');dot.events.mouseenter();assert.match(readout.textContent,/credited/);assert.equal(bubble.hidden,true);
 }
});

const metricRows=vm.runInNewContext('('+get('function metricRows','function sortMetrics').trim()+')',{fmt:v=>String(v)});
const sortMetrics=vm.runInNewContext('('+get('function sortMetrics','function renderMetrics').trim()+')');
test('summary respects independent completion and keeps unavailable drivers visible',()=>{
 const rows=[{d:{name:'Example',state:'MI',stage:'LEVEL_1'},s:{available:true,total_required:100,night_required:20,metrics:{total:{remaining_minutes:0,status:'COMPLETE'},night:{remaining_minutes:10,status:'NO_RECENT_ACTIVITY'}}}},{d:{name:'Unavailable',state:'OH',stage:'STATE_NEUTRAL'},s:{available:false,reason:'Licensing stage not configured'}}];
 const current=metricRows(rows,false);
 assert.equal(current.length,2);assert.equal(current[0].kind,'Night');assert.match(current[1].status,/not configured/);
 assert.equal(metricRows(rows,true).length,3);
});
test('numeric sorting keeps unavailable values last in both directions',()=>{
 const rows=[{driver:'A',remaining_minutes:10},{driver:'B',remaining_minutes:2},{driver:'C',remaining_minutes:null}];
 assert.deepEqual(shape(sortMetrics(rows,'remaining_minutes',1).map(x=>x.driver)),['B','A','C']);
 assert.deepEqual(shape(sortMetrics(rows,'remaining_minutes',-1).map(x=>x.driver)),['A','B','C']);
});
test('summary exposes the approved pace and date fields only in Operator Home',()=>{
 for(const key of ['baseline_minutes_per_week','catchup_minutes_per_week','encouragement_ceiling_minutes_per_week','recent_minutes_per_week','historical_minutes_per_week','forecast_minutes_per_week','attainment_date','attainment_variance_days','combined'])assert.match(source,new RegExp(key));
 assert.match(html,/Driver progress summary/);assert.match(html,/preceding 56 days/);
 assert.match(source,/aria-sort/);
});
