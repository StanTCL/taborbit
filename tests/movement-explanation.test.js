const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {test}=require('node:test');
const worker=fs.readFileSync('background.js','utf8');
const order=fs.readFileSync('order.js','utf8');
const popup=fs.readFileSync('popup.js','utf8');
const event=()=>({addListener(fn){this.listener=fn}});
function fixture(){
  const tabs=[1,2,3,4,5].map((id,index)=>({id,index,windowId:1,active:id===3,groupId:-1,pinned:false}));
  const foreground={focused:true},prefs={delaySeconds:2};
  let changes=0,timed;
  const c={runtime:{id:'self',onMessage:event(),onInstalled:event(),onStartup:event()},
    storage:{sync:{get:async defaults=>({...defaults,...prefs}),set:async()=>changes++},
      session:{get:async()=>({}),set:async()=>changes++,remove:async()=>changes++},
      onChanged:event()},
    action:{onClicked:event()},commands:{onCommand:event()},
    windows:{get:async()=>foreground,onFocusChanged:event(),onRemoved:event(),WINDOW_ID_NONE:-1},
    tabs:{get:async id=>tabs.find(t=>t.id===id),query:async args=>tabs.filter(t=>!args.active||t.active),onCreated:event(),onActivated:event(),onRemoved:event(),onMoved:event()}};
  const ctx=vm.createContext({chrome:c,console,importScripts:()=>vm.runInContext(order,ctx),setTimeout:fn=>{timed=fn;return 1},clearTimeout:()=>{timed=null}});
  vm.runInContext(worker,ctx);
  const run=code=>vm.runInContext(code,ctx);
  const read=(from='self')=>new Promise(resolve=>{const pending=c.runtime.onMessage.listener({action:'movement-reason'},{id:from},r=>resolve(r.reason));if(!pending)resolve(undefined);});
  return {tabs,foreground,prefs,run,read,timer:async()=>{timed();await run('queue');},changes:()=>changes};
}
test('reports live paused, pinned and grouped protection without writing settings',async()=>{
  const f=fixture(),t=f.tabs[2];
  f.prefs.paused=true;assert.equal(await f.read(),'paused');
  f.prefs.paused=false;t.pinned=true;assert.equal(await f.read(),'pinned');
  t.pinned=false;t.groupId=7;f.prefs.skipGrouped=true;assert.equal(await f.read(),'grouped');
  assert.equal(await f.read('not-self'),undefined);
  assert.equal(f.changes(),0);
});
test('reports a scheduled focus delay then the actual centre tolerance result',async()=>{
  const f=fixture();await f.run('schedule(3,1)');assert.equal(await f.read(),'waiting');
  await f.timer();assert.equal(await f.read(),'tolerance');assert.equal(f.changes(),0);
});
test('never leaks another tab, another window, or invalidated decision',async()=>{
  const f=fixture();await f.run('schedule(3,1)');await f.timer();
  f.tabs[2].active=false;f.tabs[1].active=true;assert.equal(await f.read(),'unknown');
  f.tabs[2].active=true;f.tabs[1].active=false;f.tabs[2].windowId=2;assert.equal(await f.read(),'unknown');
  f.tabs[2].windowId=1;f.foreground.focused=false;assert.equal(await f.read(),'unknown');
  f.foreground.focused=true;f.run('cancel()');assert.equal(await f.read(),'unknown');
});
test('popup renders results independently from command status and can recheck',async()=>{
  const els={};const element=id=>els[id]??={textContent:''};
  let reason='pinned';
  const ctx=vm.createContext({document:{getElementById:element,querySelector:()=>element('refresh-movement-reason')},
    chrome:{storage:{sync:{get:async d=>d},onChanged:event()},runtime:{sendMessage:async()=>({ok:true,reason})}}});
  vm.runInContext(popup,ctx);await new Promise(resolve=>setImmediate(resolve));
  assert.equal(element('movement-reason').textContent,'Pinned tabs stay where they are.');
  reason='tolerance';await element('refresh-movement-reason').onclick();
  assert.equal(element('movement-reason').textContent,'Already within centre tolerance.');
  assert.equal(element('status').textContent,'');
  reason='unknown_unexpected';await element('refresh-movement-reason').onclick();
  assert.equal(element('movement-reason').textContent,'No recent decision for this tab.');
});
