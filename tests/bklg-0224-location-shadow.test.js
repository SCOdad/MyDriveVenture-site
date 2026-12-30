const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'assets/js/environment-config.js'), 'utf8');
function boot(hostname, pathname) {
  const scripts = [];
  const document = { createElement: () => ({dataset:{}}), querySelector: () => null, head: {appendChild: script => scripts.push(script.src)} };
  const window = {location:{hostname,pathname}};
  vm.runInNewContext(source,{window, document, URL});
  return {scripts, env:window.DV_ENVIRONMENT_CONFIG};
}
test('BKLG-0224 dashboard no longer loads experimental location collector; weather loader is unchanged', () => {
  for (const [host,name] of [['mydriveventure.com','prod'],['mydriveventure-dev.pages.dev','dev']]) {
    const result=boot(host,'/log/');
    assert.equal(result.env.name,name);
    assert.deepEqual(result.scripts,['/assets/js/weather-context-shadow.js?v=20260926-0100-lateinit2']);
  }
  assert.equal(fs.existsSync(path.join(root,'assets/js/location-shadow.js')), false);
});
test('geolocation is denied and onboarding tracking is unchanged', () => {
  assert.match(fs.readFileSync(path.join(root,'_headers'),'utf8'),/Permissions-Policy: camera=\(\), microphone=\(\), geolocation=\(\)/);
  assert.deepEqual(boot('mydriveventure.com','/join/').scripts,['/assets/js/meta-pixel.js?v=20260915-bklg0190']);
  assert.deepEqual(boot('mydriveventure-dev.pages.dev','/join/').scripts,[]);
});
test('no active frontend source references the retired experiment', () => {
  const skip = new Set(['.git','.github','node_modules','tests','docs']);
  function walk(dir) {
    for (const entry of fs.readdirSync(dir,{withFileTypes:true})) {
      if (skip.has(entry.name)) continue;
      const file=path.join(dir,entry.name);
      if (entry.isDirectory()) walk(file);
      else if (/\.(html|js|mjs|ts)$/.test(entry.name)) {
        assert.doesNotMatch(fs.readFileSync(file,'utf8'),/browser-location-snapshot|browser_location_snapshots|location-shadow\.js|dvLocationShadow|dv-location-shadow/,file);
      }
    }
  }
  walk(root);
});
