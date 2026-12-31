import {test,expect} from '@playwright/test';
import fs from 'node:fs';

// Use the real route markup and stylesheet order, isolated from auth/network data.
const html=fs.readFileSync(new URL('../../log/index.html',import.meta.url),'utf8')
  .replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,'')
  .replace('id="app-main" class="app-hidden"','id="app-main"');

for(const width of [320,390,430,760,761,768,1280]){
  test(`DV03 visible hero composition at ${width}px`,async({page})=>{
    await page.setViewportSize({width,height:900});
    await page.route('**/log/',route=>route.fulfill({contentType:'text/html',body:html}));
    await page.goto('/log/');
    const hero=page.locator('#dv03-hero');
    await expect(hero).toBeVisible();
    await expect.poll(()=>hero.evaluate(e=>e.complete&&e.naturalWidth)).toBe(1536);
    // Parker plus synthetic custom derivatives spanning the validator's accepted bounds.
    // These fixtures contain no private photographs or production driver data.
    for(const bounds of [[13,519,456,1024],[8,470,500,1024],[32,560,420,1024]]){
      if(bounds[1]!==519)await hero.evaluate(async(e,b)=>{
        const c=document.createElement('canvas');c.width=1536;c.height=1024;
        const x=c.getContext('2d');x.fillStyle='#f8ba20';x.fillRect(b[0],b[1],b[2]-b[0],b[3]-b[1]);
        e.src=c.toDataURL();e.dataset.dvHeroSource='custom';await e.decode();
      },bounds);
      const geometry=await hero.evaluate((e,b)=>{
        const s=getComputedStyle(e),r=e.getBoundingClientRect();
        const layer=e.parentElement.getBoundingClientRect();
        const scale=(s.objectFit==='cover'?Math.max:Math.min)(r.width/e.naturalWidth,r.height/e.naturalHeight);
        // Both the approved old desktop and new mobile use left/bottom object positioning.
        const left=r.left+b[0]*scale,top=r.bottom-(e.naturalHeight-b[1])*scale;
        const right=r.left+b[2]*scale,bottom=r.bottom;
        return {fit:s.objectFit,left:left-layer.left,top:top-layer.top,
          visibleHeight:(Math.min(bottom,layer.bottom)-Math.max(top,layer.top))/layer.height,
          visibleWidth:(right-left)/layer.width,layerWidth:layer.width,
          boxWidth:r.width,boxHeight:r.height,layerHeight:layer.height,
          overflow:document.documentElement.scrollWidth-innerWidth};
      },bounds);
      expect(geometry.overflow).toBeLessThanOrEqual(0);
      if(width<=760){
        expect(geometry.fit).toBe('contain');
        expect(geometry.visibleHeight).toBeGreaterThan(.77);
        expect(geometry.visibleHeight).toBeLessThan(.96);
        expect(geometry.top).toBeGreaterThanOrEqual(0);
        expect(geometry.left).toBeGreaterThanOrEqual(0);
        expect(geometry.visibleWidth).toBeLessThan(.60);
      }else{
        // Preserve the existing desktop box/cover composition exactly.
        expect(geometry.fit).toBe('cover');
        expect(geometry.boxWidth).toBeCloseTo(geometry.layerWidth,0);
        expect(geometry.boxHeight).toBeCloseTo(geometry.layerHeight,0);
      }
    }
  });
}

// Test the genuine operator markup and scripts with an isolated synthetic operator.
// No login, shared-calendar mutation, or production data is involved.
const composerHtml=fs.readFileSync(new URL('../../operator/visual-assets/index.html',import.meta.url),'utf8')
  .replace(/<script\b[^>]*src="[^"]*(?:supabase-js|environment-config\.js|\/log\/config\.js|\/operator\/config\.js)[^"]*"[^>]*><\/script>/g,'');
const composerGeometry=(el)=>{
  const s=getComputedStyle(el),r=el.getBoundingClientRect(),layer=el.parentElement.getBoundingClientRect();
  const scale=(s.objectFit==='cover'?Math.max:Math.min)(r.width/el.naturalWidth,r.height/el.naturalHeight);
  const top=r.bottom-505*scale;
  return {fit:s.objectFit,position:s.objectPosition,layerHeight:layer.height,boxHeight:r.height,
    visibleHeight:(Math.min(r.bottom,layer.bottom)-Math.max(top,layer.top))/layer.height,
    relativeLeft:(r.left-layer.left)/layer.width,relativeBottom:(layer.bottom-r.bottom)/layer.height};
};
for(const width of [390,760,761,1280]){
  test(`DV03 operator composer matches driver windshield geometry at ${width}px`,async({page})=>{
    await page.setViewportSize({width,height:900});
    await page.route('**/log/',route=>route.fulfill({contentType:'text/html',body:html}));
    await page.goto('/log/');
    const driverHero=page.locator('#dv03-hero');
    await expect.poll(()=>driverHero.evaluate(e=>e.complete&&e.naturalWidth)).toBe(1536);
    const driver=await driverHero.evaluate(composerGeometry);
    await page.addInitScript(()=>{
      const client={
        auth:{getSession:async()=>({data:{session:{access_token:'synthetic-fixture'}}})},
        rpc:async()=>({data:{ok:true,is_operator:true}}),
        functions:{invoke:async(_,opts)=>{if(opts.method!=='GET')throw Error('read-only fixture');return {data:{ok:true,exists:true,version:1,rules:[]}}}}
      };
      window.DV_APP_CONFIG={supabaseUrl:'fixture',publishableKey:'fixture'};
      window.DV_SUPABASE_CLIENT=client;window.supabase={createClient:()=>client};
      window.DV_OPERATOR_QUESTS_ENDPOINT='/fixture/operator-quests';
    });
    await page.route('**/fixture/operator-quests',route=>route.fulfill({json:{ok:true,quests:[]}}));
    await page.route('**/operator/visual-assets/',route=>route.fulfill({contentType:'text/html',body:composerHtml}));
    await page.goto('/operator/visual-assets/');
    const stage=page.locator('#composer-stage');
    const windshield=stage.locator('.stage-windshield');
    const hero=stage.locator('img.hero');
    const background=stage.locator('img.background');
    const cockpit=stage.locator('img.cockpit');
    const sign=stage.locator('.stage-sign');
    const signChoice=page.locator('[data-composer-layer="sign"]');
    const backgroundChoice=page.locator('[data-composer-layer="background"]');
    const cockpitChoice=page.locator('[data-composer-layer="cockpit"]');
    const hudChoice=page.locator('[data-composer-layer="hud"]');
    const hud=stage.locator('.stage-hud');
    await expect(stage).toBeVisible();
    for(const label of ['BASE · Park','Winter · Coffee Shop','BASE · Coffee Shop','BASE · Church','Spring · Park']){
      await backgroundChoice.selectOption({label});
      await expect.poll(()=>background.evaluate(e=>e.complete&&e.naturalWidth>0)).toBe(true);
      await expect.poll(()=>hero.evaluate(e=>e.complete&&e.naturalWidth)).toBe(1536);
      const actual=await hero.evaluate(composerGeometry);
      expect(actual.fit).toBe(driver.fit);
      expect(actual.position).toBe(driver.position);
      expect(actual.layerHeight).toBeCloseTo(driver.layerHeight,0);
      expect(actual.boxHeight/actual.layerHeight).toBeCloseTo(driver.boxHeight/driver.layerHeight,3);
      expect(actual.relativeLeft).toBeCloseTo(driver.relativeLeft,3);
      expect(actual.relativeBottom).toBeCloseTo(driver.relativeBottom,3);
      // Operator panel is slightly narrower than the driver shell at non-capped widths.
      expect(Math.abs(actual.visibleHeight-driver.visibleHeight)).toBeLessThan(.08);
      expect(await cockpit.evaluate(e=>getComputedStyle(e).objectFit)).toBe('cover');
      expect(await background.evaluate(e=>getComputedStyle(e).objectFit)).toBe('cover');
      const w=await windshield.boundingBox(),s=await sign.boundingBox();
      expect(s.y).toBeGreaterThanOrEqual(w.y+w.height);
      expect(s.x).toBeGreaterThanOrEqual(w.x);
      expect(s.x+s.width).toBeLessThanOrEqual(w.x+w.width+1);
      expect(await stage.locator('.stage-windshield .stage-hud').count()).toBe(0);
    }
    await backgroundChoice.selectOption({label:'BASE · Deli'});
    await expect(hud).toBeVisible();
    await cockpitChoice.selectOption('');
    await expect(windshield).toHaveClass(/stage-artwork/);
    await expect(cockpit).toHaveCount(0);
    await expect.poll(()=>background.evaluate(e=>e.complete&&e.naturalWidth>0)).toBe(true);
    const artwork=await windshield.boundingBox();
    expect(artwork.width/artwork.height).toBeCloseTo(16/9,2);
    expect(await background.evaluate(e=>getComputedStyle(e).objectFit)).toBe('contain');
    await expect(hud).toBeVisible();
    await hudChoice.selectOption('');
    await expect(hud).toHaveCount(0);
    await expect(windshield).toHaveClass(/stage-artwork/);
    await cockpitChoice.selectOption({label:'BASE · DV03 Cockpit Frame'});
    await expect(windshield).not.toHaveClass(/stage-artwork/);
    await expect(hud).toHaveCount(0);
    await hudChoice.selectOption({label:'BASE · DV03 HUD'});
    await expect(hud).toBeVisible();
    const resumed=await windshield.boundingBox();
    expect(resumed.height).toBeCloseTo(driver.layerHeight+5,0);
    await signChoice.selectOption('');
    await expect(sign).toHaveCount(0);
    await expect(hero).toBeVisible();
    // Neither stage nor its sign introduces horizontal overflow.
    expect(await stage.evaluate(e=>e.scrollWidth-e.clientWidth)).toBeLessThanOrEqual(1);
  });
}
