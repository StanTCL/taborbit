const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const srv=http.createServer((req,res)=>{const name=req.url.replace(/[^a-z]/gi,'');res.setHeader('Content-Type','text/html');res.end('<title>'+name+'</title><h1>'+name+'</h1>');});
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function until(check,label){
  for(let i=0;i<100;i++){const r=await check();if(r)return r;await pause(75);}
  throw Error('Timed out: '+label);
}
(async()=>{
 await new Promise(r=>srv.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+srv.address().port;
 const dir=process.cwd(),profile=fs.mkdtempSync(path.join(os.tmpdir(),'taborbit-stage-'));
 let ctx;
 try{
  ctx=await chromium.launchPersistentContext(profile,{channel:'chromium',headless:false,
    args:['--disable-extensions-except='+dir,'--load-extension='+dir,'--no-sandbox','--no-first-run','--no-default-browser-check']});
  const worker=ctx.serviceWorkers().find(w=>w.url().endsWith('/background.js'))||
    await ctx.waitForEvent('serviceworker',{timeout:15000});
  const ext=worker.url().slice(0,-'/background.js'.length);
  await worker.evaluate(()=>chrome.storage.sync.set({delaySeconds:10,newPlacement:'native'}));
  const pages={};
  for(const name of ['left','brief','returns','checkout','storefront']){
    const page=await ctx.newPage();await page.goto(base+'/'+name);pages[name]=page;
  }
  for(const p of ctx.pages())if(p.url()==='about:blank')await p.close();
  const snapshot=()=>worker.evaluate(async()=>{
    const win=await chrome.windows.getLastFocused({windowTypes:['normal']});
    const [tab]=await chrome.tabs.query({active:true,windowId:win.id});
    const state=(await chrome.storage.session.get('stage_'+win.id))['stage_'+win.id];
    return {win:win.id,id:tab?.id,state};
  });
  const ids={};
  for(const [name,page] of Object.entries(pages)){
    await page.bringToFront();ids[name]=(await snapshot()).id;
  }
  assert.equal(new Set(Object.values(ids)).size,5);
  const toolbar=await ctx.newPage();await toolbar.goto(ext+'/popup.html');
  const w=(await snapshot()).win;
  toolbar.on('console',m=>{if(m.type()==='warning'||m.type()==='error')console.log('Toolbar:',m.text());});
  const contexts=()=>worker.evaluate(()=>chrome.runtime.getContexts({contextTypes:['SIDE_PANEL']}));
  await toolbar.locator('#open-stage-panel').click();
  try{
    await until(async()=>(await contexts()).find(p=>p.documentUrl===ext+'/stage-panel.html'),'native Stage side panel');
  }catch(e){
    console.log('Panel diagnostics',JSON.stringify({w,all:await worker.evaluate(()=>chrome.runtime.getContexts({})),
      panelOptions:await worker.evaluate(()=>chrome.sidePanel.getOptions({})),
      toolbarStatus:await toolbar.locator('#status').textContent()}));
    throw e;
  }
  console.log('PASS Native Chrome side panel opened in the intended window.');
  const panelUrl=ext+'/stage-panel.html';
  const driver=await ctx.newCDPSession(toolbar);
  const found=(await driver.send('Target.getTargets')).targetInfos.find(t=>t.url===panelUrl);
  let evaluatePanel,real=false;
  if(found){
    try{
      const {sessionId}=await driver.send('Target.attachToTarget',{targetId:found.targetId,flatten:false});
      let serial=0;const tasks=new Map();
      driver.on('Target.receivedMessageFromTarget',({sessionId:s,message})=>{
        if(s!==sessionId)return;const r=JSON.parse(message),task=tasks.get(r.id);if(!task)return;
        tasks.delete(r.id);if(r.error||r.result?.exceptionDetails)task.reject(Error(JSON.stringify(r.error||r.result.exceptionDetails)));else task.resolve(r.result.result.value);
      });
      evaluatePanel=expression=>new Promise((resolve,reject)=>{
        const id=++serial;
        const timer=setTimeout(()=>{tasks.delete(id);reject(Error('CDP panel evaluation timed out'));},3500);
        tasks.set(id,{resolve:v=>{clearTimeout(timer);resolve(v);},reject:e=>{clearTimeout(timer);reject(e);}});
        driver.send('Target.sendMessageToTarget',{sessionId,message:JSON.stringify({id,method:'Runtime.evaluate',params:{expression,returnByValue:true}})})
          .catch(e=>{clearTimeout(timer);tasks.delete(id);reject(e);});
      });
      await evaluatePanel('document.title');real=true;
    }catch{evaluatePanel=null;}
  }
  if(!real){
    // Some Chromium builds do not expose an inspectable side-panel target.
    // Exercise the identical extension document, and independently assert the real side panel survives each tab switch.
    const probe=await ctx.newPage();await probe.goto(panelUrl);evaluatePanel=expression=>probe.evaluate(expression);
  }
  console.log('Control surface:',real?'actual side panel target':'identical extension page; native side-panel persistence checked separately');
  const click=async selector=>{
    await until(()=>evaluatePanel('(()=>{const n=document.querySelector('+JSON.stringify(selector)+');if(!n||n.disabled||n.hidden)return false;n.click();return true;})()'),selector);
  };
  const queued=async count=>until(()=>evaluatePanel('document.querySelectorAll("#stage-queue li").length==='+count),'queue length '+count);
  const order=[ids.storefront,ids.brief,ids.checkout];
  for(const [index,id] of order.entries()){await click('[data-stage-key="pick-'+id+'"]');await queued(index+1);}
  const startState=await snapshot();assert.deepEqual(startState.state.tabs,order);
  await click('#stage-start');
  const step=async id=>until(async()=>{const s=await snapshot();return s.id===id&&s.state?.cursor===id?s:null;},'active Stage tab '+id);
  await step(ids.storefront);console.log('PASS Start selected the fifth browser tab as presentation step 1.');
  assert.ok((await contexts()).some(p=>p.documentUrl===panelUrl&&(p.windowId===w||p.windowId===-1)));
  await click('#stage-next');await step(ids.brief);
  await pages.returns.bringToFront();
  await until(async()=>{const s=await snapshot();return s.id===ids.returns&&s.state?.cursor===ids.brief;},'detour must not change cursor');
  await click('#stage-return');await step(ids.brief);
  await click('#stage-next');await step(ids.checkout);
  await click('#stage-prev');await step(ids.brief);
  assert.ok((await contexts()).some(p=>p.documentUrl===panelUrl&&(p.windowId===w||p.windowId===-1)));
  await click('#stage-end');await until(async()=>(await snapshot()).state?.active===false,'Stage ended');
  console.log('PASS Next, detour, Back to Demo, Previous and End without reopening the toolbar.');
 }finally{if(ctx)await ctx.close();srv.close();fs.rmSync(profile,{force:true,recursive:true});}
})().catch(e=>{console.error(e);srv.close();process.exitCode=1;});
