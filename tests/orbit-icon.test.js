const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {test}=require('node:test');
test('normal and manually paused toolbar icons are selected without changing the OFF badge',async()=>{
  const event={addListener(){}};
  let paused=false;
  const icons=[],badges=[];
  const chrome={
    tabs:{onActivated:event,onCreated:event,onMoved:event,onRemoved:event},
    windows:{onRemoved:event,onFocusChanged:event},
    storage:{sync:{get:async defaults=>({...defaults,paused})},onChanged:event},
    action:{onClicked:event,setIcon:async ({path})=>icons.push({...path}),setBadgeText:async ({text})=>badges.push(text),
      setBadgeBackgroundColor:async()=>{},setTitle:async()=>{}},
    commands:{onCommand:event},runtime:{onInstalled:event,onStartup:event,onMessage:event},
  };
  const ctx=vm.createContext({chrome,console,importScripts:()=>{}});
  vm.runInContext(fs.readFileSync('background.js','utf8'),ctx);
  for(paused of [false,true,false])await vm.runInContext('badge()',ctx);
  const normal={16:'icons/icon16.png',32:'icons/icon32.png'};
  assert.deepEqual(icons,[normal,{16:'icons/icon16-paused.png',32:'icons/icon32-paused.png'},normal]);
  assert.deepEqual(badges,['','OFF','']);
  const manifest=JSON.parse(fs.readFileSync('manifest.json','utf8'));
  assert.equal(manifest.action.default_icon[16],normal[16]);
  assert.equal(manifest.action.default_icon[32],normal[32]);
  for(const n of [16,32,48,128])assert.equal(manifest.icons[n],`icons/icon${n}.png`);
});
