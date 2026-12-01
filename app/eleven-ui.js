'use strict';
window.elevenPanel = (() => {
  const panel = $('#elevenPanel'), settings = $('#elevenSettings');
  const tags = window.elevenTags;
  const storageName = 'elevenlabs.performance-draft.v1';
  const defaults = {text:'', voiceId:'', modelId:'eleven_v4', languageCode:'zh', stability:0.5, similarity:0.75};
  const models = {eleven_v4:'Eleven v4',eleven_v3:'Eleven v3'};
  const groups = ['心境','态度','发声','节奏','反应'];
  const frequent = ['whispers','hesitant','angry','sighs','pause'];
  let draft = {...defaults}, account = {hasKey:false,voices:[]}, voiceSignature = '', selectedGroup = '心境', accountVoices = [], archivedVoice = null;
  let composing = false, writing = false, listing = false, controlsLocked, knownJobs=[];
  try { Object.assign(draft, JSON.parse(localStorage.getItem(storageName)) || {}); } catch {}
  // 早期草稿只保存声音 ID。若该声音刚好被移出收藏，也先核对历史，保留已选身份。
  if(draft.useArchivedVoice===undefined&&draft.voiceId)draft.useArchivedVoice=true;
  if (!draft.modelParameters || typeof draft.modelParameters !== 'object' || Array.isArray(draft.modelParameters)) {
    // 旧草稿即使正在使用 v3，也可能带有此前在 v4 调好的相似度。
    draft.modelParameters = {eleven_v4:{similarity:draft.similarity}};
  }
  function rememberParameters() {
    draft.modelParameters[draft.modelId] = draft.modelId==='eleven_v3'
      ? {stability:draft.stability} : {stability:draft.stability,similarity:draft.similarity};
  }
  function persist() {
    rememberParameters();
    try {localStorage.setItem(storageName,JSON.stringify(draft));} catch {}
  }
  // HTML 骨架只放固定界面文字。账号返回的声音昵称、ID 和用户自选图标一律通过 textContent/value 写入。
  panel.innerHTML = `
    <div class="el-role-row"><div class="el-field"><label for="el-voice">角色声音</label>
      <select id="el-voice" autocomplete="off" aria-describedby="el-voice-note" hidden></select><button type="button" id="el-add-voice">添加角色声音</button></div><button type="button" id="el-manage" title="管理角色声音" hidden></button></div>
    <small id="el-voice-note" role="status" hidden></small>
    <div class="el-script-block"><div class="el-label-row"><label for="el-script">台词</label><small id="el-count"></small></div>
      <textarea id="el-script" name="elevenScript" rows="4" spellcheck="false" placeholder="写下这句台词，把光标放在表演发生变化的位置。"></textarea></div>
    <section class="el-cues" aria-labelledby="el-cue-title"><div class="el-label-row">
      <h2 id="el-cue-title">表演标签</h2><button type="button" id="el-all" class="el-link" aria-expanded="false" aria-controls="el-library"></button>
    </div><div id="el-frequent" class="el-chips"></div>
    <div id="el-library" hidden><input type="search" id="el-search" aria-label="查找表演标签" placeholder="搜索中文或英文标签…">
      <div id="el-groups" class="el-groups" role="group" aria-label="标签分类"></div><div id="el-matches" class="el-chips"></div>
      <p id="el-no-matches" class="hint" hidden>没有匹配的官方示例。输入英文表演指令可以自定义。</p><button type="button" id="el-custom" class="el-link" hidden></button></div>
    </section>
    <details id="el-controls"><summary>声音参数</summary>
      <div class="el-select-grid"><label>模型<select id="el-model"><option value="eleven_v4">Eleven v4</option><option value="eleven_v3">Eleven v3</option></select></label>
      <label>语言<select id="el-language"><option value="zh">中文</option><option value="">自动识别</option><option value="en">英语</option><option value="ja">日语</option><option value="ko">韩语</option><option value="fr">法语</option><option value="de">德语</option><option value="es">西班牙语</option></select></label></div>
      <div class="el-range"><div class="el-label-row"><label for="el-stability">声音稳定性</label><output id="el-stability-out" for="el-stability"></output></div>
      <input id="el-stability" type="range" min="0" max="100" step="1" aria-describedby="el-stability-explain">
      <div id="el-stability-explain" class="el-range-ends"><span>更多变化</span><span>更稳定</span></div></div>
      <div class="el-range" id="el-similarity-row"><div class="el-label-row"><label for="el-similarity">音色相似度</label><output id="el-similarity-out" for="el-similarity"></output></div>
      <input id="el-similarity" type="range" min="0" max="100" step="1" aria-describedby="el-similarity-explain">
      <div id="el-similarity-explain" class="el-range-ends"><span>更自由</span><span>更贴近参考音色</span></div></div>
    </details>`;
  settings.innerHTML = `
    <details id="el-preferences"><summary>ElevenLabs 角色库</summary>
      <div id="el-saved-list"></div><p id="el-saved-note" class="el-note" role="status"></p>
      <div class="el-account"><button type="button" id="el-cloud" aria-describedby="el-cloud-note">读取账号声音</button>
        <select id="el-account-voice" aria-label="从账号选择声音" hidden></select></div>
      <p id="el-cloud-note" class="el-note" role="status"></p>
      <div class="el-form"><label for="el-id">声音 ID</label><input id="el-id" aria-describedby="el-id-error" spellcheck="false" autocomplete="off" placeholder="粘贴 Voice ID 或从账号选择">
      <small id="el-id-error" class="el-note" data-error="true" role="status"></small>
      <div class="el-name-grid"><label>角色名<input id="el-name" aria-describedby="el-name-error" maxlength="48" autocomplete="off" placeholder="例如 林医生"><small id="el-name-error" class="el-note" data-error="true" role="status"></small></label>
      <label>图标<input id="el-icon" aria-label="角色图标" maxlength="24" placeholder="🎙️" autocomplete="off"></label></div>
      <div id="el-icons" class="el-icon-palette" role="group" aria-label="常用角色图标"></div>
      <div class="el-form-actions"><button type="button" id="el-save-voice">存入角色库</button><button type="button" id="el-clear-form" hidden>取消编辑</button></div>
      <p id="el-form-note" class="el-note" role="status"></p></div>
    </details>`;
  const script = $('#el-script'), chooser = $('#el-voice'), library = $('#el-library'), search = $('#el-search');
  decorate($('#el-manage'),'settings','管理角色声音');
  $('#el-all').textContent = '官方示例 '+tags.length+' ›';
  function characterCount(text) {return Array.from(text).length;}
  function updateCount() {
    const max = draft.modelId==='eleven_v3'?5000:100000, n=characterCount(script.value);
    $('#el-count').textContent=n.toLocaleString('zh-CN')+' 字符';
    $('#el-count').title='含表演标签，本模型每次最多 '+max.toLocaleString('zh-CN')+' 字符';
    $('#el-count').classList.toggle('el-error',n>max);
  }
  function onScriptInput(){draft.text=script.value;updateCount();persist();}
  script.addEventListener('input',onScriptInput);
  script.addEventListener('compositionstart',()=>{composing=true;});
  script.addEventListener('compositionend',()=>{composing=false;onScriptInput();});
  function insertTag(tag) {
    if(composing){feedback('请先确认正在输入的中文。');return;}
    const a=script.selectionStart,b=script.selectionEnd,direction=script.selectionDirection;
    const prefix='['+tag.cue+'] ';
    // 选中一句台词时在句首插入并保留原文。Chromium 的原生编辑操作会进入同一个撤销栈。
    script.focus({preventScroll:true});
    script.setSelectionRange(a,a);
    if(!document.execCommand('insertText',false,prefix)){script.setRangeText(prefix,a,a,'end');}
    script.setSelectionRange(a+prefix.length,b+prefix.length,direction);
    onScriptInput();feedback('已插入「'+tag.name+'」');
  }
  function tagButton(tag) {
    const btn=el('button','el-tag');btn.type='button';
    const icon=el('span','el-expression',tag.icon);icon.setAttribute('aria-hidden','true');
    btn.append(icon,document.createTextNode(tag.name));
    btn.title='插入 ['+tag.cue+']';btn.setAttribute('aria-label','插入'+tag.name+'标签');
    btn.addEventListener('click',()=>insertTag(tag));return btn;
  }
  const tagByCue=new Map(tags.map(tag=>[tag.cue,tag]));
  for(const cue of frequent)$('#el-frequent').append(tagButton(tagByCue.get(cue)));
  function renderTags() {
    const query=search.value.trim().toLowerCase().replace(/[\[\]]/g,'').trim();
    const list=query?tags.filter(t=>[t.name,t.cue,t.group].some(k=>k.toLowerCase().includes(query))):tags.filter(t=>t.group===selectedGroup);
    $('#el-matches').replaceChildren(...list.map(tagButton));
    $('#el-no-matches').hidden=!!list.length;$('#el-groups').hidden=!!query;
    const custom=$('#el-custom'),typed=search.value.trim();
    custom.hidden=!/^[A-Za-z][A-Za-z ,.'’-]{1,119}$/.test(typed)||tags.some(t=>t.cue===query);
    if(!custom.hidden)custom.textContent='插入自定义提示 ['+typed+']';
    for(const group of $('#el-groups').children)group.setAttribute('aria-pressed',String(group.textContent===selectedGroup));
  }
  for(const name of groups){
    const tab=el('button','',name);tab.type='button';tab.onclick=()=>{selectedGroup=name;renderTags();};$('#el-groups').append(tab);
  }
  search.oninput=renderTags;
  $('#el-custom').onclick=()=>{const cue=search.value.trim();insertTag({name:'自定义提示',cue});};
  function showLibrary(open) {
    library.hidden=!open;$('#el-all').setAttribute('aria-expanded',String(open));
    $('#el-all').textContent=open?'收起 ‹':'官方示例 '+tags.length+' ›';
    if(open){renderTags();search.focus();}
  }
  $('#el-all').onclick=()=>showLibrary(library.hidden);
  library.onkeydown=e=>{if(e.key==='Escape'){e.stopPropagation();showLibrary(false);$('#el-all').focus();}};
  function modeLimits() {
    const v3=draft.modelId==='eleven_v3',stability=$('#el-stability');
    for(const key of ['stability','similarity'])if(!Number.isFinite(draft[key])||draft[key]<0||draft[key]>1)draft[key]=defaults[key];
    stability.step=v3?'50':'1';if(v3)draft.stability=Math.round(draft.stability*2)/2;
    stability.value=String(Math.round(draft.stability*100));$('#el-similarity').value=String(Math.round(draft.similarity*100));
    const status=v3?({'0':'富于变化','50':'自然','100':'稳健'})[stability.value]:stability.value+'%';
    $('#el-stability-out').textContent=status;stability.setAttribute('aria-valuetext',status);
    $('#el-similarity-row').hidden=v3;$('#el-similarity-out').textContent=$('#el-similarity').value+'%';updateCount();
  }
  $('#el-model').onchange=e=>{
    // 旧草稿只有当前模型的平铺参数。切换前先记一份，防止 v3 的三档取整覆盖 v4 的精细值。
    rememberParameters();draft.modelId=e.target.value;
    const saved=draft.modelParameters[draft.modelId]||{};
    draft.stability=saved.stability??defaults.stability;draft.similarity=saved.similarity??defaults.similarity;
    modeLimits();persist();
  };
  $('#el-language').onchange=e=>{draft.languageCode=e.target.value;persist();};
  for(const key of ['stability','similarity'])$('#el-'+key).oninput=e=>{draft[key]=Number(e.target.value)/100;modeLimits();persist();};
  function showDraft(){
    if(!Object.hasOwn(models,draft.modelId))draft.modelId=defaults.modelId;
    script.value=typeof draft.text==='string'?draft.text:'';
    $('#el-model').value=draft.modelId;$('#el-language').value=draft.languageCode||'';
    modeLimits();
  }
  showDraft();
  function syncVoiceSelect(listChanged=false){
    const voices=account.voices||[];
    const previous=archivedVoice;archivedVoice=null;
    if(draft.voiceId&&draft.useArchivedVoice&&!voices.some(v=>v.id===draft.voiceId)){
      // 收藏和历史可能分批返回。先保留草稿中的角色身份，再按相同 ID 核对本地生成记录。
      const take=knownJobs.find(job=>job.provider==='eleven'&&job.take?.voiceId===draft.voiceId)?.take;
      if(!draft.archivedVoiceName&&take?.voiceName){draft.archivedVoiceName=take.voiceName;persist();}
      archivedVoice={id:draft.voiceId,name:draft.archivedVoiceName||'历史声音',verified:!!take};
    }
    if(listChanged||previous?.id!==archivedVoice?.id||previous?.name!==archivedVoice?.name||previous?.verified!==archivedVoice?.verified){
      chooser.replaceChildren();
      for(const voice of voices)chooser.append(new Option((voice.icon||'🎙️')+'　'+voice.name,voice.id));
      if(archivedVoice)chooser.append(new Option('🎙️　'+archivedVoice.name+(archivedVoice.verified?'':'（待核对）'),archivedVoice.id));
      chooser.hidden=!chooser.options.length;$('#el-add-voice').hidden=!chooser.hidden;$('#el-manage').hidden=chooser.hidden;
      const note=$('#el-voice-note');note.hidden=!archivedVoice||archivedVoice.verified;
      note.textContent=note.hidden?'':'暂未找到这位角色的生成记录。可在设置中保存原声音 ID，或选择其他角色。';
    }
    if(!archivedVoice&&!voices.some(v=>v.id===draft.voiceId))draft.voiceId=voices[0]?.id||'';
    // 浏览器可能在重载后自行恢复下拉框的显示值。以草稿为准，用户主动选择则由 change 事件写回草稿。
    if(chooser.value!==draft.voiceId)chooser.value=draft.voiceId;
  }
  chooser.onchange=()=>{
    draft.voiceId=chooser.value;draft.useArchivedVoice=archivedVoice?.id===chooser.value;
    if(!draft.useArchivedVoice)delete draft.archivedVoiceName;
    syncVoiceSelect();persist();updatePrimary();
  };
  function openSettings(prefer) {
    if(!$('#dialog').open)$('#settings').click();$('#el-preferences').open=prefer==='voice'||(prefer!=='key'&&account.hasKey);
    const field=(prefer==='key'||(!prefer&&!account.hasKey))?$('#el-key'):$('#el-id');
    field.focus();field.scrollIntoView({block:'nearest'});
  }
  $('#el-manage').onclick=()=>openSettings('voice');
  $('#el-add-voice').onclick=()=>openSettings('voice');
  function voiceNote(id,text,error=false){
    const note=$('#'+id);
    if(note.textContent!==text)note.textContent=text;
    note.dataset.error=String(error);
  }
  function fieldError(field,message){
    field.setAttribute('aria-invalid',String(Boolean(message)));
    voiceNote(field.id+'-error',message,true);
  }
  function showIconSelection(){
    const selected=$('#el-icon').value.trim()||'🎙️';
    for(const button of $('#el-icons').children)button.setAttribute('aria-pressed',String(button.dataset.iconValue===selected));
  }
  function resetForm() {
    $('#el-id').value='';$('#el-name').value='';$('#el-icon').value='';$('#el-id').readOnly=false;
    $('#el-account-voice').value='';$('#el-clear-form').hidden=true;$('#el-save-voice').textContent='存入角色库';
    fieldError($('#el-id'),'');fieldError($('#el-name'),'');voiceNote('el-form-note','');showIconSelection();
  }
  function editVoice(voice) {
    $('#el-id').value=voice.id;$('#el-name').value=voice.name||'';$('#el-icon').value=voice.icon||'🎙️';
    const exists=account.voices.some(v=>v.id===voice.id);$('#el-id').readOnly=exists;
    $('#el-save-voice').textContent=exists?'保存修改':'存入角色库';$('#el-clear-form').hidden=false;
    fieldError($('#el-id'),'');fieldError($('#el-name'),'');voiceNote('el-form-note','');showIconSelection();$('#el-name').focus();
  }
  function drawSavedVoices() {
    const list=$('#el-saved-list');list.replaceChildren();
    for(const voice of account.voices){
      const row=el('div','el-saved-row'),edit=el('button','el-edit-voice',(voice.icon||'🎙️')+'　'+voice.name);
      edit.type='button';edit.title='编辑角色声音 '+voice.name;edit.setAttribute('aria-label',edit.title);edit.onclick=()=>editVoice(voice);
      const remove=button('trash','移除收藏声音 '+voice.name,async()=>{
        if(writing||!confirm('从本机角色库移除「'+voice.name+'」？'))return;
        const hadFocus=document.activeElement===remove;
        let removed=false;writing=true;setVoiceControls();
        voiceNote('el-saved-note','正在移除「'+voice.name+'」…');
        try{
          await rpc('removeElevenVoice',{id:voice.id});if($('#el-id').value===voice.id)resetForm();
          sync(await rpc('state'));updatePrimary();removed=true;voiceNote('el-saved-note','已移除「'+voice.name+'」。');
        }catch(error){voiceNote('el-saved-note',error.message,true);}
        finally{
          writing=false;setVoiceControls();
          if(hadFocus&&$('#dialog').open&&document.activeElement===document.body){
            (removed?list.querySelector('button')||$('#el-id'):remove).focus({preventScroll:true});
          }
        }
      });
      row.append(edit,remove);list.append(row);
    }
  }
  $('#el-clear-form').onclick=resetForm;
  for(const id of ['el-id','el-name'])$('#'+id).addEventListener('input',e=>fieldError(e.target,''));
  for(const [icon,label] of [['🎙️','话筒'],['🎭','面具'],['🌙','月亮'],['🦊','狐狸'],['🛰️','卫星'],['🌿','嫩叶']]){
    const b=el('button','',icon);b.type='button';b.title='使用'+label+'图标';b.setAttribute('aria-label',b.title);
    b.dataset.iconValue=icon;b.onclick=()=>{$('#el-icon').value=icon;showIconSelection();};$('#el-icons').append(b);
  }
  $('#el-icon').oninput=showIconSelection;showIconSelection();
  function setVoiceControls(listChanged=false){
    const cloud=$('#el-cloud'),unavailable='请先在上方配置 ElevenLabs 密钥。';
    cloud.disabled=listing||writing||!account.hasKey;
    cloud.dataset.disabledReason=!account.hasKey?unavailable:writing?'正在更新角色库…':listing?'正在读取账号声音…':'';
    if(!account.hasKey)voiceNote('el-cloud-note',unavailable);
    else if($('#el-cloud-note').textContent===unavailable)voiceNote('el-cloud-note','');
    // 轮询时只更新确有变化的控件。角色库最多 300 项，空闲时无需反复遍历它们。
    if(controlsLocked===writing&&!listChanged)return;
    controlsLocked=writing;
    for(const control of settings.querySelectorAll('.el-form input,.el-form button,#el-saved-list button,#el-account-voice')){
      control.disabled=writing;
      if(writing)control.dataset.disabledReason='正在更新角色库…';else delete control.dataset.disabledReason;
    }
  }
  $('#el-save-voice').onclick=async()=>{
    if(writing)return;
    const voice={id:$('#el-id').value.trim(),name:$('#el-name').value.trim(),icon:$('#el-icon').value.trim()||'🎙️'};
    fieldError($('#el-id'),!voice.id?'请填写声音 ID，或从账号选择声音。':!/^[\w-]{1,128}$/.test(voice.id)?'声音 ID 仅支持 1–128 个字母、数字、下划线或短横线。':'');
    fieldError($('#el-name'),voice.name?'':'请给这个角色起一个名字。');
    const invalid=settings.querySelector('[aria-invalid="true"]');if(invalid){invalid.focus();return;}
    writing=true;setVoiceControls();voiceNote('el-form-note','正在保存角色…');
    try{
      await rpc('saveElevenVoice',voice);
      // 后台轮询可能恰好在进行。主动读回刚保存的角色，再选中它，避免旧列表抢先选回第一位。
      sync(await rpc('state'));draft.voiceId=voice.id;draft.useArchivedVoice=false;delete draft.archivedVoiceName;
      syncVoiceSelect();persist();resetForm();updatePrimary();
      voiceNote('el-form-note','已保存「'+voice.name+'」，配音时可直接选择。');
    }catch(error){voiceNote('el-form-note',error.message,true);}
    finally{writing=false;setVoiceControls();}
  };
  $('#el-cloud').onclick=async()=>{
    if(listing||writing||!account.hasKey)return;
    const select=$('#el-account-voice'),wasFocused=document.activeElement===$('#el-cloud');
    listing=true;setVoiceControls();voiceNote('el-cloud-note','正在读取账号声音…');
    accountVoices=[];select.replaceChildren();select.hidden=true;
    try{
      accountVoices=await rpc('listElevenVoices');
      if(!account.hasKey){accountVoices=[];return;}
      select.replaceChildren(new Option('选择账号内的声音…',''));
      for(const v of accountVoices)select.append(new Option(v.name,v.id));
      select.hidden=!accountVoices.length;voiceNote('el-cloud-note',accountVoices.length?'已读取 '+accountVoices.length+' 个声音。':'账号声音列表为空，可直接填写声音 ID。');
      if(accountVoices.length&&wasFocused&&$('#dialog').open&&[document.body,$('#dialog'),$('#el-cloud')].includes(document.activeElement))select.focus();
    }catch(error){voiceNote('el-cloud-note',error.message,true);}
    finally{listing=false;setVoiceControls();}
  };
  $('#el-account-voice').onchange=e=>{
    const voice=accountVoices.find(v=>v.id===e.target.value);if(voice)editVoice(account.voices.find(v=>v.id===voice.id)||voice);
  };
  function sync(fullState){
    const current=fullState?.eleven;if(!current)return;account=current;
    knownJobs=Array.isArray(fullState.jobs)?fullState.jobs:[];
    if(!account.hasKey&&accountVoices.length){accountVoices=[];$('#el-account-voice').replaceChildren();$('#el-account-voice').hidden=true;}
    const stamp=JSON.stringify(account.voices),listChanged=stamp!==voiceSignature;
    if(listChanged){voiceSignature=stamp;drawSavedVoices();}
    syncVoiceSelect(listChanged);
    setVoiceControls(listChanged);
  }
  function primaryLabel(s){
    if(!s?.eleven?.hasKey)return '配置 ElevenLabs 密钥';
    if(archivedVoice&&!archivedVoice.verified)return '配置历史声音';
    if(!draft.voiceId)return '添加角色声音';
    return '生成配音';
  }
  async function submit(){
    if(!account.hasKey){openSettings('key');return;}
    syncVoiceSelect();
    if(archivedVoice&&!archivedVoice.verified){
      openSettings('voice');editVoice(archivedVoice);voiceNote('el-form-note','请核对原声音 ID，存入角色库后即可配音。');return;
    }
    if(!draft.voiceId){openSettings('voice');return;}
    const text=script.value.trim();
    if(!text.replace(/\[[^\]]*\]/g,'').trim()){script.focus();throw Error('请写下至少一句要配的台词。');}
    if(characterCount(text)>(draft.modelId==='eleven_v3'?5000:100000)){script.focus();throw Error('台词超过当前模型的字符上限，请按镜头分次生成。');}
    const request={text,voiceId:draft.voiceId,modelId:draft.modelId,stability:draft.stability};
    if(draft.languageCode)request.languageCode=draft.languageCode;
    if(draft.modelId==='eleven_v4')request.similarity=draft.similarity;
    await long(async()=>await jobCompletion(await rpc('generateEleven',request),'eleven'),'正在提交 ElevenLabs 配音');
  }
  function loadTake(take){
    if(!take?.voiceId||!Object.hasOwn(models,take.modelId)||typeof take.text!=='string')throw Error('这版配音缺少可恢复的参数。');
    const restored={text:take.text,voiceId:take.voiceId,modelId:take.modelId,languageCode:take.languageCode||'',stability:take.stability??defaults.stability,similarity:take.similarity??defaults.similarity};
    if(script.value.trim()&&Object.keys(restored).some(key=>restored[key]!==draft[key])&&!confirm('载入这版台词和表演参数，替换当前配音草稿？'))return false;
    const saved=account.voices.find(v=>v.id===take.voiceId);
    rememberParameters();Object.assign(draft,restored,{useArchivedVoice:true,archivedVoiceName:take.voiceName||saved?.name||''});
    showDraft();syncVoiceSelect(true);persist();updatePrimary();script.focus({preventScroll:true});feedback('已载入这版台词和表演参数。');return true;
  }
  if(typeof state!=='undefined')sync(state);
  return {refresh:sync,primaryLabel,submit,loadTake,openSettings,cost:()=>account.hasKey?'生成使用 ElevenLabs 账号额度':'首次使用需连接 ElevenLabs'};
})();
