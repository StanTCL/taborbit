const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const flush=()=>new Promise(r=>setImmediate(r));
const settle=async()=>{await flush();await flush();};
const noopEvent={addListener(){}};
function fixture(){
  const session={}, events={}, moves=[], timers=new Map();
  const event=n=>({addListener:f=>events[n]=f});
  let focused=1,seq=0;
  const prefs={mode:'right',delaySeconds:0,deadZone:0,cooldownSeconds:0,manualProtect:false};
  const windows=new Map([1,2].map(w=>[w,Array.from({length:7},(_,i)=>({
    id:w*100+i,windowId:w,index:i,active:i===0,pinned:false,groupId:-1
  }))]));
  function find(id){for(const row of windows.values()){const tab=row.find(t=>t.id===id);if(tab)return tab;}throw Error('Missing tab');}
  const chrome={
    tabs:{
      get:async id=>({...find(id)}),
      query:async q=>{
        const rows=q.lastFocusedWindow?[windows.get(focused)??[]]:q.windowId?[windows.get(q.windowId)??[]]:[...windows.values()];
        return rows.flat().filter(t=>!q.active||t.active).map(t=>({...t}));
      },
      move:async(id,{index})=>{
        const tab=find(id),row=windows.get(tab.windowId),from=tab.index;
        moves.push([id,index]);
        row.splice(index,0,row.splice(from,1)[0]);
        row.forEach((t,i)=>t.index=i);
        events.moved(id,{windowId:tab.windowId,fromIndex:from,toIndex:index});
      },
      onActivated:event('activate'),onCreated:event('create'),onMoved:event('moved'),onRemoved:event('remove'),
    },
    windows:{
      get:async id=>{if(!windows.has(id))throw Error('Missing window');return {focused:id===focused};},
      WINDOW_ID_NONE:-1,onFocusChanged:event('focus'),onRemoved:event('windowRemove'),
    },
    storage:{
      sync:{get:async d=>({...d,...prefs}),set:async x=>Object.assign(prefs,x)},
      session:{get:async k=>({[k]:session[k]}),set:async x=>Object.assign(session,x),remove:async keys=>[].concat(keys).forEach(k=>delete session[k])},
      onChanged:event('settings'),
    },
    action:{onClicked:noopEvent,setBadgeText:async()=>{},setBadgeBackgroundColor:async()=>{},setTitle:async()=>{}},
    runtime:{id:'self',onInstalled:noopEvent,onStartup:noopEvent,onMessage:event('message')},
    commands:{onCommand:noopEvent},
  };
  function launch(){
    timers.clear();
    const ctx=vm.createContext({
      chrome,console,setTimeout:f=>(timers.set(++seq,f),seq),clearTimeout:id=>timers.delete(id)
    });
    ctx.importScripts=file=>vm.runInContext(fs.readFileSync(file,'utf8'),ctx);
    vm.runInContext(fs.readFileSync('background.js','utf8'),ctx);
  }
  launch();
  async function activate(id){
    const tab=find(id);
    for(const t of windows.get(tab.windowId))t.active=t===tab;
    events.activate({tabId:id,windowId:tab.windowId});
    await settle();
  }
  async function fire(){
    for(const [id,f] of [...timers])if(timers.delete(id)) f();
    await settle();
  }
  function message(action,windowId,rule,sender='self',extra={}){
    return new Promise(resolve=>{
      if(!events.message({action,windowId,rule,...extra},{id:sender},resolve))resolve(undefined);
    });
  }
  return {session,windows,moves,prefs,activate,fire,message,find,
    restart:async()=>{launch();await settle();},
    focus:async w=>{focused=w;events.focus(w);await settle();},
    close:async w=>{windows.delete(w);events.windowRemove(w);await settle();},
  };
}

(async()=>{
  const f=fixture();
  assert.equal((await f.message('read-window-rule',1)).rule,'inherit');
  assert.equal((await f.message('set-window-rule',1,'smart')).rule,'smart');
  assert.equal(f.prefs.mode,'right','per-window write does not affect default arrangement');
  assert.equal(f.session.window_rule_1,'smart');
  await f.activate(106);await f.fire();
  assert.equal(f.find(106).index,3,'Smart Focus places selected tab near the centre only in window 1');
  const before=f.moves.length;
  await f.focus(2);await f.activate(201);await f.fire();
  assert.equal(f.find(201).index,6,'window 2 inherits the global Right arrangement');
  assert.equal(f.moves.length,before+1);
  assert.equal((await f.message('set-window-rule',1,'left')).ok,false,'cannot target an unfocused window');
  assert.equal(await f.message('set-window-rule',2,'left','other'),undefined,'only TabOrbit may change a rule');
  assert.equal((await f.message('set-window-rule',2,'invalid')).ok,false);
  await f.message('set-window-rule',2,'untouched');
  await f.activate(203);await f.fire();
  assert.equal(f.moves.length,before+1,'untouched windows are not arranged');
  await f.restart();
  assert.equal((await f.message('read-window-rule',2)).rule,'untouched','window rule survives worker restart');
  await f.activate(204);await f.fire();
  assert.equal(f.moves.length,before+1);
  const explicit=await f.message('move',2,null,'self',{position:'left'});
  assert.equal(explicit.moved,true,'explicit move is available while automatic arrangement is disabled');
  assert.equal(f.find(204).index,0);
  await f.message('undo',2);
  assert.notEqual(f.find(204).index,0,'undo still works for a user-requested move');
  await f.message('set-window-rule',2,'inherit');
  assert.equal(f.session.window_rule_2,undefined);
  await f.activate(205);await f.fire();
  assert.equal(f.find(205).index,6,'reset resumes inheritance');
  await f.message('set-window-rule',2,'left');
  f.prefs.paused=true;await f.activate(206);await f.fire();
  assert.notEqual(f.find(206).index,0,'global pause takes precedence over explicit window arrangement');
  await f.close(2);
  assert.equal(f.session.window_rule_2,undefined,'closing removes a window rule');
  assert.equal(f.session.window_rule_1,'smart','closing one window keeps other rules');

  const both=fixture();
  await both.message('set-window-rule',1,'left');
  both.session.timedPauseUntil=Date.now()+60_000;
  await both.activate(106);await both.fire();
  assert.equal((await both.message('movement-reason',1)).reason,'timed-pause');
  assert.equal(both.find(106).index,6,'timed pause suppresses the per-window Front rule');
  both.session.timedPauseUntil=Date.now()-1;
  await both.activate(105);await both.fire();
  assert.equal(both.find(105).index,0,'expiry resumes the per-window rule');
  await both.message('set-window-rule',1,'untouched');
  await both.activate(104);await both.fire();
  assert.notEqual(both.find(104).index,0,'untouched remains in force after timer expiry');
  assert.equal((await both.message('movement-reason',1)).reason,'window-untouched');

  const p=fixture();
  p.windows.get(1)[0].pinned=true;
  p.windows.get(1)[3].groupId=7;p.windows.get(1)[4].groupId=7;
  await p.message('set-window-rule',1,'left');
  await p.activate(102);await p.fire();
  assert.equal(p.find(102).index,1,'per-window Front does not cross a pin or group boundary');
  p.prefs.skipGrouped=true;
  await p.activate(104);await p.fire();
  assert.equal(p.find(104).index,4,'Skip grouped tabs still protects grouped tabs');
  await p.activate(100);await p.fire();
  assert.equal(p.find(100).index,0,'pinned tab remains in place');

  const html=fs.readFileSync('popup.html','utf8');
  assert.match(html,/<select id="window-rule"/);
  assert.match(html,/value="untouched">Leave this window untouched/);
  const buttons={},messages=[],syncWrites=[];
  const context=vm.createContext({
    document:{getElementById:id=>buttons[id]??={textContent:''}},
    chrome:{
      windows:{getCurrent:async()=>({id:37})},
      storage:{sync:{get:async d=>d,set:async x=>syncWrites.push(x)},onChanged:noopEvent},
      runtime:{sendMessage:async msg=>{messages.push(msg);return {ok:true,rule:msg.rule??'inherit'};}},
    },
  });
  vm.runInContext(fs.readFileSync('popup.js','utf8'),context);
  await settle();
  assert.equal(buttons['window-rule'].value,'inherit');
  buttons['window-rule'].value='smart';
  await buttons['window-rule'].onchange();
  assert.equal(messages[1].windowId,37);
  assert.equal(messages[1].action,'set-window-rule');
  assert.equal(messages[1].rule,'smart');
  assert.equal(buttons['window-rule'].value,'smart');
  assert.deepEqual(syncWrites,[]);
  assert.deepEqual(JSON.parse(fs.readFileSync('manifest.json','utf8')).permissions,['storage','sidePanel','alarms']);
  console.log('Window rules: inheritance, isolation, session lifecycle, untouched mode, safeguards, and popup passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
