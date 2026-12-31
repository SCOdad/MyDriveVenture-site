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
