const $=id=>document.getElementById(id);
const defaults={paused:false,mode:'centre',centreStyle:'stable',delaySeconds:2,deadZone:1,smartNew:true};let saved={...defaults},queue=Promise.resolve();
function preview(){$('duration').textContent=Number($('delay').value).toFixed(1)+' s';$('tolerance').textContent='±'+$('zone').value+' tabs';}
function render(){$('pause').textContent=saved.paused?'Resume TabOrbit':'Pause TabOrbit';$('mode').value=saved.mode==='centre'?saved.centreStyle:saved.mode;$('delay').value=saved.delaySeconds;$('zone').value=saved.deadZone;$('smart').checked=saved.smartNew;preview();}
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
async function init(){saved=await chrome.storage.sync.get(defaults);render();initWindowRule().catch(e=>$('status').textContent=String(e));$('pause').onclick=()=>commit({paused:!saved.paused});$('mode').onchange=()=>{const v=$('mode').value;commit(v==='left'||v==='right'?{mode:v}:{mode:'centre',centreStyle:v});};for(const [id,key] of [['delay','delaySeconds'],['zone','deadZone']]){$(id).oninput=preview;$(id).onchange=()=>commit({[key]:Number($(id).value)});}$('smart').onchange=()=>commit({smartNew:$('smart').checked});$('options').onclick=()=>chrome.runtime.openOptionsPage();for(const [id,position] of [['move-front','left'],['move-centre','centre'],['move-back','right']])$(id).onclick=()=>moveOnce(position);for(const id of ['undo','new'])$(id).onclick=async()=>{try{const r=await chrome.runtime.sendMessage({action:id});$('status').textContent=r?.ok?'Request processed; movement depends on eligibility.':r?.error||'Unavailable';}catch(e){$('status').textContent=String(e)}};chrome.storage.onChanged.addListener((c,a)=>{if(a!=='sync')return;for(const k of Object.keys(c))if(k in defaults)saved[k]=c[k].newValue??defaults[k];render();});}init().catch(e=>$('status').textContent=String(e));
