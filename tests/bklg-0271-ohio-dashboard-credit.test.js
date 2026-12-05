import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const code=fs.readFileSync(new URL('../assets/js/log-dashboard-entry-v5.js',import.meta.url),'utf8')
const html=fs.readFileSync(new URL('../log/index.html',import.meta.url),'utf8')
const start=code.indexOf('const currentDisplayProgress=')
const end=code.indexOf('\n  const activeVehicles=',start)
assert.ok(start>0&&end>start,'active DV03 progress selector must remain available')
const selector=code.slice(start,end)
const factory=new Function('currentProgress','isStateNeutral','model','currentDriverId','qualifyingProgressCache',selector+'\nreturn currentDisplayProgress')
const driver=(state,stage,id='driver')=>({id,home_state:state,license_stage:stage})
function calculate({state='OH',stage='TIPIC',credit,raw={total_minutes:190,night_minutes:60},neutral=false,cached={total_minutes:150,night_minutes:40}}={}){
 const d=driver(state,stage)
 const model={ohio_credit_by_driver:credit===undefined?undefined:{driver:credit}}
 const f=factory(()=>raw,()=>neutral,model,'driver',new Map([['driver',cached]]))
 return f(d)
}
const credit=(total,night)=>({
 contract_version:'DV_CREDITED_DRIVE_TOTALS_V2',
 credited_total_minutes:total,credited_night_minutes:night,
 pending_minutes:120,prohibited_minutes:30
})
test('active Ohio TIPIC uses revision-scoped V2 credit instead of raw recorded or stale cache',()=>{
 const p=calculate({credit:credit(40,20)})
 assert.equal(p.total_minutes,40)
 assert.equal(p.night_minutes,20)
})
test('Ohio probationary supports genuine zero qualifying credit with nonzero recorded time',()=>{
 const p=calculate({stage:'PROBATIONARY',credit:credit(0,0)})
 assert.equal(p.total_minutes,0)
 assert.equal(p.night_minutes,0)
})
test('activated Ohio with missing server evidence fails closed, never substitutes raw time',()=>{
 const p=calculate({})
 assert.equal(p.total_minutes,null)
 assert.equal(p.night_minutes,null)
})
test('state-neutral Ohio continues showing raw recorded practice',()=>{
 const p=calculate({neutral:true})
 assert.equal(p.total_minutes,190)
 assert.equal(p.night_minutes,60)
})
test('Florida and Michigan retain prior qualifying-progress behavior',()=>{
 for(const state of ['FL','MI','KS','PA']){
   const p=calculate({state,stage:'LEARNER'})
   assert.equal(p.total_minutes,150)
   assert.equal(p.night_minutes,40)
 }
})
test('active Ohio fallback ignores the unrelated driver credit map',()=>{
 const f=factory(()=>({total_minutes:190,night_minutes:60}),()=>false,
   {ohio_credit_by_driver:{unrelated:credit(190,60)}},'driver',new Map())
 const p=f(driver('OH','TIPIC'))
 assert.equal(p.total_minutes,null)
})
test('only active DV03 route has additive Ohio credit summary and cache-busted script',()=>{
 assert.match(code,/function renderOhioCreditSummary\(driver\)/)
 assert.match(code,/hasOhioStage\?'QUALIFYING':'JOURNEY'/)
 assert.match(code,/hasOhioStage\?'NIGHT CREDIT':'NIGHT'/)
 assert.match(code,/host\.hidden=!enabled/)
 assert.match(code,/currentProgress\(\)/)
 assert.match(code,/Pending: \$\{pending\}/)
 assert.match(code,/Excluded: \$\{hours\(credit\.prohibited_minutes\)\}/)
 assert.match(html,/id="ohio-credit-summary"/)
 assert.match(html,/log-dashboard-entry-v5\.js[^"]*bklg0271=ohio-credit-v1/)
 assert.ok(!html.includes('src="/assets/js/log.js'))
})

test('DV03 polish resolves neutral practice goal without licensing status and preserves licensed behavior',()=>{
 const polish=fs.readFileSync(new URL('../assets/js/log-game-polish.js',import.meta.url),'utf8')
 const begin=polish.indexOf('  function apply(e)')
 const end=polish.indexOf('\n  document.getElementById',begin)
 assert.ok(begin>=0&&end>begin)
 const sign={textContent:'Loading…',style:{}}
 const document={querySelector:()=>({style:{setProperty(){}}}),getElementById:id=>id==='hours-sign'?sign:null}
 const apply=new Function('document','requirement','roadSignMetric',polish.slice(begin,end)+'\nreturn apply')(document,(_l,_t,f)=>f,()=> '12 HOURS')
 const run=(state,requirements,license,minutes)=>apply({type:'dv:license-status-updated',detail:{model:{license_requirements:requirements},driverId:'d',driver:{home_state:state},progress:{total_minutes:minutes,night_minutes:0},license}})
 run('OH',[],null,70)
 assert.equal(sign.textContent,'48.8 HOURS TO PRACTICE GOAL')
 run('OH',[],null,null)
 assert.equal(sign.textContent,'PRACTICE HOURS UNAVAILABLE')
 run('MI',[{jurisdiction:'MI'}],null,70)
 assert.equal(sign.textContent,'Loading…')
 run('MI',[{jurisdiction:'MI'}],{next_stage_display:'Level 2'},70)
 assert.equal(sign.textContent,'LEVEL 2\n12 HOURS')
 assert.match(html,/log-game-polish\.js[^"]*bklg0271=neutral-practice-goal1/)
})

test('practice and qualifying display precision are distinct across jurisdictions',()=>{
 const start=code.indexOf('  const hours=')
 const end=code.indexOf('  const STATE_NEUTRAL_PRACTICE_GOAL_HOURS',start)
 assert.ok(start>=0&&end>start)
 const {hours,practiceHours}=new Function(code.slice(start,end)+';return {hours,practiceHours}')()
 assert.equal(practiceHours(1190),'19.8')
 assert.equal(practiceHours(190),'3.2')
 assert.equal(practiceHours(0),'0.0')
 assert.equal(hours(45),'0.75')
 assert.equal(hours(15),'0.25')
 assert.equal(hours(null),'—')
 assert.equal(practiceHours(null),'—')
 assert.match(code,/\(neutral\?practiceHours:hours\)\(progress\.total_minutes\)/)
 assert.match(code,/\(neutral\?practiceHours:hours\)\(progress\.night_minutes\)/)
})
