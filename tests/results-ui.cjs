'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');

(async()=>{
  const browser=await chromium.launch({channel:process.env.SEED_TEST_BROWSER || 'chrome',headless:true});
  try{
    const page=await browser.newPage({viewport:{width:820,height:680}});
    page.setDefaultTimeout(7000);
    const errors=[];page.on('pageerror',err=>errors.push(err.message));
    await page.addInitScript(()=>{
      const now=Date.now(), binding={kind:'head',start:150,tc:'00:00:06:06',fps:24,project:'测试',timeline:'剪辑 A'};
      const base={provider:'eleven',label:'小白',state:'ready',take:{text:'一个需要折叠的测试台词。',voiceId:'fixture',modelId:'eleven_v4'},
        entries:[{name:'对白',ready:true,kind:'audio',index:0,duration:1.5}]};
      const s={jobs:[{...base,id:'old',time:now-1500,takeNumber:1},{...base,id:'new',time:now,takeNumber:2},
        {id:'seed',time:now,label:'台词配音',state:'ready',binding,entries:base.entries}],
        binding,busy:false,eleven:{voices:[{id:'fixture',name:'小白',icon:'🎙️'}],hasKey:true},hasKey:true,hasStorage:false};
      const f=window.resultFixture={state:s,calls:[],rejectFill:false};
      window.studio=new Proxy({},{get:(_,name)=>async p=>{
        f.calls.push({name,p});
        if(name==='fill'&&f.rejectFill)return {ok:false,error:'当前没有打开时间线'};
        const v={state:s,capture:binding,fill:{count:1,duplicates:0,placement:{track:2,start:150}}};
        return {ok:true,value:v[name]};
      }});
    });
    await page.goto(pathToFileURL(path.resolve(__dirname,'../app/index.html')).href);
    await page.locator('[data-mode="eleven"]').click();
    const latest=page.locator('#history .result-current-list .result-card').first();
    const older=page.locator('#history .result-older');
    assert.match(await latest.locator('summary').first().innerText(),/最新版本[\s\S]*第 2 版/);
    assert.match(await older.locator('summary').first().innerText(),/历史记录（1）/);
    assert.equal(await older.getAttribute('open'),null);
    assert(await latest.locator('.result-script').isHidden());
    await latest.locator('[data-result-action="info"]').click();assert(await latest.locator('.result-script').isVisible());
    const fill=latest.getByRole('button',{name:'回填到时间线',exact:true});
    assert.equal(await fill.innerText(),'回填到时间线');
    if(process.argv[2]){
      await latest.locator('[data-result-action="info"]').click();
      await page.locator('#el-script').fill('[whispers] 听，雨停了。');
      await page.locator('#editor').focus();await page.mouse.move(1,1);
      await page.screenshot({path:process.argv[2]});
      await latest.locator('[data-result-action="info"]').click();
    }
    await fill.click();await page.getByText('已回填 · A2 · 第 150 帧',{exact:true}).first().waitFor();
    await page.evaluate(()=>resultFixture.rejectFill=true);await fill.click();
    await latest.locator('.result-notice.err').getByText(/回填失败.*没有打开时间线/).waitFor();
    await older.locator('summary').first().click();
    const old=older.locator('.result-card');await old.locator('summary').first().click();
    const folder=old.locator('[data-result-action="folder"]');await folder.focus();
    await page.evaluate(()=>{resultFixture.state.jobs.find(j=>j.id==='old').characterCost=3;});
    await page.waitForFunction(()=>document.activeElement?.dataset?.resultAction==='folder'&&document.querySelector('.result-older')?.textContent.includes('3 个计费字符'));
    assert(await old.evaluate(n=>n.open));assert(await latest.locator('.result-info').evaluate(n=>n.open));
    await page.evaluate(()=>{resultFixture.state.jobs.push({id:'refused',time:Date.now()+5000,state:'rejected',provider:'eleven',label:'另一版',entries:[],error:'权限不足'});});
    await page.getByText('最新任务',{exact:true}).waitFor();await page.getByText('最新可用版本',{exact:true}).waitFor();
    await page.locator('[data-mode="text"]').click();
    await page.getByText('回到原剪点 · 剪辑 A · 第 150 帧').waitFor();
    await page.evaluate(()=>{window.resultsUI.begin('正在提交配音');});
    const progress=page.locator('#taskProgress'),bar=progress.getByRole('progressbar');
    await progress.getByText('正在提交配音').waitFor();assert.equal(await bar.getAttribute('aria-valuenow'),null);
    const start=Date.now()-3200;
    await page.evaluate(start=>Object.assign(resultFixture.state,{busy:true,phase:'上传视频 25%',progress:{startedAt:start,value:.25}}),start);
    await page.waitForFunction(()=>document.querySelector('#taskProgress [role=progressbar]').getAttribute('aria-valuenow')==='25');
    assert.match(await progress.innerText(),/25%.*已用/);
    await page.evaluate(()=>Object.assign(resultFixture.state,{phase:'等待云端生成',progress:{startedAt:Date.now()-65000,value:null}}));
    await progress.getByText('等待云端生成').waitFor();assert.equal(await bar.getAttribute('aria-valuenow'),null);
    assert.match(await progress.innerText(),/已用 1 分/);
    assert(await page.locator('#history button[data-result-action=fill]').isDisabled());
    await page.evaluate(()=>{window.resultsUI.end();resultFixture.state.busy=false;});
    await page.waitForFunction(()=>document.querySelector('#taskProgress').hidden);
    // Chrome 没有 Electron 注册的 seed-media 协议，单独的上下文用内存 WAV 测真实媒体控件。
    const audioPage=await browser.newPage({viewport:{width:620,height:507},bypassCSP:true});
    audioPage.on('pageerror',err=>errors.push(err.message));
    const audio=Buffer.alloc(44+48000*2*3);
    audio.write('RIFF');audio.writeUInt32LE(audio.length-8,4);audio.write('WAVEfmt ',8);audio.writeUInt32LE(16,16);
    audio.writeUInt16LE(1,20);audio.writeUInt16LE(1,22);audio.writeUInt32LE(48000,24);audio.writeUInt32LE(96000,28);
    audio.writeUInt16LE(2,32);audio.writeUInt16LE(16,34);audio.write('data',36);audio.writeUInt32LE(audio.length-44,40);
    await audioPage.addInitScript(src=>{
      const voice={id:'test-voice',name:'林医生（成年）',icon:'🎙️'};
      const jobs=[27,26].map(n=>({id:'test-'+n,provider:'eleven',label:'🎙️ 林医生（成年）',time:n,state:'ready',takeNumber:n,take:{voiceId:voice.id,text:'测试'},entries:[{index:0,name:'对白',kind:'audio',ready:true,duration:3}]}));
      const state={jobs,busy:false,eleven:{voices:[voice],hasKey:true},binding:null};
      const fixture=window.audioFixture={state,slowId:null,release:null};
      window.studio=new Proxy({}, {get:(_,name)=>async p=>{
        if(name==='play'&&fixture.slowId===p.id)await new Promise(r=>fixture.release=r);
        return {ok:true,value:name==='state'?state:name==='play'?src:null};
      }});
    },'data:audio/wav;base64,'+audio.toString('base64'));
    await audioPage.goto(pathToFileURL(path.resolve(__dirname,'../app/index.html')).href);
    await audioPage.locator('[data-mode=eleven]').click();
    const row=n=>audioPage.locator('[data-audition-job="test-'+n+'"]');
    const audioInfo=()=>audioPage.locator('#player').evaluate(m=>({paused:m.paused,at:m.currentTime}));
    const edition=audioPage.locator('.result-current-list .result-version').first();
    assert.equal(await edition.innerText(),'第 27 版');
    assert(await edition.evaluate(n=>n.clientWidth>=n.scrollWidth));
    await audioPage.evaluate(()=>{audioFixture.slowId='test-27';});
    await row(27).click();await audioPage.waitForFunction(()=>typeof audioFixture.release==='function');
    await audioPage.locator('[data-mode=text]').click();await audioPage.evaluate(()=>audioFixture.release());
    assert(await audioPage.locator('#audition').isHidden());assert((await audioInfo()).paused);
    await audioPage.locator('[data-mode=eleven]').click();
    await audioPage.evaluate(()=>{audioFixture.release=null;});await row(27).click();
    await audioPage.waitForFunction(()=>typeof audioFixture.release==='function');
    assert(await audioPage.evaluate(()=>resultsUI.reveal('test-26')));
    await row(26).click();await audioPage.waitForFunction(()=>!document.querySelector('#player').paused);
    await audioPage.evaluate(()=>audioFixture.release());
    assert.equal(await audioPage.locator('#auditionVersion').innerText(),'第 26 版');
    await audioPage.locator('#auditionToggle').click();
    assert((await audioInfo()).paused);
    const seek=audioPage.locator('#auditionSeek');assert((await seek.boundingBox()).width>140);
    await seek.focus();await seek.press('Home');await seek.press('ArrowRight');
    assert((await audioInfo()).at>=0.04);
    await audioPage.locator('#auditionMute').click();assert.equal(await audioPage.locator('#auditionMute').getAttribute('aria-pressed'),'true');
    await audioPage.evaluate(()=>{audioFixture.state.connection='请从达芬奇重新打开插件';});
    await audioPage.waitForFunction(()=>!!document.querySelector('[data-result-action="fill"]').dataset.disabledReason);
    assert(await audioPage.locator('[data-result-action="fill"]').first().isDisabled());
    await audioPage.close();
    assert.deepEqual(errors,[]);
    console.log('最新版、历史与长台词折叠、焦点保持、双引擎回填提示、进度与计时通过');
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
