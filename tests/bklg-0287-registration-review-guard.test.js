const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
const source=fs.readFileSync('assets/js/registration-review-guard.js','utf8')

async function simulate(pathname,search,canComplete,authenticated=true,deferred=false){
  let navigated=null, released=false
  const label={textContent:''}, notice={hidden:true,querySelector:()=>label}
  const document={documentElement:{removeAttribute(){released=true},setAttribute(){released=false}},getElementById:()=>notice}
  const session=authenticated?{access_token:'test-session'}:null
  const location={pathname,search,replace(value){navigated=value}}
  const auth={getSession:async()=>({data:{session}}),onAuthStateChange(){}}
  const window={DVRegistrationReviewSession:{identity:()=> 'session',isDeferred:()=>deferred,clear(){}},DV_APP_CONFIG:{supabaseUrl:'https://example.supabase.co',publishableKey:'test'},
    supabase:{createClient(){return{auth}}}}
  const fetch=async()=>({ok:true,json:async()=>({pending_reviews:[{
    review_id:'11111111-1111-4111-8111-111111111111',
    can_complete:canComplete
  }]})})
  vm.runInNewContext(source,{window,location,fetch,URLSearchParams,document,setTimeout:()=>1,clearTimeout(){},console:{warn(){}}})
  // Flush promise microtasks scheduled by the page-load auth lookup and request.
  await new Promise(resolve=>setImmediate(resolve))
  return {navigated,released,notice:notice.hidden?null:label.textContent}
}

test('linked grown-up entering Family Hub is redirected',async()=>{
  const url=await simulate('/family/','',true)
  assert.equal(url.released,false)
  assert.match(url.navigated,/^\/registration-review\/\?return=/)
  assert.equal(new URL(url.navigated,'https://example.test').searchParams.has('review'),false)
})
test('driver entering Driver Console is redirected',async()=>{
  const url=await simulate('/log/','',false)
  assert.match(url.navigated,/^\/registration-review\/\?return=/)
  assert.equal(new URL(url.navigated,'https://example.test').searchParams.has('review'),false)
})
test('driver may explicitly continue basic state-neutral practice',async()=>{
  assert.equal((await simulate('/log/','',false,true,true)).navigated,null)
})
test('grown-up cannot bypass required review using practice query',async()=>{
  const url=await simulate('/log/','?continue_practice=1',true)
  assert.match(url.navigated,/^\/registration-review\/\?return=/)
  assert.equal(new URL(url.navigated,'https://example.test').searchParams.has('review'),false)
})
test('signed-out user is not redirected',async()=>{
  assert.equal((await simulate('/log/','',true,false)).navigated,null)
})

test('guardian defers navigation without clearing pending review',async()=>{
  for(const path of ['/family/','/log/']){
    const r=await simulate(path,'',true,true,true)
    assert.equal(r.navigated,null)
    assert.equal(r.notice,'1 driver awaiting registration review')
    assert.equal(r.released,true)
  }
})
test('driver cannot use obsolete guardian deferral flag',async()=>{
 const r=await simulate('/log/','?registration_review_later=1',false)
 assert.match(r.navigated,/^\/registration-review\//)
})

test('confirmed redirect retains entry loading gate',async()=>{
 const r=await simulate('/log/','',true)
 assert.ok(r.navigated)
 assert.equal(r.released,false)
})
