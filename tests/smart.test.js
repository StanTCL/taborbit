const assert=require('node:assert/strict');const {recordFocus,smartTarget,stableTarget}=require('../order');let count=0;
for(let n=1;n<=100;n++)for(let i=0;i<n;i++)for(let zone=0;zone<=5;zone++){
 const ids=Array.from({length:n},(_,j)=>j),now=1000000;let stats={};for(const x of ids)stats[x]={at:now-x*1000,count:1+x%5,parent:null};const t=smartTarget(ids,i,stats,now,zone,9),base=stableTarget(ids,i,'centre',Math.max(zone,n>=9?2:0));if(base===i)assert.equal(t,i);else assert.ok(t===Math.floor((n-1)/2)||t===Math.ceil((n-1)/2));count++;
}
let ids=Array.from({length:200},(_,i)=>i),s={};for(let i=0;i<200;i++)s=recordFocus(s,ids,i,null,1000+i);assert.equal(Object.keys(s).length,128);s=recordFocus(s,[199],199,null,2000);assert.deepEqual(Object.keys(s),['199']);assert.ok(s[199].count>1);console.log(count+' Smart Focus positioning cases; cache cap, pruning and repeat scoring passed');
