const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('background.js','utf8');
const order=fs.readFileSync('order.js','utf8');
const noEvent={addListener(){}};
const tick=()=>new Promise(resolve=>setImmediate(resolve));

function fixture({strict=false,grouped=false}={}){
  const windows=new Map([1,2].map(w=>[w,Array.from({length:7},(_,index)=>({
    id:w*100+index+1,index,windowId:w,active:index===0,pinned:false,groupId:grouped&&index>=2&&index<=4?4:-1
  }))]));
  let focused=1,nextTimer=0,clock=1000000,failAfter=null;const timers=new Map(), handlers={}, moves=[];
  const prefs={paused:!strict,delaySeconds:0,centreStyle:strict?'strict':'stable',mode:'centre'};
  const session={recent_1:[106,104,103]};
  const event=key=>({addListener(fn){handlers[key]=fn;}});
  const lookup=id=>[...windows.values()].flat().find(t=>t.id===id);
  const clone=t=>({...t});
  const sandbox={
    console:{warn(){}},Date:{now:()=>clock},setTimeout(fn){timers.set(++nextTimer,fn);return nextTimer;},clearTimeout(id){timers.delete(id);},
    chrome:{
      tabs:{
        query:async q=>(windows.get(q.windowId??focused)||[]).filter(t=>!q.active||t.active).map(clone),
        get:async id=>{const t=lookup(id);if(!t)throw Error('Tab no longer exists');return clone(t);},
        move:async(id,{index})=>{
          if(failAfter===moves.length)throw Error('test interruption');
          const tab=lookup(id),tabs=windows.get(tab.windowId),from=tabs.indexOf(tab);
          tabs.splice(from,1);tabs.splice(index,0,tab);tabs.forEach((t,n)=>{t.index=n;});
          moves.push([id,from,index]);handlers.moved(id,{windowId:tab.windowId,fromIndex:from,toIndex:index});
        },
        onCreated:noEvent,onActivated:event('activated'),onMoved:event('moved'),onRemoved:noEvent
      },
      windows:{get:async id=>({focused:id===focused}),onFocusChanged:noEvent,onRemoved:noEvent},
      storage:{sync:{get:async d=>({...d,...prefs})},session:{get:async key=>({[key]:session[key]}),set:async update=>Object.assign(session,update),remove:async()=>{}},onChanged:noEvent},
      runtime:{id:'test-extension',onInstalled:noEvent,onStartup:noEvent,onMessage:event('message')},
      action:{onClicked:noEvent},commands:{onCommand:noEvent}
    }
  };
  const ctx=vm.createContext(sandbox);ctx.importScripts=()=>vm.runInContext(order,ctx);
  vm.runInContext(source,ctx);
  function send(action,position){
    return new Promise(resolve=>{if(handlers.message({action,position},{id:'test-extension'},resolve)!==true)resolve(undefined);});
  }
  async function activate(w,id){
    windows.get(w).forEach(t=>{t.active=t.id===id;});
    handlers.activated({windowId:w,tabId:id});
    await tick();for(const [key,fn] of [...timers]){timers.delete(key);fn();}
    await tick();await vm.runInContext('queue',ctx);
  }
  return {lookup,send,activate,moves,prefs,advance:ms=>{clock+=ms;},failAfter:n=>{failAfter=n;},windowOrder:w=>windows.get(w).map(x=>x.id),focus:w=>{focused=w;}};
}

test('undos follow bounded LIFO history rather than replacing the prior move',async()=>{
  const f=fixture(),original=f.windowOrder(1);
  for(let i=0;i<10;i++)assert.equal((await f.send('move',i%2===0?'right':'left')).moved,true);
  for(let i=0;i<8;i++){
    const result=await f.send('undo');
    assert.equal(result.ok,true);
    assert.equal(result.undone,1);
    assert.equal(result.remaining,7-i);
    assert.equal(f.lookup(101).index,i%2===0?6:0);
  }
  assert.equal((await f.send('undo')).ok,false);
  assert.deepEqual(f.windowOrder(1),original);
});

test('one Undo reverses all Strict Recency moves and preserves exact original order',async()=>{
  const f=fixture({strict:true}),original=f.windowOrder(1),unfocused=f.windowOrder(2);
  await f.activate(1,101);
  const rearrangeCount=f.moves.length;
  assert.ok(rearrangeCount>1 && rearrangeCount<=7);
  assert.notDeepEqual(f.windowOrder(1),original);
  const result=await f.send('undo');
  assert.equal(result.ok,true);assert.equal(result.undone,rearrangeCount);
  assert.deepEqual(f.windowOrder(1),original);
  assert.deepEqual(f.windowOrder(2),unfocused);
  assert.equal((await f.send('undo')).ok,false);
});

test('Undo never applies another window’s history',async()=>{
  const f=fixture(),original=f.windowOrder(1),other=f.windowOrder(2);
  await f.send('move','right');
  f.focus(2);assert.equal((await f.send('undo')).ok,false);
  assert.deepEqual(f.windowOrder(2),other);
  await f.send('move','right');
  f.focus(1);assert.equal((await f.send('undo')).ok,true);
  assert.deepEqual(f.windowOrder(1),original);
  assert.notDeepEqual(f.windowOrder(2),other);
  f.focus(2);assert.equal((await f.send('undo')).ok,true);
  assert.deepEqual(f.windowOrder(2),other);
});

test('pin or group geometry changes make the old operation unsafe',async()=>{
  const f=fixture();
  await f.send('move','right');
  f.lookup(102).groupId=9;
  const beforeUndo=f.windowOrder(1),count=f.moves.length;
  const result=await f.send('undo');
  assert.equal(result.ok,false);
  assert.match(result.error,/group boundaries changed/);
  assert.deepEqual(f.windowOrder(1),beforeUndo);assert.equal(f.moves.length,count);
  assert.match((await f.send('undo')).error,/No recent move/);
});

test('Undo respects changed Skip grouped tabs setting',async()=>{
  const f=fixture({grouped:true});
  await f.activate(1,103);
  const original=f.windowOrder(1);
  assert.equal((await f.send('move','right')).ok,true);
  f.prefs.skipGrouped=true;
  assert.match((await f.send('undo')).error,/Grouped tabs are protected/);
  f.prefs.skipGrouped=false;
  assert.equal((await f.send('undo')).ok,true);
  assert.deepEqual(f.windowOrder(1),original);
});

test('an interrupted Strict reversal stops and can safely resume without replaying an inverse move',async()=>{
  const f=fixture({strict:true}),original=f.windowOrder(1);
  await f.activate(1,101);
  const arranged=f.moves.length;
  assert.ok(arranged>1);
  f.failAfter(arranged+1);
  const partial=await f.send('undo');
  assert.equal(partial.ok,false);assert.equal(partial.undone,1);
  assert.equal(f.moves.length,arranged+1);
  f.failAfter(null);
  const rest=await f.send('undo');
  assert.equal(rest.ok,true);assert.equal(rest.undone,arranged-1);
  assert.deepEqual(f.windowOrder(1),original);
});
test('old Undo entries expire without moving the tab',async()=>{
  const f=fixture();
  await f.send('move','right');
  f.advance(10*60*1000);
  assert.match((await f.send('undo')).error,/No recent move/);
  assert.equal(f.moves.length,1);
});
