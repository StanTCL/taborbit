const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const test=require('node:test');
const idle=()=>new Promise(resolve=>setImmediate(resolve));
const event={addListener(){}};
const fifteen=15*60*1000;

test('timed pause blocks automatic scheduling and revalidation across worker restart without changing manual pause',async()=>{
 let now=10000,deadline=now+fifteen,manual=false,scheduled=0;
 const active={id:4,index:0,windowId:1,active:true,pinned:false,groupId:-1};
 const chrome={
   tabs:{get:async()=>active,query:async()=>[active],onActivated:event,onCreated:event,onMoved:event,onRemoved:event},
   windows:{get:async()=>({focused:true}),onFocusChanged:event,onRemoved:event},
   storage:{sync:{get:async d=>({...d,paused:manual})},session:{get:async()=>({timedPauseUntil:deadline})},onChanged:event},
   action:{onClicked:event},commands:{onCommand:event},runtime:{onInstalled:event,onStartup:event,onMessage:event},
 };
 function launch(){
   const ctx=vm.createContext({chrome,console,Date:{now:()=>now},setTimeout:()=>++scheduled,clearTimeout:()=>{},importScripts:()=>{}});
   vm.runInContext(fs.readFileSync('background.js','utf8'),ctx);
   return ctx;
 }
 let ctx=launch();await vm.runInContext('schedule(4,1)',ctx);
 assert.equal(scheduled,0);assert.equal(await vm.runInContext('valid(4,1,generation)',ctx),false);
 ctx=launch();now=deadline-1;await vm.runInContext('schedule(4,1)',ctx);
 assert.equal(scheduled,0);assert.equal(await vm.runInContext('valid(4,1,generation)',ctx),false);
 now=deadline;await vm.runInContext('schedule(4,1)',ctx);
 assert.equal(scheduled,1);assert.equal(await vm.runInContext('valid(4,1,generation)',ctx),true);
 manual=true;now+=100;await vm.runInContext('schedule(4,1)',ctx);
 assert.equal(scheduled,1);assert.equal(await vm.runInContext('valid(4,1,generation)',ctx),false);
});

test('popup starts a full 15 minutes, shows expiry and supports ending it without clearing manual pause',async()=>{
 let now=10000,saved={},listener,timer,timerMs;
 class TestDate extends Date {static now(){return now;} }
 const elements=new Map();
 const el=id=>{if(!elements.has(id))elements.set(id,{});return elements.get(id);};
 const chrome={storage:{
   sync:{get:async d=>({...d,paused:true})},
   session:{
     get:async()=>({...saved}),
     set:async change=>{saved={...change};listener({timedPauseUntil:{newValue:change.timedPauseUntil}},'session');},
     remove:async()=>{saved={};listener({timedPauseUntil:{}},'session');},
   },
   onChanged:{addListener:fn=>{listener=fn;}},
 },runtime:{}};
 const c=vm.createContext({chrome,document:{getElementById:el},Date:TestDate,
   setTimeout:(fn,ms)=>{timer=fn;timerMs=ms;return 1;},clearTimeout:()=>{}});
 vm.runInContext(fs.readFileSync('popup.js','utf8'),c);
 await idle();
 assert.equal(el('timed-pause').textContent,'Pause for 15 minutes');
 await el('timed-pause').onclick();
 assert.equal(saved.timedPauseUntil,now+fifteen);
 assert.equal(el('timed-pause').textContent,'End timed pause');
 assert.match(el('timed-pause-status').textContent,/Manual pause remains on/);
 assert.equal(timerMs,fifteen);
 now+=fifteen-1;timer();assert.equal(el('timed-pause').textContent,'End timed pause');assert.equal(timerMs,1);
 now++;timer();assert.equal(el('timed-pause').textContent,'Pause for 15 minutes');
 await el('timed-pause').onclick();await el('timed-pause').onclick();
 assert.equal(saved.timedPauseUntil,undefined);
 assert.match(el('status').textContent,/Manual pause remains on/);
 assert.equal(el('pause').textContent,'Resume TabOrbit');
});
