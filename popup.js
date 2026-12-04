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
      $('status').textContent='Rule saved for this window.';
    }catch(e){$('status').textContent=String(e);}
    finally{select.value=savedRule;select.disabled=false;}
  };
}
async function init(){saved=await chrome.storage.sync.get(defaults);render();initWindowRule().catch(e=>$('status').textContent=String(e));$('pause').onclick=()=>commit({paused:!saved.paused});$('mode').onchange=()=>{const v=$('mode').value;commit(v==='left'||v==='right'?{mode:v}:{mode:'centre',centreStyle:v});};for(const [id,key] of [['delay','delaySeconds'],['zone','deadZone']]){$(id).oninput=preview;$(id).onchange=()=>commit({[key]:Number($(id).value)});}$('smart').onchange=()=>commit({smartNew:$('smart').checked});$('options').onclick=()=>chrome.runtime.openOptionsPage();for(const [id,position] of [['move-front','left'],['move-centre','centre'],['move-back','right']])$(id).onclick=()=>moveOnce(position);for(const id of ['undo','new'])$(id).onclick=async()=>{try{const r=await chrome.runtime.sendMessage({action:id});$('status').textContent=r?.ok?'Request processed; movement depends on eligibility.':r?.error||'Unavailable';}catch(e){$('status').textContent=String(e)}};chrome.storage.onChanged.addListener((c,a)=>{if(a==='session'&&Object.hasOwn(c,timedPauseKey)){pauseRevision++;pauseUntil=c[timedPauseKey].newValue??0;renderTimedPause();return;}if(a!=='sync')return;for(const k of Object.keys(c))if(k in defaults)saved[k]=c[k].newValue??defaults[k];render();});$('timed-pause').onclick=changeTimedPause;const revision=pauseRevision;const initial=await chrome.storage.session?.get(timedPauseKey);if(revision===pauseRevision){pauseUntil=initial?.[timedPauseKey]??0;renderTimedPause();}}init().catch(e=>$('status').textContent=String(e));
