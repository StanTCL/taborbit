const $=id=>document.getElementById(id);
const defaults={paused:false};let saved={...defaults},queue=Promise.resolve();
const timedPauseKey='timedPauseUntil', pauseDuration=15*60*1000;
let pauseUntil=0,pauseTimer=null,pauseWrite=Promise.resolve(),pauseRevision=0;
function renderTimedPause(){
  if(pauseTimer!==null){clearTimeout(pauseTimer);pauseTimer=null;}
  const remaining=Number.isFinite(pauseUntil)?Math.max(0,pauseUntil-Date.now()):0;
  $('timed-pause').textContent=remaining?'End timed pause':'Pause for 15 minutes';
  $('timed-pause-status').textContent=remaining?
    'Timed pause until '+new Date(pauseUntil).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})+
      (saved.paused?'. Manual pause remains on.':'.'):'';
  if(remaining)pauseTimer=setTimeout(renderTimedPause,Math.min(remaining,0x7fffffff));
}
function changeTimedPause(){
  pauseWrite=pauseWrite.then(async()=>{
    const current=(await chrome.storage.session.get(timedPauseKey))[timedPauseKey];
    const until=Number.isFinite(current)&&current>Date.now()?0:Date.now()+pauseDuration;
    if(until)await chrome.storage.session.set({[timedPauseKey]:until});
    else await chrome.storage.session.remove(timedPauseKey);
    $('status').textContent=until?'Timed pause started.':saved.paused?'Timed pause ended. Manual pause remains on.':'Timed pause ended.';
  }).catch(e=>{$('status').textContent=String(e);});
  return pauseWrite;
}
function render(){
  const pause=$('pause');
  pause.textContent=saved.paused?'Resume TabOrbit':'Pause TabOrbit';
  pause.setAttribute?.('aria-pressed',String(saved.paused));
  renderTimedPause();
}
function commit(patch){queue=queue.then(async()=>{const change=Object.fromEntries(Object.entries(patch).filter(([k,v])=>saved[k]!==v));if(Object.keys(change).length){await chrome.storage.sync.set(change);Object.assign(saved,change);}}).catch(e=>{$('status').textContent=String(e)});}
const movementReasonText=Object.freeze({
  stage:'Automatic placement is paused while Stage is on in this window.',
  unknown:'No recent decision for this tab.',
  paused:'TabOrbit is paused.',
  'timed-pause':'A timed pause is active.',
  'window-untouched':'Automatic placement is off for this window.',
  rearranged:'TabOrbit rearranged this tab’s section.',
  pinned:'Pinned tabs stay where they are.',
  grouped:'Grouped tabs are skipped in Settings.',
  startup:'TabOrbit is waiting for the browser to start up.',
  manual:'This tab was moved manually and is temporarily protected.',
  'manual-neighbour':'A tab in this section was recently moved by hand.',
  cooldown:'This tab is in its movement cooldown.',
  waiting:'Waiting for the focus delay.',
  native:'Your new-tab setting leaves placement to the browser.',
  tolerance:'Already within centre tolerance.',
  position:'Already at its suggested position.',
  moved:'TabOrbit moved this tab.',
});
let reasonRefresh=0;
async function refreshMovementReason(){
  const stamp=++reasonRefresh;
  const status=$('movement-reason');
  if(!status)return;
  status.textContent='Checking current tab…';
  try{
    const result=await chrome.runtime.sendMessage({action:'movement-reason'});
    const reason=result?.reason;
    if(stamp===reasonRefresh)status.textContent=Object.hasOwn(movementReasonText,reason)?movementReasonText[reason]:movementReasonText.unknown;
  }catch{if(stamp===reasonRefresh)status.textContent=movementReasonText.unknown;}
}
async function moveOnce(position){
  try{
    const result=await chrome.runtime.sendMessage({action:'move',position});
    $('status').textContent=result?.ok?(result.moved?'Active tab moved.':'Active tab is already there.'):result?.error||'Unavailable';
  }catch(e){$('status').textContent=String(e);}
}
async function initWindowRule(){
  if(!chrome.windows?.getCurrent)return;
  const select=$('window-rule');
  const window=await chrome.windows.getCurrent();
  if(!Number.isInteger(window?.id)||window.id<0)throw Error('Could not identify this window.');
  const request=(action,rule)=>chrome.runtime.sendMessage({action,rule,windowId:window.id});
  const initial=await request('read-window-rule');
  if(!initial?.ok)throw Error(initial?.error||'This window rule is unavailable.');
  let savedRule=select.value=initial.rule;
  select.disabled=false;
  select.onchange=async()=>{
    select.disabled=true;
    try{
      const result=await request('set-window-rule',select.value);
      if(!result?.ok)throw Error(result?.error||'Could not save this window rule.');
      savedRule=result.rule;
      $('status').textContent='Rule saved for this window.';if(document.querySelector?.('#refresh-movement-reason'))refreshMovementReason();
    }catch(e){$('status').textContent=String(e);}
    finally{select.value=savedRule;select.disabled=false;}
  };
}
async function initStage(){
  const panel=$('stage-controls');
  const persistent=document.body?.classList?.contains('stage-panel');
  if(!panel||(!persistent&&panel.tagName!=='DETAILS')||!chrome.windows?.getCurrent)return;
  const w=(await chrome.windows.getCurrent())?.id;
  if(!Number.isInteger(w)||w<0)throw Error('No current browser window.');
  const status=$('stage-status'), progress=$('stage-progress');
  const pick=$('stage-tabs'), ordered=$('stage-queue'), titles=$('stage-titles');
  const actions=['add','start','prev','next','return','end','clear','prune'];
  const permission={permissions:['tabs']};
  const find=persistent?$('stage-find'):null;
  let result,busy=false,needsRefresh=false,titleAccess=false,dragged=null;
  let locateOnOpen=true,currentRow=null;
  const request=(action,tabs)=>chrome.runtime.sendMessage({action:'stage-'+action,windowId:w,tabs});
  const node=(tag,label)=>{const n=document.createElement(tag);n.textContent=label;return n;};
  const labelFor=t=>t.title||('Tab-strip position '+(t.index+1));
  const key=(type,id)=>type+'-'+id;
  function locateCurrent(){
    if(!currentRow)return;
    const list=pick.getBoundingClientRect(),row=currentRow.getBoundingClientRect();
    pick.scrollTop+=row.top-list.top-(pick.clientHeight-row.height)/2;
  }
  function renderStage(){
    const focused=document.activeElement?.dataset?.stageKey;
    const scroll=[pick.scrollTop,ordered.scrollTop];
    pick.replaceChildren();ordered.replaceChildren();
    currentRow=null;
    const valid=Number.isInteger(result?.total);
    const active=valid&&result.active;
    $('stage-setup').hidden=active;
    $('stage-play').hidden=!active;
    const heading=persistent?$('stage-heading'):panel.querySelector('summary');
    heading.textContent=active?'Stage is live':'Set up Stage';
    if(find)find.disabled=true;
    const current=result?.choices?.find(t=>t.id===result.currentTabId);
    const queuedAt=current?result.queue.indexOf(current.id):-1;
    for(const name of actions)$('stage-'+name).disabled=!valid||busy||
      ({add:active||result?.available>=32||result?.available!==result?.total||(persistent&&(!current||queuedAt>=0)),start:active||!result?.choices?.some(t=>t.id===result.queue[0]),prev:!result?.canPrev,next:!result?.canNext,
      return:!active||!result?.currentAvailable,end:!active,clear:active||!result?.total,prune:active||result?.available===result?.total})[name];
    if(!valid){
      progress.textContent=result?.error||'Stage is unavailable in this window.';
      if(persistent){$('stage-current').textContent='';$('stage-add').textContent='Add this tab';}
      return;
    }
    $('stage-prune').hidden=active||result.available===result.total;
    const byId=new Map(result.choices.map(t=>[t.id,t]));
    const liveQueue=result.queue.filter(id=>byId.has(id));
    const format=id=>byId.has(id)?labelFor(byId.get(id)):'Tab unavailable';
    if(active){
      if(!persistent)panel.open=true;
      else locateOnOpen=false;
      progress.textContent=(persistent?'Step ':'')+result.step+' of '+result.total+' · '+format(result.queue[result.step-1])+
        (!persistent&&result.detour?' · Off-script':'');
      if(persistent){
        $('stage-return').hidden=!result.detour;
        $('stage-detour').hidden=!result.detour;
        $('stage-detour').textContent=result.detour?'Off-script · Current tab: '+(current?labelFor(current):'unavailable'):'';
        const next=result.queue.slice(result.step).find(id=>byId.has(id));
        $('stage-next-preview').textContent=next===undefined?'No more open steps.':'Next: '+format(next);
      }
      $('stage-return').classList.toggle('primary',result.detour);
      $('stage-next').classList.toggle('primary',!result.detour);
      return;
    }
    const first=result.queue[0];
    progress.textContent=result.total?result.total+' queued · Starts at step 1: '+format(first):'0 queued · Pick the tabs you want to present.';
    if(persistent){
      if(first!==undefined&&!byId.has(first))progress.textContent='Step 1 is unavailable. Remove unavailable steps and review the starting tab.';
      $('stage-add').textContent=queuedAt<0?'Add this tab':'Already added · Step '+(queuedAt+1);
      $('stage-current').textContent=current?'Current tab: '+labelFor(current):'No current tab found.';
      find.disabled=!current||busy;
    }
    titles.hidden=!chrome.permissions?.request;
    titles.disabled=busy;
    titles.textContent=titleAccess?'Hide tab titles':'Show tab titles';
    $('stage-titles-help').hidden=titles.hidden||titleAccess;
    for(const tab of result.choices){
      const row=node('li',''), label=node('label',''), check=node('input','');
      check.type='checkbox';
      check.checked=liveQueue.includes(tab.id);
      check.disabled=busy||liveQueue.length!==result.total||(!check.checked&&liveQueue.length>=32);
      check.dataset.stageKey=key('pick',tab.id);
      label.append(check,document.createTextNode(' '+labelFor(tab)));
      if(persistent&&current?.id===tab.id){
        currentRow=row;
        row.classList.add('stage-current-row');
        const badge=node('span','Current tab');
        badge.classList.add('stage-current-badge');
        label.append(badge);
      }
      row.append(label);pick.append(row);
      check.onchange=()=>{
        if(busy){check.checked=result.queue.includes(tab.id);return;}
        return run('set-queue',check.checked?[...liveQueue,tab.id]:liveQueue.filter(id=>id!==tab.id));
      };
    }
    if(liveQueue.length!==result.total){
      for(const id of result.queue)ordered.append(node('li',format(id)));
    }else liveQueue.forEach((id,index)=>{
      const row=node('li',format(id));
      row.draggable=!busy;
      const reorder=target=>{
        if(busy||target<0||target>=liveQueue.length||target===index)return;
        const next=liveQueue.slice();next.splice(index,1);next.splice(target,0,id);
        return run('set-queue',next);
      };
      for(const [offset,direction,arrow] of [[-1,'up','↑'],[1,'down','↓']]){
        const button=node('button',arrow);
        button.type='button';
        button.dataset.stageKey=key(direction,id);
        button.disabled=busy||index+offset<0||index+offset>=liveQueue.length;
        button.setAttribute('aria-label','Move '+format(id)+' '+direction);
        button.onclick=()=>reorder(index+offset);
        row.append(button);
      }
      row.ondragstart=e=>{dragged=id;e.dataTransfer.setData('text/plain',String(id));e.dataTransfer.effectAllowed='move';};
      row.ondragend=()=>{dragged=null;row.classList.remove('drop-target');};
      row.ondragover=e=>{if(dragged!==null&&dragged!==id){e.preventDefault();row.classList.add('drop-target');}};
      row.ondragleave=()=>row.classList.remove('drop-target');
      row.ondrop=e=>{
        if(dragged===null)return;
        e.preventDefault();row.classList.remove('drop-target');
        const from=liveQueue.indexOf(dragged);const next=liveQueue.slice();
        dragged=null;if(from<0||from===index)return;
        next.splice(index,0,next.splice(from,1)[0]);return run('set-queue',next);
      };
      ordered.append(row);
    });
    if(focused&&!busy){
      const controls=[...panel.querySelectorAll('[data-stage-key]')];
      const target=controls.find(x=>x.dataset.stageKey===focused&&!x.disabled)||
        controls.find(x=>x.dataset.stageKey==='pick-'+focused.split('-').at(-1)&&!x.disabled);
      target?.focus({preventScroll:true});
    }
    [pick.scrollTop,ordered.scrollTop]=scroll;
    if(persistent&&locateOnOpen&&currentRow){locateOnOpen=false;locateCurrent();}
  }
  async function run(action,tabs){
    if(busy)return;
    busy=true;
    const focusedId=document.activeElement?.id;
    if(find)find.disabled=true;
    // Keep the editor DOM intact while saving so keyboard focus is not lost.
    for(const name of actions)$('stage-'+name).disabled=true;
    try{
      const response=await request(action,tabs);
      if(Number.isInteger(response?.total)||action==='state')result=response;
      if(action!=='state'||response?.error)status.textContent=response?.error||response?.message||'';
      if(!response&&action!=='state')status.textContent='Stage did not respond. Try reopening TabOrbit.';
    }catch{status.textContent='Stage is unavailable. Reopen TabOrbit and try again.';}
    finally{
      busy=false;renderStage();
      if(persistent&&Number.isInteger(result?.total)){
        const focusEnabled=(...ids)=>ids.map($).find(b=>b&&!b.disabled&&!b.hidden)?.focus({preventScroll:true});
        if(focusedId==='stage-start'&&result.active)focusEnabled('stage-next','stage-end');
        if(focusedId==='stage-return'&&result.active&&!result.detour)focusEnabled('stage-next','stage-prev','stage-end');
        if(focusedId==='stage-add'&&!result.active&&$('stage-add').disabled)focusEnabled('stage-find','stage-start');
        if(focusedId==='stage-end'&&!result.active)focusEnabled('stage-start','stage-add','stage-find');
      }
      if(needsRefresh){needsRefresh=false;queueMicrotask(refreshStage);}
    }
    if(action!=='state'&&document.querySelector?.('#refresh-movement-reason'))refreshMovementReason();
  }
  const refreshStage=()=>{if(busy){needsRefresh=true;return;}run('state');};
  if(persistent){
    chrome.storage.onChanged.addListener((changes,area)=>{if(area==='session'&&Object.hasOwn(changes,'stage_'+w))refreshStage();});
    chrome.tabs?.onActivated?.addListener(info=>{if(info.windowId===w)refreshStage();});
    chrome.tabs?.onRemoved?.addListener((_id,info)=>{if(info.windowId===w&&!info.isWindowClosing)refreshStage();});
    chrome.tabs?.onMoved?.addListener((_id,info)=>{if(info.windowId===w)refreshStage();});
    chrome.tabs?.onAttached?.addListener((_id,info)=>{if(info.newWindowId===w)refreshStage();});
    chrome.tabs?.onDetached?.addListener((_id,info)=>{if(info.oldWindowId===w)refreshStage();});
    chrome.tabs?.onCreated?.addListener(tab=>{if(tab.windowId===w)refreshStage();});
  }
  if(find)find.onclick=locateCurrent;
  const keyHint=$('stage-shortcut');
  if(keyHint&&chrome.commands?.getAll)chrome.commands.getAll().then(list=>{
    const next=list.find(cmd=>cmd.name==='stage-next')?.shortcut;
    keyHint.textContent=next?'Next shortcut: '+next+' (works without reopening TabOrbit).':'Assign a Next shortcut at chrome://extensions/shortcuts.';
  }).catch(()=>{});
  for(const name of actions)$('stage-'+name).onclick=()=>{
    if(name==='start')return run('start',result?.queue.slice());
    if(name==='prune')return run('set-queue',result.queue.filter(id=>result.choices.some(t=>t.id===id)));
    return run(name);
  };
  titles.onclick=async()=>{
    if(busy)return;
    try{
      if(titleAccess)await chrome.permissions.remove(permission);
      else await chrome.permissions.request(permission);
      titleAccess=await chrome.permissions.contains(permission);
      await run('state');
    }catch{status.textContent='Could not change tab title access. Numbered tabs still work.';}
  };
  if(chrome.permissions?.contains)titleAccess=await chrome.permissions.contains(permission).catch(()=>false);
  await run('state');
}
async function init(){
  if(document.body?.classList?.contains('stage-panel')){
    await initStage();
    return;
  }
  const openPanel=$('open-stage-panel');
  if(openPanel&&chrome.sidePanel?.open&&chrome.windows?.getCurrent){
    chrome.windows.getCurrent().then(w=>{
      if(!Number.isInteger(w?.id)||w.id<0)return;
      openPanel.hidden=false;
      openPanel.onclick=()=>chrome.sidePanel.open({windowId:w.id}).catch(e=>{
        console.warn('TabOrbit Stage panel:',e?.message||String(e));
        $('status').textContent='Could not open the side panel. Use Set up Stage or the Next shortcut.';
      });
    }).catch(()=>{});
  }
  saved=await chrome.storage.sync.get(defaults);
  render();
  initStage().catch(()=>$('stage-status').textContent='Stage is unavailable.');
  initWindowRule().catch(e=>$('status').textContent=String(e));
  $('pause').onclick=()=>commit({paused:!saved.paused});
  $('timed-pause').onclick=changeTimedPause;
  $('options').onclick=()=>chrome.runtime.openOptionsPage();
  for(const [id,position] of [['move-front','left'],['move-centre','centre'],['move-back','right']])$(id).onclick=()=>moveOnce(position);
  for(const id of ['undo','new'])$(id).onclick=async()=>{
    try{
      const r=await chrome.runtime.sendMessage({action:id});
      $('status').textContent=r?.ok?(id==='undo'?'Action undone. '+r.remaining+' remaining.':'New tab requested.'):r?.error||'Unavailable';
      if(document.querySelector?.('#refresh-movement-reason'))refreshMovementReason();
    }catch(e){$('status').textContent=String(e);}
  };
  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area==='session'&&Object.hasOwn(changes,timedPauseKey)){
      pauseRevision++;pauseUntil=changes[timedPauseKey].newValue??0;renderTimedPause();
    }else if(area==='sync'&&Object.hasOwn(changes,'paused')){
      saved.paused=changes.paused.newValue??defaults.paused;render();
    }else return;
    if(document.querySelector?.('#refresh-movement-reason'))refreshMovementReason();
  });
  if(document.querySelector?.('#refresh-movement-reason')){
    $('refresh-movement-reason').onclick=refreshMovementReason;
    chrome.tabs?.onActivated?.addListener(refreshMovementReason);
    chrome.windows?.onFocusChanged?.addListener(refreshMovementReason);
    refreshMovementReason();
  }
  const revision=pauseRevision,initial=await chrome.storage.session?.get(timedPauseKey);
  if(revision===pauseRevision){pauseUntil=initial?.[timedPauseKey]??0;renderTimedPause();}
}
init().catch(e=>{const status=$('status')||$('stage-status');if(status)status.textContent=String(e);});
