// Pure helpers. Stable mode never moves a tab other than the active one.
function arrange(ids, recent, mode, limit) {
  const ranked = [...new Set([...recent, ...ids])].filter(id => ids.includes(id));
  if (mode === 'left') return ranked;
  if (mode === 'right') return ranked.reverse();
  const count = Math.min(ids.length, limit || ids.length);
  const hot = ranked.slice(0, count), hotSet = new Set(hot);
  const cold = ids.filter(id => !hotSet.has(id)); // preserve relative order, never reverse cold tabs
  const left = [], right = [];
  hot.forEach((id,i) => { if (i%2) right.push(id); else if(i) left.unshift(id); });
  const before = Math.floor((ids.length-1)/2) - left.length;
  return [...cold.slice(0,before),...left,hot[0],...right,...cold.slice(before)].filter(x=>x!==undefined);
}
function stableTarget(ids,id,mode,deadZone=1){
  const index=ids.indexOf(id); if(index<0)return -1;
  if(mode==='left')return 0;
  if(mode==='right')return ids.length-1;
  const low=Math.floor((ids.length-1)/2),high=Math.ceil((ids.length-1)/2);
  const zone=Number.isFinite(Number(deadZone))?Math.max(0,Math.min(5,Math.round(Number(deadZone)))):1;
  if(index>=low-zone&&index<=high+zone)return index;
  return index<low?low:high;
}
function adjacentTarget(ids,id,parent){const i=ids.indexOf(id),j=ids.indexOf(parent);return j<0||i<0?i:(i<j?j:j+1);}
// Choose the middle insertion which retains the most recent neighbours closest to centre.
// At most one move, no movement inside tolerance; unknown tabs have no ranking weight.
function adaptiveTarget(ids,id,recent,zone,limit){
 const base=stableTarget(ids,id,'centre',zone),i=ids.indexOf(id);if(base===i||i<0)return base;
 const lo=Math.floor((ids.length-1)/2),hi=Math.ceil((ids.length-1)/2);
 const hot=[...new Set(recent)].filter(x=>x!==id&&ids.includes(x)).slice(0,Math.max(0,(Number(limit)||ids.length)-1));
 const score=t=>{const a=ids.filter(x=>x!==id);a.splice(t,0,id);return hot.reduce((sum,x,k)=>sum+Math.abs(a.indexOf(x)-t)/(k+1),0);};
 const l=score(lo),h=score(hi);return l===h?base:l<h?lo:hi;
}
if(typeof module!=='undefined')module.exports={arrange,stableTarget,adaptiveTarget,adjacentTarget};

// Smart Focus: bounded, decaying visit counts; no persistent browsing history.
function recordFocus(previous, ids, id, parent, now) {
 const live=new Set(ids), next={};
 for(const k of Object.keys(previous||{})) if(live.has(Number(k))) {
  const v=previous[k]; if(v&&Number.isFinite(v.at)&&Number.isFinite(v.count)&&now-v.at<3600000) next[k]={at:v.at,count:v.count,parent:live.has(v.parent)?v.parent:null};
 }
 const old=next[id]; next[id]={at:now,count:Math.min(20,1+(old?old.count*Math.exp(-Math.max(0,now-old.at)/600000):0)),parent:live.has(parent)?parent:(old?.parent??null)};
 return Object.fromEntries(Object.entries(next).sort((a,b)=>b[1].at-a[1].at).slice(0,128));
}
function smartTarget(ids,id,stats,now,zone,limit) {
 const i=ids.indexOf(id); if(i<0)return -1;
 const hot=ids.filter(x=>x!==id&&stats[x]&&now-stats[x].at<600000);
 const dynamic=Math.min(5,Math.max(Number(zone)||0,hot.length>=8?2:0));
 const base=stableTarget(ids,id,'centre',dynamic);if(base===i)return i;
 const lo=Math.floor((ids.length-1)/2),hi=Math.ceil((ids.length-1)/2);
 const active=stats[id];
 const weight=x=>{const v=stats[x];return Math.exp(-Math.max(0,now-v.at)/180000)*(1+Math.log1p(v.count))*(active&&(active.parent===x||v.parent===id||(active.parent!=null&&active.parent===v.parent))?1.5:1);};
 const ranked=hot.sort((a,b)=>weight(b)-weight(a)).slice(0,Math.max(2,Math.min(Number(limit)||15,Math.ceil(Math.sqrt(hot.length+1)*2))));
 const cost=t=>{const a=ids.filter(x=>x!==id);a.splice(t,0,id);return ranked.reduce((sum,x)=>sum+weight(x)*Math.abs(a.indexOf(x)-t),0);};
 return cost(lo)===cost(hi)?base:cost(lo)<cost(hi)?lo:hi;
}
if(typeof module!=='undefined')Object.assign(module.exports,{recordFocus,smartTarget});
