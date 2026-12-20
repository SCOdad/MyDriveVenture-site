const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const helper=fs.readFileSync('assets/js/registration-review-session.js','utf8');
const guard=fs.readFileSync('assets/js/registration-review-guard.js','utf8');
const review=fs.readFileSync('assets/js/registration-review.js','utf8');
const origin='https://preview.mydriveventure-dev.pages.dev';
const uuid='2ceea922-6bf4-40fb-a083-b5a463c9d70c';
const pending=(jurisdiction='OH',can_complete=true)=>({review_id:uuid,driver_id:uuid,driver_name:'Test',requirement_version:'v1',jurisdiction,can_complete});
const jwt=(user,session,refresh=0)=>['e30',Buffer.from(JSON.stringify({sub:user,session_id:session,refresh})).toString('base64url'),'signature'].join('.');
const session=(user='grownup',id='session-1',refresh=0)=>({user:{id:user},access_token:jwt(user,id,refresh)});
function storage(){const m=new Map();return {getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}}
function element(){return {hidden:true,textContent:'',value:'',checked:false,href:'',listeners:{},addEventListener(n,fn){this.listeners[n]=fn},replaceChildren(...children){this.children=children},getAttribute(n){return this[n]},querySelector(){return this.label??=element()}}}
function setup({path='/log/',current=session(),rows=[pending()],shared=storage(),responseOk=true,fetchImpl}={}){
 const target=new URL(path,origin);let authChange,sessionValue=current;const redirected=[],calls=[],elements={};
 const exits=['/family/','/log/','/family/','/log/'].map(href=>Object.assign(element(),{href}));
 const location={origin,pathname:target.pathname,search:target.search,replace:s=>redirected.push(s),assign:s=>redirected.push(s)};
 const auth={getSession:async()=>({data:{session:sessionValue}}),onAuthStateChange:fn=>authChange=fn};
 const window={location,atob,localStorage:shared,DV_APP_CONFIG:{supabaseUrl:'https://dev.example.test',publishableKey:'public'},supabase:{createClient:()=>({auth})}};
 const root={hidden:true,removeAttribute(){this.hidden=false},setAttribute(){this.hidden=true}};
 const document={documentElement:root,getElementById:id=>elements[id]??=element(),querySelectorAll:()=>exits};
 const fetch=async(_url,options)=>{const payload=JSON.parse(options.body);calls.push(payload);return fetchImpl?fetchImpl(payload):{ok:responseOk,json:async()=>({ok:true,pending_reviews:rows})}};
 const context=vm.createContext({window,location,document,URL,URLSearchParams,Option:function(label,value){this.label=label;this.value=value},fetch,console,setTimeout:()=>1,clearTimeout:()=>{}});
 vm.runInContext(helper,context);
 return {context,window,root,elements,exits,redirected,calls,shared,authChange:(event,s)=>{sessionValue=s;authChange?.(event,s)},changeSession:s=>sessionValue=s,api:window.DVRegistrationReviewSession};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function enter(options){const harness=setup(options);vm.runInContext(guard,harness.context);await tick();return harness}
async function showReview(options){const harness=setup(options);vm.runInContext(review,harness.context);await tick();return harness}

test('a pending review still gates initial entry for every supported or future jurisdiction',async()=>{
 for(const jurisdiction of ['OH','FL','MI','KS','PA','FUTURE'])for(const path of ['/family/','/log/?driver='+uuid]){
  const r=await enter({path,rows:[pending(jurisdiction)]});
  assert.equal(r.redirected[0],'/registration-review/?return='+encodeURIComponent(path));
 }
});
test('explicit deferral preserves the desired driver and both entry routes, with server reminder',async()=>{
 const path='/registration-review/?return='+encodeURIComponent('/log/?driver='+uuid);
 const r=await showReview({path,rows:[pending('OH'),pending('FL')]});
 assert.equal(r.elements['review-defer-actions'].hidden,false);
 r.elements['review-defer'].listeners.click();await tick();
 assert.equal(r.redirected[0],'/log/?driver='+uuid);
 assert.deepEqual(r.calls,[{action:'registration_reviews'}]);
 for(const path of ['/log/?driver='+uuid,'/family/','/log/']){
  const h=await enter({path,shared:r.shared,rows:[pending('FL')]});
  assert.equal(h.redirected.length,0);
  assert.equal(h.elements['registration-review-reminder'].hidden,false);
  assert.equal(h.root.hidden,false);
  assert.deepEqual(h.calls,[{action:'registration_reviews'}]);
 }
});
test('header Family Hub and Driver Console links explicitly defer for a grown-up',async()=>{
 for(const [index,path] of [[0,'/family/'],[1,'/log/']]){
  const r=await showReview({path:'/registration-review/'});
  let prevented=false;
  r.exits[index].listeners.click({preventDefault(){prevented=true}});await tick();
  assert.equal(prevented,true);
  assert.equal(r.redirected[0],path);
  assert.equal(r.api.isDeferred(session()),true);
  assert.deepEqual(r.calls,[{action:'registration_reviews'}]);
 }
});
test('continuing after a completed review retains remaining pending review',async()=>{
 const a=pending('OH'),b={...pending('FL'),review_id:'11111111-1111-4111-8111-111111111111'};
 let submitted=false;
 const r=await showReview({path:'/registration-review/',fetchImpl:async payload=>({
  ok:true,json:async()=>payload.action==='complete_registration_review'?(submitted=true,{ok:true,result:{ok:true}}):{ok:true,pending_reviews:submitted?[b]:[a,b]}
 })});
 r.elements['review-picker'].value=a.review_id;
 r.elements['review-picker'].listeners.change();
 r.elements['review-license-stage'].value='TIPIC';
 r.elements['review-issue-date'].value='2026-11-01';
 r.elements['review-confirm'].checked=true;
 await r.elements['review-form'].listeners.submit({preventDefault(){}});await tick();
 assert.equal(r.elements['review-success'].hidden,false);
 r.exits[2].listeners.click({preventDefault(){}});await tick();
 assert.equal(r.redirected[0],'/family/');
 assert.equal(r.api.isDeferred(session()),true);
 assert.equal(r.calls.filter(c=>c.action==='complete_registration_review').length,1);
 const h=await enter({path:'/family/',shared:r.shared,rows:[b]});
 assert.equal(h.redirected.length,0);assert.equal(h.elements['registration-review-reminder'].hidden,false);
});
test('an independent same-browser tab shares only the currently authenticated session deferral',async()=>{
 const a=setup();a.api.defer(session());
 const b=await enter({path:'/family/',shared:a.shared,current:session()});
 assert.equal(b.redirected.length,0);
 const independent=await enter({path:'/family/',current:session()});
 assert.equal(independent.redirected.length,1);
});
test('identity binds deferral to real signed-in session, survives token refresh, not new sign-in or other user',async()=>{
 const r=setup();assert.equal(r.api.defer(session()),true);
 assert.equal(r.api.isDeferred(session('grownup','session-1',1)),true);
 for(const current of [session('grownup','session-2'),session('other','session-1')]){
  const h=await enter({shared:r.shared,current});assert.equal(h.redirected.length,1);
 }
 const h=await enter({shared:r.shared,current:session('grownup','session-1',2)});assert.equal(h.redirected.length,0);
 h.authChange('SIGNED_OUT',null);await tick();assert.equal(h.api.isDeferred(session()),false);
});
test('URL query alone does not dismiss the next sign-in review or bypass a driver restriction',async()=>{
 for(const path of ['/family/?registration_review_later=1','/log/?registration_review_later=1','/log/?continue_practice=1']){
  const h=await enter({path});assert.equal(h.redirected.length,1);
 }
});
test('driver-only deferral preserves practice entry, not guardian review or Family Hub navigation',async()=>{
 const r=await showReview({rows:[pending('OH',false)]});
 assert.equal(r.elements['review-defer-actions'].hidden,true);
 assert.equal(r.elements['review-grownup'].hidden,true);
 assert.equal(r.elements['review-driver'].hidden,false);
 assert.equal(r.elements['review-nav-family'].hidden,true);
 r.exits[1].listeners.click({preventDefault(){}});await tick();
 assert.equal(r.api.isDeferred(session()),true);
 const log=await enter({path:'/log/',shared:r.shared,rows:[pending('OH',false)]});
 assert.equal(log.redirected.length,0);
 const family=await enter({path:'/family/',shared:r.shared,rows:[pending('OH',false)]});
 assert.equal(family.redirected.length,1);
 assert.deepEqual(log.calls,[{action:'registration_reviews'}]);
});
test('when no review is pending, all normal entry paths remain available and old deferral expires',async()=>{
 const r=setup();r.api.defer(session());
 const h=await enter({path:'/family/',shared:r.shared,rows:[]});
 assert.equal(h.redirected.length,0);assert.equal(h.api.isDeferred(session()),false);
 assert.equal(h.elements['registration-review-reminder'].hidden,true);
 assert.equal(h.root.hidden,false);
});
test('API or storage failure does not change review authority; no session means no deferral',async()=>{
 const h=await enter({responseOk:false});assert.equal(h.redirected.length,0);assert.equal(h.root.hidden,false);
 assert.equal(h.api.defer(null),false);
 assert.equal(h.api.defer({user:{id:'grownup'},access_token:'garbage'}),false);
 const broken=setup({shared:{getItem(){throw Error('blocked')},setItem(){throw Error('blocked')},removeItem(){throw Error('blocked')}}});
 assert.equal(broken.api.defer(session()),false);
});
test('same-origin return paths only; obsolete control flags removed',()=>{
 const h=setup();const d=h.api.destination;
 assert.equal(d('https://evil.example/log/'),'/family/');
 assert.equal(d('/operator/'),'/family/');
 assert.equal(d('/log/?driver='+uuid+'&return=%2Ffamily%2F&registration_review_later=1'),'/log/?driver='+uuid);
});
test('review deferral never applies after account changes beneath the review page',async()=>{
 const r=await showReview({path:'/registration-review/'});
 r.changeSession(session('other','session-2'));
 r.elements['review-defer'].listeners.click();await tick();
 assert.equal(r.redirected.length,0);
 assert.equal(r.api.isDeferred(session('other','session-2')),false);
 assert.match(r.elements['review-status'].textContent,/sign in again/);
});
test('same guard and session helper are loaded in order on both entry paths with fresh cache keys',()=>{
 for(const path of ['family/index.html','log/index.html']){
  const html=fs.readFileSync(path,'utf8');
  assert.match(html,/registration-review-session\.js\?v=20261220-review-session2/);
  assert.match(html,/registration-review-guard\.js\?v=20261220-review-session2/);
  assert.ok(html.indexOf('registration-review-session.js')<html.indexOf('registration-review-guard.js'));
 }
 const html=fs.readFileSync('registration-review/index.html','utf8');
 assert.match(html,/id="review-defer"[^>]*>Review Later/);
 assert.ok(html.indexOf('registration-review-session.js')<html.indexOf('registration-review.js'));
 assert.doesNotMatch(html,/registration_review_later=1/);
});
