import { test, expect } from '@playwright/test';
import { installPageGuards, personas, signIn, selectDriverByName } from './helpers.mjs';

test('BKLG-0089 deep-linked driver does not remain sticky after manual switching', async ({ page }) => {
  const assertNoPageFailures = installPageGuards(page);
  await signIn(page, personas.guardianMulti);

  const driverOne = page.locator('#driver-select option').filter({ hasText: '-MI Large History Test' }).first();
  const driverTwo = page.locator('#driver-select option').filter({ hasText: '-KS Single Drive Test' }).first();
  const driverOneId = await driverOne.getAttribute('value');
  const driverTwoId = await driverTwo.getAttribute('value');
  expect(driverOneId).toBeTruthy();
  expect(driverTwoId).toBeTruthy();

  await page.goto(`/log/?driver=${encodeURIComponent(driverOneId)}`);
  await expect(page.locator('#app-main')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('#driver-heading')).toHaveText('-MI Large History Test', { timeout: 20_000 });
  await expect(page.locator('#driver-select')).toHaveValue(driverOneId);
  expect(new URL(page.url()).searchParams.get('driver')).toBe(driverOneId);

  await selectDriverByName(page, '-KS Single Drive Test');
  await expect(page.locator('#driver-select')).toHaveValue(driverTwoId);
  expect(new URL(page.url()).searchParams.get('driver')).toBe(driverTwoId);

  await selectDriverByName(page, '-MI Large History Test');
  await expect(page.locator('#driver-select')).toHaveValue(driverOneId);
  expect(new URL(page.url()).searchParams.get('driver')).toBe(driverOneId);

  await selectDriverByName(page, '-KS Single Drive Test');
  await expect(page.locator('#driver-select')).toHaveValue(driverTwoId);
  expect(new URL(page.url()).searchParams.get('driver')).toBe(driverTwoId);

  assertNoPageFailures();
});

test('BKLG-0089 driver switching preserves an editDrive parameter until certification review consumes it', async ({ page }) => {
  const assertNoPageFailures = installPageGuards(page);
  await signIn(page, personas.guardianMulti);
  const first = page.locator('#driver-select option').filter({ hasText: '-MI Large History Test' }).first();
  const second = page.locator('#driver-select option').filter({ hasText: '-KS Single Drive Test' }).first();
  const firstId = await first.getAttribute('value');
  const secondId = await second.getAttribute('value');
  expect(firstId).toBeTruthy();
  expect(secondId).toBeTruthy();

  await page.goto(`/log/?driver=${encodeURIComponent(firstId)}&editDrive=nonexistent-bklg0089-fixture`);
  await expect(page.locator('#app-main')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('#driver-heading')).toHaveText('-MI Large History Test', { timeout: 20_000 });

  // The certification review handler is allowed to consume editDrive. If it has not yet
  // done so, a driver switch must not be the code path that removes it.
  const editBefore = new URL(page.url()).searchParams.get('editDrive');
  await selectDriverByName(page, '-KS Single Drive Test');
  expect(new URL(page.url()).searchParams.get('driver')).toBe(secondId);
  if (editBefore) expect(new URL(page.url()).searchParams.get('editDrive')).toBe(editBefore);

  assertNoPageFailures();
});

async function assertGaugeValues(page,driverName,payload){
  expect(payload.ok).toBe(true);
  const requirements=payload.license.targets[0].requirements;
  await expect(page.locator('#driver-heading')).toHaveText(driverName);
  for(const [kind,kpi] of [['MinimumPracticeHours','#kpi-hours'],['MinimumNightHours','#kpi-night']]){
    const actual=requirements.find(row=>row.requirement_type===kind)?.actual;
    expect(actual).not.toBeNull();expect(actual).not.toBeUndefined();
    const expected=(Math.round(Number(actual)*60)/60).toFixed(1)+' h';
    await expect(page.locator(kpi)).toHaveText(expected,{timeout:30_000});
  }
}

// Refresh the actual authenticated dashboard, clearing its cached read model.
// Avoid an extra document navigation, which can cancel the pending request.
async function assertQualifyingGauges(page,driverName,action){
  await expect(page.locator('#app-main')).toBeVisible({timeout:30_000});
  await selectDriverByName(page,driverName);
  const selected=await page.evaluate(()=>{
    const app=window.DV_LOG_APP,id=app.getDriverId();
    return {id,mode:app.getAccessMode(id),name:app.getModel().drivers.find(d=>d.id===id)?.display_name};
  });
  expect(selected.name).toBe(driverName);
  expect(selected.mode).toBe(action==='license_inspect'?'VIEW':'MANAGE');
  const observed=[];
  const logResponse=response=>{
    if(!response.url().endsWith('/functions/v1/profile-api'))return;
    try{const p=response.request().postDataJSON();observed.push({action:p?.action,driver_id:p?.driver_id,status:response.status()})}catch{}
  };
  page.on('response',logResponse);
  try{
    const [response]=await Promise.all([
      page.waitForResponse(response=>{
        if(!response.url().endsWith('/functions/v1/profile-api'))return false;
        try{const request=response.request().postDataJSON();return request?.action===action&&request?.driver_id===selected.id}catch{return false}
      },{timeout:45_000}),
      page.evaluate(async()=>{await window.DV_LOG_APP.refreshDashboard()})
    ]);
    expect(response.ok()).toBe(true);
    const payload=await response.json();
    if(action==='license_inspect')expect(payload.license.inspection_only).toBe(true);
    await assertGaugeValues(page,driverName,payload);
    return payload;
  }catch(error){
    throw new Error(`${driverName} / ${action}: ${error.message}; observed profile requests: ${JSON.stringify(observed)}`);
  }finally{page.off('response',logResponse)}
}

for(const [role,email,action] of [
  ['Operator',personas.operator,'license_inspect'],
  ['Driver',personas.driverOne,'license_overview'],
  ['Grown-up',personas.guardianMulti,'license_overview']
]){
  test('BKLG-0295 '+role+' reads qualifying gauges via the authorized contract',async({page})=>{
    test.setTimeout(120_000);
    await signIn(page,email);
    const mi=await assertQualifyingGauges(page,'-MI Large History Test',action);
    if(role==='Operator'){
      await expect(page.locator('#driver-select option:checked')).toContainText('View only');
      await assertQualifyingGauges(page,'-KS Single Drive Test',action);
      await selectDriverByName(page,'-MI Large History Test');
      await assertGaugeValues(page,'-MI Large History Test',mi);
    }
  });
}

test('BKLG-0295 unrelated customer cannot inspect or overview a different family driver',async({page})=>{
  await signIn(page,personas.operator);
  await expect(page.locator('#app-main')).toBeVisible({timeout:20_000});
  const id=await page.evaluate(()=>window.DV_LOG_APP.getModel().drivers.find(d=>d.display_name==='-MI Large History Test')?.id);
  expect(id).toBeTruthy();
  await signIn(page,personas.guardianSingle);
  await expect(page.locator('#app-main')).toBeVisible({timeout:20_000});
  const result=await page.evaluate(async driverId=>{
    const app=window.DV_LOG_APP;
    const {data:{session}}=await app.client.auth.getSession();
    const cfg=window.DV_APP_CONFIG;
    const responses=[];
    for(const action of ['license_overview','license_inspect']){
      const r=await fetch(cfg.supabaseUrl+'/functions/v1/profile-api',{method:'POST',headers:{'content-type':'application/json',apikey:cfg.publishableKey,authorization:'Bearer '+session.access_token},body:JSON.stringify({action,driver_id:driverId})});
      const data=await r.json();responses.push({ok:r.ok,returnedLicense:!!data.license});
    }
    return {present:app.getModel().drivers.some(d=>d.id===driverId),responses};
  },id);
  expect(result.present).toBe(false);
  expect(result.responses).toEqual([{ok:false,returnedLicense:false},{ok:false,returnedLicense:false}]);
});
