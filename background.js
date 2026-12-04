importScripts('order.js');
const DEFAULTS={delaySeconds:2,skipGrouped:false,paused:false,mode:'centre',clusterSize:9,centreStyle:'stable',deadZone:1,smartNew:true,newPlacement:'centre',openerPlacement:'inherit',instantNew:true,manualProtect:true,cooldownSeconds:3,closeFocus:'browser'};
let generation=0,timer=null,queue=Promise.resolve();
const fresh=new Map(),direct=new Set(),directIds=new Map();
const manual=new Map(),lastMove=new Map(),expected=new Map(),undoByWindow=new Map();
let startupUntil=0;
function bounded(map,key,value){map.set(key,value);if(map.size>512)map.delete(map.keys().next().value);}
async function moveOwned(id,index,w){
  const t=await chrome.tabs.get(id); if(t.index===index)return;
  bounded(expected,id,{index,until:Date.now()+2000});
  try{await chrome.tabs.move(id,{index});}catch(e){expected.delete(id);throw e;}
  bounded(lastMove,id,Date.now());
  bounded(undoByWindow,w,{id,from:t.index,to:index,group:t.groupId});
}
function enqueue(fn){queue=queue.catch(report).then(fn).catch(report);return queue;}
async function undo(){
  cancel();const token=generation;
  return enqueue(async()=>{const [a]=await chrome.tabs.query({active:true,lastFocusedWindow:true});if(!a||token!==generation||!(await chrome.windows.get(a.windowId)).focused)return;
    const u=undoByWindow.get(a.windowId);if(!u)return;
    const tabs=(await chrome.tabs.query({windowId:a.windowId})).sort((x,y)=>x.index-y.index),t=tabs.find(x=>x.id===u.id);
    if(!t||t.pinned||t.groupId!==u.group||t.index!==u.to||!segment(tabs,t).some(x=>x.index===u.from)||token!==generation){undoByWindow.delete(a.windowId);return;}
    await moveOwned(t.id,u.from,a.windowId);undoByWindow.delete(a.windowId);bounded(manual,t.id,Date.now()+30000);
  });
}
const report=e=>console.warn("TabOrbit:",e);
const settings=()=>chrome.storage.sync.get(DEFAULTS);
const WINDOW_RULES=new Set(['inherit','stable','adaptive','strict','smart','left','right','untouched']);
const windowRuleKey=w=>'window_rule_'+w;
async function readWindowRule(w){
  if(!Number.isInteger(w)||w<0)return 'inherit';
  const key=windowRuleKey(w);
  const rule=(await chrome.storage.session.get?.(key))?.[key];
  return WINDOW_RULES.has(rule)?rule:'inherit';
}
async function windowSettings(w){
  const [s,rule]=await Promise.all([settings(),readWindowRule(w).catch(()=> 'untouched')]);
  if(rule==='inherit')return s;
  if(rule==='untouched')return {...s,leaveWindowUntouched:true};
  if(rule==='left'||rule==='right')return {...s,mode:rule};
  return {...s,mode:'centre',centreStyle:rule};
}
async function permittedRuleWindow(w){
  if(!Number.isInteger(w)||w<0)return false;
  try{return Boolean((await chrome.windows.get(w)).focused);}
  catch{return false;}
}
async function windowRuleMessage(msg){
  const w=msg.windowId;
  if(!await permittedRuleWindow(w))return {ok:false,error:'The popup window is no longer focused.'};
  if(msg.action==='read-window-rule')return {ok:true,rule:await readWindowRule(w)};
  if(!WINDOW_RULES.has(msg.rule))return {ok:false,error:'Unknown window rule.'};
  return enqueue(async()=>{
    try{
      if(!await permittedRuleWindow(w))return {ok:false,error:'The popup window is no longer focused.'};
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
      chosen?.id!==target||chosen.windowId!==w||s.paused||isTimedPause(pauseUntil)||s.leaveWindowUntouched||s.closeFocus!==mode)return;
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
  const [s,pauseUntil]=await Promise.all([windowSettings(windowId),timedPauseDeadline()]); if(s.paused||s.leaveWindowUntouched||isTimedPause(pauseUntil)||token!==generation||Date.now()<startupUntil)return;
  const marker=fresh.get(tabId);
  // Coalesced focus events must not reclassify a placed foreground tab as an ordinary visit.
  if(s.smartNew&&marker?.handled)return;
  const created=marker&&Date.now()-marker.at<3000?marker:null;
  const immediate=!!created&&s.smartNew&&s.instantNew;
  const delay=immediate?0:Number(s.delaySeconds); timer=setTimeout(()=>{
    enqueue(()=>visit(tabId,windowId,token,s.smartNew?created:null));
  },Math.min(10,Math.max(0,Number.isFinite(delay)?delay:2))*1000);
}
async function valid(id,w,token){
  if(token!==generation)return false;
  try { const [tab,win,s,pauseUntil]=await Promise.all([chrome.tabs.get(id),chrome.windows.get(w),windowSettings(w),timedPauseDeadline()]);
    return token===generation&&Date.now()>=startupUntil&&!s.paused&&!s.leaveWindowUntouched&&!isTimedPause(pauseUntil)&&(!s.manualProtect||(manual.get(id)||0)<=Date.now())&&tab.active&&!tab.pinned&&tab.windowId===w&&win.focused;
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
      await moveOwned(tab.id,to,w);
      bounded(manual,tab.id,Date.now()+30000);
      return {ok:true,moved:true};
    }catch{
      return {ok:false,error:'Could not move the active tab. Try again.'};
    }
  });
}
async function visit(id,w,token,created=null){
  if(!await valid(id,w,token))return;
  const [s,tabs]=await Promise.all([windowSettings(w),chrome.tabs.query({windowId:w})]);
  tabs.sort((a,b)=>a.index-b.index); const active=tabs.find(t=>t.id===id);
  if(s.leaveWindowUntouched||!active||active.pinned||(s.skipGrouped&&active.groupId!==-1)||!await valid(id,w,token))return;
  if(s.smartNew&&fresh.get(id)?.handled)return;
  const finishNew=()=>{if(created&&fresh.get(id)===created)created.handled=true;};
  if(!created)fresh.delete(id);
  if(!created&&Date.now()-(lastMove.get(id)||0)<Math.max(0,Number(s.cooldownSeconds)||0)*1000)return;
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
    if(created&&placement==='native'){finishNew();return;}
    const edgeOrCentre=created&&['left','right','centre'].includes(placement);
    const mode=edgeOrCentre?placement:s.mode;
    const useSmart=created?s.smartNew&&placement==='smart':smartCentre;
    let target;
    if(created&&placement==='adjacent'&&ids.includes(created.parent))target=adjacentTarget(ids,id,created.parent);
    else if(useSmart)target=smartTarget(ids,id,stats,Date.now(),s.deadZone,s.clusterSize);
    else if(!created&&mode==='centre'&&s.centreStyle==='adaptive')target=adaptiveTarget(ids,id,recent,s.deadZone,s.clusterSize);
    else target=stableTarget(ids,id,mode,s.deadZone);
    if(target<0||ids[target]===id){finishNew();return;}
    for(let retry=0;retry<10;retry++){
      if(!await valid(id,w,token))return;
      const now=(await chrome.tabs.query({windowId:w})).sort((a,b)=>a.index-b.index);
      const current=now.find(t=>t.id===id); if(!current||current.groupId!==active.groupId)return;
      const p=segment(now,current);
      if(p[0]?.index!==start||p.length!==ids.length||p.some((t,j)=>t.id!==ids[j]))return;
      if(!await valid(id,w,token))return;
      try{await moveOwned(id,start+target,w);finishNew();return;}
      catch(e){if(!/cannot be edited|dragging/i.test(String(e)))throw e;await new Promise(r=>setTimeout(r,250));}
    }
    return;
  }
  let desired;
  if(s.mode==='centre') desired=arrange(ids,recent,'centre',Number(s.clusterSize)||0);
  else desired=s.mode==='left'?[id,...ids.filter(x=>x!==id)]:[...ids.filter(x=>x!==id),id];
  // Move only mismatched entries; revalidate current focus and live structure before every move.
  for(let i=0;i<desired.length;i++){
    if(ids[i]===desired[i])continue;
    if(s.manualProtect&&ids.some(x=>(manual.get(x)||0)>Date.now()))return;
    let moved=false;
    for(let retry=0;retry<10;retry++){
      if(!await valid(id,w,token))return;
      const now=(await chrome.tabs.query({windowId:w})).sort((a,b)=>a.index-b.index);
      const current=now.find(t=>t.id===id); if(!current)return;
      const p=segment(now,current);
      if(p[0]?.index!==start||p.length!==ids.length||p.some((t,j)=>t.id!==ids[j]))return;
      if(!await valid(id,w,token))return;
      try{await moveOwned(desired[i],start+i,w);moved=true;break;}
      catch(e){if(!/cannot be edited|dragging/i.test(String(e)))throw e;await new Promise(r=>setTimeout(r,250));}
    }
    if(!moved)return;
    ids.splice(ids.indexOf(desired[i]),1);ids.splice(i,0,desired[i]);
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
  noteCloseActivation(tabId,windowId);
  chrome.windows.get(windowId).then(win=>{if(win.focused&&!direct.has(windowId)){for(const [id,m] of fresh)if(m.windowId===windowId&&id!==tabId)fresh.delete(id);const stamp=directIds.get(tabId);directIds.clear();if(!stamp||Date.now()-stamp>2000)return current();}}).catch(report);
});
async function current(){cancel();const token=generation;try{const [t]=await chrome.tabs.query({active:true,lastFocusedWindow:true});if(t&&token===generation&&(await chrome.windows.get(t.windowId)).focused&&token===generation)schedule(t.id,t.windowId);}catch{}}
chrome.windows.onFocusChanged.addListener(w=>{closePlans.clear();if(w===chrome.windows.WINDOW_ID_NONE)cancel();else current();});
chrome.windows.onRemoved.addListener(w=>{closePlans.delete(w);closeVisits.delete(w);undoByWindow.delete(w);enqueue(()=>chrome.storage.session.remove(['recent_'+w,'focus_'+w,windowRuleKey(w)]));});
chrome.tabs.onMoved?.addListener((id,info)=>{const e=expected.get(id);expected.delete(id);if(e&&e.index===info.toIndex&&e.until>=Date.now())return;bounded(manual,id,Date.now()+30000);undoByWindow.delete(info.windowId);cancel();});
chrome.tabs.onRemoved.addListener((id,info)=>{noteCloseRemoval(id,info);fresh.delete(id);directIds.delete(id);manual.delete(id);lastMove.delete(id);expected.delete(id); /* stale IDs are pruned on next visit */});
async function badge(){const s=await settings();await chrome.action.setBadgeText({text:s.paused?'OFF':''});await chrome.action.setBadgeBackgroundColor({color:'#777777'});await chrome.action.setTitle({title:'TabOrbit: '+(s.paused?'paused (open controls)':s.mode+' (open controls)')});}
async function toggle(){const s=await settings();await chrome.storage.sync.set({paused:!s.paused});}
chrome.action.onClicked.addListener(()=>toggle().catch(report));
chrome.commands.onCommand.addListener(c=>{if(c==='toggle-pause')toggle().catch(report);if(c==='new-centred-tab'){cancel();enqueue(createCentred);}if(c==='undo-move')undo().catch(report);});
chrome.storage.onChanged.addListener((changes,area)=>{if(area==='session'&&Object.hasOwn(changes,timedPauseKey)){cancel();closePlans.clear();return;}if(area==='sync'&&changes.closeFocus){closeSettingsEpoch++;setCloseMode(changes.closeFocus.newValue);}if(area==='sync'&&Object.keys(changes).some(k=>k in DEFAULTS)){badge().catch(report);current();}});
chrome.runtime.onInstalled.addListener(()=>{badge().catch(report);current();});
chrome.runtime.onStartup.addListener(()=>{startupUntil=Date.now()+10000;cancel();badge().catch(report);});
chrome.runtime.onMessage?.addListener((msg,sender,respond)=>{
  if(sender.id!==chrome.runtime.id)return;
  const position=msg?.position;
  const task=msg?.action==='undo'?undo:
    msg?.action==='new'?()=>{cancel();return enqueue(createCentred)}:
    ['read-window-rule','set-window-rule'].includes(msg?.action)?()=>windowRuleMessage(msg):
    msg?.action==='move'&&['left','centre','right'].includes(position)?()=>moveActiveOnce(position):null;
  if(!task)return;
  Promise.resolve().then(task).then(result=>respond(result??{ok:true}),e=>respond({ok:false,error:String(e)}));
  return true;
});
