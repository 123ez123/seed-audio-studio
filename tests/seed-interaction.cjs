'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const {build}=require('../app/provider.cjs');

(async()=>{
 const browser=await chromium.launch({channel:process.env.SEED_TEST_BROWSER||'chrome',headless:true});
 try{
   const page=await browser.newPage({viewport:{width:820,height:660}});
   page.setDefaultTimeout(6000);
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.addInitScript(()=>{
     const binding={kind:'head',project:'测试工程',timeline:'时间线',start:0,fps:24,tc:'00:00:00:00'};
     const state={binding,jobs:[],busy:false,hasKey:true,hasStorage:true,eleven:{hasKey:false,voices:[]}};
     const qa=window.referenceQA={tracks:[],imports:[],requests:[],delayTrack:0};
     window.studio=new Proxy({},{get:(_,method)=>async input=>{
       if(method==='generate')qa.requests.push(input);
       if(method==='grab'){
         Object.assign(state,{capturing:true,busy:true,phase:'抓取 1 / 1',progress:{value:.37,startedAt:Date.now()}});
         await new Promise(resolve=>{qa.finishGrab=resolve;});
         Object.assign(state,{capturing:false,busy:false});
         return {ok:true,value:{results:[],total:1,remaining:1}};
       }
       if(method==='stopCapture'){qa.stopCalls=(qa.stopCalls||0)+1;}
       if(method==='scan'&&input.index===qa.delayTrack){
         await new Promise(resolve=>{qa.finishSlow=resolve;});
       }
       const value=method==='state'?state:method==='capture'?binding:method==='tracks'?{tracks:qa.tracks}:
         method==='scan'?{id:'plan-'+input.index,clips:[{id:'clip',name:'第'+input.index+'轨的片段',start:0,duration:3}]}:
         method==='pick'?qa.imports.splice(0):method==='captures'?[]:null;
       return {ok:true,value};
     }});
   });
   await page.goto(pathToFileURL(path.resolve(__dirname,'../app/index.html')).href);
   const byName=name=>page.getByRole('button',{name,exact:true});
   await byName('参考音色').click();
   await page.evaluate(()=>{referenceQA.imports=['甲','乙','丙'].map(name=>({id:name,name:name+'.wav'}));});
   await byName('从电脑导入参考素材').click();
   const prompt=page.locator('#prompt');
   await prompt.fill('@audio2 说早。@audio3 回答。');
   await byName('移除 甲.wav').click();
   assert.equal(await prompt.inputValue(),'@audio1 说早。@audio2 回答。');
   await byName('生成').click();
   const request=await page.evaluate(()=>referenceQA.requests[0]);
   assert.equal(request.prompt,'@audio1 说早。@audio2 回答。');
   assert.deepEqual(request.refs,['乙','丙']);
   await byName('移除 乙.wav').click();
   const marked='【待选音色 · 乙.wav】 说早。@audio1 回答。';
   assert.equal(await prompt.inputValue(),marked);
   await byName('台词配音').click();await prompt.fill('另一个任务的台词');await byName('参考音色').click();
   assert.equal(await prompt.inputValue(),marked);
   await byName('生成').click();assert.equal(await page.evaluate(()=>referenceQA.requests.length),1);
   assert.equal(await prompt.getAttribute('aria-invalid'),'true');
   assert.throws(()=>build({mode:'voice',prompt:marked},new Map()),/尚未指定/);
   await byName('指定 丙.wav 给待选台词').click();
   assert.equal(await prompt.inputValue(),'@audio1 说早。@audio1 回答。');
   assert.equal(await prompt.getAttribute('aria-invalid'),'false');

   // 初次打开没有轨道，达芬奇新增轨道后，插件内的一次刷新就应重新发现。
   await byName('从时间线抓取声音').click();await page.getByText(/没有可用轨道/).waitFor();
   await page.evaluate(()=>{referenceQA.tracks=[{index:1,name:'甲'},{index:2,name:'乙'}];});
   await byName('重新读取当前播放头和轨道').click();
   const tracks=page.locator('#trackSelect'),scope=page.locator('#grabScope');
   await page.getByLabel('抓取 第1轨的片段',{exact:true}).waitFor();
   await tracks.selectOption('2');await page.getByLabel('抓取 第2轨的片段',{exact:true}).waitFor();
   await byName('重新读取当前播放头和轨道').click();await page.getByLabel('抓取 第2轨的片段',{exact:true}).waitFor();
   assert.equal(await tracks.inputValue(),'2');
   await page.evaluate(()=>{referenceQA.delayTrack=1;});
   await tracks.selectOption('1');await page.waitForFunction(()=>!!referenceQA.finishSlow);
   await tracks.selectOption('2');await page.getByLabel('抓取 第2轨的片段',{exact:true}).waitFor();
   await page.evaluate(()=>referenceQA.finishSlow());
   await scope.selectOption('track');const current=page.getByLabel('抓取 第2轨的片段',{exact:true});await current.waitFor();
   await current.uncheck();assert(await page.locator('#runGrab').isDisabled());
   await page.locator('#runGrab').hover();const tip=page.locator('#iconTip');await tip.waitFor();
   assert.match(await tip.innerText(),/请勾选需要抓取/);
   await current.check();assert(await page.locator('#runGrab').isEnabled());
   await page.locator('#runGrab').click();
   const meter=page.getByRole('progressbar',{name:'时间线抓取进度'});
   await page.waitForFunction(()=>document.querySelector('[aria-label="时间线抓取进度"]').getAttribute('aria-valuenow')==='37');
   assert(await meter.isVisible());
   await page.locator('#stopGrab').click();assert(await page.locator('#stopGrab').isDisabled());
   assert.equal(await page.evaluate(()=>referenceQA.stopCalls),1);
   await page.evaluate(()=>referenceQA.finishGrab());
   await page.getByText(/余下 1 段待抓取/).first().waitFor();
   assert(await meter.isHidden());
   await page.keyboard.press('Escape');await page.locator('#captureDialog').waitFor({state:'hidden'});
   await byName('电影配音').click();
   const tag=page.locator('#el-frequent .el-tag').first();
   await tag.focus();await tip.waitFor();
   assert.match(await tip.innerText(),/耳语/);assert.match(await tip.innerText(),/whispers/);
   await tag.press('Escape');assert(await tip.isHidden());
   assert.deepEqual(errors,[]);
   console.log('参考声音删改、未指定阻止生成、跨任务草稿、轨道刷新与慢响应、禁用提示和键盘标签提示通过');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
