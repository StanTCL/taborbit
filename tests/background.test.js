const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const handlers={},evt=n=>({addListener:f=>handlers[n]=f});let tabs=Array.from({length:9},(_,i)=>({id:i+1,index:i,windowId:1,active:i===4,pinned:false,groupId:-1}));let prefs={delaySeconds:0},creates=[],moves=[],sessionWrites=0;const timers=new Map();let seq=0;const session={};
const chrome={tabs:{get:async id=>({...tabs.find(t=>t.id===id)}),query:async q=>tabs.filter(t=>(q.windowId===undefined||t.windowId===q.windowId)&&(!q.active||t.active)).map(t=>({...t})),move:async(id,{index})=>{moves.push(id);const i=tabs.findIndex(t=>t.id===id);tabs.splice(index,0,tabs.splice(i,1)[0]);tabs.forEach((t,i)=>t.index=i);handlers.moved(id,{windowId:1,fromIndex:i,toIndex:index})},create:async opts=>{creates.push(opts);const t={id:101,index:opts.index,windowId:opts.windowId,active:true,pinned:false,groupId:-1};tabs.forEach(x=>x.active=false);tabs.splice(opts.index,0,t);tabs.forEach((x,i)=>x.index=i);handlers.created(t);handlers.activate({tabId:t.id,windowId:t.windowId});return t},onMoved:evt('moved'),onCreated:evt('created'),onActivated:evt('activate'),onRemoved:evt('remove')},windows:{get:async id=>({focused:id===1}),WINDOW_ID_NONE:-1,onFocusChanged:evt('focus'),onRemoved:evt('windowRemove')},storage:{sync:{get:async d=>({...d,...prefs}),set:async p=>Object.assign(prefs,p)},session:{get:async k=>({[k]:session[k]}),set:async data=>{if(Object.keys(data).some(key=>!/^last_tab_\d+$/.test(key)))sessionWrites++;Object.assign(session,data)},remove:async keys=>{for(const key of [].concat(keys))delete session[key]}},onChanged:evt('settings')},action:{onClicked:evt('click'),setBadgeText:async()=>{},setBadgeBackgroundColor:async()=>{},setTitle:async()=>{}},commands:{onCommand:evt('command')},runtime:{onInstalled:evt('install'),onStartup:evt('startup')}};
function launchWorker(){const ctx=vm.createContext({chrome,console,setTimeout:f=>{timers.set(++seq,f);return seq},clearTimeout:id=>timers.delete(id)});ctx.importScripts=f=>vm.runInContext(fs.readFileSync(f,'utf8'),ctx);vm.runInContext(fs.readFileSync('background.js','utf8'),ctx);}
launchWorker();
const flush=()=>new Promise(r=>setImmediate(r));async function settle(){await flush();await flush();}async function fire(){for(const [id,f] of [...timers]){timers.delete(id);f()}await settle();}async function activate(id){tabs.forEach(t=>t.active=t.id===id);handlers.activate({tabId:id,windowId:1});await settle();}
(async()=>{await activate(4);await fire();assert.equal(moves.length,0);await activate(6);await fire();assert.equal(moves.length,0);await activate(9);await fire();assert.deepEqual(moves,[9]);assert.equal(tabs[4].id,9);assert.equal(sessionWrites,0);await activate(1);await activate(9);await fire();assert.deepEqual(moves,[9]);await activate(1);handlers.activate({tabId:99,windowId:2});await settle();await fire();assert.deepEqual(moves,[9,1]);await activate(8);handlers.focus(-1);await settle();await fire();assert.deepEqual(moves,[9,1]);prefs.paused=true;await activate(2);await fire();assert.deepEqual(moves,[9,1]);prefs.paused=false; prefs.delaySeconds=5; const newTab={id:50,index:tabs.length,windowId:1,active:true,pinned:false,groupId:-1};tabs.forEach(t=>t.active=false);tabs.push(newTab);handlers.created(newTab);handlers.activate({tabId:50,windowId:1});await settle();await fire();assert.equal(moves.at(-1),50);assert.equal(tabs[5].id,50);const before=moves.length;const bg={id:51,index:tabs.length,windowId:1,active:false,pinned:false,groupId:-1};tabs.push(bg);handlers.created(bg);await settle();await fire();assert.equal(moves.length,before);handlers.command('new-centred-tab');await settle();await fire();assert.equal(creates.length,1);assert.equal(creates[0].index,6);assert.equal(moves.length,before);const last=moves.length;handlers.moved(101,{windowId:1,toIndex:6});await activate(101);await fire();assert.equal(moves.length,last);await activate(2);await fire();const undoCount=moves.length;handlers.command('undo-move');await settle();assert.equal(moves.length,undoCount+1);handlers.startup();await activate(8);await fire();assert.equal(moves.length,undoCount+1);launchWorker(); prefs={delaySeconds:0,centreStyle:'smart',cooldownSeconds:0};
await activate(4);await fire();assert.equal(session.focus_1[4].count,1);
launchWorker();await activate(6);await fire();
assert.equal(session.focus_1[4].count,1);assert.equal(session.focus_1[6].count,1);
assert.equal(session.focus_2,undefined);
handlers.windowRemove(1);await settle();assert.equal(session.focus_1,undefined);
console.log('Smart Focus survives worker restart and is cleared on window close');
// Explicit Smart Focus new-tab placement is independent of the regular arrangement.
timers.clear();
tabs=Array.from({length:9},(_,i)=>({id:i+1,index:i,windowId:1,active:i===0,pinned:false,groupId:-1}));
launchWorker();
prefs={mode:'right',delaySeconds:0,deadZone:0,newPlacement:'smart',instantNew:true,cooldownSeconds:0};
await activate(9);await fire();assert.equal(session.focus_1[9].count,1);
await activate(2);await fire();assert.equal(session.focus_1[2].count,1);
assert.equal(tabs.at(-1).id,2,"ordinary activation still follows the right arrangement");
tabs.sort((a,b)=>a.id-b.id);tabs.forEach((t,i)=>{t.index=i;t.active=false;});
session.focus_1={2:{at:Date.now(),count:10,parent:null}};
const smartTab={id:52,index:tabs.length,windowId:1,active:true,pinned:false,groupId:-1,openerTabId:2};
tabs.push(smartTab);handlers.created(smartTab);handlers.activate({tabId:52,windowId:1});await settle();await fire();
assert.equal(tabs.findIndex(t=>t.id===52),4,"explicit Smart Focus chooses the opener-weighted middle, not the right edge or stable middle");
const beforeDuplicate=moves.length;
handlers.focus(1);await settle();await fire();
assert.equal(moves.length,beforeDuplicate,"a duplicate focus event does not move the freshly placed tab again");
assert.equal(tabs.findIndex(t=>t.id===52),4,"the foreground tab is not moved back to Right");
await activate(3);await fire();await activate(52);await fire();
assert.equal(tabs.at(-1).id,52,"returning after a real tab switch uses the ordinary Right arrangement");
const normalTab={id:53,index:tabs.length,windowId:1,active:true,pinned:false,groupId:-1,openerTabId:2};
prefs.smartNew=false;tabs.forEach(t=>t.active=false);tabs.push(normalTab);
const writesBeforeDisabled=sessionWrites;
handlers.created(normalTab);handlers.activate({tabId:53,windowId:1});await settle();await fire();
assert.equal(tabs.at(-1).id,53,"disabled smart placement follows ordinary arrangement");
assert.equal(sessionWrites,writesBeforeDisabled,"disabled smart placement does not collect a working set");
console.log('Explicit Smart Focus placement uses opener-aware scoring while ordinary visits keep their selected arrangement');
// New-tab Front and Back are independent of regular arrangement and respect boundaries.
for(const [placement,ordinary,insertAt,expected] of [['left','right',3,1],['right','left',1,3]]){
  timers.clear();
  tabs=Array.from({length:7},(_,i)=>({id:200+i,index:i,windowId:1,active:false,pinned:i===0,groupId:i>=3&&i<=4?10:-1}));
  const newTab={id:250,index:insertAt,windowId:1,active:true,pinned:false,groupId:-1};
  tabs.splice(insertAt,0,newTab); tabs.forEach((t,i)=>t.index=i);
  launchWorker(); prefs={mode:ordinary,newPlacement:placement,delaySeconds:0,instantNew:true,cooldownSeconds:0};
  handlers.created(newTab);handlers.activate({tabId:250,windowId:1});await settle();await fire();
  assert.equal(tabs[expected].id,250,"new tab follows explicit placement rather than ordinary arrangement");
  assert.equal(tabs[0].id,200,"pinned tab stays at the front");
  assert.deepEqual(tabs.slice(4,6).map(t=>t.id),[203,204],"group stays in place");
}
console.log('Explicit Front and Back stay inside the eligible tab section');
// Only known openers use the independent foreground placement rule.
for(const [parent,override,insertAt,expected] of [[301,'left',4,1],[undefined,'left',2,5],[301,'inherit',2,5],[301,'native',3,3]]){
  timers.clear();
  tabs=Array.from({length:5},(_,i)=>({id:300+i,index:i,windowId:1,active:false,pinned:i===0,groupId:-1}));
  const t={id:350,index:insertAt,windowId:1,active:true,pinned:false,groupId:-1,openerTabId:parent};
  tabs.splice(insertAt,0,t);tabs.forEach((tab,i)=>tab.index=i);
  launchWorker();prefs={mode:'centre',newPlacement:'right',openerPlacement:override,delaySeconds:0,deadZone:0};
  handlers.created(t);handlers.activate({tabId:t.id,windowId:1});await settle();await fire();
  assert.equal(tabs[expected].id,t.id,"choose rule based on whether a real opener is known");
  assert.equal(tabs[0].id,300,"leave pinned prefix alone");
}
console.log('Distinct opener placement, fallback and untouched native placement passed');
console.log('Manual protection, undo and startup suppression passed');console.log('New foreground, background and direct creation passed');console.log('Background mock: adjacent no-op, distant single move, no stable arrangement-cache writes, stale activation, background window, focus loss and pause passed');})().catch(e=>{console.error(e);process.exitCode=1});
