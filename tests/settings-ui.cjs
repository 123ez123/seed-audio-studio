'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{
 const browser=await chromium.launch({channel:process.env.SEED_TEST_BROWSER||'chrome',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:820,height:640}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
   const binding={kind:'head',timeline:'测试时间线',start:0,fps:24,tc:'00:00:00:00'};
   const s={binding,jobs:[],busy:false,hasKey:false,eleven:{hasKey:true,keySource:'stored',voices:[]},menuEntry:{entry:'eleven',serial:1},keyChecks:{}};
   const defaults=new URLSearchParams(location.search);if(defaults.has('site'))s.seedSite=defaults.get('site');
   const keys={cn:false,sg:false},buckets={cn:false,sg:false};
   window.qa={s,opened:[],saved:[],calls:[],keys,buckets};window.studio=new Proxy({},{get:(_,m)=>async p=>{
    const site=s.seedSite||'sg';
    qa.calls.push({m,p});
    if(m==='state'){
      const snapshot=structuredClone({...s,hasStorage:buckets[site],hasKey:keys[site]});
      // 模拟切换站点之前发出的旧轮询晚于新状态返回。
      if(qa.delayPoll){qa.delayPoll=false;await new Promise(resolve=>qa.finishPoll=resolve);}
      return {ok:true,value:snapshot};
    }
    if(m==='setSeedSite'){
      if(qa.delaySwitch){qa.delaySwitch=false;await new Promise(resolve=>qa.finishSwitch=resolve);}
      s.seedSite=p.site;s.hasKey=keys[p.site];
    }
    if(m==='saveStorage'||m==='forgetStorage')buckets[p.site]=m==='saveStorage';
    if(m==='openKeyPage')qa.opened.push(p.provider);
    if(m==='saveKey'||m==='forgetKey'){
      const target=p.provider==='seed-cn'?'cn':'sg';keys[target]=m==='saveKey';s.hasKey=keys[site];
      if(m==='saveKey')qa.saved.push(p.key);else delete s.keyChecks[p.provider];
    }
    if(m==='verifyKey'){
      if(qa.delayVerify){qa.delayVerify=false;await new Promise(resolve=>qa.finishVerify=resolve);}
      const status=p.key==='unavailable'?'unavailable':p.key==='bad'?'invalid':'connected';
      const result={status,message:status==='connected'?'已接通 '+p.provider:'模拟验证失败',stored:status==='connected',checkedAt:Date.now()};
      if(result.stored){
        s.keyChecks[p.provider]=result;
        if(p.provider!=='eleven'){keys[p.provider==='seed-cn'?'cn':'sg']=true;s.hasKey=keys[site];}
      }
      return {ok:true,value:result};
    }
    return {ok:true,value:m==='capture'?binding:null};
   }});
  });
  await page.goto(pathToFileURL(path.resolve(__dirname,'../app/index.html')).href);
  await page.waitForFunction(()=>document.querySelector('#title').textContent==='电影配音');
  await page.locator('#settings').click();
  const seed=page.locator('[data-provider=seed]'),eleven=page.locator('[data-provider=eleven]');
  assert(await seed.isVisible()&&await eleven.isVisible());
  assert(await seed.locator('.keyVerify').isDisabled());await eleven.locator('.keyVerify').click();await eleven.getByText(/已接通/).waitFor();
  for(const row of [seed,eleven])await row.locator('.credentialHead button').click();
  assert.deepEqual(await page.evaluate(()=>qa.opened),['seed','eleven']);
  await seed.locator('input').fill('bad');await seed.getByRole('button',{name:'保存并验证'}).click();
  await seed.getByText(/尚未保存/).waitFor();assert.equal(await page.evaluate(()=>qa.s.hasKey),false);
  await seed.locator('input').fill('unavailable');await seed.locator('.keyVerify').click();await seed.getByRole('button',{name:'仅保存这把密钥'}).click();
  assert.deepEqual(await page.evaluate(()=>qa.saved),['unavailable']);
  await seed.locator('input').fill('valid-example');await seed.locator('.keyVerify').click();await seed.getByText(/已保存。已接通/).waitFor();assert.equal(await seed.locator('input').inputValue(),'');
  await page.getByRole('button',{name:'关闭设置'}).click();
  await page.evaluate(()=>{qa.s.busy=true;qa.s.phase='正在处理';qa.s.menuEntry={entry:'seed',serial:2};});
  await page.waitForFunction(()=>document.querySelector('#taskProgress').hidden===false);
  assert.equal(await page.locator('#title').innerText(),'电影配音');
  await page.evaluate(()=>{qa.s.busy=false;});await page.waitForFunction(()=>document.querySelector('#title').textContent==='台词配音');
  await page.locator('#settings').click();assert(await seed.isVisible()&&await eleven.isVisible());assert(await page.locator('#key').isVisible());
  const site=page.locator('#seedSite'),report=seed.locator('.keyReport'),storage=page.locator('#storagePanel');
  assert.equal(await site.inputValue(),'sg');assert.match(await page.locator('#cost').innerText(),/BytePlus.*新加坡/);
  assert.match(await page.locator('#storageHint').textContent(),/柔佛.*ap-southeast-1/);
  await page.locator('#key').fill('不要带到另一站');
  await storage.locator('summary').click();
  for(const id of ['bucket','access','secret'])await page.locator('#'+id).fill('旧站草稿');
  await page.locator('#saveStorage').click();await page.locator('#storageReport').getByText(/已加密保存/).waitFor();
  for(const id of ['bucket','access','secret'])await page.locator('#'+id).fill('第二份旧站草稿');
  await page.evaluate(()=>{qa.delaySwitch=true;qa.delayPoll=true;});
  await page.waitForFunction(()=>!!qa.finishPoll);await site.selectOption('cn');await page.waitForFunction(()=>!!qa.finishSwitch);
  assert(await site.isDisabled());assert(await page.locator('#generate').isDisabled());
  for(const id of ['key','bucket','access','secret']){
    assert.equal(await page.locator('#'+id).inputValue(),'');assert(await page.locator('#'+id).isDisabled());
  }
  assert(await seed.locator('.keyVerify').isDisabled());assert(await page.locator('#saveStorage').isDisabled());
  assert.equal(await page.locator('#storageReport').textContent(),'');
  await page.evaluate(()=>{for(const id of ['generate','saveStorage','clearStorage'])document.getElementById(id).click();qa.finishSwitch();});
  await page.waitForFunction(()=>!document.getElementById('seedSite').disabled);
  await page.evaluate(()=>qa.finishPoll());
  await report.getByText('尚未配置',{exact:true}).waitFor();
  assert.equal(await site.inputValue(),'cn');assert.match(await page.locator('#cost').innerText(),/火山方舟.*北京/);
  assert.match(await page.locator('#storageHint').textContent(),/华北（北京）.*cn-beijing/);
  assert.match(await page.locator('#storageStatus').innerText(),/北京.*尚未配置/);
  assert(await eleven.getByText(/已接通 eleven/).isVisible());
  await seed.locator('.keyLink').first().click();
  assert.deepEqual(await page.evaluate(()=>qa.opened),['seed','eleven','seed-cn']);
  await page.evaluate(()=>{qa.delayVerify=true;});
  await page.locator('#key').fill('unavailable');await seed.locator('.keyVerify').click();
  await page.waitForFunction(()=>!!qa.finishVerify);assert(await site.isDisabled());
  await page.evaluate(()=>qa.finishVerify());await seed.getByRole('button',{name:'仅保存这把密钥'}).click();
  await report.getByText(/已保存，可按账号权限使用/).waitFor();
  assert.deepEqual(await page.evaluate(()=>qa.calls.filter(c=>c.m==='saveKey').map(c=>c.p.provider)),['seed','seed-cn']);
  await seed.locator('.keyVerify').click();await report.getByText(/已接通 seed-cn/).waitFor();
  for(const id of ['bucket','access','secret'])await page.locator('#'+id).fill('北京桶模拟值');
  await page.locator('#saveStorage').click();await page.locator('#storageReport').getByText(/已加密保存/).waitFor();
  await page.getByRole('button',{name:'关闭设置'}).click();
  await page.locator('#prompt').fill('本机模拟台词');await page.locator('#generate').click();
  assert.deepEqual(await page.evaluate(()=>qa.calls.filter(c=>c.m==='generate').map(c=>c.p.site)),['cn']);
  await page.locator('#settings').click();page.on('dialog',d=>d.accept());
  await page.locator('#clearStorage').click();await page.locator('#storageReport').getByText(/已移除/).waitFor();
  await seed.getByRole('button',{name:'移除 Seed Audio 的本机密钥'}).click();await report.getByText(/已移除本机密钥/).waitFor();
  assert.deepEqual(await page.evaluate(()=>qa.calls.filter(c=>c.m==='forgetKey').map(c=>c.p)),[{provider:'seed-cn'}]);
  assert.deepEqual(await page.evaluate(()=>qa.calls.filter(c=>c.m==='saveStorage').map(c=>c.p.site)),['sg','cn']);
  assert.deepEqual(await page.evaluate(()=>qa.calls.filter(c=>c.m==='forgetStorage').map(c=>c.p)),[{site:'cn'}]);
  await site.selectOption('sg');await report.getByText(/已接通 seed ·/).waitFor();
  assert.match(await page.locator('#storageStatus').innerText(),/新加坡.*已保存/);
  assert.deepEqual(await page.evaluate(()=>qa.keys),{sg:true,cn:false});
  await page.getByRole('button',{name:'关闭设置'}).click();await page.locator('#generate').click();
  assert.deepEqual(await page.evaluate(()=>qa.calls.filter(c=>c.m==='generate').map(c=>c.p.site)),['cn','sg']);
  await page.goto(pathToFileURL(path.resolve(__dirname,'../app/index.html')).href+'?site=cn');
  await page.locator('#settings').click();await page.waitForFunction(()=>!document.querySelector('#seedSite').disabled);
  assert.equal(await site.inputValue(),'cn');assert.match(await page.locator('#storageStatus').innerText(),/北京.*尚未配置/);
  if(process.argv[2])await page.screenshot({path:process.argv[2]});
  assert.deepEqual(errors,[]);console.log('双入口、站点密钥和视频桶隔离、切换锁定、迟到轮询、目标站点提交及官网链接均通过');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
