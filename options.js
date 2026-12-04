const defaults={mode:'centre',delaySeconds:2,clusterSize:9,skipGrouped:false,paused:false,centreStyle:'stable',deadZone:1,smartNew:true,newPlacement:'centre',openerPlacement:'inherit',instantNew:true,manualProtect:true,cooldownSeconds:3,closeFocus:'browser'};
const $=id=>document.getElementById(id);
let saved={...defaults}, writes=Promise.resolve();
const clamp=(v,max,step,fallback)=>{const n=Number(v);return Number.isFinite(n)&&String(v).trim()!==''?Math.round(Math.max(0,Math.min(max,n))/step)*step:fallback;};
function previewDelay(v){$('delaySeconds').value=v;$('delayExact').value=v;$('delayValue').textContent=v===0?'Instant':v.toFixed(1)+' s';$('delayHint').textContent=v===0?'Move immediately on selection.':`Move after ${v} seconds of focus.`;for(const b of $('presets').querySelectorAll('button'))b.setAttribute('aria-pressed',String(Number(b.dataset.delay)===v));}
function previewZone(v){$('deadZone').value=v;$('zoneValue').textContent=`±${v} tabs`;$('zoneHint').textContent=`No movement within ${v} positions of either middle index. Stable and Adaptive modes move only the active tab.`;}
function render(s,keys=Object.keys(defaults)){for(const k of keys){if(k==='delaySeconds')previewDelay(clamp(s[k],10,.5,2));else if(k==='deadZone')previewZone(clamp(s[k],5,1,1));else if(typeof defaults[k]==='boolean')$(k).checked=s[k];else $(k).value=s[k];} $('clusterRow').hidden=$('mode').value!=='centre'||$('centreStyle').value==='stable';$('styleRow').hidden=$('mode').value!=='centre';$('zoneRow').hidden=$('mode').value!=='centre'||$('centreStyle').value==='strict'; for(const id of ['newPlacement','openerPlacement','instantNew'])$(id).disabled=!$('smartNew').checked;}
function commit(patch){writes=writes.then(async()=>{const changed=Object.fromEntries(Object.entries(patch).filter(([k,v])=>saved[k]!==v));if(!Object.keys(changed).length)return true;try{await chrome.storage.sync.set(changed);Object.assign(saved,changed);$('status').textContent='Saved';return true;}catch(e){$('status').textContent='Could not save: '+e.message;return false;}});return writes;}
const backupFormat='taborbit-settings';
const maxBackupSize=16*1024;
const backupChoices={
 mode:['centre','left','right'],
 centreStyle:['stable','adaptive','strict','smart'],
 newPlacement:['centre','left','right','adjacent','smart','adaptive','native'],
 openerPlacement:['inherit','centre','left','right','adjacent','smart','adaptive','native'],
 closeFocus:["browser","last","opener"],
 clusterSize:[0,5,7,9,15],
 cooldownSeconds:[0,3,5,10],
};
function validBackupValue(k,v){
 if(!Object.hasOwn(defaults,k))return false;
 if(Object.hasOwn(backupChoices,k))return backupChoices[k].includes(v);
 if(k==='delaySeconds')return Number.isFinite(v)&&v>=0&&v<=10&&Number.isInteger(v*2);
 if(k==='deadZone')return Number.isInteger(v)&&v>=0&&v<=5;
 return typeof defaults[k]==='boolean'&&typeof v==='boolean';
}
function makeSettingsBackup(values){
 const settings=Object.fromEntries(Object.entries(defaults).map(([k,fallback])=>[k,validBackupValue(k,values[k])?values[k]:fallback]));
 return JSON.stringify({format:backupFormat,version:1,settings},null,2)+'\n';
}
function parseSettingsBackup(raw){
 if(typeof raw!=='string'||raw.length>maxBackupSize)throw new Error('Backup is too large.');
 const data=JSON.parse(raw);
 const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
 if(!object(data)||data.format!==backupFormat||data.version!==1||!object(data.settings))throw new Error('Choose a TabOrbit settings backup (version 1).');
 const entries=Object.entries(data.settings);
 if(!entries.length||entries.some(([k,v])=>!validBackupValue(k,v)))throw new Error('Backup contains unknown or invalid settings. Nothing was changed.');
 return Object.fromEntries(entries);
}
function initBackup(){
 const file=$('backupFile'), apply=$('restoreBackup'), status=$('backupStatus');
 let pending=null, readVersion=0;
 $('exportBackup').addEventListener('click',async()=>{
  try{
   await writes;
   const url=URL.createObjectURL(new Blob([makeSettingsBackup(await chrome.storage.sync.get(defaults))],{type:'application/json'}));
   try{const link=document.createElement('a');link.href=url;link.download='TabOrbit-settings.json';link.click();}
   finally{setTimeout(()=>URL.revokeObjectURL(url),1000);}
   status.textContent='Settings backup requested.';
  }catch(e){status.textContent='Could not export settings: '+e.message;}
 });
 file.addEventListener('change',async()=>{
  const stamp=++readVersion, selected=file.files?.[0];
  pending=null;apply.disabled=true;file.value='';
  if(!selected){status.textContent='No backup selected.';return;}
  try{
   if(selected.size>maxBackupSize)throw new Error('Backup is too large.');
   const patch=parseSettingsBackup(await selected.text());
   if(stamp!==readVersion)return;
   pending=patch;apply.disabled=false;
   status.textContent='Ready to restore '+Object.keys(patch).length+' settings. Select Restore settings to apply.';
  }catch(e){if(stamp===readVersion)status.textContent='Could not read backup: '+e.message;}
 });
 apply.addEventListener('click',async()=>{
  if(!pending)return;
  const patch=pending, stamp=++readVersion;
  pending=null;apply.disabled=true;
  const ok=await commit(patch);
  if(stamp!==readVersion)return;
  if(ok){render(saved);status.textContent='Settings restored.';}
  else{pending=patch;apply.disabled=false;status.textContent='Could not restore settings. Try again.';}
 });
}
async function loadShortcuts(){
 const list=$('shortcut-list');
 if(!list||!chrome.commands?.getAll)return;
 try{
  const names={ 'new-centred-tab':'New centred tab','toggle-pause':'Pause / resume',
    'undo-move':'Undo','stage-next':'Next Stage step','stage-return':'Back to Demo' };
  const commands=new Map((await chrome.commands.getAll()).map(c=>[c.name,c.shortcut]));
  const rows=Object.entries(names).map(([key,name])=>{
   const li=document.createElement('li');
   li.textContent=name+': ';
   if(commands.get(key)){const kbd=document.createElement('kbd');kbd.textContent=commands.get(key);li.append(kbd);}
   else li.append('Not assigned');
   return li;
  });
  list.replaceChildren(...rows);
  const caption=$('shortcut-caption');if(caption)caption.textContent='Showing your current Chrome assignments.';
 }catch{/* Keep the labelled defaults when shortcuts are unavailable. */}
}
async function init(){saved=await chrome.storage.sync.get(defaults);render(saved);initBackup();loadShortcuts();
 $('delaySeconds').addEventListener('input',()=>previewDelay(Number($('delaySeconds').value)));
 $('delaySeconds').addEventListener('change',()=>commit({delaySeconds:Number($('delaySeconds').value)}));
 $('delayExact').addEventListener('change',()=>{const v=clamp($('delayExact').value,10,.5,2);previewDelay(v);commit({delaySeconds:v});});
 for(const b of $('presets').querySelectorAll('button'))b.addEventListener('click',()=>{const v=Number(b.dataset.delay);previewDelay(v);commit({delaySeconds:v});});
 $('deadZone').addEventListener('input',()=>previewZone(Number($('deadZone').value)));
 $('deadZone').addEventListener('change',()=>commit({deadZone:Number($('deadZone').value)}));
 for(const k of Object.keys(defaults).filter(k=>!['delaySeconds','deadZone'].includes(k)))$(k).addEventListener('change',()=>{const v=typeof defaults[k]==='boolean'?$(k).checked:typeof defaults[k]==='number'?Number($(k).value):$(k).value;render({[k]:v},[k]);commit({[k]:v});});
 $('reset').addEventListener('click',()=>{render(defaults);commit(defaults);});
 chrome.storage.onChanged.addListener((changes,area)=>{if(area!=='sync')return;const keys=Object.keys(changes).filter(k=>k in defaults);for(const k of keys)saved[k]=changes[k].newValue??defaults[k];render(saved,keys);});
}
init().catch(e=>{$('status').textContent='Could not load: '+e.message;});
