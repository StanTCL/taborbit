const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const elements={};function el(id){return elements[id]??={value:'',checked:false,hidden:false,textContent:'',listeners:{},addEventListener(k,f){this.listeners[k]=f},setAttribute(k,v){this[k]=v},querySelectorAll(){return buttons}};}
const buttons=[0,1,2,3,5,10].map(n=>Object.assign(el('preset'+n),{dataset:{delay:String(n)}}));
const store={},writes=[];let listener;const ctx=vm.createContext({document:{getElementById:el},chrome:{storage:{sync:{get:async d=>({...d,...store}),set:async patch=>{writes.push(patch);Object.assign(store,patch);listener(Object.fromEntries(Object.entries(patch).map(([k,v])=>[k,{newValue:v}])),'sync')}},onChanged:{addListener:f=>listener=f}}}});
const flush=()=>new Promise(r=>setImmediate(r));
(async()=>{vm.runInContext(fs.readFileSync('options.js','utf8'),ctx);await flush();assert.equal(el('delayValue').textContent,'2.0 s');for(const n of [2.5,3,3.5]){el('delaySeconds').value=n;el('delaySeconds').listeners.input();}assert.equal(writes.length,0);assert.equal(el('delayValue').textContent,'3.5 s');el('delaySeconds').listeners.change();await flush();assert.equal(store.delaySeconds,3.5);assert.equal(writes.length,1);el('delaySeconds').listeners.change();await flush();assert.equal(writes.length,1);buttons[1].listeners.click();await flush();assert.equal(store.delaySeconds,1);el('delayExact').value='7.3';el('delayExact').listeners.change();await flush();assert.equal(store.delaySeconds,7.5);el('deadZone').value=5;el('deadZone').listeners.input();assert.equal(writes.length,3);el('deadZone').listeners.change();await flush();assert.equal(store.deadZone,5);el('reset').listeners.click();await flush();assert.equal(store.delaySeconds,2);assert.equal(store.deadZone,1);assert.equal(el('delayValue').textContent,'2.0 s');assert.equal(writes.length,5);const evaluate=code=>vm.runInContext(code,ctx);
const exported=JSON.parse(evaluate("makeSettingsBackup({mode:'right',delaySeconds:3.5,secret:'never export'})"));
assert.equal(exported.settings.mode,'right');assert.equal(exported.settings.delaySeconds,3.5);assert.equal(Object.hasOwn(exported.settings,'secret'),false);
const parse=settings=>evaluate('parseSettingsBackup('+JSON.stringify(JSON.stringify({format:'taborbit-settings',version:1,settings}))+')');
for(const p of [{openerPlacement:'invalid'},{mode:'other'},{delaySeconds:1.2},{smartNew:'true'},{deadZone:-1},{clusterSize:20},{closeFocus:'invalid'},{permissions:['tabs']},JSON.parse('{"__proto__":{"polluted":true}}')])assert.throws(()=>parse(p));
assert.throws(()=>evaluate("parseSettingsBackup('not json')"));
assert.throws(()=>evaluate("parseSettingsBackup('x'.repeat(17000))"));
const file=el('backupFile'),restore=el('restoreBackup'),text=JSON.stringify({format:'taborbit-settings',version:1,settings:{mode:'right',delaySeconds:3.5,openerPlacement:'adjacent'}});
file.files=[{size:text.length,text:async()=>text}];
await file.listeners.change();assert.equal(restore.disabled,false);assert.equal(writes.length,5);
await restore.listeners.click();assert.equal(store.mode,'right');assert.equal(store.openerPlacement,'adjacent');assert.equal(store.delaySeconds,3.5);assert.equal(store.deadZone,1);assert.equal(writes.length,6);assert.equal(el('backupStatus').textContent,'Settings restored.');
file.files=[{size:100,text:async()=>'{broken'}];await file.listeners.change();assert.equal(restore.disabled,true);await restore.listeners.click();assert.equal(writes.length,6);
console.log('Settings backup: whitelist, invalid input, and explicit restore passed');
console.log('Settings mock: preview, commit, duplicate suppression, presets, rounding, tolerance and reset passed');})().catch(e=>{console.error(e);process.exitCode=1});
