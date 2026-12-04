const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const background = fs.readFileSync('background.js','utf8');
const order = fs.readFileSync('order.js','utf8');
const noopEvent = {addListener(){}};

function bgFixture({active=3,pinned=[],groups={},focused=true,skipGrouped=false,paused=false}={}){
  const tabs=Array.from({length:7},(_,index)=>({id:index+1,index,windowId:1,active:index+1===active,pinned:pinned.includes(index+1),groupId:groups[index+1]??-1}));
  const prefs={mode:'right',centreStyle:'strict',skipGrouped,paused};
  const saved={...prefs};
  const moves=[],writes=[];
  let listener,onMoved;
  const context=vm.createContext({
    console, setTimeout, clearTimeout,
    chrome:{
      tabs:{
        query:async query=>tabs.filter(t=>!query.active||t.active).map(t=>({...t})),
        get:async id=>({...tabs.find(t=>t.id===id)}),
        move:async (id,{index})=>{
          const from=tabs.findIndex(t=>t.id===id);
          const [tab]=tabs.splice(from,1);tabs.splice(index,0,tab);
          tabs.forEach((t,n)=>{t.index=n;});
          moves.push([id,index]);
          onMoved(id,{windowId:1,fromIndex:from,toIndex:index});
        },
        onCreated:noopEvent,onActivated:noopEvent,onMoved:{addListener(fn){onMoved=fn;}},onRemoved:noopEvent
      },
      windows:{get:async()=>({focused}),onFocusChanged:noopEvent,onRemoved:noopEvent},
      storage:{sync:{get:async defaults=>({...defaults,...prefs}),set:async change=>{writes.push(change);Object.assign(prefs,change);}},session:{get:async()=>({}),set:async()=>{},remove:async()=>{}},onChanged:noopEvent},
      commands:{onCommand:noopEvent},
      action:{onClicked:noopEvent},
      runtime:{id:'test-extension',onInstalled:noopEvent,onStartup:noopEvent,onMessage:{addListener(fn){listener=fn;}}}
    }
  });
  context.importScripts=()=>vm.runInContext(order,context);
  vm.runInContext(background,context);
  function send(message,id='test-extension'){
    return new Promise(resolve=>{
      const keptOpen=listener(message,{id},resolve);
      if(keptOpen!==true)resolve(undefined);
    });
  }
  return {tabs,prefs,saved,moves,writes,send};
}

for(const [position,active,target] of [['left',3,0],['centre',1,3],['right',3,6]]){
  test(`moves once to ${position}, leaves arrangement saved, and supports Undo`,async()=>{
    const f=bgFixture({active,paused:true});
    const result=await f.send({action:'move',position});
    assert.equal(result.ok,true);assert.equal(result.moved,true);
    assert.deepEqual(f.moves,[[active,target]]);
    assert.deepEqual(f.prefs,f.saved);assert.deepEqual(f.writes,[]);
    assert.equal((await f.send({action:'undo'})).ok,true);
    assert.deepEqual(f.moves,[[active,target],[active,active-1]]);
  });
}

test('protects pinned tabs and respects Skip grouped tabs',async()=>{
  const pinned=bgFixture({pinned:[1],active:1});
  assert.equal((await pinned.send({action:'move',position:'right'})).ok,false);
  assert.equal(pinned.moves.length,0);
  const grouped=bgFixture({groups:{3:9,4:9},active:3,skipGrouped:true});
  assert.equal((await grouped.send({action:'move',position:'right'})).ok,false);
  assert.equal(grouped.moves.length,0);
});

test('does not cross group or pinned boundaries',async()=>{
  const ungrouped=bgFixture({pinned:[1],groups:{3:9,4:9},active:7});
  assert.equal((await ungrouped.send({action:'move',position:'left'})).moved,true);
  assert.deepEqual(ungrouped.tabs.map(t=>t.id),[1,2,3,4,7,5,6]);
  const grouped=bgFixture({pinned:[1],groups:{3:9,4:9},active:3});
  assert.equal((await grouped.send({action:'move',position:'right'})).moved,true);
  assert.deepEqual(grouped.tabs.map(t=>t.id),[1,2,4,3,5,6,7]);
});

test('a no-op preserves the previous Undo; untrusted or invalid input does not move',async()=>{
  const f=bgFixture();
  await f.send({action:'move',position:'left'});
  assert.equal((await f.send({action:'move',position:'left'})).moved,false);
  assert.equal(await f.send({action:'move',position:'right'},'untrusted'),undefined);
  assert.equal(await f.send({action:'move',position:'sideways'}),undefined);
  await f.send({action:'undo'});
  assert.deepEqual(f.moves,[[3,0],[3,2]]);
  const behind=bgFixture({focused:false});
  assert.equal((await behind.send({action:'move',position:'right'})).ok,false);
  assert.deepEqual(behind.moves,[]);
});

test('popup buttons invoke one-shot messages with honest status and no preference writes',async()=>{
  const buttons={},messages=[],writes=[];
  const html=fs.readFileSync('popup.html','utf8');
  const popup=fs.readFileSync('popup.js','utf8');
  const element=id=>buttons[id]??={textContent:''};
  const context=vm.createContext({
    document:{getElementById:element},
    chrome:{storage:{sync:{get:async d=>d,set:async update=>writes.push(update)},onChanged:noopEvent},runtime:{
      openOptionsPage(){},
      sendMessage:async message=>{messages.push([message.action,message.position]);return {ok:true,moved:message.position!=='centre'};}
    }}
  });
  vm.runInContext(popup,context);await new Promise(resolve=>setImmediate(resolve));
  for(const id of ['move-front','move-centre','move-back']){
    assert.ok(html.includes(`id="${id}"`));
    await element(id).onclick();
    assert.equal(element('status').textContent,id==='move-centre'?'Active tab is already there.':'Active tab moved.');
  }
  assert.deepEqual(messages,[['move','left'],['move','centre'],['move','right']]);
  assert.deepEqual(writes,[]);
});
