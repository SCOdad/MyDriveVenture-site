const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
const code=fs.readFileSync('assets/js/registration-review.js','utf8')
const html=fs.readFileSync('registration-review/index.html','utf8')
const row=(id,jurisdiction,can_complete=true)=>({review_id:id,driver_id:'driver-'+id,driver_name:'Driver '+id,jurisdiction,can_complete,requirement_version:'version-1'})
async function setup(initial,{fail=false}={}){
 const elements=new Map(),requests=[]
 const get=id=>{if(!elements.has(id))elements.set(id,{hidden:true,value:'',checked:false,textContent:'',listeners:{},addEventListener(k,f){this.listeners[k]=f},replaceChildren(...children){this.options=children}});return elements.get(id)}
 let pending=initial.slice()
 const fetch=async(_url,opts)=>{const input=JSON.parse(opts.body);requests.push(input);if(input.action==='registration_reviews')return {ok:true,json:async()=>({ok:true,pending_reviews:pending})};if(fail)return {ok:false,json:async()=>({ok:false,error:'Save failed'})};pending=pending.filter(r=>r.review_id!==input.review_id);return {ok:true,json:async()=>({ok:true,result:{ok:true}})}}
 const auth={getSession:async()=>({data:{session:{access_token:'test'}}})}
 vm.runInNewContext(code,{document:{getElementById:get,querySelectorAll:()=>[]},window:{DV_APP_CONFIG:{supabaseUrl:'https://example.test',publishableKey:'key'},supabase:{createClient:()=>({auth})}},location:{search:'?review=first'},URLSearchParams,Option:function(label,value){this.label=label;this.value=value},fetch})
 await new Promise(resolve=>setImmediate(resolve))
 return {get,requests,async select(id){get('review-picker').value=id;get('review-picker').listeners.change()},async save(stage){get('review-license-stage').value=stage;get('review-issue-date').value='2026-11-01';get('review-confirm').checked=true;await get('review-form').listeners.submit({preventDefault(){}})}}
}
test('initial HTML is jurisdiction neutral',()=>{assert.match(html,/Loading driver registration information/);assert.doesNotMatch(html,/Florida requirements are now supported/)})
test('multiple reviews require explicit selection even with legacy review query',async()=>{const t=await setup([row('first','OH'),row('second','FL')]);assert.equal(t.get('review-grownup').hidden,true);assert.equal(t.get('review-selection').hidden,false);await t.select('second');assert.equal(t.get('review-grownup').hidden,false);assert.match(t.get('review-driver-name').textContent,/second/);assert.match(t.get('review-title').textContent,/Florida/);await t.save('LEARNER');assert.equal(t.requests.find(r=>r.action==='complete_registration_review').review_id,'second');assert.equal(t.get('review-success').hidden,false);assert.match(t.get('review-go-driver').href,/driver-second/);assert.match(t.get('review-more').textContent,/1 remaining/);t.get('review-more').listeners.click();assert.match(t.get('review-driver-name').textContent,/first/);assert.equal(t.get('review-confirm').checked,false)})
test('one Ohio driver is identified and final success hides remaining action',async()=>{const t=await setup([row('first','OH')]);assert.equal(t.get('review-selection').hidden,true);assert.match(t.get('review-driver-name').textContent,/first/);await t.save('TIPIC');assert.equal(t.get('review-success').hidden,false);assert.equal(t.get('review-more').hidden,true)})
test('failed save preserves stage date and consent',async()=>{const t=await setup([row('first','OH')],{fail:true});await t.save('TIPIC');assert.equal(t.get('review-grownup').hidden,false);assert.equal(t.get('review-license-stage').value,'TIPIC');assert.equal(t.get('review-issue-date').value,'2026-11-01');assert.equal(t.get('review-confirm').checked,true);assert.match(t.get('review-status').textContent,/Save failed/)})
test('driver-only review cannot submit',async()=>{const t=await setup([row('first','OH',false)]);assert.equal(t.get('review-driver').hidden,false);assert.equal(t.get('review-grownup').hidden,true);await t.save('TIPIC');assert.equal(t.requests.length,1)})
