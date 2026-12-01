'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');

(async()=>{
  const browser=await chromium.launch({channel:process.env.SEED_TEST_BROWSER||'chrome',headless:true});
  try{
    const page=await browser.newPage({viewport:{width:850,height:680},deviceScaleFactor:1});
    page.setDefaultTimeout(6000);
    const errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    // 只用虚构的角色、台词和账号数据。此测试不连接 ElevenLabs 或真实达芬奇工程。
    await page.addInitScript(()=>{
      const binding={kind:'head',timeline:'对白剪辑',project:'示例工程',start:528,tc:'00:00:22:00',fps:24};
      const eleven={hasKey:true,keySource:'stored',voices:[{id:'fixture-cast-00000001',name:'林医生',icon:'🌙'}]};
      const priorTake={modelId:'eleven_v4',voiceId:'archive',voiceName:'旧版旁白',text:'窗外下雪了。',stability:0.31,similarity:0.82};
      const priorJob={id:'archived',provider:'eleven',label:'旧版旁白',state:'ready',time:1,takeNumber:1,take:priorTake,entries:[]};
      const data={busy:false,hasKey:false,binding,jobs:sessionStorage.getItem('fixtureHoldHistory')?[]:[priorJob],eleven};
      // v0.3.1 的草稿只有平铺参数，安装升级后应能恢复到原先的 23%。
      const key='elevenlabs.performance-draft.v1';
      if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({modelId:'eleven_v4',stability:0.23,similarity:0.68}));
      window.fixture={data,priorJob,requests:[],saves:0};
      window.studio=new Proxy({},{get:(_,method)=>async input=>{
        const replies={state:data,capture:binding,listElevenVoices:[{id:'fixture-cast-00000002',name:'云端角色'}]};
        if(method==='generateEleven'){
          window.fixture.requests.push(input);
          data.jobs.unshift({id:'local-test-take',provider:'eleven',label:'林医生',state:'ready',time:Date.now(),takeNumber:1,take:input,entries:[{index:0,kind:'audio',name:'对白',ready:true,duration:1.5}]});
          replies.generateEleven='local-test-take';
        }
        if(method==='listElevenVoices'&&window.fixture.failRead)return {ok:false,error:'账号权限不足，请重新配置密钥'};
        if(method==='saveElevenVoice'){
          window.fixture.saves++;
          if(window.fixture.holdSave)await new Promise(r=>window.fixture.releaseSave=r);
          eleven.voices=[...eleven.voices.filter(v=>v.id!==input.id),input];
        }
        if(method==='removeElevenVoice')eleven.voices=eleven.voices.filter(v=>v.id!==input.id);
        return {ok:true,value:replies[method]};
      }});
    });
    await page.goto(pathToFileURL(path.resolve(__dirname,'../app/index.html')).href);
    const openMode=()=>page.locator('button[data-mode="eleven"]').click();
    await openMode();await page.waitForFunction(()=>document.querySelector('#el-voice')?.value);
    const script=page.locator('#el-script');
    await script.fill('别开灯。有人在外面。');
    await script.evaluate(e=>e.setSelectionRange(4,9));
    await page.locator('#el-frequent').getByRole('button',{name:'插入耳语标签'}).click();
    assert.equal(await script.inputValue(),'别开灯。[whispers] 有人在外面。');
    assert.equal(await script.evaluate(e=>e.value.slice(e.selectionStart,e.selectionEnd)),'有人在外面');
    await script.press(process.platform==='darwin'?'Meta+z':'Control+z');assert.equal(await script.inputValue(),'别开灯。有人在外面。');
    await page.locator('#el-all').click();
    const tags=await page.evaluate(()=>window.elevenTags);
    assert(tags.length>=60);assert.equal(new Set(tags.map(t=>t.cue)).size,tags.length);
    assert(tags.every(t=>new URL(t.source).hostname==='elevenlabs.io'));
    for(const tag of tags){
      await page.locator('#el-search').fill(tag.cue);
      const match=page.locator('#el-matches').getByRole('button',{name:'插入'+tag.name+'标签',exact:true});
      assert.equal(await match.locator('.el-expression').innerText(),tag.icon);
      await script.fill('台词');await script.evaluate(e=>e.setSelectionRange(0,0));await match.click();
      assert.equal(await script.inputValue(),'['+tag.cue+'] 台词');
    }
    await page.locator('#el-search').fill('long pause');assert.equal(await page.locator('#el-matches button').count(),1);
    await page.locator('#el-matches button').click();assert((await script.inputValue()).includes('[long pause]'));
    await page.locator('#el-search').fill('quietly trying to hide fear');await page.locator('#el-custom').click();
    assert((await script.inputValue()).includes('[quietly trying to hide fear]'));await page.locator('#el-search').fill('没有匹配的声音表演');assert(await page.locator('#el-no-matches').isVisible());
    await page.locator('#el-search').press('Escape');assert(await page.locator('#el-library').isHidden());
    await page.locator('#el-controls summary').click();
    assert.equal(await page.locator('#el-stability').inputValue(),'23');assert.equal(await page.locator('#el-similarity').inputValue(),'68');
    await page.locator('#el-model').selectOption('eleven_v3');assert(await page.locator('#el-similarity-row').isHidden());
    assert.equal(await page.locator('#el-stability').getAttribute('step'),'50');
    await page.locator('#generate').click();
    await page.waitForFunction(()=>fixture.requests.length===1);
    const request=await page.evaluate(()=>fixture.requests[0]);
    assert.equal(request.modelId,'eleven_v3');assert.equal(request.similarity,undefined);assert.equal(request.languageCode,'zh');
    assert.equal(request.voiceId,'fixture-cast-00000001');assert.equal(request.text,await script.inputValue());
    await page.locator('#el-model').selectOption('eleven_v4');
    assert.equal(await page.locator('#el-stability').getAttribute('step'),'1');assert(await page.locator('#el-similarity-row').isVisible());
    assert.equal(await page.locator('#el-stability').inputValue(),'23');assert.equal(await page.locator('#el-similarity').inputValue(),'68');

    await page.locator('#el-manage').click();
    await page.evaluate(()=>fixture.failRead=true);await page.locator('#el-cloud').click();
    assert.match(await page.locator('#el-cloud-note').innerText(),/权限不足/);assert(await page.locator('#el-cloud').isEnabled());
    await page.evaluate(()=>fixture.failRead=false);await page.locator('#el-cloud').click();
    assert.match(await page.locator('#el-cloud-note').innerText(),/已读取 1 个声音/);
    await page.locator('#el-account-voice').selectOption('fixture-cast-00000002');await page.locator('#el-name').fill('旁白');
    const fox=page.getByRole('button',{name:'使用狐狸图标'});
    await fox.click();assert.equal(await fox.getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('#el-icons [aria-pressed=true]').count(),1);
    await page.evaluate(()=>fixture.holdSave=true);
    const save=page.locator('#el-save-voice');await save.evaluate(b=>{b.click();b.click();});
    await page.waitForFunction(()=>!!fixture.releaseSave);assert(await save.isDisabled());
    assert.equal(await page.evaluate(()=>fixture.saves),1);await page.evaluate(()=>fixture.releaseSave());
    await page.getByRole('button',{name:'编辑角色声音 旁白'}).waitFor();
    await page.locator('#el-form-note').getByText(/已保存「旁白」/).waitFor();
    await page.getByRole('button',{name:'关闭设置'}).click();
    assert.equal(await page.locator('#el-voice').inputValue(),'fixture-cast-00000002');
    assert((await page.locator('#el-voice option:checked').innerText()).includes('🦊'));

    const take={...request,text:'让他们过去。',voiceName:'林医生',stability:1};
    page.once('dialog',d=>d.dismiss());assert.equal(await page.evaluate(data=>window.elevenPanel.loadTake(data),take),false);
    page.once('dialog',d=>d.accept());assert.equal(await page.evaluate(data=>window.elevenPanel.loadTake(data),take),true);
    assert.equal(await script.inputValue(),take.text);assert.equal(await page.locator('#el-model').inputValue(),'eleven_v3');
    assert.equal(await page.locator('#el-stability').inputValue(),'100');
    await page.locator('[data-mode="text"]').click();await openMode();assert.equal(await script.inputValue(),take.text);
    await page.reload();await openMode();await page.waitForFunction(()=>document.querySelector('#el-voice')?.value);assert.equal(await script.inputValue(),take.text);
    assert.equal(await page.locator('#el-stability').inputValue(),'100');
    await page.locator('#el-controls summary').click();await page.locator('#el-model').selectOption('eleven_v4');
    assert.equal(await page.locator('#el-stability').inputValue(),'23');assert.equal(await page.locator('#el-similarity').inputValue(),'68');
    await page.locator('#el-model').selectOption('eleven_v3');assert.equal(await page.locator('#el-stability').inputValue(),'100');

    if(process.argv[2]){
      await page.locator('#el-controls').evaluate(e=>e.open=true);
      await page.locator('#el-model').selectOption('eleven_v4');
      await script.fill('[whispers] 别开灯。\n[long pause] 我听见脚步声了。');
      await page.locator('#editor').focus();await page.mouse.move(1,1);
      await page.screenshot({path:process.argv[2]});
    }
    await page.setViewportSize({width:620,height:500});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const primary=await page.locator('#generate').boundingBox();assert(primary&&primary.y+primary.height<=500);
    await page.locator('#el-manage').click();
    const remove=page.getByRole('button',{name:'移除收藏声音 林医生'});
    page.once('dialog',d=>d.accept());await remove.click();await page.locator('#el-saved-note').getByText(/已移除「林医生」/).waitFor();
    await page.evaluate(()=>fixture.data.eleven.hasKey=false);await page.waitForFunction(()=>document.querySelector('#el-cloud').disabled);
    assert.match(await page.locator('#el-cloud').getAttribute('data-disabled-reason'),/密钥/);
    assert.match(await page.locator('#el-cloud-note').innerText(),/配置 ElevenLabs 密钥/);
    await page.getByRole('button',{name:'关闭设置'}).click();
    // 删除仍在复录的角色后，旧草稿继续指向这个角色；一份全新的空草稿才显示添加入口。
    assert.match(await page.locator('#el-voice option:checked').innerText(),/林医生.*待核对/);
    await page.evaluate(()=>localStorage.removeItem('elevenlabs.performance-draft.v1'));await page.reload();await openMode();
    await page.evaluate(()=>{fixture.data.eleven.voices=[];});
    await page.locator('#el-add-voice').waitFor();await page.locator('#el-add-voice').click();
    assert(await page.locator('#el-id').evaluate(e=>e===document.activeElement));await save.click();
    assert.equal(await page.locator('#el-id').getAttribute('aria-invalid'),'true');
    assert.match(await page.locator('#el-id-error').innerText(),/声音 ID/);
    await page.getByRole('button',{name:'关闭设置'}).click();
    assert(await page.evaluate(()=>elevenPanel.loadTake({...fixture.data.jobs.find(j=>j.id==='archived').take,voiceName:'我的旧旁白'})));
    await page.evaluate(()=>sessionStorage.setItem('fixtureHoldHistory','1'));
    await page.reload();await openMode();
    try{
      await page.waitForFunction(()=>document.querySelector('#el-voice')?.value==='archive');
    }catch(error){
      // CI 只记录虚构 ID，排查持久化、初始化与浏览器表单恢复的顺序。
      const diagnostic=await page.evaluate(()=>{
        const safe=id=>['archive','fixture-cast-00000001','fixture-cast-00000002',''].includes(id)?id:'unknown';
        const select=document.querySelector('#el-voice'),stored=JSON.parse(localStorage.getItem('elevenlabs.performance-draft.v1')||'{}');
        return {stored:safe(stored.voiceId),selected:safe(select?.value),options:[...(select?.options||[])].map(o=>safe(o.value)),history:(window.fixture?.data?.jobs||[]).map(j=>safe(j.take?.voiceId))};
      });
      throw Error('历史角色重载超时 '+JSON.stringify(diagnostic),{cause:error});
    }
    assert.match(await page.locator('#el-voice option:checked').innerText(),/我的旧旁白.*待核对/);
    // 重开插件先收到收藏列表，尚无任何历史记录。只有用户亲自选择另一角色才能切换身份。
    await page.locator('#generate').click();await page.locator('#dialog[open]').waitFor();
    assert.equal(await page.locator('#el-id').inputValue(),'archive');assert.equal(await page.evaluate(()=>fixture.requests.length),0);
    await page.getByRole('button',{name:'关闭设置'}).click();
    await page.evaluate(()=>{sessionStorage.removeItem('fixtureHoldHistory');fixture.data.jobs=[fixture.priorJob];});
    await page.waitForFunction(()=>document.querySelector('#el-voice-note').hidden);
    assert.equal(await page.locator('#el-voice').inputValue(),'archive');
    // 模拟下拉框被浏览器静默还原，立即提交也应只使用草稿中的角色。
    await page.evaluate(()=>{document.querySelector('#el-voice').value='fixture-cast-00000001';document.querySelector('#generate').click();});
    await page.waitForFunction(()=>fixture.requests.length===1);
    assert.equal(await page.evaluate(()=>fixture.requests[0].voiceId),'archive');
    assert.equal(await page.locator('#el-voice').inputValue(),'archive');
    // 旧草稿没有缓存显示名，用已核对的历史恢复；亲自换声后使用新选择。
    await page.evaluate(()=>{
      const key='elevenlabs.performance-draft.v1',old=JSON.parse(localStorage.getItem(key));
      delete old.archivedVoiceName;delete old.useArchivedVoice;localStorage.setItem(key,JSON.stringify(old));
    });
    await page.reload();await openMode();await page.waitForFunction(()=>document.querySelector('#el-voice')?.value==='archive');
    assert.match(await page.locator('#el-voice option:checked').innerText(),/旧版旁白/);
    await page.locator('#el-voice').selectOption('fixture-cast-00000001');await page.locator('#generate').click();
    await page.waitForFunction(()=>fixture.requests.length===1);
    assert.equal(await page.evaluate(()=>fixture.requests[0].voiceId),'fixture-cast-00000001');
    assert.deepEqual(errors,[]);console.log(tags.length+' 个表演示例、模型与历史角色恢复、迟到记录、空历史零请求、下拉框静默重置和主动换声均通过');
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
