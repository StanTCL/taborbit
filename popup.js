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
  'last-tab':'Switched back to this tab without moving it.',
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
  if(!panel||!chrome.windows?.getCurrent)return;
  const w=(await chrome.windows.getCurrent())?.id;
  if(!Number.isInteger(w)||w<0)throw Error('No current browser window.');
  const status=$('stage-status'), progress=$('stage-progress');
  const pick=$('stage-tabs'), ordered=$('stage-queue'), titles=$('stage-titles');
  const actions=['add','start','prev','next','return','end','clear','prune'];
  const permission={permissions:['tabs']};
  const find=$('stage-find'), idleTools=$('idle-tools');
  let result,busy=false,needsRefresh=false,titleAccess=false,dragged=null;
  let locateOnOpen=true,currentRow=null;
  let lessonsBusy=false,lessons=[],draftRows=[],openedWindow=null;
  const lessonRequest=(action,payload={})=>chrome.runtime.sendMessage({action:action==='list'?'lesson-list':'lesson-'+action,windowId:w,...payload});
  const lessonTools=$('lesson-tools'), lessonForm=$('lesson-form'), lessonSelect=$('lesson-select');
  const lessonStatus=$('lesson-status'), confirmLesson=$('lesson-accept');
  const stageTitleKey='stageShowTitles';
  async function readTitlePreference(){
    if(!await chrome.permissions?.contains?.(permission))return false;
    return (await chrome.storage.local?.get?.(stageTitleKey))?.[stageTitleKey]!==false;
  }
  function populateLessons(){
    const selected=lessonSelect.value;
    lessonSelect.replaceChildren();
    for(const lesson of lessons){
      const option=node('option',lesson.name+' ('+lesson.count+' steps)');
      option.value=lesson.id;lessonSelect.append(option);
    }
    if(lessons.some(x=>x.id===selected))lessonSelect.value=selected;
    lessonSelect.disabled=lessonsBusy||!lessons.length;
    $('lesson-open').disabled=lessonSelect.disabled;
    $('lesson-delete').disabled=lessonSelect.disabled;
    $('lesson-preview').disabled=lessonsBusy||busy||!result?.total||!!result?.active;
    $('lesson-save').disabled=lessonsBusy||!draftRows.some(row=>row.check.checked);
    $('lesson-review-window').hidden=!Number.isInteger(openedWindow);
  }
  function renderLessonReady(){
    const review=result?.lesson;
    $('lesson-ready').hidden=!review||result?.active;
    if(!review)return;
    $('lesson-ready-title').textContent='Ready check: '+review.name;
    $('lesson-ready-text').textContent=review.waiting?'Waiting for demo tabs to load.'
      :review.confirmed?'You accepted the opened tabs for this session. Start Stage when ready.'
      :review.steps.length?'Some opened pages could not be verified. Review them before starting.'
      :'Opened pages match this demo. Start Stage when ready.';
    const issues=$('lesson-issues');issues.replaceChildren();
    for(const step of review.steps){
      const reason={loading:'still loading',different:'opened a different page',unverified:'could not verify this URL'}[step.state];
      const item=node('li','Step '+step.step+' '+reason+'. Expected: '+step.expected+(step.current?' Opened: '+step.current:''));
      issues.append(item);
    }
    confirmLesson.hidden=!review.blocked||review.waiting;
    confirmLesson.disabled=lessonsBusy||busy||review.waiting;
  }
  async function useLesson(action,payload){
    if(lessonsBusy||busy)return;
    lessonsBusy=true;populateLessons();renderLessonReady();
    try{
      const response=await lessonRequest(action,payload);
      if(!response?.ok){lessonStatus.textContent=response?.error||'That demo action did not complete.';return;}
      if(response.lessons)lessons=response.lessons;
      if(action==='preview'){
        const list=$('lesson-urls');list.replaceChildren();draftRows=[];
        for(const row of response.rows){
          const item=node('li',''), label=node('label',''), check=node('input','');
          check.type='checkbox';check.checked=!!row.url;check.disabled=!row.url;
          const title=node('span','Step '+row.step+': '+(row.url||'Cannot save this page'));
          title.title=title.textContent;
          label.append(check,title);item.append(label);list.append(item);
          check.onchange=populateLessons;
          draftRows.push({...row,check});
        }
        lessonForm.hidden=false;$('lesson-name').focus();
      }
      if(action==='save'){lessonForm.hidden=true;draftRows=[];$('lesson-name').value='';$('lesson-preview').focus();}
      if(action==='open')openedWindow=response.windowId;
      if(action==='accept')await run('state');
      lessonStatus.textContent=response.message||(action==='list'&&!lessons.length?'No demos saved yet.':'');
    }catch{lessonStatus.textContent='The demo action could not complete.';}
    finally{lessonsBusy=false;populateLessons();renderLessonReady();}
  }
  lessonTools.ontoggle=()=>{if(lessonTools.open)useLesson('list');};
  $('lesson-preview').onclick=async()=>{
    if(busy||lessonsBusy||!result?.total||result.active)return;
    if(!chrome.permissions?.request){lessonStatus.textContent='This browser does not support optional Tabs access.';return;}
    try{
      // Request in the click handler, after explaining what will be reviewed and stored.
      // Keep the permission prompt directly in this user gesture.
      const allowed=await chrome.permissions.request(permission);
      if(allowed){
        if(!titleAccess)await chrome.storage.local?.set?.({[stageTitleKey]:false});
        await useLesson('preview');
      }else lessonStatus.textContent='Nothing saved. Tabs access is needed to preview the URLs.';
    }catch{lessonStatus.textContent='Could not request Tabs access. Nothing was saved.';}
  };
  lessonForm.onsubmit=e=>{
    e.preventDefault();
    return useLesson('save',{name:$('lesson-name').value,selected:draftRows.filter(row=>row.check.checked).map(({id,url})=>({id,url}))});
  };
  $('lesson-cancel').onclick=()=>{lessonForm.hidden=true;draftRows=[];$('lesson-preview').focus();populateLessons();};
  $('lesson-open').onclick=()=>useLesson('open',{id:lessonSelect.value});
  $('lesson-delete').onclick=()=>{
    if(window.confirm('Remove this saved demo from this browser profile? Open tabs will not close.'))
      return useLesson('delete',{id:lessonSelect.value});
  };
  $('lesson-review-window').onclick=()=>{
    if(!Number.isInteger(openedWindow))return;
    const id=openedWindow;
    if(!chrome.sidePanel?.open){lessonStatus.textContent='Open Stage from the toolbar in the new demo window.';return;}
    const shown=chrome.sidePanel.open({windowId:id});
    Promise.all([shown,chrome.windows.update(id,{focused:true})]).catch(()=>{
      lessonStatus.textContent='Switch to the new demo window and open Stage from its toolbar.';
    });
  };
  confirmLesson.onclick=()=>useLesson('accept');
  const request=(action,tabs)=>chrome.runtime.sendMessage({action:'stage-'+action,windowId:w,tabs,showTitles:titleAccess});
  const node=(tag,label)=>{const n=document.createElement(tag);n.textContent=label;return n;};
  const labelFor=t=>t.title||('Tab-strip position '+(t.index+1));
  const key=(type,id)=>type+'-'+id;
  const oneLine=(n,text)=>{
    n.textContent=text;
    n.title=text;
    return n;
  };
  const titleNode=text=>{
    const el=oneLine(node('span',''),text);
    el.classList.add('stage-title');
    return el;
  };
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
    populateLessons();
    renderLessonReady();
    const heading=$('stage-heading');
    heading.textContent=active?'Stage is live':'Set up Stage';
    find.disabled=true;
    const current=result?.choices?.find(t=>t.id===result.currentTabId);
    const queuedAt=current?result.queue.indexOf(current.id):-1;
    for(const name of actions)$('stage-'+name).disabled=!valid||busy||
      ({add:active||result?.available>=32||result?.available!==result?.total||!current||queuedAt>=0,start:active||!result?.total||result?.available!==result?.total||!!result?.lesson?.blocked,prev:!result?.canPrev,next:!result?.canNext,
      return:!active||!result?.currentAvailable,end:!active,clear:active||!result?.total,prune:active||result?.available===result?.total})[name];
    if(!valid){
      oneLine(progress,result?.error||'Stage is unavailable in this window.');
      oneLine($('stage-current'),'');$('stage-add').textContent='Add this tab';
      return;
    }
    $('stage-prune').hidden=active||result.available===result.total;
    const byId=new Map(result.choices.map(t=>[t.id,t]));
    const liveQueue=result.queue.filter(id=>byId.has(id));
    const format=id=>byId.has(id)?labelFor(byId.get(id)):'Tab unavailable';
    if(active){
      locateOnOpen=false;
      const index=result.step-1;
      oneLine(progress,'Step '+result.step+' of '+result.total+' · '+format(result.queue[index]));
      const back=$('stage-return'), forward=$('stage-next'), previous=$('stage-prev');
      back.hidden=!result.detour||!result.currentAvailable;
      $('stage-detour').hidden=!result.detour&&result.currentAvailable;
      oneLine($('stage-detour'),!result.currentAvailable
        ?'This presentation tab is gone. Choose another step or end Stage.'
        :result.detour?'Off-script · Current tab: '+(current?labelFor(current):'unavailable'):'');
      const offset=result.queue.slice(index+1).findIndex(id=>byId.has(id));
      const before=result.queue.slice(0,index).reverse().findIndex(id=>byId.has(id));
      forward.textContent=offset>0?'Skip to step '+(index+offset+2):'Next';
      previous.textContent=before>0?'Back to step '+(index-before):'Previous';
      oneLine($('stage-next-preview'),offset<0?'No more open steps.'
        :(offset>0?offset+' unavailable · ':'')+'Next: '+format(result.queue[index+1+offset]));
      back.classList.toggle('primary',!back.hidden&&!back.disabled);
      forward.classList.toggle('primary',back.hidden&&!forward.disabled);
      return;
    }
    const first=result.queue[0];
    oneLine(progress,result.total?result.total+' queued · Starts at step 1: '+format(first):'0 queued · Pick the tabs you want to present.');
    if(result.available!==result.total){
      const missing=result.total-result.available;
      oneLine(progress,(first!==undefined&&!byId.has(first)?'Step 1 is unavailable. ':'')+
        missing+' unavailable '+(missing===1?'step':'steps')+' · Replace or remove before starting.');
    }
    $('stage-add').textContent=queuedAt<0?'Add this tab':'Already added · Step '+(queuedAt+1);
    oneLine($('stage-current'),current?'Current tab: '+labelFor(current):'No current tab found.');
    find.disabled=!current||busy;
    titles.hidden=!chrome.permissions?.request;
    titles.disabled=busy;
    titles.textContent=titleAccess?'Hide tab titles':'Show tab titles';
    $('stage-titles-help').hidden=titles.hidden||titleAccess;
    if(idleTools)idleTools.hidden=!result.idleSupported;
    for(const tab of result.choices){
      const row=node('li',''), label=node('label',''), check=node('input','');
      check.type='checkbox';
      check.checked=liveQueue.includes(tab.id);
      check.disabled=busy||liveQueue.length!==result.total||(!check.checked&&liveQueue.length>=32);
      check.dataset.stageKey=key('pick',tab.id);
      label.classList.add('stage-list-line');
      label.append(check,titleNode(labelFor(tab)));
      if(current?.id===tab.id){
        currentRow=row;
        row.classList.add('stage-current-row');
        const badge=node('span','Current tab');
        badge.classList.add('stage-current-badge');
        label.append(badge);
      }
      if(tab.discarded){
        const badge=node('span','Sleeping');badge.classList.add('stage-current-badge');
        badge.title='This tab reloads when opened.';label.append(badge);
      }
      row.append(label);
      if(idleTools&&(tab.idleArmed||(idleTools.open&&tab.idleEligible))){
        const sleep=node('button',tab.idleArmed?'Cancel sleep':'Sleep after 1 hour');
        sleep.type='button';sleep.dataset.stageKey=key('idle',tab.id);
        sleep.setAttribute('aria-label',sleep.textContent+': '+labelFor(tab));
        sleep.setAttribute('aria-describedby','idle-warning');
        sleep.onclick=async()=>{
          if(busy)return;
          busy=true;sleep.disabled=true;
          try{
            const response=await chrome.runtime.sendMessage({action:tab.idleArmed?'idle-cancel':'idle-arm',windowId:w,tabId:tab.id});
            status.textContent=response?.error||response?.message||'Sleep control did not respond.';
          }catch{status.textContent='Could not update idle-tab sleep.';}
          finally{busy=false;needsRefresh=false;refreshStage();}
        };
        const line=node('div','');line.classList.add('stage-idle-action');line.append(sleep);row.append(line);
      }
      pick.append(row);
      check.onchange=()=>{
        if(busy){check.checked=result.queue.includes(tab.id);return;}
        return run('set-queue',check.checked?[...liveQueue,tab.id]:liveQueue.filter(id=>id!==tab.id));
      };
    }
    if(liveQueue.length!==result.total){
      result.queue.forEach((id,index)=>{
        const row=node('li','');
        const number=index+1;
        row.append(titleNode(byId.has(id)?format(id):'Step '+number+' · Tab unavailable'));
        if(!byId.has(id)){
          const repairButton=(label,type,args)=>{
            const button=node('button',label);
            button.type='button';
            button.dataset.stageKey=key(type,id);
            button.setAttribute('aria-label',label+' for step '+number);
            button.onclick=()=>run('repair',args);
            row.append(button);
          };
          if(current&&queuedAt<0)repairButton('Replace with current tab','replace',[id,current.id]);
          repairButton('Remove step','remove',[id]);
        }
        ordered.append(row);
      });
    }else liveQueue.forEach((id,index)=>{
      const row=node('li',''), line=node('div','');
      line.classList.add('stage-list-line','stage-queue-line');
      line.append(titleNode(format(id)));
      if(byId.get(id)?.discarded){
        const badge=node('span','Sleeping');badge.classList.add('stage-current-badge');badge.title='This tab reloads when opened.';line.append(badge);
      }
      row.append(line);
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
        line.append(button);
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
    if(locateOnOpen&&currentRow){locateOnOpen=false;locateCurrent();}
  }
  async function run(action,tabs){
    if(busy)return;
    busy=true;
    const focusedId=document.activeElement?.id;
    find.disabled=true;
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
      if(Number.isInteger(result?.total)){
        const focusEnabled=(...ids)=>ids.map($).find(b=>b&&!b.disabled&&!b.hidden)?.focus({preventScroll:true});
        const currentFocus=document.activeElement;
        if(action==='repair'&&(!currentFocus||currentFocus===document.body)){
          const next=[...ordered.querySelectorAll('button')].find(b=>!b.disabled);
          if(result.available===result.total)focusEnabled('stage-start','stage-add','stage-find');
          else next?.focus();
        }
        // Move focus only if the old action still has it or was removed/disabled.
        if(!currentFocus||currentFocus===document.body||currentFocus.id===focusedId){
          if(focusedId==='stage-start'&&result.active)focusEnabled('stage-next','stage-end');
          if(focusedId==='stage-return'&&result.active&&$('stage-return').hidden)focusEnabled('stage-next','stage-prev','stage-end');
          if(focusedId==='stage-next'&&result.active)focusEnabled('stage-next','stage-prev','stage-end');
          if(focusedId==='stage-prev'&&result.active)focusEnabled('stage-prev','stage-next','stage-end');
          if(focusedId==='stage-add'&&!result.active)focusEnabled('stage-add','stage-find','stage-start');
          if(focusedId==='stage-prune'&&!result.active)focusEnabled('stage-start','stage-add','stage-find');
          if(focusedId==='stage-end'&&!result.active)focusEnabled('stage-start','stage-add','stage-find');
        }
      }
      if(needsRefresh){needsRefresh=false;queueMicrotask(refreshStage);}
    }

  }
  const refreshStage=()=>{if(busy){needsRefresh=true;return;}run('state');};
  {
    chrome.storage.onChanged.addListener((changes,area)=>{
      if(area==='session'&&(Object.hasOwn(changes,'stage_'+w)||Object.hasOwn(changes,'lesson_review_'+w)||Object.hasOwn(changes,'idleTabArmsV1')))refreshStage();
    });
    chrome.windows.onFocusChanged?.addListener(id=>{if(id===w&&result?.lesson)refreshStage();});
    chrome.tabs?.onUpdated?.addListener((_id,change,tab)=>{if(tab.windowId===w&&(change.discarded!==undefined||(result?.lesson&&change.status)||
       (idleTools?.open&&['status','pinned','audible','autoDiscardable','groupId','frozen'].some(k=>Object.hasOwn(change,k)))))refreshStage();});
    chrome.tabs?.onActivated?.addListener(info=>{if(info.windowId===w)refreshStage();});
    chrome.tabs?.onRemoved?.addListener((_id,info)=>{if(info.windowId===w&&!info.isWindowClosing)refreshStage();});
    chrome.tabs?.onMoved?.addListener((_id,info)=>{if(info.windowId===w)refreshStage();});
    chrome.tabs?.onAttached?.addListener((_id,info)=>{if(info.newWindowId===w)refreshStage();});
    chrome.tabs?.onDetached?.addListener((_id,info)=>{if(info.oldWindowId===w)refreshStage();});
    chrome.tabs?.onCreated?.addListener(tab=>{if(tab.windowId===w)refreshStage();});
  }
  if(idleTools)idleTools.ontoggle=()=>{if(result&&!busy)renderStage();};
  find.onclick=()=>{
    if(!currentRow)return;
    pick.scrollIntoView({block:'nearest',inline:'nearest'});
    locateCurrent();
  };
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
      if(titleAccess){
        await chrome.storage.local?.set?.({[stageTitleKey]:false});
        await chrome.permissions.remove(permission);
      }else if(await chrome.permissions.request(permission)){
        await chrome.storage.local?.set?.({[stageTitleKey]:true});
      }
      titleAccess=await readTitlePreference();
      await run('state');
    }catch{status.textContent='Could not change tab title access. Numbered tabs still work.';}
  };
  titleAccess=await readTitlePreference().catch(()=>false);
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
      if(!Number.isInteger(w?.id)||w.id<0){
        openPanel.textContent='Stage unavailable in this window';
        return;
      }
      openPanel.disabled=false;
      openPanel.onclick=()=>chrome.sidePanel.open({windowId:w.id}).catch(e=>{
        console.warn('TabOrbit Stage panel:',e?.message||String(e));
        $('status').textContent='Could not open Stage. Try reopening TabOrbit from a normal browser window.';
      });
    }).catch(()=>{openPanel.textContent='Stage unavailable in this window';});
  }else if(openPanel){
    openPanel.textContent='Stage side panel unavailable';
  }
  saved=await chrome.storage.sync.get(defaults);
  render();
  initWindowRule().catch(e=>$('status').textContent=String(e));
  $('pause').onclick=()=>commit({paused:!saved.paused});
  $('timed-pause').onclick=changeTimedPause;
  $('options').onclick=()=>chrome.runtime.openOptionsPage();
  for(const [id,position] of [['move-front','left'],['move-centre','centre'],['move-back','right']])$(id).onclick=()=>moveOnce(position);
  for(const id of ['undo','new','last-tab'])$(id).onclick=async()=>{
    try{
      const r=await chrome.runtime.sendMessage({action:id});
      $('status').textContent=r?.ok?(id==='undo'?'Action undone. '+r.remaining+' remaining.':id==='last-tab'?'Switched to the previous tab.':'New tab requested.'):r?.error||'Unavailable';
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
