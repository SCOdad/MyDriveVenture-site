const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
 try{
 const page=await browser.newPage();let calls=[],outcome='SAVED';
 await page.route('**/*',async route=>{
 const u=new URL(route.request().url());
 if(u.pathname==='/join/')return route.fulfill({contentType:'text/html',body:fs.readFileSync('join/index.html','utf8')});
 if(u.pathname==='/assets/js/join-v2.js')return route.fulfill({contentType:'application/javascript',body:fs.readFileSync('assets/js/join-v2.js','utf8')});
 if(u.pathname==='/assets/js/environment-config.js')return route.fulfill({contentType:'application/javascript',body:"window.DV_ENVIRONMENT_CONFIG={name:'dev',supabaseUrl:location.origin,functionUrl:()=>'/signup'}"});
 if(u.pathname!=='/signup')return route.abort();
 const req=route.request().postDataJSON();
 if(req.action==='view')return route.fulfill({json:{ok:true}});
 calls.push(req);
 return route.fulfill({status:outcome?409:200,json:outcome?{ok:false,error:outcome,code:outcome}:{ok:true}});
 });
 const signup=async(email)=>{
 await page.fill('[name=name]','Synthetic');
 await page.fill('[name=email]',email);
 await page.click('#acquisition-v2-submit');
 await page.waitForSelector(outcome?'#acquisition-v2-message.error':'#acquisition-v2-success:visible',{timeout:3000});
 };
 await page.goto('https://fixture.invalid/join/');
 await signup('a@example.invalid');
 assert.equal(await page.locator('a[href="/log/"]').count(),1);
 await page.reload();outcome='FLOW_CONFLICT';await signup('b@example.invalid');
 assert.equal(calls[1].flow_id,calls[0].flow_id);
 page.once('dialog',d=>d.accept());
 await page.getByText('Start a separate registration',{exact:true}).click();
 assert.equal(calls.length,2);
 outcome='';await signup('b@example.invalid');
 assert.notEqual(calls[2].flow_id,calls[0].flow_id);
 console.log('PASS saved recovery, reload, conflict, explicit restart, success');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});