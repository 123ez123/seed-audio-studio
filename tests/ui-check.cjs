const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{
 const browser=await chromium.launch({channel:process.env.SEED_TEST_BROWSER||'chrome',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:880,height:710},deviceScaleFactor:1});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
   const binding={kind:'head',timeline:'预告片 · 声音粗剪',project:'演示工程',start:264,tc:'00:00:11:00',fps:24};
   const job={id:'example',time:new Date(2026,9,11,12,30).getTime(),label:'视频配声',state:'ready',entries:[
    {name:'角色对白',index:0,kind:'audio',ready:true,duration:6},{name:'街道环境',index:1,kind:'audio',ready:true,duration:6}]};
   window.qa={state:{jobs:[],binding,busy:false,hasKey:false,hasStorage:false},calls:[],job};
   window.studio=new Proxy({},{get:(_,name)=>async p=>{
    window.qa.calls.push({name,p});
    if(name==='verifyKey'){window.qa.state.hasKey=true;return {ok:true,value:{status:'connected',message:'测试连接通过',stored:true}};}
    if(name==='saveStorage')window.qa.state.hasStorage=true;
    const values={state:window.qa.state,capture:binding,tracks:{tracks:[{index:1,name:'对白'}]},captures:[],scan:{id:'plan',clips:[{id:'a',name:'镜头一',start:264,end:408,duration:6}]},
     pickVideo:{id:'fixture-video',name:'雨夜街口.mp4',duration:6,width:1280,height:720},pick:[{id:'fixture-audio',name:'角色参考.wav'}]};
    return {ok:true,value:values[name]};
   }});
  });
  await page.goto(pathToFileURL(path.resolve(__dirname,'../app/index.html')).href);
  const tip=page.locator('#iconTip'),b=name=>page.getByRole('button',{name,exact:true}),click=name=>b(name).click();
  for(const name of ['台词配音','参考音色','看图配音','视频配声','视频翻译','声音拆轨']){
    await b(name).hover();await tip.waitFor();assert((await tip.innerText()).startsWith(name));await click(name);
    assert.equal(await page.locator('#title').innerText(),name);assert.equal(await b(name).getAttribute('aria-pressed'),'true');
    assert(await page.locator('button:visible').evaluateAll(bs=>bs.every(b=>b.getAttribute('aria-label')||b.textContent.trim())));
  }
  await b('从时间线抓取声音').focus();await tip.waitFor();assert((await tip.innerText()).includes('整轨'));
  await page.keyboard.press('Enter');await page.locator('#captureDialog[open]').waitFor();await page.locator('#grabScope').selectOption('track');
  await page.locator('#candidates input:checked').waitFor();await b('重新读取当前播放头和轨道').hover();await tip.waitFor();assert((await tip.innerText()).includes('重新读取'));
  await page.keyboard.press('Escape');await click('配置模型密钥');await page.locator('#key').fill('fixture-only');await click('保存并验证');
  await click('关闭设置');assert.equal(await page.locator('#key').inputValue(),'');
  await click('视频配声');await click('从电脑导入视频');await page.locator('#exportName').getByText(/雨夜街口/).waitFor();
  await page.locator('#prompt').fill('她收起雨伞，轻声说：“我到了。”\n街道远处留一点车声。');
  await click('视频翻译');assert(await page.locator('#exported').isHidden());await click('视频配声');assert(await page.locator('#exported').isVisible());
  await click('配置视频存储');assert(await page.locator('#bucket').isVisible());await page.locator('#bucket').fill('fixture-bucket');
  await page.locator('#access').fill('testAK');await page.locator('#secret').fill('testSK');await click('保存存储配置');await click('关闭设置');
  assert.equal(await page.locator('#secret').inputValue(),'');assert.equal(await page.locator('#put,#video,#uploadBox').count(),0);
  assert.equal(await page.evaluate(()=>qa.calls.filter(x=>x.name==='generate').length),0);await click('生成');
  const payload=await page.evaluate(()=>qa.calls.find(x=>x.name==='generate').p);assert.equal(payload.videoId,'fixture-video');assert.equal(payload.video,undefined);
  await page.locator('#videoBox summary').click();
  await page.locator('#videoURL').fill('https://example.org/reference.mp4');
  await page.locator('#useVideoURL').click();
  assert.equal(await page.locator('#exportName').textContent(),'公开视频链接');
  assert(await page.locator('#revealExport').isHidden());
  await page.locator('#removeVideo').click();
  await click('从电脑导入视频');
  await click('从电脑导入参考素材');await page.getByText('@audio1 · 角色参考.wav',{exact:true}).waitFor();
  if(process.argv[2]){
   await page.evaluate(()=>{qa.state.jobs=[qa.job];});await page.getByText('角色对白 · 6.0 s').waitFor();
   await page.locator('#prompt').fill('@audio1 轻声说：“我到了。”\n雨落在伞面上，远处传来一辆车驶过的声音。');await page.locator('#editor').focus();await page.mouse.move(1,1);
   await page.screenshot({path:process.argv[2]});
  }
  await click('移除当前视频');assert(await page.locator('#exported').isHidden());
  await page.setViewportSize({width:620,height:500});
  for(const name of ['台词配音','参考音色','看图配音','视频配声','视频翻译','声音拆轨']){
   await click(name);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   const main=await page.locator('#generate').boundingBox();assert(main&&main.y+main.height<=500);
  }
  await click('连接与设置');await page.locator('#storagePanel').evaluate(e=>e.open=true);assert(await page.locator('#saveStorage').isEnabled());
  await page.keyboard.press('Escape');assert.deepEqual(errors,[]);
  console.log('六个任务、图标悬停与焦点、键盘弹窗、整轨选择、视频导入与移除、跨页草稿、两种设置、单次提交、紧凑窗口均通过');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
