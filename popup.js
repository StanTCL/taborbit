const $=id=>document.getElementById(id);
const defaults={paused:false,mode:'centre',centreStyle:'stable',delaySeconds:2,deadZone:1,smartNew:true};let saved={...defaults},queue=Promise.resolve();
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
function preview(){$('duration').textContent=Number($('delay').value).toFixed(1)+' s';$('tolerance').textContent='±'+$('zone').value+' tabs';}
function render(){$('pause').textContent=saved.paused?'Resume TabOrbit':'Pause TabOrbit';$('mode').value=saved.mode==='centre'?saved.centreStyle:saved.mode;$('delay').value=saved.delaySeconds;$('zone').value=saved.deadZone;$('smart').checked=saved.smartNew;preview();renderTimedPause();}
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
  if(panel?.tagName!=='DETAILS'||!chrome.windows?.getCurrent)return;
  const w=(await chrome.windows.getCurrent())?.id;
  const status=$('stage-status'), progress=$('stage-progress');
  const actions=['add','start','prev','next','return','end','clear'];
  let busy=false;
  const paint=result=>{
    for(const name of actions)$('stage-'+name).disabled=busy||!Number.isInteger(result?.total)||
      ({add:result?.active,start:result?.active||!result?.available,prev:!result?.canPrev,next:!result?.canNext,
      return:!result?.active||!result?.currentAvailable,end:!result?.active,clear:result?.active||!result?.total})[name];
    if(!Number.isInteger(result?.total)){progress.textContent='Stage is unavailable in this window.';return;}
    progress.textContent=result.active?'Step '+result.step+' of '+result.total+(result.currentAvailable?'':' (tab unavailable)'):
      result.available+' open tab'+(result.available===1?'':'s')+' queued';
    if(result.active)panel.open=true;
    if(result.error||result.message)status.textContent=result.error||result.message;
  };
  const request=(action)=>chrome.runtime.sendMessage({action:'stage-'+action,windowId:w});
  paint(await request('state'));
  for(const name of actions)$('stage-'+name).onclick=async()=>{
    if(busy)return;
    busy=true;for(const key of actions)$('stage-'+key).disabled=true;
    let result;
    try{result=await request(name);}catch{result={error:'Stage is unavailable. Reopen TabOrbit and try again.'};}
    busy=false;paint(result);
    if(document.querySelector?.('#refresh-movement-reason'))refreshMovementReason();
  };
}
async function init(){saved=await chrome.storage.sync.get(defaults);render();initStage().catch(()=>$('stage-status').textContent='Stage is unavailable.');initWindowRule().catch(e=>$('status').textContent=String(e));$('pause').onclick=()=>commit({paused:!saved.paused});$('mode').onchange=()=>{const v=$('mode').value;commit(v==='left'||v==='right'?{mode:v}:{mode:'centre',centreStyle:v});};for(const [id,key] of [['delay','delaySeconds'],['zone','deadZone']]){$(id).oninput=preview;$(id).onchange=()=>commit({[key]:Number($(id).value)});}$('smart').onchange=()=>commit({smartNew:$('smart').checked});$('options').onclick=()=>chrome.runtime.openOptionsPage();for(const [id,position] of [['move-front','left'],['move-centre','centre'],['move-back','right']])$(id).onclick=()=>moveOnce(position);for(const id of ['undo','new'])$(id).onclick=async()=>{try{const r=await chrome.runtime.sendMessage({action:id});$('status').textContent=r?.ok?(id==='undo'?'Action undone. '+r.remaining+' remaining.':'Request processed; movement depends on eligibility.'):r?.error||'Unavailable';if(document.querySelector?.('#refresh-movement-reason'))refreshMovementReason();}catch(e){$('status').textContent=String(e)}};chrome.storage.onChanged.addListener((c,a)=>{if(a==='session'&&Object.hasOwn(c,timedPauseKey)){pauseRevision++;pauseUntil=c[timedPauseKey].newValue??0;renderTimedPause();if(document.querySelector?.('#refresh-movement-reason'))refreshMovementReason();return;}if(a!=='sync')return;for(const k of Object.keys(c))if(k in defaults)saved[k]=c[k].newValue??defaults[k];render();if(document.querySelector?.('#refresh-movement-reason'))refreshMovementReason();});if(document.querySelector?.('#refresh-movement-reason')){$('refresh-movement-reason').onclick=refreshMovementReason;chrome.tabs?.onActivated?.addListener(refreshMovementReason);chrome.windows?.onFocusChanged?.addListener(refreshMovementReason);refreshMovementReason();}$('timed-pause').onclick=changeTimedPause;const revision=pauseRevision;const initial=await chrome.storage.session?.get(timedPauseKey);if(revision===pauseRevision){pauseUntil=initial?.[timedPauseKey]??0;renderTimedPause();}}init().catch(e=>$('status').textContent=String(e));
