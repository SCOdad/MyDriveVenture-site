const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('assets/js/log-dashboard-entry-v5.js','utf8');

// Run the real dashboard functions with an isolated DOM and read-contract fixture.
// No production data, mutation, or credentials are used.
function harness({operator=false,mode='MANAGE',states=['MI'],respond}={}){
  const elements=new Map(),styles=new Map(),calls=[];
  const node=id=>{if(!elements.has(id))elements.set(id,{textContent:'',innerHTML:'',addEventListener(){}});return elements.get(id)};
  const document={getElementById:id=>['app-login','app-main','login-form','kpi-hours','kpi-night','hours-sign'].includes(id)?node(id):null,
    querySelector:selector=>selector==='.dashboard-console'?{style:{setProperty:(key,value)=>styles.set(key,value)}}:selector.startsWith('link[')||selector.startsWith('script[')?{}:null,
    querySelectorAll:()=>[]};
  const client={auth:{getSession:async()=>({data:{session:{access_token:'fixture'}}})}};
  const window={DV_APP_CONFIG:{supabaseUrl:'https://fixture.invalid',publishableKey:'fixture'},DV_SUPABASE_CLIENT:client,supabase:{},dispatchEvent(){}};
  const fetch=async(url,req)=>{
    const payload=JSON.parse(req.body);calls.push(payload);
    assert.equal(url,'https://fixture.invalid/functions/v1/profile-api');
    const result=await respond(payload);
    return {ok:result.ok,json:async()=>result};
  };
  const marker='  const today=new Date()';
  assert.ok(source.includes(marker),'test seam must exist');
  const code=source.slice(0,source.indexOf(marker))+`
    window.testHooks={setModel(value,id){model=value;currentDriverId=id;modelEpoch++;qualifyingProgressCache.clear();qualifyingProgressInFlight.clear()},select(id){currentDriverId=id},ensureQualifyingProgress,render,currentDisplayProgress};
  })();`;
  vm.runInNewContext(code,{window,document,fetch,CustomEvent:function(){},console});
  const drivers=states.map((state,i)=>({id:'d'+i,home_state:state,license_stage:state==='NEUTRAL'?'STATE_NEUTRAL':state==='OH'?'TIPIC':'LEARNER'}));
  const model={drivers,driver_access:drivers.map(d=>({driver_id:d.id,mode})),is_operator:operator,vehicles:[],recent_drives:[],quest_awards:[],license_requirements:states.filter(s=>s!=='NEUTRAL').map(jurisdiction=>({jurisdiction})),license_statuses:[],progress:drivers.map(d=>({driver_id:d.id,total_minutes:999,night_minutes:999})),ohio_credit_by_driver:{d0:{contract_version:'DV_CREDITED_DRIVE_TOTALS_V2',credited_total_minutes:120,credited_night_minutes:30}}};
  const hooks=window.testHooks;hooks.setModel(model,drivers[0].id);
  return {hooks,node,calls,styles,model};
}
function credit(total,night){return {ok:true,license:{targets:[{requirements:[{requirement_type:'MinimumPracticeHours',actual:total},{requirement_type:'MinimumNightHours',actual:night}]}]}}}
for(const state of ['MI','KS','PA','FL']){
  test('BKLG-0295 Operator VIEW uses inspection contract for '+state,async()=>{
    const h=harness({operator:true,mode:'VIEW',states:[state],respond:p=>p.action==='license_inspect'?credit('24.80','1.80'):{ok:false,error:'Driver unavailable'}});
    h.hooks.render();assert.equal(h.node('kpi-hours').textContent,'— h');
    await h.hooks.ensureQualifyingProgress('d0');
    assert.equal(h.calls[0].action,'license_inspect');
    assert.equal(h.node('kpi-hours').textContent,'24.8 h');assert.equal(h.node('kpi-night').textContent,'1.8 h');
    assert.equal(h.styles.get('--practice-p'),'49.6');assert.equal(h.styles.get('--night-p'),'18');
  });
}
for(const actor of [{operator:false,mode:'MANAGE'},{operator:true,mode:'MANAGE'}]){
  test('BKLG-0295 household MANAGE preserves overview (operator='+actor.operator+')',async()=>{
    const h=harness({...actor,respond:p=>p.action==='license_overview'?credit('5.42','1.18'):{ok:false,error:'denied'}});
    await h.hooks.ensureQualifyingProgress('d0');
    assert.equal(h.calls[0].action,'license_overview');
    assert.equal(h.node('kpi-hours').textContent,'5.4 h');assert.equal(h.node('kpi-night').textContent,'1.2 h');
  });
}
test('BKLG-0295 non-operator VIEW cannot obtain inspection; denied data stays unavailable',async()=>{
  const h=harness({mode:'VIEW',respond:()=>({ok:false,error:'denied'})});
  await assert.rejects(h.hooks.ensureQualifyingProgress('d0'),/denied/);
  h.hooks.render();assert.equal(h.calls[0].action,'license_overview');assert.equal(h.node('kpi-hours').textContent,'— h');
});
test('BKLG-0295 zero is distinct from missing and no fallback to raw minutes',async()=>{
  const h=harness({operator:true,mode:'VIEW',respond:()=>credit(0,null)});
  await h.hooks.ensureQualifyingProgress('d0');
  assert.equal(h.node('kpi-hours').textContent,'0.0 h');assert.equal(h.node('kpi-night').textContent,'— h');
});
test('BKLG-0295 out-of-order driver response never paints the wrong driver',async()=>{
  let finish;
  const h=harness({operator:true,mode:'VIEW',states:['MI','KS'],respond:p=>p.driver_id==='d0'?new Promise(resolve=>finish=resolve):credit('5.42','1.18')});
  const old=h.hooks.ensureQualifyingProgress('d0');
  await Promise.resolve();h.hooks.select('d1');await h.hooks.ensureQualifyingProgress('d1');
  finish(credit('24.80','1.80'));await old;
  assert.equal(h.node('kpi-hours').textContent,'5.4 h');
  h.hooks.select('d0');h.hooks.render();assert.equal(h.node('kpi-hours').textContent,'24.8 h');
});
test('BKLG-0295 Ohio V2 and state-neutral presentation are unchanged',()=>{
  const oh=harness({operator:true,mode:'VIEW',states:['OH']});oh.hooks.render();assert.equal(oh.node('kpi-hours').textContent,'2.0 h');assert.equal(oh.node('kpi-night').textContent,'0.5 h');
  const neutral=harness({operator:true,mode:'VIEW',states:['NEUTRAL']});neutral.hooks.render();assert.equal(neutral.node('kpi-hours').textContent,'16.6 h');assert.equal(neutral.calls.length,0);
});
test('BKLG-0295 all shared console entrypoints invalidate the dashboard script cache',()=>{
  for(const path of ['log/index.html','log/DV00/index.html','log/DV02/index.html'])assert.match(fs.readFileSync(path,'utf8'),/log-dashboard-entry-v5\.js[^"]*bklg0295=operator-credit1/);
});
