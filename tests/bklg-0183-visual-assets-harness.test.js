const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

function read(path){return fs.readFileSync(path,'utf8')}

test('BKLG-0183 operator visual asset harness is operator-gated and noindex',()=>{
  const html=read('operator/visual-assets/index.html');
  const js=read('assets/js/operator-visual-assets.js');
  assert.match(html,/noindex,nofollow/);
  assert.match(html,/dv03-visual-asset-registry\.js/);
  assert.match(html,/operator-visual-assets\.js/);
  assert.match(js,/get_authenticated_dashboard_v1/);
  assert.match(js,/data\.is_operator!==true/);
  assert.match(js,/composer-stage/);
});

test('BKLG-0183 registry carries canonical layer order and seasonal precedence',()=>{
  const source=read('assets/js/dv03-visual-asset-registry.js');
  const context={window:{}};
  vm.runInNewContext(source,context);
  const registry=context.window.DV03_VISUAL_ASSET_REGISTRY;
  assert.ok(registry);
  assert.deepEqual(Array.from(registry.precedence),['holiday','season','fallback']);
  assert.deepEqual(Array.from(registry.layers).map(x=>x.id),['sky','background','road','precipitation','sign','cockpit','hud','hero']);
  assert.ok(registry.assets.filter(x=>x.layer==='background'&&x.status.includes('Locked')).length>=11);
  assert.equal(registry.themes.find(x=>x.id==='autumn').future,undefined);
});

test('Hero remains canonical and normal assets resolve to real repository files',()=>{
  const source=read('assets/js/dv03-visual-asset-registry.js');
  const context={window:{}};
  vm.runInNewContext(source,context);
  const registry=context.window.DV03_VISUAL_ASSET_REGISTRY;
  const hero=registry.find('DV-CHAR-PARKER-DV03-HERO');
  assert.equal(hero.seasonal,false);
  assert.equal(hero.theme,'normal');
  const missing=registry.assets.filter(asset=>asset.kind==='image'&&asset.src).filter(asset=>!fs.existsSync(asset.src.replace(/^\//,''))).map(asset=>asset.src);
  assert.equal(missing.length,0,`Missing registered image paths: ${missing.join(', ')}`);
});

test('operator home exposes the durable visual asset tool',()=>{
  const html=read('operator/index.html');
  assert.match(html,/href="\/operator\/visual-assets\/"/);
  assert.match(html,/Visual Asset Gallery/);
});

test('BKLG-0183 composer matches the Driver Console windshield and Hero geometry',()=>{
  const css=read('assets/css/operator-visual-assets.css');
  assert.match(css,/\.stage-windshield\{[^}]*height:clamp\(220px,32vw,375px\)/);
  assert.match(css,/\.stage-layer\.cockpit\{object-fit:cover;object-position:center\}/);
  assert.match(css,/\.stage-layer\.hero\{[^}]*height:100%;width:100%;left:1.5%;bottom:-2%;object-fit:cover;object-position:left bottom/);
  assert.match(css,/@media\(max-width:760px\)\{\.stage-windshield\{height:190px\}\.stage-layer\.hero\{height:180%;width:auto;max-width:none;left:0;bottom:-3%;object-fit:contain/);
  assert.doesNotMatch(css,/\.stage\{[^}]*aspect-ratio/);
  assert.doesNotMatch(css,/\.stage-sign\{[^}]*position:absolute/);
  assert.match(read('assets/js/operator-visual-assets.js'),/stage-windshield[^\n]*\$\{pieces.join\(''\)\}[^\n]*<\/div>\$\{sign\}\$\{hud\}/);
});

test('Composer uses existing cockpit selection for uncropped 16:9 artwork and keeps the HUD independent',()=>{
  const css=read('assets/css/operator-visual-assets.css');
  assert.match(css,/\.stage-windshield\.stage-artwork\{height:auto;aspect-ratio:16\/9;border:0\}/);
  assert.match(css,/\.stage-windshield\.stage-artwork:after\{display:none\}/);
  assert.match(css,/\.stage-artwork \.stage-layer\.background\{object-fit:contain\}/);
  assert.match(css,/\.stage-artwork \.stage-layer\.hero\{inset:0;width:100%;height:100%;max-width:none;object-fit:contain/);
  const context={window:{}};
  vm.runInNewContext(read('assets/js/dv03-visual-asset-registry.js'),context);
  const registry=context.window.DV03_VISUAL_ASSET_REGISTRY;
  const stage={innerHTML:''},summary={textContent:''};
  const composerSelects=new Map([
    ['background',{value:'DV-UX-DV03-BACKGROUND-DELI'}],
    ['cockpit',{value:'DV-UX-DV03-COCKPIT-FRAME'}],
    ['hud',{value:'DV-UX-DV03-HUD'}],
    ['sign',{value:'DV-UX-DV03-MILESTONE-SIGN'}],
    ['hero',{value:'DV-CHAR-PARKER-DV03-HERO'}]
  ]);
  const js=read('assets/js/operator-visual-assets.js');
  const render=js.slice(js.indexOf('  function layerZ('),js.indexOf('  const CAL_KEY='));
  const env={registry,composerSelects,document:{getElementById:id=>id==='composer-stage'?stage:summary},esc:String,themeName:String,layerName:String};
  for(const cockpitOn of [true,false])for(const hudOn of [true,false]){
    composerSelects.get('cockpit').value=cockpitOn?'DV-UX-DV03-COCKPIT-FRAME':'';
    composerSelects.get('hud').value=hudOn?'DV-UX-DV03-HUD':'';
    vm.runInNewContext(render+'\nrenderComposer();',env);
    assert.equal(stage.innerHTML.includes('stage-windshield stage-artwork'),!cockpitOn);
    assert.equal(stage.innerHTML.includes('class="stage-layer cockpit"'),cockpitOn);
    assert.equal(stage.innerHTML.includes('class="stage-hud"'),hudOn);
    assert.ok(stage.innerHTML.includes('class="stage-sign"'));
    assert.ok(stage.innerHTML.includes('class="stage-layer hero"'));
    assert.ok(stage.innerHTML.includes('DV03-BACKGROUND-BASE-L26-DELI.png'));
  }
});

test('BKLG-0228/0232 composer repair cache-busts both CSS and JS',()=>{
  const html=read('operator/visual-assets/index.html');
  assert.match(html,/operator-visual-assets\.css\?v=20261230-composer2/);
  assert.match(html,/operator-visual-assets\.js\?v=20261230-composer2/);
});

test('BKLG-0183 registers Halloween Park canary without changing canonical Park or Hero',()=>{
  const source=read('assets/js/dv03-visual-asset-registry.js');
  const context={window:{}};
  vm.runInNewContext(source,context);
  const registry=context.window.DV03_VISUAL_ASSET_REGISTRY;
  const canonical=registry.find('DV-UX-DV03-BACKGROUND-PARK');
  const halloween=registry.find('DV-UX-DV03-BACKGROUND-PARK-HALLOWEEN');
  const hero=registry.find('DV-CHAR-PARKER-DV03-HERO');
  assert.ok(canonical);
  assert.ok(halloween);
  assert.equal(halloween.theme,'halloween');
  assert.equal(halloween.parentAssetId,canonical.assetId);
  assert.equal(hero.theme,'normal');
  assert.equal(hero.seasonal,false);
  assert.ok(fs.existsSync('assets/images/dv03/layers/DV03-BACKGROUND-HALLOWEEN-L01-PARK.png'));
});

test('DV03 registry covers deployed BASE Autumn Halloween backgrounds including L03 Home',()=>{
  const source=read('assets/js/dv03-visual-asset-registry.js');
  const context={window:{}};
  vm.runInNewContext(source,context);
  const registry=context.window.DV03_VISUAL_ASSET_REGISTRY;
  const backgrounds=registry.assets.filter(x=>x.layer==='background');
  const themes=['normal','autumn','halloween','winter','spring'];
  const expectedSlots=Array.from({length:27},(_,i)=>'L'+String(i+1).padStart(2,'0'));
  for(const theme of themes)for(const slot of expectedSlots){
    assert.ok(backgrounds.some(x=>x.theme===theme&&x.slot===slot),`${theme} ${slot} should be registered`);
  }
  assert.ok(backgrounds.some(x=>x.theme==='halloween'&&x.slot==='L19'),'Halloween L19 Taco Shop is deployed and registered');
  assert.ok(backgrounds.some(x=>x.theme==='autumn'&&x.slot==='L19'),'Autumn L19 Taco Shop is deployed and registered');
  const missing=backgrounds.filter(asset=>asset.kind==='image'&&asset.src).filter(asset=>!fs.existsSync(asset.src.replace(/^\//,''))).map(asset=>asset.src);
  assert.equal(missing.length,0,`Missing registered background paths: ${missing.join(', ')}`);
});

test('DV03 registry stores quest keys only and seasonal backgrounds inherit destination mappings',()=>{
  const source=read('assets/js/dv03-visual-asset-registry.js');
  const context={window:{}};
  vm.runInNewContext(source,context);
  const registry=context.window.DV03_VISUAL_ASSET_REGISTRY;
  const park=registry.find('DV-UX-DV03-BACKGROUND-PARK');
  const halloweenPark=registry.find('DV-UX-DV03-BACKGROUND-PARK-HALLOWEEN');
  const salon=registry.find('DV-UX-DV03-BACKGROUND-SALON-BARBER');
  const home=registry.find('DV-UX-DV03-BACKGROUND-HOME');
  assert.deepEqual(Array.from(park.questKeys),['Q000035']);
  assert.deepEqual(Array.from(home.questKeys),['Q000037']);
  assert.deepEqual(Array.from(halloweenPark.questKeys),['Q000035']);
  assert.equal(halloweenPark.parentAssetId,park.assetId);
  assert.deepEqual(Array.from(salon.questKeys),['Q000088','Q000089']);
  assert.equal('questName' in park,false);
  assert.equal('quest' in park,false);
});

test('DV03 registry maps all deployed background destinations including Q000091 through Q000097',()=>{
  const source=read('assets/js/dv03-visual-asset-registry.js');
  const context={window:{}};
  vm.runInNewContext(source,context);
  const registry=context.window.DV03_VISUAL_ASSET_REGISTRY;
  const unconnected=registry.assets.filter(x=>x.layer==='background'&&x.questKeys.length===0);
  assert.equal(unconnected.length,15);
  assert.deepEqual([...new Set(Array.from(unconnected,x=>x.slot))].sort(),['L22','L23','L24']);
  assert.deepEqual(Array.from(registry.destinations.slice(13,20).map(x=>x.questKeys[0])),['Q000091','Q000092','Q000093','Q000094','Q000095','Q000096','Q000097']);
  assert.ok(registry.assets.filter(x=>x.layer==='background'&&x.questKeys.length>0).every(x=>!x.status.includes('Not connected')));
});

test('theme inventory distinguishes deployed background counts from total assets',()=>{
  const source=read('assets/js/dv03-visual-asset-registry.js');
  const context={window:{}};vm.runInNewContext(source,context);
  const registry=context.window.DV03_VISUAL_ASSET_REGISTRY;
  const count=theme=>({backgrounds:registry.assets.filter(x=>x.theme===theme&&x.layer==='background').length,total:registry.assets.filter(x=>x.theme===theme).length});
  assert.deepEqual(count('normal'),{backgrounds:27,total:36});
  assert.deepEqual(count('autumn'),{backgrounds:27,total:27});
  assert.deepEqual(count('halloween'),{backgrounds:27,total:28});
  assert.deepEqual(count('winter'),{backgrounds:27,total:27});
  assert.deepEqual(count('spring'),{backgrounds:27,total:27});
  assert.match(read('assets/js/operator-visual-assets.js'),/backgrounds\.length} backgrounds · \$\{themed\.length} total assets/);
});

test('DV03 registry includes deployed sky variants',()=>{
  const source=read('assets/js/dv03-visual-asset-registry.js');
  const context={window:{}};
  vm.runInNewContext(source,context);
  const registry=context.window.DV03_VISUAL_ASSET_REGISTRY;
  for(const file of ['DV03-SKY-BASE-NIGHT-MOON-FULL.png','DV03-SKY-BASE-NIGHT-MOON-CRESCENT.png','DV03-SKY-BASE-NIGHT-MOON-NEW.png','DV03-SKY-BASE-NIGHT-MOON-QUARTER.png','DV03-SKY-HALLOWEEN-NIGHT-WITCH.png','DV03-SKY-CHRISTMAS-NIGHT-SANTA.png']){
    const asset=registry.assets.find(x=>x.file===file);
    assert.ok(asset,`${file} should be registered`);
    assert.ok(fs.existsSync(asset.src.replace(/^\//,'')),`${file} should exist`);
  }
});

test('operator visual assets resolves current quest definitions at runtime and renders construction treatment',()=>{
  const js=read('assets/js/operator-visual-assets.js');
  const css=read('assets/css/operator-visual-assets.css');
  assert.doesNotMatch(js,/client\.from\('quest_definitions'\)/);
  assert.match(js,/questMetadata=new Map\(questCatalog\.map/);
  assert.match(js,/NOT CONNECTED TO A QUEST/);
  assert.match(js,/definition not found/);
  assert.match(js,/inactive/);
  assert.match(css,/\.badge\.construction/);
});

test('visual assets reuses Dictionary-style live quest search as a non-persistent mapping assistant',()=>{
  const html=read('operator/visual-assets/index.html'),js=read('assets/js/operator-visual-assets.js');
  assert.match(html,/operator\/config\.js\?v=20260928-bklg0238/);
  assert.match(js,/DV_OPERATOR_QUESTS_ENDPOINT/);
  assert.match(js,/JSON\.stringify\(\{action:'list'\}\)/);
  assert.match(js,/q\.quest_key,q\.name,q\.description,q\.quest_type,q\.target/);
  assert.match(js,/quest_type==='Destination'/);
  assert.match(js,/target:.*XP/);
  assert.match(js,/Active':'Inactive/);
  assert.match(js,/temporary reference and do not change the registry/);
  assert.doesNotMatch(js,/questDraftKeys.*localStorage\.setItem/);
});

test('BKLG-0183 harness cache-busts the Halloween registry update',()=>{
  const html=read('operator/visual-assets/index.html');
  assert.match(html,/dv03-visual-asset-registry\.js\?v=20261230-seasonal1/);
});

test('theme calendar partitions BASE around a fixed annual theme',()=>{
  const cal=require('../assets/js/dv03-theme-calendar.js');
  const halloween={id:'h',theme:'halloween',label:'Halloween',rule:cal.normalizeRule({mode:'fixed',startMonth:10,startDay:15,endMonth:10,endDay:31})};
  const result=cal.resolveCalendar(2026,[halloween]);
  assert.equal(result.valid,true);
  assert.deepEqual(result.rows.map(r=>[r.label,cal.iso(r.start),cal.iso(r.end)]),[
    ['BASE','2026-01-01','2026-10-14'],['Halloween','2026-10-15','2026-10-31'],['BASE','2026-11-01','2026-12-31']
  ]);
});

test('theme calendar UI accepts valid fixed MM-DD input and persists without overlap',()=>{
  const js=read('assets/js/operator-visual-assets.js');
  assert.match(js,/match\(\s*\/\^\(\\d\{2\}\)-\(\\d\{2\}\)\$\/\s*\)/);
  assert.match(js,/calendarRules=nextRules;saveCalendar\(\)/);
  assert.match(js,/same precedence overlap/i);
  assert.doesNotMatch(js,/match\(\/\^\(\\\\d\{2\}\)-\(\\\\d\{2\}\)\$\/\)/);
});

test('fixed annual dates support before and after offsets around the authored range',()=>{
  const cal=require('../assets/js/dv03-theme-calendar.js');
  const halloween={id:'h',theme:'halloween',label:'Halloween',rule:cal.normalizeRule({mode:'fixed',startMonth:10,startDay:31,endMonth:10,endDay:31,startOffset:-14,endOffset:0})};
  const resolved=cal.resolveRule(2026,halloween.rule);
  assert.equal(cal.iso(resolved.start),'2026-10-17');
  assert.equal(cal.iso(resolved.end),'2026-10-31');
  const result=cal.resolveCalendar(2026,[halloween]);
  assert.deepEqual(result.rows.map(r=>[r.label,cal.iso(r.start),cal.iso(r.end)]),[
    ['BASE','2026-01-01','2026-10-16'],['Halloween','2026-10-17','2026-10-31'],['BASE','2026-11-01','2026-12-31']
  ]);
});

test('fixed-date editor exposes offsets and passes them into normalized rules',()=>{
  const js=read('assets/js/operator-visual-assets.js');
  assert.match(js,/id="cal-before-wrap">Days before/);
  assert.match(js,/id="cal-after-wrap">Days after/);
  assert.match(js,/startOffset:-Math\.abs/);
  assert.match(js,/endOffset:Math\.abs/);
});

test('theme calendar splits a season around a higher-precedence holiday and restores it afterward',()=>{
  const cal=require('../assets/js/dv03-theme-calendar.js');
  const fixed=(id,theme,sM,sD,eM,eD)=>({id,theme,label:theme,rule:cal.normalizeRule({mode:'fixed',startMonth:sM,startDay:sD,endMonth:eM,endDay:eD})});
  const rules=[fixed('a','autumn',9,23,11,30),fixed('h','halloween',10,17,10,31)];
  const result=cal.resolveCalendar(2026,rules);
  assert.equal(result.valid,true);
  assert.deepEqual(result.rows.map(r=>[r.label,cal.iso(r.start),cal.iso(r.end),r.sourceRuleId]),[
    ['BASE','2026-01-01','2026-09-22',null],
    ['autumn','2026-09-23','2026-10-16','a'],
    ['halloween','2026-10-17','2026-10-31','h'],
    ['autumn','2026-11-01','2026-11-30','a'],
    ['BASE','2026-12-01','2026-12-31',null]
  ]);
  assert.equal(cal.themeForDate(2026,rules,'2026-10-18'),'halloween');
  assert.equal(cal.themeForDate(2026,rules,'2026-11-01'),'autumn');
});

test('theme calendar rejects same-precedence overlap and impossible fixed dates',()=>{
  const cal=require('../assets/js/dv03-theme-calendar.js');
  const fixed=(id,theme,sM,sD,eM,eD)=>({id,theme,label:theme,rule:cal.normalizeRule({mode:'fixed',startMonth:sM,startDay:sD,endMonth:eM,endDay:eD})});
  const rules=[fixed('a','autumn',9,15,10,20),fixed('w','winter',10,15,10,31)];
  const result=cal.resolveCalendar(2026,rules);
  assert.equal(result.valid,false);
  assert.deepEqual(result.conflicts,[['a','w']]);
  assert.equal(cal.themeForDate(2026,rules,'2026-10-18'),'normal');
  assert.throws(()=>cal.normalizeRule({mode:'fixed',startMonth:2,startDay:30,endMonth:3,endDay:1}),/Invalid fixed annual date/);
  assert.throws(()=>cal.normalizeRule({mode:'fixed',startMonth:10,startDay:15,endMonth:13,endDay:1}),/Invalid fixed annual date/);
  assert.throws(()=>cal.normalizeRule({mode:'fixed',startMonth:10,startDay:31,endMonth:10,endDay:15}),/must not precede/);
});

test('calendar conflict recovery edits authored rules and mutates storage only after successful save',()=>{
  const js=read('assets/js/operator-visual-assets.js');
  assert.match(js,/data-edit-rule/);
  assert.match(js,/data-delete-rule/);
  assert.match(js,/showCalendarEditor\(btn\.dataset\.editRule\)/);
  assert.match(js,/sourceRuleId/);
  assert.match(js,/const nextRules=existing\?calendarRules\.map/);
  const validation=js.indexOf('if(!test.valid)');
  const assignment=js.indexOf('calendarRules=nextRules',validation);
  const persistence=js.indexOf('saveCalendar()',assignment);
  assert.ok(validation>=0&&assignment>validation&&persistence>assignment);
  const cancel=js.match(/cal-cancel'[\s\S]{0,260}/)?.[0]||'';
  assert.doesNotMatch(cancel,/saveCalendar|calendarRules\s*=/);
});

test('theme calendar uses CalendarWindow-compatible NTH_WEEKDAY semantics for Thanksgiving',()=>{
  const cal=require('../assets/js/dv03-theme-calendar.js');
  const rule=cal.thanksgivingRule(0,0);
  assert.equal(cal.iso(cal.resolveRule(2026,rule).start),'2026-11-26');
  assert.equal(cal.iso(cal.resolveRule(2027,rule).start),'2027-11-25');
});

test('visual assets page exposes collapsible theme calendar and browser-draft warning',()=>{
  const html=read('operator/visual-assets/index.html');
  const js=read('assets/js/operator-visual-assets.js');
  assert.match(html,/Theme Calendar/);
  assert.match(html,/BASE automatically fills uncovered dates/);
  assert.match(html,/Holiday themes take precedence over seasons/);
  assert.match(html,/Unsaved edits stay in this browser/);
  assert.match(html,/dv03-theme-calendar\.js\?v=20260928-bklg0238/);
  assert.match(js,/dv03-theme-calendar-v1/);
  assert.match(js,/Calendar preview/);
});
