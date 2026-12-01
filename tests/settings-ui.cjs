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
   window.qa={s,opened:[],saved:[]};window.studio=new Proxy({},{get:(_,m)=>async p=>{
    if(m==='openKeyPage')qa.opened.push(p.provider);
    if(m==='saveKey'){qa.saved.push(p.key);s.hasKey=true;}
    if(m==='verifyKey'){
      const status=p.key==='unavailable'?'unavailable':p.key==='bad'?'invalid':'connected';
      const result={status,message:status==='connected'?'已接通':'模拟验证失败',stored:status==='connected',checkedAt:Date.now()};
      if(result.stored){s.keyChecks[p.provider]=result;if(p.provider==='seed')s.hasKey=true;}
      return {ok:true,value:result};
    }
    return {ok:true,value:m==='state'?s:m==='capture'?binding:null};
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
  if(process.argv[2])await page.screenshot({path:process.argv[2]});
  assert.deepEqual(errors,[]);console.log('双入口、共用设置、两家独立认证、官网按钮及任务结束后切换通过');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
