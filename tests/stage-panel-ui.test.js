const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync('stage-panel.html','utf8');
const code=fs.readFileSync('popup.js','utf8');
const turn=()=>new Promise(r=>setImmediate(r));
const elements=new Map(),events={},requests=[];
const document={};
class Node{
  constructor(tag='div'){this.tagName=tag.toUpperCase();this.children=[];this.dataset={};this.scrollTop=0;this.clientHeight=100;this.hidden=false;this.disabled=false;this.id='';this.classes=new Set();
    this.classList={add:x=>this.classes.add(x),remove:x=>this.classes.delete(x),contains:x=>this.classes.has(x),toggle:(x,on)=>on?this.classes.add(x):this.classes.delete(x)};}
  append(...children){for(const n of children){n.parent=this;this.children.push(n);}}
  replaceChildren(){
    if(this.children.some(n=>n===document.activeElement||n.querySelectorAll('[data-stage-key]').includes(document.activeElement)))
      document.activeElement=document.body;
    this.children=[];this.scrollTop=0;
  }
  focus(){document.activeElement=this;}
  scrollIntoView(options){this.scrollIntoViewOptions=options;}
  querySelectorAll(selector){
    const descend=n=>n.children.flatMap(x=>[x,...descend(x)]);
    return descend(this).filter(n=>selector==='button'?n.tagName==='BUTTON':!!n.dataset.stageKey);
  }
  setAttribute(){}
  getBoundingClientRect(){
    if(this.id==='stage-tabs')return {top:230,height:100};
    return {top:230+this.parent.children.indexOf(this)*25-this.parent.scrollTop,height:25};
  }
}
for(const [,tag,id,tail] of html.matchAll(/<([a-z0-9]+)[^<>]*?\bid="([^"]+)"([^<>]*)>/g)){
  const el=new Node(tag);el.id=id;el.hidden=/\bhidden\b/.test(tail);elements.set(id,el);
}
Object.assign(document,{body:new Node('body'),getElementById:id=>elements.get(id),createElement:tag=>new Node(tag),createTextNode:text=>Object.assign(new Node(),{textContent:text})});
document.body.classList.add('stage-panel');
document.activeElement=document.body;
const by=id=>elements.get('stage-'+id);
const on=n=>({addListener:f=>events[n]=f});
const fullTitle='A long demonstration title '.repeat(12).trim();
const choices=Array.from({length:14},(_,i)=>({id:i+1,index:i,title:i===10?fullTitle:''}));
let selected=13,queue=[],cursor=0,active=false,missing=null;
const chrome={windows:{getCurrent:async()=>({id:10})},storage:{onChanged:on('storage')},
 tabs:{onActivated:on('activate')},runtime:{sendMessage:async m=>{
   requests.push(m);assert.equal(m.windowId,10);
   const rows=choices.filter(t=>t.id!==missing);
   if(m.action==='idle-arm'||m.action==='idle-cancel'){
     assert.equal(m.tabId,2);choices[1].idleArmed=m.action==='idle-arm';
     return {ok:true,message:choices[1].idleArmed?'Sleep scheduled.':'Sleep cancelled.'};
   }
   if(m.action==='stage-add'&&!queue.includes(selected))queue.push(selected);
   if(m.action==='stage-repair'){
     const [id,replacement]=m.tabs;
     assert.equal(id,missing);
     const step=queue.indexOf(id);
     if(replacement===undefined)queue.splice(step,1);else queue[step]=replacement;
   }
   if(m.action==='stage-start'){assert.deepEqual(Array.from(m.tabs),queue);cursor=0;active=true;selected=queue[0];}
   if(m.action==='stage-next'){cursor=queue.findIndex((id,i)=>i>cursor&&id!==missing);selected=queue[cursor];}
   if(m.action==='stage-return')selected=queue[cursor];
   if(m.action==='stage-end')active=false;
   return {ok:true,choices:rows,idleSupported:true,currentTabId:selected,queue:queue.slice(),total:queue.length,
     active,step:active?cursor+1:0,available:queue.filter(id=>id!==missing).length,
     currentAvailable:active&&queue[cursor]!==missing,detour:active&&selected!==queue[cursor],
     canNext:active&&queue.slice(cursor+1).some(id=>id!==missing),canPrev:active&&cursor>0};
 }}};
const activate=async id=>{selected=id;events.activate({windowId:10,tabId:id});await turn();};
(async()=>{
  vm.runInNewContext(code,{chrome,document,console,queueMicrotask});
  await turn();
  assert.equal(by('controls').tagName,'SECTION','dedicated panel is not a disclosure');
  assert.equal(by('tabs').children.findIndex(n=>n.classes.has('stage-current-row')),12);
  assert.ok(by('tabs').scrollTop>200,'initial open shows the current row in the visible list');
  assert.deepEqual(requests.map(r=>r.action),['stage-state'],'locating never activates a tab');
  by('tabs').scrollTop=0;
  await activate(11);
  assert.equal(by('tabs').children.findIndex(n=>n.classes.has('stage-current-row')),10);
  assert.equal(by('tabs').scrollTop,0,'tab changes do not move the list while editing');
  const tabLabel=by('tabs').children[10].children[0].children[1];
  assert.ok(tabLabel.classes.has('stage-title'));
  assert.equal(tabLabel.title,fullTitle);
  assert.equal(tabLabel.textContent,fullTitle,'screen readers retain the complete label');
  by('find').onclick();
  assert.ok(by('tabs').scrollTop>180,'manual find reveals current tab');
  assert.equal(by('tabs').scrollIntoViewOptions.block,'nearest','Find brings an off-screen tab list into view');
  await by('add').onclick();
  assert.deepEqual(queue,[11]);
  assert.equal(by('queue').children[0].children[0].children[0].title,fullTitle);
  assert.ok(by('progress').title.endsWith(fullTitle),'full Start cue is available on hover');
  assert.equal(by('add').disabled,true);
  assert.match(by('add').textContent,/Already added · Step 1/);
  await activate(6);await by('add').onclick();
  await activate(13);await by('add').onclick();
  missing=11;await activate(4);
  assert.equal(by('start').disabled,true);
  assert.match(by('progress').textContent,/Step 1 is unavailable/);
  const replace=by('queue').children[0].children.find(n=>n.dataset.stageKey==='replace-11');
  replace.focus();
  await replace.onclick();
  assert.deepEqual(queue,[4,6,13]);
  assert.equal(by('start').disabled,false);
  assert.equal(document.activeElement,by('start'),'repair returns focus to a usable control');
  await activate(12);
  by('start').focus();
  await by('start').onclick();
  assert.equal(selected,4,'starts at the first queued tab, not current tab or position one');
  assert.equal(document.activeElement,by('next'));
  missing=6;await activate(4);
  assert.match(by('next').textContent,/Skip to step 3/);
  assert.equal(by('setup').hidden,true);
  assert.equal(by('play').hidden,false);
  assert.equal(by('return').hidden,true);
  assert.match(by('progress').textContent,/Step 1 of 3/);
  assert.match(by('next-preview').textContent,/Tab-strip position 13/);
  await activate(5);
  assert.equal(by('return').hidden,false);
  assert.match(by('detour').textContent,/Tab-strip position 5/);
  assert.match(by('progress').textContent,/Step 1 of 3/);
  by('return').focus();
  await by('return').onclick();assert.equal(selected,4);assert.equal(by('return').hidden,true);
  assert.equal(document.activeElement,by('next'));
  await by('next').onclick();
  assert.equal(selected,13);
  assert.match(by('next-preview').textContent,/No more open steps/);
  await by('end').onclick();assert.equal(by('setup').hidden,false);
  choices[1].idleEligible=true;choices[2].discarded=true;
  await activate(13);
  const idleTools=elements.get('idle-tools');
  const sleepButton=()=>by('tabs').querySelectorAll('[data-stage-key]').find(b=>b.dataset.stageKey==='idle-2');
  assert.equal(sleepButton(),undefined,'sleep controls are collapsed by default');
  assert.ok(by('tabs').children[2].children[0].children.some(n=>n.textContent==='Sleeping'));
  idleTools.open=true;idleTools.ontoggle();
  assert.equal(sleepButton().textContent,'Sleep after 1 hour');
  await sleepButton().onclick();await turn();
  assert.equal(sleepButton().textContent,'Cancel sleep');
  await sleepButton().onclick();await turn();
  assert.equal(sleepButton().textContent,'Sleep after 1 hour');
  console.log('Stage panel: locate, explicit scroll, queue feedback, start cue, presenter and detour state.');
})().catch(e=>{console.error(e);process.exitCode=1;});
