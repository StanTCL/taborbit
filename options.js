const defaults={mode:'centre',delaySeconds:2,clusterSize:9,skipGrouped:false,paused:false,centreStyle:'stable',deadZone:1,smartNew:true,newPlacement:'centre',instantNew:true,manualProtect:true,cooldownSeconds:3,closeFocus:'browser'};
const $=id=>document.getElementById(id);
let saved={...defaults}, writes=Promise.resolve();
const clamp=(v,max,step,fallback)=>{const n=Number(v);return Number.isFinite(n)&&String(v).trim()!==''?Math.round(Math.max(0,Math.min(max,n))/step)*step:fallback;};
function previewDelay(v){$('delaySeconds').value=v;$('delayExact').value=v;$('delayValue').textContent=v===0?'Instant':v.toFixed(1)+' s';$('delayHint').textContent=v===0?'Move immediately on selection.':`Move after ${v} seconds of focus.`;for(const b of $('presets').querySelectorAll('button'))b.setAttribute('aria-pressed',String(Number(b.dataset.delay)===v));}
function previewZone(v){$('deadZone').value=v;$('zoneValue').textContent=`±${v} tabs`;$('zoneHint').textContent=`No movement within ${v} positions of either middle index. Stable and Adaptive modes move only the active tab.`;}
function render(s,keys=Object.keys(defaults)){for(const k of keys){if(k==='delaySeconds')previewDelay(clamp(s[k],10,.5,2));else if(k==='deadZone')previewZone(clamp(s[k],5,1,1));else if(typeof defaults[k]==='boolean')$(k).checked=s[k];else $(k).value=s[k];} $('clusterRow').hidden=$('mode').value!=='centre'||$('centreStyle').value==='stable';$('styleRow').hidden=$('mode').value!=='centre';$('zoneRow').hidden=$('mode').value!=='centre'||$('centreStyle').value==='strict';}
function commit(patch){writes=writes.then(async()=>{const changed=Object.fromEntries(Object.entries(patch).filter(([k,v])=>saved[k]!==v));if(!Object.keys(changed).length)return;try{await chrome.storage.sync.set(changed);Object.assign(saved,changed);$('status').textContent='Saved';}catch(e){$('status').textContent='Could not save: '+e.message;}});return writes;}
async function init(){saved=await chrome.storage.sync.get(defaults);render(saved);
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
