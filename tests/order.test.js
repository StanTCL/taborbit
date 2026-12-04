const {arrange}=require('../order');const assert=require('node:assert/strict');
for(let n=1;n<=100;n++)for(const limit of [0,5,7,9,15]){const ids=Array.from({length:n},(_,i)=>i);const recent=[...ids].reverse();const a=arrange(ids,recent,'centre',limit);assert.equal(a.length,n);assert.equal(new Set(a).size,n);assert.equal(a[Math.floor((n-1)/2)],n-1);assert.deepEqual([...a].sort((a,b)=>a-b),ids);for(let i=1;i<Math.min(n,limit||n);i++)assert.equal(Math.abs(a.indexOf(recent[i])-Math.floor((n-1)/2)),Math.ceil(i/2));}console.log('500 centre-order cases passed');
const {stableTarget}=require('../order');
let checks=0;
for(let n=1;n<=100;n++)for(let i=0;i<n;i++)for(let zone=0;zone<=5;zone++){
 const ids=Array.from({length:n},(_,j)=>j),target=stableTarget(ids,i,'centre',zone);
 const lo=Math.floor((n-1)/2),hi=Math.ceil((n-1)/2);
 assert.equal(target,i>=lo-zone&&i<=hi+zone?i:i<lo?lo:hi);
 const moved=ids.slice();moved.splice(i,1);moved.splice(target,0,i);
 assert.equal(stableTarget(moved,i,'centre',zone),target);
 assert.deepEqual(moved.filter(x=>x!==i),ids.filter(x=>x!==i));checks++;
}
for(let n=1;n<=100;n++)for(const limit of [0,5,7,9,15]){
 const ids=Array.from({length:n},(_,i)=>i),recent=[...ids].reverse();
 const a=arrange(ids,recent,'centre',limit);assert.deepEqual(arrange(a,recent,'centre',limit),a);
 const hot=new Set(recent.slice(0,limit||n));assert.deepEqual(a.filter(x=>!hot.has(x)),ids.filter(x=>!hot.has(x)));
}
console.log(`${checks} stable target cases and 500 strict idempotence/cold-order cases passed`);

const {adaptiveTarget,adjacentTarget}=require('../order');let adaptive=0;for(let n=1;n<=100;n++)for(let i=0;i<n;i++)for(let zone=0;zone<=5;zone++){const ids=Array.from({length:n},(_,j)=>j),t=adaptiveTarget(ids,i,[i,...ids.slice().reverse()],zone,9),base=stableTarget(ids,i,'centre',zone);if(base===i)assert.equal(t,i);else assert.ok(t===Math.floor((n-1)/2)||t===Math.ceil((n-1)/2));adaptive++;}assert.equal(adjacentTarget([1,2,3],1,3),2);assert.equal(adjacentTarget([1,2,3],3,1),1);console.log(adaptive+' adaptive cases and 2 adjacent cases passed');
