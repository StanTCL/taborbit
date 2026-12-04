const $=id=>document.getElementById(id);
const defaults={paused:false,mode:'centre',centreStyle:'stable',delaySeconds:2,deadZone:1,smartNew:true};let saved={...defaults},queue=Promise.resolve();
function preview(){$('duration').textContent=Number($('delay').value).toFixed(1)+' s';$('tolerance').textContent='±'+$('zone').value+' tabs';}
function render(){$('pause').textContent=saved.paused?'Resume TabOrbit':'Pause TabOrbit';$('mode').value=saved.mode==='centre'?saved.centreStyle:saved.mode;$('delay').value=saved.delaySeconds;$('zone').value=saved.deadZone;$('smart').checked=saved.smartNew;preview();}
function commit(patch){queue=queue.then(async()=>{const change=Object.fromEntries(Object.entries(patch).filter(([k,v])=>saved[k]!==v));if(Object.keys(change).length){await chrome.storage.sync.set(change);Object.assign(saved,change);}}).catch(e=>{$('status').textContent=String(e)});}
const movementReasonText=Object.freeze({
  unknown:'No recent decision for this tab.',
  paused:'TabOrbit is paused.',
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
async function init(){saved=await chrome.storage.sync.get(defaults);render();$('pause').onclick=()=>commit({paused:!saved.paused});$('mode').onchange=()=>{const v=$('mode').value;commit(v==='left'||v==='right'?{mode:v}:{mode:'centre',centreStyle:v});};for(const [id,key] of [['delay','delaySeconds'],['zone','deadZone']]){$(id).oninput=preview;$(id).onchange=()=>commit({[key]:Number($(id).value)});}$('smart').onchange=()=>commit({smartNew:$('smart').checked});$('options').onclick=()=>chrome.runtime.openOptionsPage();for(const [id,position] of [['move-front','left'],['move-centre','centre'],['move-back','right']])$(id).onclick=()=>moveOnce(position);for(const id of ['undo','new'])$(id).onclick=async()=>{try{const r=await chrome.runtime.sendMessage({action:id});$('status').textContent=r?.ok?'Request processed; movement depends on eligibility.':r?.error||'Unavailable';}catch(e){$('status').textContent=String(e)}};chrome.storage.onChanged.addListener((c,a)=>{if(a!=='sync')return;for(const k of Object.keys(c))if(k in defaults)saved[k]=c[k].newValue??defaults[k];render();if(document.querySelector?.('#refresh-movement-reason'))refreshMovementReason();});if(document.querySelector?.('#refresh-movement-reason')){$('refresh-movement-reason').onclick=refreshMovementReason;chrome.tabs?.onActivated?.addListener(refreshMovementReason);chrome.windows?.onFocusChanged?.addListener(refreshMovementReason);refreshMovementReason();}}init().catch(e=>$('status').textContent=String(e));
