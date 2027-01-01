const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const js=fs.readFileSync('assets/js/family.js','utf8');
const block=js.slice(js.indexOf('const otherContexts='),js.indexOf("document.querySelectorAll('.manage-access')"));
function render(contexts,drivers,owned=[],grownups=[]){
 const otherSection={},otherHost={};
 vm.runInNewContext(block,{familyContexts:()=>contexts,ownedIds:new Set(owned),drivers,grownups,overview:{current_person_id:'me'},otherSection,otherHost,esc:s=>String(s??'').replaceAll('<','&lt;'),driverCard:d=>'<span>'+d.display_name+'</span>',grownupCard:g=>'<span>'+g.display_name+'</span>',byId:new Map()});
 return {hidden:otherSection.hidden,html:otherHost.innerHTML};
}
test('joined Family with no driver assignments remains visible and cannot add drivers',()=>{
 const r=render([{family_id:'joined',label:'Holder Family'}],[]);
 assert.equal(r.hidden,false);assert.match(r.html,/Holder Family/);assert.match(r.html,/No drivers assigned to you yet/);assert.doesNotMatch(r.html,/data-open-panel|data-resend-invite/);
});
test('multi-family grown-up sees only assigned drivers and shared people in each joined Family',()=>{
 const r=render([{family_id:'owned',label:'Owned'},{family_id:'joined',label:'Joined'},{family_id:'empty',label:'Empty'}],[{id:'a',family_id:'joined',display_name:'Assigned'},{id:'b',family_id:'owned',display_name:'Owned Driver'}],['owned'],[{person_id:'me',driver_ids:['a'],display_name:'Self'},{person_id:'other',driver_ids:['a'],display_name:'Shared'},{person_id:'hidden',driver_ids:['b'],display_name:'Unrelated'}]);
 assert.match(r.html,/Assigned/);assert.match(r.html,/Shared/);assert.match(r.html,/Empty/);assert.match(r.html,/No drivers assigned/);assert.doesNotMatch(r.html,/Owned Driver|Self|Unrelated/);
});
test('owned-only account does not render other account access',()=>assert.equal(render([{family_id:'owned'}],[],['owned']).hidden,true));
