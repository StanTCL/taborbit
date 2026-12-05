const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const flush=()=>new Promise(r=>setImmediate(r));
const settle=async()=>{await flush();await flush();};
const stub={addListener(){}};
function fixture(){
  const session={}, local={}, events={}, moves=[], updates=[], timers=new Map();
  let tabsAllowed=false;
  const event=n=>({addListener:f=>events[n]=f});
  let focused=1,lastFocused=1,seq=0,ctx,redirectedTab=null;
  const popup='chrome-extension://self/popup.html';
  const prefs={mode:'right',delaySeconds:0,deadZone:0,cooldownSeconds:0,manualProtect:false};
  const windows=new Map([1,2].map(w=>[w,Array.from({length:5},(_,i)=>({id:w*100+i,windowId:w,index:i,active:i===0,pinned:false,groupId:-1}))]));
  const find=id=>{for(const row of windows.values()){const t=row.find(tab=>tab.id===id);if(t)return t;}throw Error('missing tab');};
  const select=id=>{const t=find(id);for(const x of windows.get(t.windowId))x.active=x===t;events.activate({tabId:id,windowId:t.windowId});};
  const chrome={
    tabs:{get:async id=>({...find(id)}),query:async q=>{
      const rows=q.lastFocusedWindow?[windows.get(lastFocused)??[]]:q.windowId?[windows.get(q.windowId)??[]]:[...windows.values()];
      return rows.flat().filter(t=>!q.active||t.active).map(t=>({...t}));
    },create:async({windowId,index})=>{
      const row=windows.get(windowId),tab={id:900,windowId,index,pinned:false,groupId:-1,active:true};
      row.splice(index,0,tab);row.forEach((x,i)=>{x.index=i;x.active=x===tab;});
      events.create(tab);events.activate({tabId:tab.id,windowId});return tab;
    },update:async(id,patch)=>{assert.deepEqual(Object.keys(patch),['active']);assert.equal(patch.active,true);updates.push(id);select(redirectedTab??id);return {...find(id)};},
    move:async(id,{index})=>{const t=find(id),row=windows.get(t.windowId),from=t.index;moves.push(id);row.splice(index,0,row.splice(from,1)[0]);row.forEach((x,i)=>x.index=i);events.moved(id,{windowId:t.windowId,fromIndex:from,toIndex:index});},
    onActivated:event('activate'),onCreated:event('create'),onMoved:event('moved'),onRemoved:event('remove')},
    windows:{get:async w=>{if(!windows.has(w))throw Error('missing window');return {id:w,type:'normal',focused:w===focused};},getLastFocused:async()=>({id:lastFocused,type:'normal'}),create:async info=>{
      const w=3;
      windows.set(w,info.url.map((url,index)=>({id:w*100+index,index,windowId:w,url,status:'complete',active:index===0,pinned:false,groupId:-1})));
      assert.equal(info.focused,false);
      return {id:w};
    },WINDOW_ID_NONE:-1,onFocusChanged:event('focus'),onRemoved:event('windowRemoved')},
    permissions:{contains:async()=>tabsAllowed},
    storage:{local:{get:async k=>({[k]:local[k]}),set:async data=>Object.assign(local,data)},sync:{get:async d=>({...d,...prefs}),set:async()=>{throw Error('Stage must not write sync storage');}},
      session:{get:async k=>({[k]:session[k]}),set:async x=>Object.assign(session,x),remove:async keys=>[].concat(keys).forEach(k=>delete session[k])},
      onChanged:event('settings')},
    action:{onClicked:stub,setBadgeText:async()=>{},setBadgeBackgroundColor:async()=>{},setTitle:async()=>{}},
    runtime:{id:'self',getURL:path=>'chrome-extension://self/'+path,onInstalled:stub,onStartup:stub,onMessage:event('message')},commands:{onCommand:event('command')},
  };
  function launch(){timers.clear();ctx=vm.createContext({chrome,console,URL,crypto:require('node:crypto').webcrypto,setTimeout:f=>(timers.set(++seq,f),seq),clearTimeout:id=>timers.delete(id)});
    ctx.importScripts=path=>vm.runInContext(fs.readFileSync(path,'utf8'),ctx);vm.runInContext(fs.readFileSync('background.js','utf8'),ctx);}
  launch();
  return {session,local,permitTabs:allowed=>{tabsAllowed=allowed;},windows,moves,updates,find,redirect:id=>{redirectedTab=id;},
    active:()=>windows.get(lastFocused).find(t=>t.active).id,
    activate:async id=>{select(id);await settle();},
    focus:async w=>{focused=w;if(w>=0)lastFocused=w;events.focus(w);await settle();},
    fire:async()=>{for(const [id,f] of [...timers])if(timers.delete(id))f();await settle();},
    restart:async()=>{launch();await settle();},
    command:async c=>{events.command(c);await settle();},
    close:async id=>{const tab=find(id),row=windows.get(tab.windowId);row.splice(tab.index,1);row.forEach((t,i)=>t.index=i);
      if(tab.active)row[0].active=true;events.remove(id,{windowId:tab.windowId,isWindowClosing:false});await settle();},
    closeWindow:async w=>{windows.delete(w);events.windowRemoved(w);await settle();},
    message:(action,windowId=focused,sender='self',tabs)=>new Promise(resolve=>{if(!events.message({action,windowId,tabs},{id:sender},resolve))resolve(undefined);}),
    popup:(action,windowId=1,params={},sender={url:popup})=>new Promise(resolve=>{if(!events.message({action,windowId,...params},{id:'self',...sender},resolve))resolve(undefined);})
  };
}
(async()=>{
  const f=fixture();
  assert.equal((await f.message('stage-start')).ok,false);
  assert.equal(await f.message('stage-add',1,'other'),undefined);
  await f.message('stage-add');await f.message('stage-add');
  assert.equal((await f.message('stage-state')).total,1,'duplicate additions do not expand the queue');
  await f.activate(101);await f.message('stage-add');
  await f.activate(104);await f.message('stage-add');
  assert.equal((await f.message('stage-start')).step,1);
  assert.equal(f.active(),100);
  assert.equal((await f.message('movement-reason')).reason,'stage');
  assert.equal((await f.message('stage-clear')).ok,false,'cannot erase an active session accidentally');
  assert.equal((await f.message('stage-next')).step,2);
  assert.equal(f.active(),101);
  await f.activate(103);await f.fire();
  assert.equal(f.moves.length,0,'automation stays paused during a detour');
  assert.equal((await f.message('stage-return')).step,2);
  assert.equal(f.active(),101,'detour did not change the demo cursor');
  await f.restart();assert.equal((await f.message('stage-state')).step,2);
  await f.focus(2);assert.equal((await f.message('stage-state')).total,0,'separate window has no Stage queue');
  assert.equal((await f.message('stage-next',1)).ok,false);
  await f.activate(201);await f.fire();assert.equal(f.find(201).index,4,'other window still auto-arranges');
  await f.focus(1);
  await f.close(101);assert.equal((await f.message('stage-return')).ok,false,'missing demo step is not reopened');
  await f.command('stage-next');assert.equal(f.active(),104,'keyboard command skips unavailable steps');
  assert.equal((await f.message('stage-prev')).step,1);
  assert.equal(f.active(),100);
  assert.equal((await f.message('stage-end')).active,false);
  await f.activate(102);await f.fire();assert.equal(f.find(102).index,3,'ordinary placement resumes after Stage ends');
  assert.deepEqual(Object.keys(f.session.stage_1).sort(),['active','cursor','tabs']);
  for(const id of f.session.stage_1.tabs)assert.equal(Number.isInteger(id),true);
  await f.closeWindow(1);assert.equal(f.session.stage_1,undefined);
  const editor=fixture();
  const edit=ids=>editor.message('stage-set-queue',1,'self',ids);
  const initial=await editor.message('stage-state');
  assert.equal(initial.choices[0].title,'','numbered tabs do not require permission');
  editor.find(103).title='<Demo title>';
  editor.find(103).url='https://example.invalid/private';
  const result=await edit([103,100,104]);
  assert.equal(result.ok,true);
  assert.equal(result.choices.find(x=>x.id===103).title,'<Demo title>');
  assert.equal(JSON.stringify(result).includes('example.invalid'),false);
  for(const bad of [null,[103,103],[201],[12345],Array.from({length:33},(_,i)=>i+100)])
    assert.equal((await edit(bad)).ok,false);
  assert.equal((await edit([104,103])).ok,true,'reorder and remove in one update');
  assert.deepEqual(JSON.parse(JSON.stringify(editor.session.stage_1)),{tabs:[104,103],cursor:null,active:false});
  const entered=await editor.message('stage-start');
  assert.equal(entered.currentTabId,104,'Start response identifies the newly selected demo tab');
  assert.equal(entered.detour,false,'Start is not a detour');
  assert.equal(editor.active(),104,'first selected presentation step is used');
  assert.equal((await edit([103])).ok,false,'active presentation cannot be edited');
  await editor.message('new');
  assert.equal(editor.active(),900);
  const detour=await editor.message('stage-state');
  assert.equal(detour.detour,true);
  assert.equal(detour.currentTabId,900,'detour exposes the active tab without changing the Stage step');
  assert.equal(detour.step,1);
  assert.deepEqual(Array.from(detour.queue),[104,103],'explicit new tab is not queued');
  await editor.message('stage-return');
  assert.equal(editor.active(),104);
  await editor.message('stage-end');
  await editor.close(103);
  assert.equal((await edit([104,103])).ok,false,'stale editor cannot store closed IDs');
  assert.equal((await edit([104])).ok,true);
  const unfocused=fixture();
  await unfocused.focus(-1);
  assert.equal((await unfocused.message('stage-state',1)).ok,false,'unverified sender cannot bypass focus');
  assert.equal((await unfocused.popup('stage-state',1,{}, {url:'chrome-extension://self/options.html'})).ok,false);
  assert.equal((await unfocused.popup('stage-state',1,{}, {url:'chrome-extension://self/popup.html',tab:{id:100}})).ok,false);
  assert.equal((await unfocused.popup('stage-state',1)).ok,true,'toolbar may edit its own last-focused window');
  assert.equal((await unfocused.popup('read-window-rule',1)).ok,true);
  assert.equal((await unfocused.popup('set-window-rule',1,{rule:'untouched'})).ok,true);
  assert.equal((await unfocused.popup('set-window-rule',2,{rule:'right'})).ok,false,'cannot change another window');
  assert.equal((await unfocused.popup('stage-set-queue',1,{tabs:[101,100]})).ok,true);
  assert.equal((await unfocused.popup('stage-start',1,{tabs:[101,100]})).ok,true,'starting Stage during popup focus loss works');
  assert.equal(unfocused.active(),101);
  await unfocused.command('stage-next');assert.equal(unfocused.active(),101,'hotkey no longer has focus and must not change tabs');
  await unfocused.focus(2);
  await unfocused.focus(-1);
  assert.equal((await unfocused.popup('stage-return',1)).ok,false,'stale popup cannot retarget the older window');
  assert.equal((await unfocused.popup('read-window-rule',1)).ok,false);
  assert.equal(unfocused.active(),200);
  const exact=fixture(),order=[104,102,100];
  assert.equal((await exact.popup('stage-set-queue',1,{tabs:order})).ok,true);
  assert.equal((await exact.popup('stage-start',1,{tabs:[100,102,104]})).ok,false,'reject a stale or reversed displayed queue');
  assert.equal(exact.active(),100,'stale Start does not select a tab');
  exact.redirect(100);
  assert.equal((await exact.popup('stage-start',1,{tabs:order})).ok,false,'do not claim success if Chrome leaves the leftmost tab selected');
  assert.equal((await exact.popup('stage-state',1)).active,false,'failed activation rolls back the session');
  exact.redirect(null);
  assert.equal((await exact.popup('stage-start',1,{tabs:order})).ok,true);
  assert.equal(exact.active(),104,'opens the displayed first step, not the leftmost browser tab');

  const missing=fixture(),missingOrder=[104,100];
  await missing.popup('stage-set-queue',1,{tabs:missingOrder});
  await missing.activate(102);
  await missing.close(104);
  const staleAdd=await missing.popup('stage-add',1);
  assert.equal(staleAdd.ok,false,'adding cannot silently delete missing queue entries');
  assert.deepEqual(Array.from(staleAdd.queue),missingOrder);
  const startMissing=await missing.popup('stage-start',1,{tabs:missingOrder});
  assert.equal(startMissing.ok,false,'do not silently skip a missing first step');
  assert.match(startMissing.error,/Step 1/);
  assert.equal(missing.active(),102,'failed Start does not jump to the leftmost survivor');
  const repair=fixture(), repaired=(args)=>repair.popup('stage-repair',1,{tabs:args},{url:'chrome-extension://self/stage-panel.html'});
  await repair.popup('stage-set-queue',1,{tabs:[104,103,100]});
  await repair.close(104);await repair.close(103);await repair.activate(102);
  assert.equal((await repaired([100])).ok,false,'cannot remove a live step through repair');
  assert.equal((await repaired([104,101])).ok,false,'replacement must still be the current tab');
  assert.deepEqual(Array.from((await repaired([104,102])).queue),[102,103,100]);
  assert.equal((await repair.popup('stage-start',1,{tabs:[102,103,100]})).ok,false,'later missing step must be handled explicitly');
  assert.deepEqual(Array.from((await repaired([103])).queue),[102,100]);
  assert.equal((await repair.popup('stage-start',1,{tabs:[102,100]})).ok,true);
  assert.equal(repair.active(),102);
  const visit=fixture();
  assert.equal((await visit.popup('last-tab')).ok,false);
  await visit.activate(101);
  const before=visit.windows.get(1).map(t=>t.id);
  assert.equal((await visit.popup('last-tab')).ok,true);
  await visit.fire();
  assert.equal(visit.active(),100);
  assert.equal(visit.moves.length,0,'focus shortcut cancels pending and new arrangement');
  assert.deepEqual(visit.windows.get(1).map(t=>t.id),before,'tab strip order is unchanged');
  await visit.restart();
  await visit.command('back-to-last-tab');await visit.fire();
  assert.equal(visit.active(),101,'toggle survives worker restart');
  assert.deepEqual(Array.from(visit.session.last_tab_1),[101,100]);
  assert.equal(visit.active(),101);
  await visit.focus(2);
  assert.equal((await visit.popup('last-tab')).ok,false,'no cross-window fallback');
  assert.equal(visit.active(),200);
  await visit.focus(1);
  await visit.close(100);
  assert.equal((await visit.popup('last-tab')).ok,false,'no jump to a substitute when prior tab closes');
  assert.equal(visit.active(),101);
  await visit.popup('stage-set-queue',1,{tabs:[104,102]});
  await visit.popup('stage-start',1,{tabs:[104,102]});
  await visit.popup('last-tab');
  const ownStage=await visit.popup('stage-state',1);
  assert.equal(visit.active(),101);
  assert.equal(ownStage.step,1);
  assert.equal(ownStage.detour,true);
  assert.equal((await visit.popup('stage-return',1)).ok,true);
  assert.equal(visit.active(),104);
  await visit.closeWindow(1);
  assert.equal(visit.session.last_tab_1,undefined);
  const saved=fixture(), side={url:'chrome-extension://self/stage-panel.html'};
  const lesson=(action,params={},w=1)=>saved.popup('lesson-'+action,w,params,side);
  const page='https://example.test/lesson?view=demo', ignored='https://example.test/optional', redirect='https://example.test/auth';
  saved.find(104).url=page;
  saved.find(103).url=ignored;
  saved.find(100).url='file:///private';
  await saved.popup('stage-set-queue',1,{tabs:[104,103,100]},side);
  assert.equal((await saved.popup('lesson-list',1)).ok,false,'only the Stage side panel can manage lessons');
  assert.equal((await lesson('preview')).ok,false,'preview needs explicitly granted Tabs access');
  assert.deepEqual(Object.keys(saved.local),[],'preview must not write local lesson data');
  saved.permitTabs(true);
  const draft=await lesson('preview');
  assert.equal(draft.rows[0].url,page);
  assert.equal(draft.rows[2].url,null,'non-web URLs cannot be saved');
  assert.equal((await lesson('save',{name:'Demo',selected:[{id:104,url:redirect}]})).ok,false,'reject stale or fabricated URL approval');
  saved.local.stageLessonsV1=[{id:'previous-release-id',name:'Existing saved item',urls:[page]}];
  const previous=await lesson('list');
  assert.equal(previous.lessons[0].id,'previous-release-id','preserve the existing data key and item format');
  assert.equal((await lesson('delete',{id:'previous-release-id'})).ok,true);
  const savedLesson=await lesson('save',{name:'Demo',selected:[{id:104,url:page}]});
  assert.equal(savedLesson.message,'Demo saved on this computer.');
  const id=savedLesson.lessons[0].id;
  assert.deepEqual(Array.from(saved.local.stageLessonsV1[0].urls),[page],'only selected URLs are kept locally');
  assert.equal(JSON.stringify(await saved.popup('stage-state',1)).includes(page),false,'normal Stage responses still exclude URLs');
  saved.permitTabs(false);
  const opened=await lesson('open',{id});
  assert.equal(opened.windowId,3,'opens a separate window even when URL access is revoked');
  assert.equal(saved.active(),100,'opening a lesson does not steal focus from setup');
  await saved.focus(3);
  let check=await saved.popup('stage-state',3,{},side);
  assert.equal(check.active,false,'opening does not start Stage');
  assert.equal(check.lesson.steps[0].state,'unverified');
  saved.permitTabs(true);
  saved.find(300).url=redirect;
  saved.find(300).status='loading';
  check=await saved.popup('stage-state',3,{},side);
  assert.equal(check.lesson.steps[0].state,'loading');
  assert.equal((await lesson('accept',{},3)).ok,false,'cannot accept while still loading');
  saved.find(300).status='complete';
  check=await saved.popup('stage-state',3,{},side);
  assert.equal(check.lesson.steps[0].state,'different','redirect is labelled without guessing it is a login page');
  assert.equal(check.lesson.steps[0].current,redirect);
  assert.equal((await saved.popup('stage-start',3,{tabs:[300]},side)).ok,false,'Stage requires explicit review before starting');
  assert.equal((await lesson('accept',{},3)).ok,true);
  assert.equal((await saved.popup('stage-start',3,{tabs:[300]},side)).ok,true);
  assert.equal(saved.session.lesson_review_3,undefined);
  assert.deepEqual(Array.from(saved.local.stageLessonsV1[0].urls),[page],'accepting a redirect does not edit the saved deck');
  assert.equal((await lesson('delete',{id},3)).ok,true);
  assert.equal(saved.windows.get(3).length,1,'deleting a saved lesson must not close open tabs');
  const html=fs.readFileSync('stage-panel.html','utf8');
  for(const id of ['stage-controls','stage-add','stage-start','stage-next','stage-return','stage-prev','stage-end','stage-clear'])assert.ok(html.includes('id="'+id+'"'));
  const manifest=JSON.parse(fs.readFileSync('manifest.json','utf8'));
  assert.deepEqual(manifest.permissions,['storage','sidePanel','alarms']);
  assert.deepEqual(manifest.optional_permissions,['tabs']);
  const toolbar=fs.readFileSync('popup.html','utf8');
  assert.ok(toolbar.indexOf('id="new"')<toolbar.indexOf('id="open-stage-panel"'));
  assert.ok(!toolbar.includes('id="stage-controls"'));
  assert.ok(manifest.commands['stage-next'].suggested_key.default);
  assert.ok(manifest.commands['stage-return']);
  assert.ok(Object.values(manifest.commands).filter(x=>x.suggested_key?.default).length<=4);
  console.log('Stage passes queue, detour, physical-window isolation mocks, expired tabs, session privacy and normal placement recovery');
})().catch(e=>{console.error(e);process.exitCode=1;});
