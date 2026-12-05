const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const idle='taborbit-idle-tabs-v1', key='idleTabArmsV1', hour=3600000;
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const stub={addListener(){}};
function fixture(){
  let now=100000, context, alarm, seenGet;
  const events={},session={},prefs={mode:'centre',delaySeconds:60},discarded=[];
  const event=k=>({addListener:f=>events[k]=f});
  const tabs=new Map([1,2,3,4,5].map(id=>[id,{id,index:id-1,windowId:id===5?2:1,
    active:id===1||id===5,groupId:-1,pinned:false,audible:false,autoDiscardable:true,
    incognito:false,status:'complete',discarded:false,lastAccessed:now-1000}]));
  const get=id=>{if(!tabs.has(id))throw Error('No tab');return {...tabs.get(id)};};
  const chrome={
    tabs:{get:async id=>{const row=get(id);seenGet?.(id);return row;},
      query:async q=>[...tabs.values()].filter(t=>t.windowId===(q.windowId??1)&&(!q.active||t.active)).map(t=>({...t})),
      discard:async id=>{assert.equal(tabs.get(id).active,false);tabs.get(id).discarded=true;discarded.push(id);events.update(id,{discarded:true});},
      onActivated:event('activate'),onCreated:stub,onRemoved:event('remove'),onUpdated:event('update'),
      onDetached:event('detach'),onReplaced:event('replace')},
    windows:{get:async id=>({id,type:'normal',focused:id===1}),onFocusChanged:stub,onRemoved:event('removeWindow')},
    storage:{session:{get:async k=>({[k]:session[k]}),set:async patch=>Object.assign(session,patch),remove:async keys=>keys.forEach(k=>delete session[k])},
      sync:{get:async d=>({...d,...prefs})},onChanged:stub},
    alarms:{create:async (name,spec)=>{assert.equal(name,idle);alarm=spec.when;},clear:async name=>{assert.equal(name,idle);alarm=null;},
      onAlarm:event('alarm')},action:{onClicked:stub},commands:{onCommand:stub},
    runtime:{id:'self',getURL:path=>'chrome-extension://self/'+path,onInstalled:stub,onStartup:stub,onMessage:event('message')},
  };
  async function launch(){
    context=vm.createContext({chrome,console,setTimeout:()=>0,clearTimeout:()=>{},
      Date:class extends Date{static now(){return now;}}});
    context.importScripts=name=>vm.runInContext(fs.readFileSync(name,'utf8'),context);
    vm.runInContext(fs.readFileSync('background.js','utf8'),context);
    await flush();
  }
  return {tabs,session,prefs,discarded,events,launch,alarm:()=>alarm,now:()=>now,
    getHook:f=>{seenGet=f;},advance:ms=>{now+=ms;},fire:async name=>{events.alarm({name:name??idle});await flush();await flush();},
    message:(action,tabId=2,sender={id:'self',url:'chrome-extension://self/stage-panel.html'},windowId=1,params={})=>
      new Promise(resolve=>{if(!events.message({action,tabId,windowId,...params},sender,resolve))resolve(void 0);})};
}
(async()=>{
  const f=fixture(); await f.launch();
  assert.equal(f.alarm(),null,'no default schedule');
  f.tabs.get(4).discarded=true;
  assert.equal((await f.message('stage-state')).choices.find(x=>x.id===4).discarded,true);
  assert.equal((await f.message('stage-state')).choices.find(x=>x.id===2).idleEligible,true);
  assert.equal((await f.message('idle-arm',2,{id:'self',url:'chrome-extension://self/options.html'})).ok,false);
  assert.equal(await f.message('idle-arm',2,{id:'external'}),undefined);
  for(const [k,v] of [['pinned',true],['audible',true],['groupId',1],['incognito',true],['status','loading'],
    ['autoDiscardable',false],['active',true],['discarded',true],['frozen',true],['windowId',2]]){
    const row=f.tabs.get(2),previous=row[k];row[k]=v;
    assert.equal((await f.message('idle-arm')).ok,false,k);
    row[k]=previous;
  }
  assert.equal((await f.message('idle-arm')).ok,true);
  assert.equal((await f.message('idle-arm',3)).ok,true);
  assert.equal(f.alarm(),f.now()+hour);
  assert.deepEqual(Object.keys(f.session[key][0]).sort(),['id','w','when']);
  assert.equal((await f.message('stage-state')).choices.find(x=>x.id===2).idleArmed,true);
  await f.launch();assert.equal(f.alarm(),f.now()+hour,'recreates timer after worker restart');
  f.advance(hour-1000);await f.fire('unrelated');assert.deepEqual(f.discarded,[]);
  await f.fire();assert.deepEqual(f.discarded,[],'early alarm does not discard');
  f.events.update(3,{status:'loading'});await flush();
  f.advance(1000);await f.fire();
  assert.deepEqual(f.discarded,[2],'only explicitly armed, eligible, still-idle tab is discarded');
  assert.equal(f.alarm(),null);
  await f.fire();assert.deepEqual(f.discarded,[2],'duplicates cannot discard again');
  const g=fixture();await g.launch();
  assert.equal((await g.message('idle-arm')).ok,true);
  assert.equal((await g.message('idle-cancel')).ok,true);
  assert.equal(g.alarm(),null);
  for(const [event,args] of [['activate',[{windowId:1,tabId:2}]],['detach',[2,{}]],['remove',[2,{windowId:1}]],
    ['replace',[8,2]],['update',[2,{url:'https://example.invalid'}]],['removeWindow',[1]]]){
    assert.equal((await g.message('idle-arm')).ok,true);
    g.events[event](...args);await flush();assert.equal(g.alarm(),null,event);
  }
  for(const [state,val] of [['stage_1',{tabs:[1],cursor:1,active:true}],['stage_1',{tabs:[2],cursor:null,active:false}],
    ['lesson_review_1',{open:true}]]){
    assert.equal((await g.message('idle-arm')).ok,true);
    g.session[state]=val;g.advance(hour);await g.fire();
    assert.deepEqual(g.discarded,[],'protects Stage or saved demo review at time of alarm');
    assert.equal((await g.message('idle-arm')).ok,false,'protects Stage or saved demo review before arming');
    delete g.session[state];
  }
  assert.equal((await g.message('idle-arm')).ok,true);
  g.advance(hour);g.prefs.paused=true;await g.fire();assert.deepEqual(g.discarded,[]);
  g.prefs.paused=false;assert.equal((await g.message('idle-arm')).ok,true);
  g.advance(hour);g.tabs.get(2).lastAccessed=g.now()-1;await g.fire();assert.deepEqual(g.discarded,[],'revisit guard even if event was missed');
  g.tabs.get(2).lastAccessed=g.now()-1000;assert.equal((await g.message('idle-arm')).ok,true);
  g.advance(hour);
  g.getHook(()=>{g.events.update(2,{status:'loading'});g.getHook(undefined);});
  await g.fire();assert.deepEqual(g.discarded,[],'fails closed on navigation during final tab lookup');
  console.log('Idle sleep: no default, verified sender/window, native status, protected tabs, Stage, restart, session privacy and event races passed');
})().catch(e=>{console.error(e);process.exitCode=1;});

