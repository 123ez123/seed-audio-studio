'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');

(async()=>{
 const browser=await chromium.launch({channel:process.env.SEED_TEST_BROWSER||'chrome',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:620,height:507}});
  const pageErrors=[];page.on('pageerror',e=>pageErrors.push(e.message));
  await page.addInitScript(()=>{
    const binding={kind:'head',project:'测试',timeline:'对白',start:31,tc:'00:00:01:07',fps:24};
    const state={binding,jobs:[],busy:false,connection:'',hasKey:true,hasStorage:false,
      menuEntry:{entry:'eleven',serial:1},eleven:{hasKey:true,voices:[{id:'fixture',name:'演员',icon:'🎙️'}]}};
    const entry={index:0,name:'测试音',ready:true,kind:'audio',duration:2};
    window.qa={state,saves:0};
    window.studio=new Proxy({},{get:(_,name)=>async()=>{
      if(name==='state')return {ok:true,value:state};
      if(name==='capture')return {ok:true,value:binding};
      if(name==='demo'){
        state.jobs.push({id:'d',demo:true,label:'本机双轨测试',binding,state:'ready',time:1,entries:[entry]});
        return {ok:true,value:'d'};
      }
      if(name==='generateEleven'){
        state.busy=true;state.phase='等待云端配音';
        await new Promise(resolve=>qa.finish=resolve);state.busy=false;
        state.jobs.push({id:'el',provider:'eleven',label:'演员',take:{text:'灯还亮着。'},takeNumber:8,state:'ready',time:2,entries:[entry]});
        return {ok:true,value:'el'};
      }
      if(name==='recover')return {ok:true,value:{ready:0,total:1}};
      if(name==='saveStorage'){qa.saves++;await new Promise(resolve=>qa.saved=resolve);state.hasStorage=true;}
      return {ok:true,value:null};
    }});
  });
  await page.goto(pathToFileURL(path.resolve(__dirname,'../app/index.html')).href);
  const click=selector=>page.locator(selector).click();
  await page.waitForFunction(()=>document.querySelector('#title').textContent==='电影配音');
  await click('#settings');await click('#demo');await click('#viewResult');
  assert.match(await page.locator('#history').innerText(),/本机双轨测试/);
  assert(await page.locator('[data-result-action=fill]').first().isVisible());
  await click('[data-mode=eleven]');await page.locator('#el-script').fill('灯还亮着。');await click('#generate');
  await page.waitForFunction(()=>!!qa.finish);await click('[data-mode=text]');
  await click('#settings');assert(await page.locator('#demo').isDisabled());await page.keyboard.press('Escape');
  await page.evaluate(()=>qa.finish());await page.waitForFunction(()=>document.querySelector('#feedback').textContent.includes('第 8 版'));
  await click('#viewResult');assert.equal(await page.locator('#title').textContent(),'电影配音');
  assert.match(await page.locator('#history').innerText(),/第 8 版/);
  await page.evaluate(()=>{qa.state.connection='达芬奇连接已中断';});
  await page.getByText('达芬奇连接已中断',{exact:true}).waitFor();
  assert(await page.locator('[data-result-action=fill]').first().isDisabled());
  await page.evaluate(()=>{qa.state.connection='';});await page.waitForFunction(()=>!document.querySelector('[data-result-action=fill]').disabled);
  await click('#settings');await click('#storagePanel summary');
  // 同一轮两次触发，覆盖渲染前连点的情形。
  await page.locator('#saveStorage').evaluate(b=>{b.click();b.click();});
  await page.waitForFunction(()=>typeof qa.saved==='function');assert.equal(await page.evaluate(()=>qa.saves),1);
  await page.evaluate(()=>qa.saved());await page.locator('#storageReport').getByText(/已加密保存/).waitFor();
  await page.locator('#dialog').evaluate(d=>{d.scrollTop=d.scrollHeight;});
  const fixed=await page.locator('#dialog').evaluate(d=>d.querySelector('.dialogTitle').getBoundingClientRect().top-d.getBoundingClientRect().top);
  assert(fixed>=0&&fixed<5);await page.keyboard.press('Escape');
  await page.evaluate(()=>{qa.state.jobs[0].state='partial';qa.state.jobs[0].entries[0].ready=false;});
  await click('[data-mode=text]');await click('[data-result-action=recover]');await page.locator('#feedback').getByText(/0\/1/).waitFor();
  assert.equal(await page.locator('#history [data-result-action=fill]').count(),0);
  for(const [width,height] of [[620,507],[820,662],[1240,820]]){
    await page.setViewportSize({width,height});
    for(const name of ['eleven','text','voice','image','video','translate','stems']){
      await click('[data-mode='+name+']');
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      const box=await page.locator('#generate').boundingBox();assert(box&&box.y>=0&&box.y+box.height<=height);
    }
  }
  assert.deepEqual(pageErrors,[]);
  console.log('跨服务定位、待机与断线、零文件重取、弹窗防连点及三档七页布局通过');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
