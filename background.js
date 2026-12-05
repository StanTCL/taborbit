importScripts('order.js');
const DEFAULTS={delaySeconds:2,skipGrouped:false,paused:false,mode:'centre',clusterSize:9,centreStyle:'stable',deadZone:1,smartNew:true,newPlacement:'centre',openerPlacement:'inherit',instantNew:true,manualProtect:true,cooldownSeconds:3,closeFocus:'browser'};
let generation=0,timer=null,queue=Promise.resolve();
const fresh=new Map(),direct=new Set(),directIds=new Map();
const manual=new Map(),lastMove=new Map(),expected=new Map(),undoByWindow=new Map();
let startupUntil=0;
const lastTabKey=w=>'last_tab_'+w;
const lastFocusOnly=new Map();
async function rememberLastTab(w,id){
  if(!Number.isInteger(w)||w<0||!Number.isInteger(id)||id<0||!chrome.storage.session.set)return;
  const key=lastTabKey(w), pair=(await chrome.storage.session.get?.(key))?.[key];
  const ids=Array.isArray(pair)?pair.filter(x=>Number.isInteger(x)&&x>=0):[];
  if(ids[0]!==id)await chrome.storage.session.set({[key]:[id,...ids.filter(x=>x!==id)].slice(0,2)});
}
function focusOnlyVisit(w,id){
  const cue=lastFocusOnly.get(w);
  if(cue&&cue.id===id&&cue.until>=Date.now())return true;
  if(cue)lastFocusOnly.delete(w);
  return false;
}
async function backToLastTab(fromToolbar=false){
  cancel();const token=generation;
  return enqueue(async()=>{
    try{
      const [active]=await chrome.tabs.query({active:true,lastFocusedWindow:true});
      const w=active?.windowId;
      const interrupted={ok:false,error:'The current window or tab changed. Try again.'};
      if(!active||token!==generation||!await isBoundWindow(w,fromToolbar))return interrupted;
      const key=lastTabKey(w), ids=(await chrome.storage.session.get?.(key))?.[key];
      const target=Array.isArray(ids)?ids.find(id=>id!==active.id):undefined;
      if(!Number.isInteger(target)||target<0){
        await rememberLastTab(w,active.id);
        return {ok:false,error:'Switch to another tab in this window first.'};
      }
      const prior=await chrome.tabs.get(target).catch(()=>null);
      if(prior?.windowId!==w){
        if(token===generation&&chrome.storage.session.set)await chrome.storage.session.set({[key]:[active.id]});
        return {ok:false,error:'The previous tab closed or moved to another window.'};
      }
      const [selection,eligible]=await Promise.all([chrome.tabs.query({active:true,windowId:w}),isBoundWindow(w,fromToolbar)]);
      if(token!==generation||!eligible||selection.length!==1||selection[0].id!==active.id)return interrupted;
      const cue={id:target,until:Date.now()+1500};
      bounded(lastFocusOnly,w,cue);
      try{
        await chrome.tabs.update(target,{active:true});
        const [confirmed]=await chrome.tabs.query({active:true,windowId:w});
        if(confirmed?.id!==target){if(lastFocusOnly.get(w)===cue)lastFocusOnly.delete(w);return interrupted;}
        return {ok:true};
      }catch(error){if(lastFocusOnly.get(w)===cue)lastFocusOnly.delete(w);throw error;}
    }catch(error){report(error);return {ok:false,error:'Could not switch to the previous tab.'};}
  });
}
// Only a single decision for the current focus generation; never persisted.
let movementDecision=null;
function noteMovementDecision(id,w,token,reason){
  if(token===generation)movementDecision={id,w,token,reason};
}
async function describeCurrentMovement(){
  const ok=reason=>({ok:true,reason});
  const token=generation;
  try{
    const [tab]=await chrome.tabs.query({active:true,lastFocusedWindow:true});if(!tab)return ok('unknown');
    const w=tab.windowId;
    const [live,win,s,pauseUntil]=await Promise.all([chrome.tabs.get(tab.id),chrome.windows.get(w),windowSettings(w),timedPauseDeadline()]);
    if(token!==generation||!win.focused||!live.active||live.windowId!==w)return ok('unknown');
    if(s.stageActive)return ok('stage');
    if(s.paused)return ok('paused');
    if(isTimedPause(pauseUntil))return ok('timed-pause');
    if(s.leaveWindowUntouched)return ok('window-untouched');
    if(live.pinned)return ok('pinned');
    if(s.skipGrouped&&live.groupId!==-1)return ok('grouped');
    if(Date.now()<startupUntil)return ok('startup');
    if(s.manualProtect&&(manual.get(live.id)||0)>Date.now())return ok('manual');
    const d=movementDecision;
    return ok(d?.token===token&&d.id===live.id&&d.w===w?d.reason||'unknown':'unknown');
  }catch{return ok('unknown');}
}
function bounded(map,key,value){map.set(key,value);if(map.size>512)map.delete(map.keys().next().value);}
const UNDO_DEPTH=8, UNDO_MAX_WINDOWS=64, UNDO_MAX_TABS=128, UNDO_TTL_MS=10*60*1000;
async function moveOwned(id,index,w,guard,canMove){
  const t=await chrome.tabs.get(id);
  if(!canMove()||t.windowId!==w||t.pinned||t.groupId!==guard.groupId||t.index!==guard.index||t.index===index)return false;
  bounded(expected,id,{index,until:Date.now()+2000});
  try{await chrome.tabs.move(id,{index});}catch(e){expected.delete(id);throw e;}
  bounded(lastMove,id,Date.now());
  return true;
}
function enqueue(fn){queue=queue.catch(report).then(fn).catch(report);return queue;}
function boundary(t){return t?[t.id,t.groupId,Boolean(t.pinned)].join(':'):null;}
function captureUndo(tabs,part){
  if(!part.length||part.length>UNDO_MAX_TABS)return null;
  const start=part[0].index, groupId=part[0].groupId;
  if(part.some((t,i)=>t.index!==start+i||t.pinned||t.groupId!==groupId))return null;
  return {start,groupId,at:Date.now(),left:boundary(tabs[start-1]),
    right:boundary(tabs[start+part.length]),after:part.map(t=>t.id),steps:[]};
}
function recordStep(entry,id,from,to){
  if(!entry)return;
  entry.steps.push({id,from,to});
  entry.after.splice(to-entry.start,0,entry.after.splice(from-entry.start,1)[0]);
}
function rememberUndo(w,entry){
  if(!entry){undoByWindow.delete(w);return;}
  if(!entry.steps.length)return;
  const history=(undoByWindow.get(w)||[]).filter(item=>Date.now()-item.at<UNDO_TTL_MS);
  history.push(entry);
  undoByWindow.delete(w);undoByWindow.set(w,history.slice(-UNDO_DEPTH));
  if(undoByWindow.size>UNDO_MAX_WINDOWS)undoByWindow.delete(undoByWindow.keys().next().value);
}
function rememberSingle(w,tabs,part,id,from,to){
  const entry=captureUndo(tabs,part);recordStep(entry,id,from,to);rememberUndo(w,entry);
}
function matchesUndo(tabs,part,entry){
  return part.length===entry.after.length&&part.every((t,i)=>
    t.index===entry.start+i&&t.id===entry.after[i]&&!t.pinned&&t.groupId===entry.groupId)&&
    boundary(tabs[entry.start-1])===entry.left&&
    boundary(tabs[entry.start+part.length])===entry.right;
}
async function undo(){
  cancel();const token=generation;
  return enqueue(async()=>{
    let undone=0;
    const interruption=()=>({ok:false,undone,error:undone?
      'Undo stopped after a partial reversal because tabs or focus changed.':
      'Undo stopped because tabs or focus changed.'});
    try{
      const [active]=await chrome.tabs.query({active:true,lastFocusedWindow:true});
      if(!active||token!==generation)return interruption();
      const w=active.windowId,history=undoByWindow.get(w),entry=history?.at(-1);
      if(!entry||Date.now()-entry.at>=UNDO_TTL_MS){
        undoByWindow.delete(w);
        return {ok:false,error:'No recent move can be undone in this window.'};
      }
      while(entry.steps.length){
        const [tabs,win,s]=await Promise.all([chrome.tabs.query({windowId:w}),chrome.windows.get(w),settings()]);
        if(token!==generation||!win.focused||undoByWindow.get(w)!==history)return interruption();
        tabs.sort((a,b)=>a.index-b.index);
        const step=entry.steps.at(-1),tab=tabs.find(t=>t.id===step.id);
        if(!tab||tab.index!==step.to||!matchesUndo(tabs,segment(tabs,tab),entry)){
          undoByWindow.delete(w);
          return {ok:false,undone,error:'Tab order or group boundaries changed. Undo history was cleared for this window.'};
        }
        if(s.skipGrouped&&tab.groupId!==-1)return {ok:false,undone,error:'Grouped tabs are protected by your settings.'};
        if(!await moveOwned(step.id,step.from,w,tab,()=>token===generation&&undoByWindow.get(w)===history))return interruption();
        entry.after.splice(step.from-entry.start,0,entry.after.splice(step.to-entry.start,1)[0]);
        entry.steps.pop();undone++;
        bounded(manual,step.id,Date.now()+30000);
      }
      if(undoByWindow.get(w)===history){history.pop();if(!history.length)undoByWindow.delete(w);}
      return {ok:true,undone,remaining:history.length};
    }catch(e){
      report(e);
      return {ok:false,undone,error:undone?'Undo stopped after a partial reversal.':'Could not undo the last move. Try again.'};
    }
  });
}
const report=e=>console.warn("TabOrbit:",e);
const settings=()=>chrome.storage.sync.get(DEFAULTS);
// Stage state contains only selected open-tab IDs and lasts for the browser session.
const STAGE_LIMIT=32;
const STAGE_ACTIONS=new Set(['stage-state','stage-set-queue','stage-repair','stage-add','stage-start','stage-prev','stage-next','stage-return','stage-end','stage-clear']);
const stageKey=w=>'stage_'+w;
async function readStage(w){
  const key=stageKey(w);
  const s=(await chrome.storage.session.get?.(key))?.[key];
  const tabs=[...new Set((Array.isArray(s?.tabs)?s.tabs:[]).filter(id=>Number.isInteger(id)&&id>=0))].slice(0,STAGE_LIMIT);
  const cursor=tabs.includes(s?.cursor)?s.cursor:null;
  return {tabs,cursor,active:s?.active===true&&cursor!==null};
}
function stageSummary(state,live){
  const index=state.tabs.indexOf(state.cursor);
  return {active:state.active,total:state.tabs.length,available:state.tabs.filter(id=>live.has(id)).length,
    step:index+1,currentAvailable:live.has(state.cursor),
    canPrev:state.active&&state.tabs.slice(0,index).some(id=>live.has(id)),
    canNext:state.active&&state.tabs.slice(index+1).some(id=>live.has(id))};
}
// The native toolbar can report the browser as unfocused while keeping its popup open.
function isToolbarPopup(sender){
  return !sender.tab&&(!sender.documentLifecycle||sender.documentLifecycle==='active')&&
    typeof chrome.runtime.getURL==='function'&&['popup.html','stage-panel.html'].some(page=>sender.url===chrome.runtime.getURL(page));
}
async function isBoundWindow(id,fromToolbar=false){
  if(!Number.isInteger(id)||id<0)return false;
  try{
    const window=await chrome.windows.get(id);
    if(fromToolbar&&window.type!=='normal')return false;
    if(window.focused)return true;
    if(!fromToolbar||!chrome.windows.getLastFocused)return false;
    const last=await chrome.windows.getLastFocused({windowTypes:['normal']});
    return last?.type==='normal'&&last.id===id;
  }catch{return false;}
}
const LESSON_LIBRARY='stageLessonsV1', LESSON_MAX=20;
const LESSON_ACTIONS=new Set(['lesson-list','lesson-preview','lesson-save','lesson-open','lesson-delete','lesson-accept']);
const lessonWindowKey=w=>'lesson_review_'+w;
const lessonUrl=value=>{
  if(typeof value!=='string'||value.length>4096)return null;
  try{const u=new URL(value);return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password?u.href:null;}catch{return null;}
};
async function readLessonWindow(w){
  const k=lessonWindowKey(w);
  return (await chrome.storage.session.get?.(k))?.[k]||null;
}
async function readLessons(){
  const values=(await chrome.storage.local.get(LESSON_LIBRARY))[LESSON_LIBRARY];
  return (Array.isArray(values)?values:[]).filter(l=>typeof l?.id==='string'&&typeof l.name==='string'&&
    Array.isArray(l.urls)&&l.urls.length>=1&&l.urls.length<=STAGE_LIMIT&&l.urls.every(u=>lessonUrl(u)===u)).slice(0,LESSON_MAX);
}
async function hasTabAccess(){
  return !!(await chrome.permissions?.contains?.({permissions:['tabs']}));
}
async function checkLessonWindow(w,queue,rows){
  const pending=await readLessonWindow(w);
  if(!pending||!Array.isArray(pending.steps))return null;
  const selected=new Map(rows.filter(t=>t.windowId===w).map(t=>[t.id,t]));
  const steps=[];
  let waiting=false;
  const readable=await hasTabAccess();
  for(const [index,id] of queue.entries()){
    const expected=pending.steps.find(step=>step.id===id)?.url, tab=selected.get(id);
    if(!expected||!tab)continue;
    const current=readable?lessonUrl(tab.url):null;
    let state='ready';
    if(tab.status==='loading'){state='loading';waiting=true;}
    else if(!readable||!current)state='unverified';
    else if(current!==expected)state='different';
    if(state!=='ready'){
      // Non-HTTP destinations and revoked permission expose no URL.
      steps.push({step:index+1,state,expected,current});
    }
  }
  return {name:pending.name,steps,waiting,confirmed:pending.confirmed===true,
    blocked:waiting||(pending.confirmed!==true&&steps.length>0)};
}
async function lessonMessage(msg,sender){
  if(!isToolbarPopup(sender)||sender.url!==chrome.runtime.getURL('stage-panel.html'))
    return {ok:false,error:'Open demos in the Stage side panel.'};
  return enqueue(async()=>{
    const fail=error=>({ok:false,error});
    try{
      const w=msg.windowId;
      if(!await isBoundWindow(w,true)||(await chrome.windows.get(w)).incognito)
        return fail('Saved demos require a normal, non-incognito window.');
      if(!chrome.storage.local)return fail('Local demo storage is unavailable.');
      const listing=async()=>({ok:true,lessons:(await readLessons()).map(l=>({id:l.id,name:l.name,count:l.urls.length}))});
      if(msg.action==='lesson-list')return listing();
      if(msg.action==='lesson-accept'){
        const pending=await readLessonWindow(w);
        if(!pending)return fail('No reopened demo is awaiting review.');
        const [stage,rows]=await Promise.all([readStage(w),chrome.tabs.query({windowId:w})]);
        const review=await checkLessonWindow(w,stage.tabs,rows);
        if(stage.active||review?.waiting)return fail('Wait for the demo tabs to finish loading first.');
        await chrome.storage.session.set({[lessonWindowKey(w)]:{...pending,confirmed:true}});
        return {ok:true,message:'Opened tabs accepted for this session. Start Stage when ready.'};
      }
      if(msg.action==='lesson-preview'||msg.action==='lesson-save'){
        if(!await hasTabAccess())return fail('Allow Tabs access to review URLs for this demo.');
        const [stage,tabs]=await Promise.all([readStage(w),chrome.tabs.query({windowId:w})]);
        if(stage.active||!stage.tabs.length)return fail('Build a Stage queue before saving a demo.');
        const live=new Map(tabs.filter(t=>t.windowId===w).map(t=>[t.id,t]));
        const rows=stage.tabs.map((id,i)=>({id,step:i+1,url:lessonUrl(live.get(id)?.url)}));
        if(msg.action==='lesson-preview')return {ok:true,rows};
        const name=typeof msg.name==='string'?msg.name.trim().slice(0,80):'';
        const selected=msg.selected;
        if(!name||!Array.isArray(selected)||selected.length<1||selected.length>STAGE_LIMIT||new Set(selected.map(x=>x?.id)).size!==selected.length)
          return fail('Name the demo and select at least one page.');
        if(selected.some(x=>!x?.url||!rows.some(y=>y.id===x.id&&y.url===x.url)))
          return fail('A selected page changed. Review its URL again before saving.');
        const lessons=await readLessons();
        if(lessons.length>=LESSON_MAX)return fail('You can keep 20 demos. Remove one before saving another.');
        if(lessons.some(l=>l.name.toLowerCase()===name.toLowerCase()))return fail('That demo name is already in use.');
        const urls=rows.filter(y=>selected.some(x=>x.id===y.id)).map(x=>x.url);
        if(!await isBoundWindow(w,true)||!await hasTabAccess())return fail('The window or Tabs permission changed. Try again.');
        await chrome.storage.local.set({[LESSON_LIBRARY]:[...lessons,{id:crypto.randomUUID(),name,urls}]});
        return {...await listing(),message:'Demo saved on this computer.'};
      }
      const lessons=await readLessons(), lesson=lessons.find(x=>x.id===msg.id);
      if(!lesson)return fail('That saved demo is unavailable.');
      if(msg.action==='lesson-delete'){
        await chrome.storage.local.set({[LESSON_LIBRARY]:lessons.filter(x=>x.id!==lesson.id)});
        return {...await listing(),message:'Saved demo removed; open tabs are unchanged.'};
      }
      if(msg.action==='lesson-open'){
        const win=await chrome.windows.create({type:'normal',focused:false,url:lesson.urls});
        if(!Number.isInteger(win?.id)||win.id<0||win.id===w)return fail('Could not open a new demo window.');
        const rows=(await chrome.tabs.query({windowId:win.id})).filter(t=>t.windowId===win.id).sort((a,b)=>a.index-b.index);
        if(rows.length!==lesson.urls.length||rows.some(t=>!Number.isInteger(t.id)||t.id<0))
          return fail('Some pages did not open. Review the new window before presenting.');
        const steps=rows.map((t,i)=>({id:t.id,url:lesson.urls[i]}));
        await chrome.storage.session.set({
          [lessonWindowKey(win.id)]:{name:lesson.name,steps},
          [stageKey(win.id)]:{tabs:steps.map(x=>x.id),cursor:null,active:false},
        });
        return {ok:true,windowId:win.id,message:'Demo opened in a new window. Review it before pressing Start Stage.'};
      }
      return fail('Unknown demo action.');
    }catch(error){report(error);return fail('Could not complete the demo action.');}
  });
}

function stageAction(action,expectedWindow,requestedTabs,includeChoices=false,fromToolbar=false,showTitles=true){
  if(!STAGE_ACTIONS.has(action))return Promise.resolve({ok:false,error:'Unknown Stage command.'});
  return enqueue(async()=>{
    try{
      // A verified popup may use its own normal browser window, never a different window.
      const bound=fromToolbar&&Number.isInteger(expectedWindow)&&expectedWindow>=0;
      const [origin]=await chrome.tabs.query(bound?{active:true,windowId:expectedWindow}:{active:true,lastFocusedWindow:true});
      const w=origin?.windowId;
      if(!Number.isInteger(w)||(expectedWindow!==undefined&&expectedWindow!==w)||!await isBoundWindow(w,bound))
        return {ok:false,error:'Open Stage in the window you want to present.'};
      const [state,rows]=await Promise.all([readStage(w),chrome.tabs.query({windowId:w})]);
      const arms=idleSupport()&&includeChoices?await idleArms():[];
      const canArm=idleSupport()&&includeChoices&&!state.active&&await sleepContext(null,w);
      const choices=rows.filter(t=>t.windowId===w&&Number.isInteger(t.id)&&t.id>=0).sort((a,b)=>a.index-b.index)
        .map(t=>({id:t.id,index:t.index,discarded:t.discarded===true,
          idleArmed:arms.some(a=>a.id===t.id&&a.w===w),
          idleEligible:canArm&&!state.tabs.includes(t.id)&&eligibleForSleep(t,w),title:includeChoices&&showTitles&&typeof t.title==='string'?t.title.trim().replace(/\s+/g,' ').slice(0,4096):''}));
      const live=new Set(choices.map(t=>t.id));
      // Normal Stage uses IDs only. URL comparison is confined to explicitly reopened demos.
      const lesson=includeChoices?await checkLessonWindow(w,state.tabs,rows):null;
      const activeId=rows.find(t=>t.windowId===w&&t.active&&live.has(t.id))?.id??(live.has(origin.id)?origin.id:null);
      const describe=(s,currentTabId=activeId)=>({...stageSummary(s,live),queue:s.tabs.slice(),choices,currentTabId,lesson,idleSupported:idleSupport(),detour:s.active&&currentTabId!==s.cursor});
      const say=(s,message,currentTabId)=>({ok:true,...describe(s,currentTabId),message});
      const fail=error=>({ok:false,...describe(state),error});
      const save=async(next,message,currentTabId)=>{
        await chrome.storage.session.set({[stageKey(w)]:next});
        return say(next,message,currentTabId);
      };
      if(action==='stage-state')return say(state);
      if(action==='stage-set-queue'){
        if(state.active)return fail('End Stage before editing the queue.');
        if(!Array.isArray(requestedTabs)||requestedTabs.length>STAGE_LIMIT||
          new Set(requestedTabs).size!==requestedTabs.length||requestedTabs.some(id=>!live.has(id)))
          return fail('A tab closed, moved, or the queue reached its 32-tab limit. Review your picks.');
        return save({tabs:requestedTabs.slice(),cursor:null,active:false},'Queue updated.');
      }
      if(action==='stage-repair'){
        if(state.active)return fail('End Stage before editing the queue.');
        if(!Array.isArray(requestedTabs)||![1,2].includes(requestedTabs.length))return fail('Invalid Stage repair.');
        const [missing,replacement]=requestedTabs;
        const index=state.tabs.indexOf(missing);
        if(index<0||live.has(missing))return fail('That unavailable step changed. Review the queue.');
        const tabs=state.tabs.slice();
        if(requestedTabs.length===2){
          if(replacement!==activeId||!live.has(replacement)||tabs.includes(replacement))
            return fail('The current tab changed or is already queued.');
          tabs[index]=replacement;
          return save({tabs,cursor:null,active:false},'Replaced step '+(index+1)+'.');
        }
        tabs.splice(index,1);
        return save({tabs,cursor:null,active:false},'Removed unavailable step '+(index+1)+'.');
      }
      if(action==='stage-add'){
        if(state.active)return fail('End Stage before editing the queue.');
        const tabs=state.tabs.filter(id=>live.has(id));
        if(tabs.length!==state.tabs.length)return fail('Remove unavailable steps and review the queue before adding a tab.');
        if(activeId!==origin.id||!live.has(activeId))return fail('The current tab changed. Try adding it again.');
        if(tabs.includes(activeId))return say(state,'This tab is already queued.');
        if(tabs.length>=STAGE_LIMIT)return fail('Stage supports up to 32 tabs.');
        return save({tabs:[...tabs,activeId],cursor:null,active:false},'Added the current tab.');
      }
      if(action==='stage-clear'){
        if(state.active)return fail('End Stage before clearing the queue.');
        await chrome.storage.session.remove([stageKey(w),lessonWindowKey(w)]);
        return say({tabs:[],cursor:null,active:false},'Queue cleared.');
      }
      if(action==='stage-end'){
        if(!state.active)return say(state,'Stage is already off.');
        cancel();closePlans.delete(w);closeVisits.delete(w);
        return save({tabs:state.tabs.filter(id=>live.has(id)),cursor:null,active:false},'Stage ended. Your usual window rules apply again.');
      }
      let next;
      if(action==='stage-start'){
        if(state.active)return fail('Stage is already on.');
        const ready=lesson??await checkLessonWindow(w,state.tabs,rows);
        if(ready?.blocked)return fail('Review the opened demo pages before starting Stage.');
        // The popup submits the exact queue it displayed. Never substitute a different first step.
        if((fromToolbar||requestedTabs!==undefined)&&(!Array.isArray(requestedTabs)||
          requestedTabs.length!==state.tabs.length||requestedTabs.some((id,i)=>id!==state.tabs[i])))
          return fail('The queue changed. Review Presentation order and start again.');
        if(!state.tabs.length)return fail('Add an open tab before starting.');
        if(!live.has(state.tabs[0]))return fail('Step 1 is no longer in this window. Remove unavailable steps and review the queue.');
        if(state.tabs.some(id=>!live.has(id)))return fail('A queued tab is unavailable. Replace or remove it before starting.');
        next={tabs:state.tabs.slice(),cursor:state.tabs[0],active:true};
      }else{
        if(!state.active)return fail('Start Stage first.');
        const i=state.tabs.indexOf(state.cursor);
        const cursor=action==='stage-return'?state.cursor:
          (action==='stage-next'?state.tabs.slice(i+1):state.tabs.slice(0,i).reverse()).find(id=>live.has(id));
        if(!live.has(cursor))return fail(action==='stage-return'?'That demo tab was closed or moved. Use Next or Previous for another step.':'No open demo tab in that direction.');
        next={...state,cursor};
      }
      // Do not override a selection made while this request was being prepared.
      const token=generation;
      const [eligible,active,target]=await Promise.all([isBoundWindow(w,bound),chrome.tabs.query({windowId:w,active:true}),chrome.tabs.get(next.cursor)]);
      if(token!==generation||!eligible||active.length!==1||active[0].id!==origin.id||target.id!==next.cursor||target.windowId!==w)
        return fail('The active window or tab changed. Try again.');
      if(action==='stage-start'){
        cancel();closePlans.delete(w);closeVisits.delete(w);
        await chrome.storage.session.set({[stageKey(w)]:next});
        // Recheck after saving: activation could have changed while storage was pending.
        const [eligible,selected,first]=await Promise.all([isBoundWindow(w,bound),chrome.tabs.query({windowId:w,active:true}),chrome.tabs.get(next.cursor).catch(()=>null)]);
        if(!eligible||selected.length!==1||selected[0].id!==origin.id||first?.windowId!==w||first.id!==next.cursor){
          await chrome.storage.session.set({[stageKey(w)]:state});
          return fail('The active window or tab changed. Try again.');
        }
      }
      try{
        if(next.cursor!==origin.id)await chrome.tabs.update(next.cursor,{active:true});
        const selected=await chrome.tabs.query({windowId:w,active:true});
        if(selected.length!==1||selected[0].id!==next.cursor||selected[0].windowId!==w){
          if(action==='stage-start')await chrome.storage.session.set({[stageKey(w)]:state});
          return fail('Chrome did not select the intended demo tab. Try again.');
        }
      }catch{
        if(action==='stage-start')await chrome.storage.session.set({[stageKey(w)]:state});
        return fail('The demo tab is no longer available.');
      }
      if(action==='stage-start'){
        await chrome.storage.session.remove(lessonWindowKey(w)).catch(report);
        return say(next,'Stage started.',next.cursor);
      }
      return save(next,action==='stage-return'?'Back to your demo.':'Demo step selected.',next.cursor);
    }catch{
      return {ok:false,error:'Stage could not read this browser window. Try again.'};
    }
  });
}

const WINDOW_RULES=new Set(['inherit','stable','adaptive','strict','smart','left','right','untouched']);
const windowRuleKey=w=>'window_rule_'+w;
async function readWindowRule(w){
  if(!Number.isInteger(w)||w<0)return 'inherit';
  const key=windowRuleKey(w);
  const rule=(await chrome.storage.session.get?.(key))?.[key];
  return WINDOW_RULES.has(rule)?rule:'inherit';
}
async function windowSettings(w){
  const [s,rule,stage,lesson]=await Promise.all([settings(),readWindowRule(w).catch(()=> 'untouched'),readStage(w).catch(()=>({active:true})),readLessonWindow(w).catch(()=>null)]);
  if(stage.active||lesson)return {...s,stageActive:true};
  if(rule==='inherit')return s;
  if(rule==='untouched')return {...s,leaveWindowUntouched:true};
  if(rule==='left'||rule==='right')return {...s,mode:rule};
  return {...s,mode:'centre',centreStyle:rule};
}
async function windowRuleMessage(msg,fromToolbar=false){
  const w=msg.windowId;
  if(!await isBoundWindow(w,fromToolbar))return {ok:false,error:'The popup window is no longer focused.'};
  if(msg.action==='read-window-rule')return {ok:true,rule:await readWindowRule(w)};
  if(!WINDOW_RULES.has(msg.rule))return {ok:false,error:'Unknown window rule.'};
  return enqueue(async()=>{
    try{
      if(!await isBoundWindow(w,fromToolbar))return {ok:false,error:'The popup window is no longer focused.'};
      cancel();
      closePlans.delete(w);
      const key=windowRuleKey(w);
      if(msg.rule==='inherit')await chrome.storage.session.remove(key);
      else await chrome.storage.session.set({[key]:msg.rule});
      // Don't arrange immediately: the new rule applies to the next eligible browser event.
      cancel();
      closePlans.delete(w);
      return {ok:true,rule:msg.rule};
    }catch{return {ok:false,error:'Could not save this window rule.'};}
  });
}
const timedPauseKey='timedPauseUntil';
function isTimedPause(until,now=Date.now()){return Number.isFinite(until)&&until>now;}
async function timedPauseDeadline(){
  return (await chrome.storage.session.get(timedPauseKey))[timedPauseKey];
}
// Post-close focus is opt-in. Use only this worker's observed tab IDs and event order.
const closeVisits=new Map(), closePlans=new Map();
let closeMode='browser',closeSettingsEpoch=0;
function setCloseMode(mode){
  if(!['last','opener'].includes(mode))mode='browser';
  if(closeMode!==mode){closeMode=mode;closeVisits.clear();closePlans.clear();}
}
const initialCloseEpoch=closeSettingsEpoch;
settings().then(s=>{if(initialCloseEpoch===closeSettingsEpoch)setCloseMode(s.closeFocus);}).catch(report);
function noteCloseActivation(id,w){
  if(closeMode==='browser')return;
  const prior=closeVisits.get(w),plan=closePlans.get(w);
  if(plan&&plan.successor!==null)closePlans.delete(w);
  const record={id,opener:prior?.id===id?prior.opener:null,
    recent:[id,...(prior?.recent||[]).filter(previous=>previous!==id)].slice(0,32)};
  bounded(closeVisits,w,record);
  if(closeMode==='opener'&&record.opener===null){
    chrome.tabs.get(id).then(tab=>{
      if(closeVisits.get(w)===record&&tab.active&&tab.windowId===w&&Number.isInteger(tab.openerTabId)&&tab.openerTabId!==id)record.opener=tab.openerTabId;
    }).catch(()=>{});
  }
  if(!plan||closePlans.get(w)!==plan)return;
  plan.successor=id;
  // Give a subsequent activation time to invalidate this one-shot plan.
  setTimeout(()=>applyCloseFocus(plan).catch(report),50);
}
function noteCloseRemoval(id,{windowId:w,isWindowClosing}){
  if(closeMode==='browser')return;
  const conflicting=closePlans.delete(w);
  if(isWindowClosing){closeVisits.delete(w);return;}
  const record=closeVisits.get(w);
  if(!record)return;
  const recent=record.recent.filter(previous=>previous!==id);
  if(record.id!==id){record.recent=recent;return;}
  closeVisits.set(w,{id:null,opener:null,recent});
  if(conflicting||Date.now()<startupUntil)return;
  const mode=closeMode,target=mode==='opener'?record.opener:recent[0];
  if(!Number.isInteger(target)||target===id)return;
  // Read Chrome's already-selected successor at removal time. Missing/inverted
  // event order or an ambiguous snapshot means the browser keeps its choice.
  const snapshot=Promise.all([chrome.tabs.query({windowId:w,active:true}),chrome.windows.get(w)])
    .then(([tabs,window])=>window.focused&&tabs.length===1&&tabs[0].id!==id?tabs[0].id:null).catch(()=>null);
  bounded(closePlans,w,{w,mode,target,snapshot,previousRecent:recent,successor:null,started:Date.now()});
}
async function applyCloseFocus(plan){
  const {w,mode,target,successor}=plan;
  const validPlan=()=>closePlans.get(w)===plan&&closeMode===mode&&
    closeVisits.get(w)?.id===successor&&Date.now()-plan.started<=350;
  try{
    if(!validPlan()||target===successor)return;
    if(await plan.snapshot!==successor||!validPlan())return;
    const [window,current,chosen,s,pauseUntil]=await Promise.all([
      chrome.windows.get(w),chrome.tabs.query({windowId:w,active:true}),
      chrome.tabs.get(target),windowSettings(w),timedPauseDeadline()
    ]);
    if(!validPlan()||!window.focused||current.length!==1||current[0].id!==successor||
      chosen?.id!==target||chosen.windowId!==w||s.paused||isTimedPause(pauseUntil)||s.leaveWindowUntouched||s.stageActive||s.closeFocus!==mode)return;
    closePlans.delete(w);
    const observed=closeVisits.get(w),previous=observed.recent;
    // A transient browser successor is not a visit when we actually redirect it.
    observed.recent=plan.previousRecent;
    try{await chrome.tabs.update(target,{active:true});}
    catch(e){if(closeVisits.get(w)===observed)observed.recent=previous;throw e;}
  }catch{/* Tabs or the window can disappear during a normal close. Leave focus alone. */}
  finally{if(closePlans.get(w)===plan)closePlans.delete(w);}
}
function cancel(){generation++;clearTimeout(timer);timer=null;}
async function schedule(tabId,windowId){
  cancel(); const token=generation;
  const [s,pauseUntil]=await Promise.all([windowSettings(windowId),timedPauseDeadline()]); if(s.paused||s.leaveWindowUntouched||s.stageActive||isTimedPause(pauseUntil)||token!==generation||Date.now()<startupUntil)return;
  const marker=fresh.get(tabId);
  // Coalesced focus events must not reclassify a placed foreground tab as an ordinary visit.
  if(s.smartNew&&marker?.handled)return;
  const created=marker&&Date.now()-marker.at<3000?marker:null;
  const immediate=!!created&&s.smartNew&&s.instantNew;
  const delay=immediate?0:Number(s.delaySeconds);
  const wait=Math.min(10,Math.max(0,Number.isFinite(delay)?delay:2))*1000;
  if(wait>0)noteMovementDecision(tabId,windowId,token,'waiting');
  timer=setTimeout(()=>{
    enqueue(()=>visit(tabId,windowId,token,s.smartNew?created:null));
  },wait);
}
async function valid(id,w,token){
  if(token!==generation)return false;
  try { const [tab,win,s,pauseUntil]=await Promise.all([chrome.tabs.get(id),chrome.windows.get(w),windowSettings(w),timedPauseDeadline()]);
    return token===generation&&Date.now()>=startupUntil&&!s.paused&&!s.leaveWindowUntouched&&!s.stageActive&&!isTimedPause(pauseUntil)&&(!s.manualProtect||(manual.get(id)||0)<=Date.now())&&tab.active&&!tab.pinned&&tab.windowId===w&&win.focused;
  }catch{return false;}
}
// Never cross group boundaries: ungrouped tabs are arranged within their contiguous segment.
function segment(tabs,active){
  if(active.groupId!==-1)return tabs.filter(t=>!t.pinned&&t.groupId===active.groupId);
  const i=tabs.findIndex(t=>t.id===active.id); let a=i,b=i;
  while(a>0&&!tabs[a-1].pinned&&tabs[a-1].groupId===-1)a--;
  while(b+1<tabs.length&&!tabs[b+1].pinned&&tabs[b+1].groupId===-1)b++;
  return tabs.slice(a,b+1);
}
// Explicit popup commands move one tab without changing the automatic arrangement.
function moveActiveOnce(position){
  cancel(); const token=generation;
  return enqueue(async()=>{
    try{
      const [active]=await chrome.tabs.query({active:true,lastFocusedWindow:true});
      if(!active||token!==generation)return {ok:false,error:'No active tab to move.'};
      if(active.pinned)return {ok:false,error:'Pinned tabs are protected.'};
      const w=active.windowId;
      const [tabs,win,s,current]=await Promise.all([
        chrome.tabs.query({windowId:w}),chrome.windows.get(w),settings(),chrome.tabs.get(active.id)
      ]);
      tabs.sort((a,b)=>a.index-b.index);
      const tab=tabs.find(t=>t.id===active.id);
      if(token!==generation||!win.focused||!tab||tab.pinned||!current.active||
        current.windowId!==w||current.groupId!==tab.groupId||current.index!==tab.index)
        return {ok:false,error:'The active tab changed. Try again.'};
      if(s.skipGrouped&&tab.groupId!==-1)return {ok:false,error:'Grouped tabs are protected by your settings.'};
      const eligible=segment(tabs,tab);
      const offset=stableTarget(eligible.map(t=>t.id),tab.id,position,0);
      if(offset<0)return {ok:false,error:'No safe position is available.'};
      const to=eligible[offset].index;
      if(to===tab.index)return {ok:true,moved:false};
      if(!await moveOwned(tab.id,to,w,tab,()=>token===generation))return {ok:false,error:'The active tab changed. Try again.'};
      if(token===generation)rememberSingle(w,tabs,eligible,tab.id,tab.index,to);
      bounded(manual,tab.id,Date.now()+30000);
      return {ok:true,moved:true};
    }catch{
      return {ok:false,error:'Could not move the active tab. Try again.'};
    }
  });
}
async function visit(id,w,token,created=null){
  noteMovementDecision(id,w,token,null);
  if(!await valid(id,w,token))return;
  const [s,tabs]=await Promise.all([windowSettings(w),chrome.tabs.query({windowId:w})]);
  tabs.sort((a,b)=>a.index-b.index); const active=tabs.find(t=>t.id===id);
  if(s.leaveWindowUntouched||!active||active.pinned||(s.skipGrouped&&active.groupId!==-1)||!await valid(id,w,token))return;
  if(s.smartNew&&fresh.get(id)?.handled)return;
  const finishNew=()=>{if(created&&fresh.get(id)===created)created.handled=true;};
  if(!created)fresh.delete(id);
  if(!created&&Date.now()-(lastMove.get(id)||0)<Math.max(0,Number(s.cooldownSeconds)||0)*1000){
    noteMovementDecision(id,w,token,'cooldown');return;
  }
  let recent=[id];
  if(s.mode==='centre'&&['adaptive','strict'].includes(s.centreStyle)){
    const key='recent_'+w, live=new Set(tabs.map(t=>t.id));
    const previous=(await chrome.storage.session.get(key))[key]||[];
    recent=[id,...previous.filter(x=>x!==id&&live.has(x))];
    if(JSON.stringify(previous)!==JSON.stringify(recent))await chrome.storage.session.set({[key]:recent});
  }
  const part=segment(tabs,active), ids=part.map(t=>t.id), start=part[0].index;
  const smartCentre=s.mode==='centre'&&s.centreStyle==='smart';
  const openerOverride=['centre','left','right','adjacent','smart','adaptive','native'].includes(s.openerPlacement);
  const placement=Number.isInteger(created?.parent)&&openerOverride?s.openerPlacement:s.newPlacement;
  const smartNew=s.smartNew&&(s.newPlacement==='smart'||s.openerPlacement==='smart');
  let stats={};
  // Keep a working set even when ordinary activation uses a different arrangement.
  if(smartCentre||smartNew){
    const key='focus_'+w;
    // Session storage survives worker suspension, but not a browser restart.
    try{stats=(await chrome.storage.session.get(key))[key]||{};}catch(e){report(e);}
    stats=recordFocus(stats,tabs.map(t=>t.id),id,active.openerTabId,Date.now());
    try{await chrome.storage.session.set({[key]:stats});}catch(e){report(e);}
  }
  if(created||s.mode!=='centre'||s.centreStyle!=='strict'){
    if(created&&placement==='native'){noteMovementDecision(id,w,token,'native');finishNew();return;}
    const edgeOrCentre=created&&['left','right','centre'].includes(placement);
    const mode=edgeOrCentre?placement:s.mode;
    const useSmart=created?s.smartNew&&placement==='smart':smartCentre;
    let target;
    const besideOpener=created&&placement==='adjacent'&&ids.includes(created.parent);
    if(besideOpener)target=adjacentTarget(ids,id,created.parent);
    else if(useSmart)target=smartTarget(ids,id,stats,Date.now(),s.deadZone,s.clusterSize);
    else if(!created&&mode==='centre'&&s.centreStyle==='adaptive')target=adaptiveTarget(ids,id,recent,s.deadZone,s.clusterSize);
    else target=stableTarget(ids,id,mode,s.deadZone);
    if(target<0||ids[target]===id){
      if(target>=0){
        const centreInRange=!besideOpener&&!useSmart&&mode==='centre'&&stableTarget(ids,id,mode,s.deadZone)===ids.indexOf(id);
        noteMovementDecision(id,w,token,centreInRange?'tolerance':'position');
      }
      finishNew();return;
    }
    for(let retry=0;retry<10;retry++){
      if(!await valid(id,w,token))return;
      const now=(await chrome.tabs.query({windowId:w})).sort((a,b)=>a.index-b.index);
      const current=now.find(t=>t.id===id); if(!current||current.groupId!==active.groupId)return;
      const p=segment(now,current);
      if(p[0]?.index!==start||p.length!==ids.length||p.some((t,j)=>t.id!==ids[j]))return;
      if(!await valid(id,w,token))return;
      try{
        const to=start+target;
        if(await moveOwned(id,to,w,current,()=>token===generation)&&token===generation){
          rememberSingle(w,now,p,id,current.index,to);
          noteMovementDecision(id,w,token,'moved');
        }
        finishNew();return;
      }
      catch(e){if(!/cannot be edited|dragging/i.test(String(e)))throw e;await new Promise(r=>setTimeout(r,250));}
    }
    return;
  }
  let desired;
  if(s.mode==='centre') desired=arrange(ids,recent,'centre',Number(s.clusterSize)||0);
  else desired=s.mode==='left'?[id,...ids.filter(x=>x!==id)]:[...ids.filter(x=>x!==id),id];
  if(desired.every((value,index)=>value===ids[index]))noteMovementDecision(id,w,token,'position');
  // Keep the entire Strict Recency reordering as one undoable transaction.
  const entry=captureUndo(tabs,part);
  let anyMoved=false;
  try{
    for(let i=0;i<desired.length;i++){
      if(ids[i]===desired[i])continue;
      if(s.manualProtect&&ids.some(x=>(manual.get(x)||0)>Date.now())){
        noteMovementDecision(id,w,token,'manual-neighbour');return;
      }
      let moved=false;
      for(let retry=0;retry<10;retry++){
        if(!await valid(id,w,token))return;
        const now=(await chrome.tabs.query({windowId:w})).sort((a,b)=>a.index-b.index);
        const current=now.find(t=>t.id===id); if(!current)return;
        const p=segment(now,current);
        if(p[0]?.index!==start||p.length!==ids.length||p.some((t,j)=>t.id!==ids[j]))return;
        if(!await valid(id,w,token))return;
        const moving=p.find(t=>t.id===desired[i]);
        const to=start+i;
        try{
          if(!await moveOwned(moving.id,to,w,moving,()=>token===generation))return;
          recordStep(entry,moving.id,moving.index,to);
          anyMoved=true;moved=true;break;
        }catch(e){if(!/cannot be edited|dragging/i.test(String(e)))throw e;await new Promise(r=>setTimeout(r,250));}
      }
      if(!moved)return;
      ids.splice(ids.indexOf(desired[i]),1);ids.splice(i,0,desired[i]);
    }
  }finally{
    if(anyMoved&&token===generation){rememberUndo(w,entry);noteMovementDecision(id,w,token,'rearranged');}
  }
}
// Only foreground creations qualify. A short-lived marker coalesces creation and activation.
chrome.tabs.onCreated.addListener(t=>{
  if(Date.now()<startupUntil||!t.active||t.pinned||direct.has(t.windowId)||directIds.has(t.id))return;
  fresh.set(t.id,{parent:t.openerTabId,at:Date.now(),windowId:t.windowId});
  // Bound the map without periodic polling. Background/session tabs are not queued.
  if(fresh.size>64)fresh.delete(fresh.keys().next().value);
  chrome.windows.get(t.windowId).then(win=>{if(win.focused)return current();else fresh.delete(t.id);}).catch(report);
});
async function createCentred(){
  const [s,pauseUntil]=await Promise.all([settings(),timedPauseDeadline()]);const [active]=await chrome.tabs.query({active:true,lastFocusedWindow:true});
  if(!active)return;const w=active.windowId;
  if(direct.has(w))return;direct.add(w);cancel();
  try{const tabs=(await chrome.tabs.query({windowId:w})).sort((a,b)=>a.index-b.index);
    
    // Insert outside groups: prefer the active ungrouped segment, otherwise a safe boundary.
    const part=!active.pinned&&active.groupId===-1?segment(tabs,active):[];
    const index=part.length?part[0].index+Math.ceil(part.length/2):tabs.length;
    const t=await chrome.tabs.create({windowId:w,active:true,index:(s.paused||isTimedPause(pauseUntil))?tabs.length:index}); if(t?.id!==undefined){directIds.set(t.id,Date.now());if(directIds.size>64)directIds.delete(directIds.keys().next().value);}
  }finally{direct.delete(w);}
}
// Ignore activations in background windows (e.g. scripted tab creation).
chrome.tabs.onActivated.addListener(({tabId,windowId})=>{
  cancelScheduledSleep(tabId);
  enqueue(()=>rememberLastTab(windowId,tabId));
  noteCloseActivation(tabId,windowId);
  if(focusOnlyVisit(windowId,tabId)){
    cancel();noteMovementDecision(tabId,windowId,generation,'last-tab');
    return;
  }
  chrome.windows.get(windowId).then(win=>{if(win.focused&&!direct.has(windowId)){for(const [id,m] of fresh)if(m.windowId===windowId&&id!==tabId)fresh.delete(id);const stamp=directIds.get(tabId);directIds.clear();if(!stamp||Date.now()-stamp>2000)return current();}}).catch(report);
});
async function current(){
  cancel();const token=generation;
  try{
    const [t]=await chrome.tabs.query({active:true,lastFocusedWindow:true});
    if(!t||token!==generation||!(await chrome.windows.get(t.windowId)).focused||token!==generation)return;
    enqueue(()=>rememberLastTab(t.windowId,t.id));
    if(focusOnlyVisit(t.windowId,t.id)){noteMovementDecision(t.id,t.windowId,token,'last-tab');return;}
    schedule(t.id,t.windowId);
  }catch{}
}
chrome.windows.onFocusChanged.addListener(w=>{closePlans.clear();if(w===chrome.windows.WINDOW_ID_NONE)cancel();else current();});
chrome.windows.onRemoved.addListener(w=>{cancelScheduledSleep(undefined,w);closePlans.delete(w);closeVisits.delete(w);undoByWindow.delete(w);lastFocusOnly.delete(w);enqueue(()=>chrome.storage.session.remove(['recent_'+w,'focus_'+w,windowRuleKey(w),stageKey(w),lastTabKey(w),lessonWindowKey(w)]));});
chrome.tabs.onMoved?.addListener((id,info)=>{const e=expected.get(id);expected.delete(id);if(e&&e.index===info.toIndex&&e.until>=Date.now())return;bounded(manual,id,Date.now()+30000);undoByWindow.delete(info.windowId);cancel();});
chrome.tabs.onRemoved.addListener((id,info)=>{cancelScheduledSleep(id);noteCloseRemoval(id,info);fresh.delete(id);directIds.delete(id);manual.delete(id);lastMove.delete(id);expected.delete(id); /* stale IDs are pruned on next visit */});
const idleArmsKey='idleTabArmsV1', idleAlarm='taborbit-idle-tabs-v1';
const idleDelay=60*60*1000, idleLimit=32;
let idleEpoch=0;
const idleSupport=()=>typeof chrome.alarms?.create==='function'&&typeof chrome.tabs.discard==='function';
async function idleArms(){
  const data=(await chrome.storage.session.get?.(idleArmsKey))?.[idleArmsKey];
  return Array.isArray(data)?data.filter(a=>Number.isSafeInteger(a?.id)&&a.id>=0&&Number.isSafeInteger(a.w)&&a.w>=0&&Number.isSafeInteger(a.when)).slice(0,idleLimit):[];
}
async function scheduleIdle(arms){
  if(!idleSupport())return;
  if(arms.length)await chrome.alarms.create(idleAlarm,{when:Math.max(Date.now()+100,Math.min(...arms.map(a=>a.when)))});
  else await chrome.alarms.clear(idleAlarm);
}
async function updateIdle(arms){
  await chrome.storage.session.set({[idleArmsKey]:arms});
  await scheduleIdle(arms);
}
function eligibleForSleep(tab,w){
  return Boolean(tab && tab.windowId===w && tab.active===false && tab.pinned===false &&
    tab.audible===false && tab.incognito===false && tab.groupId===-1 &&
    tab.status==='complete' && tab.autoDiscardable===true && tab.discarded===false &&
    tab.frozen!==true);
}
async function sleepContext(tab,w){
  const [state,review,window,s,deadline]=await Promise.all([
    readStage(w),readLessonWindow(w),chrome.windows.get(w),settings(),timedPauseDeadline(),
  ]);
  return window?.type==='normal'&&!s.paused&&!isTimedPause(deadline)&&
    !review&&!state.active&&!state.tabs.includes(tab);
}
function idleAction(msg,fromToolbar){
  return enqueue(async()=>{
    const id=msg.tabId,w=msg.windowId;
    const fail=error=>({ok:false,error});
    if(!idleSupport()||!fromToolbar||!Number.isSafeInteger(id)||id<0||
      !Number.isSafeInteger(w)||w<0||!await isBoundWindow(w,true))
      return fail('Open TabOrbit’s side panel in the tab’s window.');
    const arms=await idleArms();
    if(msg.action==='idle-cancel'){
      if(arms.some(a=>a.id===id&&a.w===w))await updateIdle(arms.filter(a=>a.id!==id||a.w!==w));
      return {ok:true,message:'Scheduled sleep cancelled.'};
    }
    if(arms.some(a=>a.id===id&&a.w===w))return {ok:true,message:'Sleep is already scheduled for this tab.'};
    if(arms.length>=idleLimit)return fail('Up to 32 tabs can be scheduled at once.');
    const revision=idleEpoch;
    const allowed=await sleepContext(id,w);
    const tab=await chrome.tabs.get(id).catch(()=>null);
    if(!allowed||!eligibleForSleep(tab,w)||revision!==idleEpoch)
      return fail('That tab is not eligible to sleep now.');
    const next=[...arms,{id,w,when:Date.now()+idleDelay}];
    // Schedule first so a failed alarm never leaves a misleading armed state.
    await scheduleIdle(next);
    await chrome.storage.session.set({[idleArmsKey]:next});
    return {ok:true,message:'This tab can sleep in one hour if it stays idle.'};
  });
}
function cancelScheduledSleep(id,w){
  if(!idleSupport())return;
  idleEpoch++;
  enqueue(async()=>{
    const arms=await idleArms();
    const next=arms.filter(a=>id!==undefined?a.id!==id:a.w!==w);
    if(next.length!==arms.length)await updateIdle(next);
  });
}
chrome.tabs.onDetached?.addListener(id=>cancelScheduledSleep(id));
chrome.tabs.onReplaced?.addListener((added,removed)=>cancelScheduledSleep(removed));
chrome.tabs.onUpdated?.addListener((id,change)=>{
  if(change.status==='loading'||change.url!==undefined||change.discarded===true||
    change.pinned===true||change.audible===true||change.autoDiscardable===false||
    change.frozen===true||change.groupId!==undefined)cancelScheduledSleep(id);
});
async function runIdle(){
  const arms=await idleArms();
  const cutoff=Date.now(), pending=arms.filter(a=>a.when>cutoff);
  // Consume every due request once, including requests that no longer qualify.
  if(pending.length!==arms.length)await updateIdle(pending);
  else await scheduleIdle(pending);
  for(const a of arms.filter(a=>a.when<=cutoff)){
    const revision=idleEpoch;
    try{
      if(!await sleepContext(a.id,a.w))continue;
      const tab=await chrome.tabs.get(a.id);
      if(revision!==idleEpoch||!eligibleForSleep(tab,a.w)||
        (typeof tab.lastAccessed==='number'&&tab.lastAccessed>a.when-idleDelay))continue;
      await chrome.tabs.discard(a.id);
    }catch(error){report(error);}
  }
}
chrome.alarms?.onAlarm?.addListener(alarm=>{
  if(alarm?.name===idleAlarm&&idleSupport())enqueue(runIdle);
});
if(idleSupport())enqueue(async()=>scheduleIdle(await idleArms()));

const ICON_ON={16:"icons/icon16.png",32:"icons/icon32.png"},ICON_PAUSED={16:"icons/icon16-paused.png",32:"icons/icon32-paused.png"};
async function badge(){const s=await settings();await chrome.action.setBadgeText({text:s.paused?'OFF':''});if(chrome.action.setIcon)await chrome.action.setIcon({path:s.paused?ICON_PAUSED:ICON_ON}).catch(report);await chrome.action.setBadgeBackgroundColor({color:'#777777'});await chrome.action.setTitle({title:'TabOrbit: '+(s.paused?'paused (open controls)':s.mode+' (open controls)')});}
async function toggle(){const s=await settings();await chrome.storage.sync.set({paused:!s.paused});}
chrome.action.onClicked.addListener(()=>toggle().catch(report));
chrome.commands.onCommand.addListener(c=>{if(c==='toggle-pause')toggle().catch(report);if(c==='new-centred-tab'){cancel();enqueue(createCentred);}if(c==='undo-move')undo().catch(report);if(c==='back-to-last-tab')backToLastTab().catch(report);if(c==='stage-next'||c==='stage-return')stageAction(c).catch(report);});
chrome.storage.onChanged.addListener((changes,area)=>{if((area==='session'&&Object.hasOwn(changes,timedPauseKey))||(area==='sync'&&Object.hasOwn(changes,'paused')))idleEpoch++;if(area==='session'&&Object.hasOwn(changes,timedPauseKey)){cancel();closePlans.clear();return;}if(area==='sync'&&changes.closeFocus){closeSettingsEpoch++;setCloseMode(changes.closeFocus.newValue);}if(area==='sync'&&Object.keys(changes).some(k=>k in DEFAULTS)){badge().catch(report);current();}});
chrome.runtime.onInstalled.addListener(()=>{badge().catch(report);current();});
chrome.runtime.onStartup.addListener(()=>{startupUntil=Date.now()+10000;cancel();badge().catch(report);});
chrome.runtime.onMessage?.addListener((msg,sender,respond)=>{
  if(sender.id!==chrome.runtime.id)return;
  const position=msg?.position,fromToolbar=isToolbarPopup(sender);
  const task=['idle-arm','idle-cancel'].includes(msg?.action)?()=>idleAction(msg,fromToolbar):
    LESSON_ACTIONS.has(msg?.action)?()=>lessonMessage(msg,sender):
    STAGE_ACTIONS.has(msg?.action)?()=>stageAction(msg.action,msg.windowId,msg.tabs,true,fromToolbar,msg.showTitles!==false):
    msg?.action==='movement-reason'?describeCurrentMovement:
    msg?.action==='undo'?undo:
    msg?.action==='last-tab'&&fromToolbar?()=>backToLastTab(true):
    msg?.action==='new'?()=>{cancel();return enqueue(createCentred)}:
    ['read-window-rule','set-window-rule'].includes(msg?.action)?()=>windowRuleMessage(msg,fromToolbar):
    msg?.action==='move'&&['left','centre','right'].includes(position)?()=>moveActiveOnce(position):null;
  if(!task)return;
  Promise.resolve().then(task).then(result=>respond(result??{ok:true}),e=>respond({ok:false,error:String(e)}));
  return true;
});
