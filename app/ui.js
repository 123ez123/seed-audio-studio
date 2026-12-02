'use strict';
const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)];
const paths={
 eleven:'M9 3h6v9a3 3 0 0 1-6 0z M6 10v2a6 6 0 0 0 12 0v-2 M12 18v3 M8 21h8',
 text:'M3 4h18v13H10l-5 4v-4H3z M7 8h10 M7 12h7',voice:'M4 10v4 M8 6v12 M12 3v18 M16 7v10 M20 10v4',
 image:'M3 4h18v16H3z M4 17l5-6 4 4 3-3 5 5 M15 8h.1',video:'M3 5h18v14H3z M9 8l6 4-6 4z',
 translate:'M2 6h12 M8 3v3 M4 9c1 3 4 5 8 7 M12 7c-1 5-5 8-10 10 M13 21l4-10 4 10 M15 17h4',
 stems:'M4 5h16 M4 12h16 M4 19h16 M7 3v4 M16 10v4 M10 17v4',
 settings:'M10 3h4l.6 2.5 2 .9 2.3-.9 2 3.5-1.8 1.8v2.4L21 15l-2 3.5-2.4-.9-2 .9L14 21h-4l-.6-2.5-2-.9-2.3.9-2-3.5 1.8-1.8v-2.4L3 9l2-3.5 2.4.9 2-.9z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',head:'M12 2v4 M12 18v4 M2 12h4 M18 12h4 M18 12a6 6 0 1 1-12 0 6 6 0 1 1 12 0',
 clip:'M4 5h16v14H4z M8 5v14 M16 5v14',range:'M7 4H4v16h3 M17 4h3v16h-3 M8 12h8',
 file:'M4 5h6l2 3h8v11H4z M12 10v6 M9 13h6',pool:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
 export:'M5 13v6h14v-6 M12 15V3 M7 8l5-5 5 5',folder:'M3 6h7l2 3h9l-3 10H3z',
 play:'M7 4l13 8-13 8z',fill:'M4 18h16v3H4z M12 3v11 M7 9l5 5 5-5',recover:'M4 9a8 8 0 1 1-1 6 M3 3v6h6',
 stop:'M6 6h12v12H6z',close:'M6 6l12 12 M18 6L6 18',trash:'M3 6h18 M9 6V3h6v3 M6 6l1 15h10l1-15',spark:'M12 3l2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5z'};
function decorate(button,icon,title){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),p=document.createElementNS(svg.namespaceURI,'path');
 svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');p.setAttribute('d',paths[icon]);svg.append(p);button.prepend(svg);
 if(title){button.title=title;button.setAttribute('aria-label',title);}
}
function el(tag,cls,txt){const e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e;}
function button(icon,title,fn){const b=el('button');decorate(b,icon,title);b.onclick=()=>action(fn);return b;}
all('[data-icon]').forEach(b=>decorate(b,b.dataset.icon,b.title));
const modes={eleven:'电影配音',text:'台词配音',voice:'参考音色',image:'看图配音',video:'视频配声',translate:'视频翻译',stems:'声音拆轨'};
const hints={text:'写下要说的话、人物和表演。例：她压低声音说：“灯还亮着。”',voice:'例：@audio1 疲惫地说：“我到家了。”',image:'描述画中角色的音色、台词与情绪。',video:'写下镜头里的台词和声音发生的时间。',stems:'例：把男声对白和雨声分别输出。'};
const languages='zh en ja ko de fr pt-BR th id vi ms fil it ru nl pl tr sv es-ES es-MX ar pt-PT fi da no cs hu el ro hi'.split(' ');
const names=new Intl.DisplayNames(['zh-CN'],{type:'language'});
languages.forEach(code=>{const opt=el('option','',names.of(code));opt.value=code;$('#lang').append(opt);});
let exported=null;
const drafts=Object.fromEntries(Object.keys(modes).map(m=>[m,{prompt:'',language:'zh',subtitles:false,assets:[]}]));
const seedSites={
 cn:{label:'火山方舟 · 北京',provider:'seed-cn',bucket:'华北（北京）',region:'cn-beijing'},
 sg:{label:'BytePlus · 新加坡',provider:'seed',bucket:'亚太（柔佛）',region:'ap-southeast-1'}
};
let mode='text',state={seedSite:'cn'},working=false,message='就绪',warning=false;
let stateReady=false,pendingRefresh=null,refreshVersion=0,pendingSeedSite='';
let toastTimer, lastResult=null, storageBusy=false;
function feedback(txt,warn=false,{quiet=false}={}){
 if(!txt)return;
 message=txt;warning=warn;
 const footer=$('footer');
 if(!state.busy){$('#feedback').textContent=txt;footer.className=warn?'warn':'';}
 clearTimeout(toastTimer);
 // 在窗口底部显示轻提示，给时间线、播放器和正在编辑的台词留出完整的点击区域。
 footer.toggleAttribute('data-toast',!quiet);
 if(!quiet)toastTimer=setTimeout(()=>footer.removeAttribute('data-toast'),4800);
}
async function rpc(name,p){
 const r=await window.studio[name](p);
 if(!r.ok){const error=Error(r.error);error.jobId=r.jobId;throw error;}
 return r.value;
}
async function action(fn){
 try{return await fn();}
 catch(e){
   if(e.jobId)try{showResultLink((await rpc('state')).jobs.find(j=>j.id===e.jobId));}catch{}
   feedback(e.message,true);
   if($('#dialog').open)$('#dialogMsg').textContent=e.message;
 }
}
function showResultLink(job){
 if(!job)return;
 const entry=job.provider==='eleven'?'eleven':Object.keys(modes).find(k=>modes[k]===job.label)||'text';
 lastResult={id:job.id,mode:entry};
 const link=$('#viewResult');
 link.hidden=false;link.title='定位到「'+job.label+'」的本次结果';
}
async function jobCompletion(id,providerMode){
 const snapshot=await rpc('state'),job=snapshot.jobs?.find(j=>j.id===id);
 if(!job)return {text:'任务已结束，请查看生成结果。'};
 const entries=job.entries||[],saved=entries.filter(e=>e.ready).length;
 const partial=job.state==='partial';
 const service=job.demo?'本机测试':providerMode==='eleven'?'ElevenLabs':'Seed Audio';
 const name=job.label+(job.takeNumber?' · 第 '+job.takeNumber+' 版':'');
 const outcome=partial?'已保存 '+saved+'/'+entries.length+' 个文件，请查看失败原因并重新下载。':'已就绪，可试听和回填。';
 return {text:service+' · '+name+' · '+outcome,warn:partial,job};
}
$('#viewResult').onclick=()=>action(async()=>{
 const target=lastResult;if(!target)return;
 await refresh(true);
 if(!state.jobs?.some(j=>j.id===target.id))throw Error('找不到这次结果，请检查当前安装的任务记录。');
 switchMode(target.mode);
 window.resultsUI.reveal(target.id);
});
function remember(){Object.assign(drafts[mode],{prompt:$('#prompt').value,language:$('#lang').value,subtitles:$('#subs').checked});}
const missingVoiceMark = /【待选音色 · [^】]*】/u;
const referenceHint = el('small', 'err');
referenceHint.id = 'referenceIssue';
referenceHint.setAttribute('role','status');
$('#prompt').after(referenceHint);
$('#prompt').setAttribute('aria-describedby',referenceHint.id);

function hasReferenceVoices(task) { return task==='voice' || task==='video'; }

function referenceProblem(text, count) {
 const missing = text.match(missingVoiceMark);
 if (missing) return {mark:missing[0], index:missing.index, message:'样音已移除。点击样音旁的「指定」替换标记，或直接编辑台词。'};
 for (const tag of text.matchAll(/@audio(\d+)/gi)) {
   if (+tag[1]<1 || +tag[1]>count)
     return {mark:tag[0], index:tag.index, message:tag[0]+' 没有对应样音，请导入声音或修改编号。'};
 }
 return null;
}

function syncReferences() {
 const prompt=$('#prompt'), issue=hasReferenceVoices(mode) && referenceProblem(prompt.value,drafts[mode].assets.length);
 referenceHint.hidden=!issue;
 referenceHint.textContent=issue?.message||'';
 prompt.setAttribute('aria-invalid',String(!!issue));
 const needsVoice=hasReferenceVoices(mode) && missingVoiceMark.test(prompt.value);
 for(const choice of all('#assets [data-assign-voice]')) choice.hidden=!needsVoice;
 return issue;
}

function selectReference(issue) {
 const prompt=$('#prompt');prompt.focus();
 prompt.setSelectionRange(issue.index,issue.index+issue.mark.length);
}

function removeAsset(asset) {
 const draft=drafts[mode], old=draft.assets;
 draft.assets=old.filter(a=>a!==asset);
 if(hasReferenceVoices(mode)){
   // 模型用顺序编号。同一遍替换里先找出原素材，再按剩余列表重排，避免删去前一条后换错人。
   const prompt=$('#prompt');
   const removedName=asset.name.replace(/[【】@\s]+/gu,' ').trim().slice(0,72)||'已移除的样音';
   draft.prompt=prompt.value.replace(/@audio(\d+)/gi,(tag,num)=>{
     const referenced=old[Number(num)-1];
     if(!referenced)return tag;
     const newIndex=draft.assets.indexOf(referenced);
     return newIndex<0?'【待选音色 · '+removedName+'】':'@audio'+(newIndex+1);
   });
   prompt.value=draft.prompt;
 }
 drawAssets();
 const issue=syncReferences();
 if(issue)selectReference(issue);
 feedback(issue?issue.message:'已移除 '+asset.name,!!issue);
}

function assignMissingVoice(index) {
 const prompt=$('#prompt'), missing=prompt.value.match(missingVoiceMark);
 if(!missing)return;
 prompt.setRangeText('@audio'+(index+1),missing.index,missing.index+missing[0].length,'end');
 drafts[mode].prompt=prompt.value;const issue=syncReferences();
 if(issue)selectReference(issue);else prompt.focus();
 feedback(issue?issue.message:'已指定参考音色',!!issue);
}

function drawAssets(){
 const box=$('#assets');box.replaceChildren();
 drafts[mode].assets.forEach((asset,index)=>{
   const row=el('div','asset'),multi=hasReferenceVoices(mode);
   const name=el('span','',(multi?'@audio'+(index+1)+' · ':'')+asset.name);
   name.title=asset.name;row.append(name);
   if(multi){
     const assign=el('button','','指定');assign.type='button';assign.dataset.assignVoice='';
     assign.setAttribute('aria-label','指定 '+asset.name+' 给待选台词');assign.onclick=()=>assignMissingVoice(index);
     row.append(assign);
   }
   row.append(button('close','移除 '+asset.name,()=>removeAsset(asset)));box.append(row);
 });
 syncReferences();
}
$('#prompt').addEventListener('input',syncReferences);
function switchMode(next){
 if(!Object.hasOwn(modes,next))return;
 remember();drafts[mode].exported=exported;mode=next;const d=drafts[mode];exported=d.exported||null;drawVideo();$('#title').textContent=modes[mode];$('#videoBox').hidden=!['video','translate'].includes(mode);
 $('#timelineAudio').hidden=mode==='image';
 $('#sourceBox').hidden=!['voice','video','image','stems'].includes(mode);$('#sourceLabel').textContent=({voice:'参考音色 · 按编号添加',video:'参考音色 · 可选',image:'角色参考图',stems:'待拆分录音'})[mode]||'参考素材';
 $('[data-action=exportAudio]').hidden=mode==='image';$('#promptBox').hidden=mode==='translate';$('#langBox').hidden=mode!=='translate';
 $('#promptLabel').textContent=mode==='stems'?'分轨要求':mode==='video'?'对白与声音设计':'台词与表演';$('#prompt').placeholder=hints[mode]||'';
 $('#prompt').value=d.prompt;$('#lang').value=d.language;$('#subs').checked=d.subtitles;
 const film=mode==='eleven';
 $('#elevenPanel').hidden=!film;$('#subsBox').hidden=film;
 if(film)$('#promptBox').hidden=true;
 $('.model').textContent=film?'ElevenLabs':'Seed Audio 1.5';
 $('.anchor .tools').hidden=film;
 showAnchor(state.binding);
 window.resultsUI.resetPlayer?.();
 localStorage.setItem('studio.lastMode',mode);if(!film)localStorage.setItem('studio.seedMode',mode);
 if(state.jobs)renderCurrentHistory();
 all('#modes button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)));drawAssets();updatePrimary();updateLocks();
}
function drawVideo(){
 $('#exported').hidden=!exported;$('#revealExport').hidden=Boolean(exported?.url);
 if(exported){const meta=[exported.width&&exported.height?exported.width+' × '+exported.height:'',exported.duration?exported.duration.toFixed(1)+' 秒':''].filter(Boolean);$('#exportName').textContent=[exported.name,...meta].join(' · ');$('#exportName').title=exported.name;}
}
function setVideo(asset){exported=asset;drawVideo();updatePrimary();if(asset)feedback(asset.url?'已选择视频链接，生成时发送给模型':'已导入 '+asset.name+'，点击生成时上传');}
$('#useVideoURL').onclick=()=>action(()=>{const raw=$('#videoURL').value.trim();let u;try{u=new URL(raw);}catch{throw Error('请输入有效的视频 HTTPS 地址');}if(u.protocol!=='https:'||u.username||u.password||u.hash)throw Error('请输入不带账号密码的视频 HTTPS 地址');setVideo({url:u.href,name:'公开视频链接'});});
Object.entries(modes).forEach(([k,v])=>{const b=button(k,v,()=>switchMode(k));b.dataset.mode=k;$('#modes').append(b);});
switchMode(Object.hasOwn(modes,localStorage.getItem('studio.lastMode'))?localStorage.getItem('studio.lastMode'):'text');
function showAnchor(b){
 const disconnected=Boolean(state.connection);
 const anchor=$('.anchor');
 anchor.classList.toggle('is-disconnected',disconnected);
 if(disconnected){
   $('#timeline').textContent='达芬奇连接已中断';
   $('#timeline').title=state.connection;
   $('#position').textContent=state.connection.includes('未响应')?'确认达芬奇仍在运行，或关闭插件后从脚本菜单重开':'关闭插件窗口，从达芬奇「工作区 → 脚本」重新打开';
   return;
 }
 if(mode==='eleven'){
 $('#timeline').textContent='回填到当前播放头';$('#timeline').title='点击结果的回填按钮时，读取达芬奇当前时间线和剪点';
 $('#position').textContent='优先使用空音轨';return;
 }if(!b){$('#timeline').title='';$('#timeline').textContent='等待绑定时间线';$('#position').textContent='请选择播放头、片段或 I/O';all('[data-bind]').forEach(x=>x.setAttribute('aria-pressed','false'));return;}$('#timeline').textContent=b.timeline;$('#timeline').title=b.project+' / '+b.timeline;
 $('#position').textContent=(b.kind==='head'?b.tc:b.clipName||'I / O')+' · '+b.start+' 帧'+(b.end?' · '+((b.end-b.start)/b.fps).toFixed(2)+' s':'');all('[data-bind]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.bind===b.kind)));}
function renderCurrentHistory(){
 const film=mode==='eleven';
 window.resultsUI.history(state.jobs.filter(j=>film===(j.provider==='eleven')),film?'eleven':'seed');
}
let handledEntry=0;
function handleMenuEntry(request){
 if(!request||request.serial<=handledEntry||working||state.busy||$('dialog[open]'))return;
 handledEntry=request.serial;
 const last=localStorage.getItem('studio.seedMode');
 switchMode(request.entry==='eleven'?'eleven':Object.hasOwn(modes,last)&&last!=='eleven'?last:'text');
}
function refresh(fresh=false){
 if(pendingRefresh&&!fresh)return pendingRefresh;
 // 设置变更后立即重新读取。较早发出的轮询可能迟到，不能把界面切回旧站点。
 const version=++refreshVersion;
 pendingRefresh=rpc('state').then(snapshot=>{
   if(version!==refreshVersion)return;
   const previous=state.seedSite;
   state={...snapshot,seedSite:snapshot.seedSite||'sg'};
   stateReady=true;
   if(previous!==state.seedSite)clearSeedDrafts();
   renderState();
 }).finally(()=>{if(version===refreshVersion)pendingRefresh=null;});
 return pendingRefresh;
}
function renderState(){
 handleMenuEntry(state.menuEntry);showAnchor(state.binding);renderCurrentHistory();window.elevenPanel?.refresh?.(state);window.resultsUI.progress(state);
 const site=seedSites[state.seedSite];
 $('#storageStatus').textContent=site.label+' · '+(state.hasStorage?'已保存':'尚未配置');
 $('#storageHint').textContent='使用自己的'+site.bucket+' TOS 私有桶（'+site.region+'）。点击生成时，插件会上传所选视频供模型读取。可在桶内为 seed-audio-studio/ 设置自动清理。';
 window.drawCaptureProgress?.(state);
 updateLocks();$('#stop').hidden=!state.cancelable;
 updatePrimary();
 if(state.busy){
   const notice=state.cancelable?'可以停止本机等待':'操作进行中';
   if($('#feedback').textContent!==notice)$('#feedback').textContent=notice;
   $('footer').className='working';
 }else{if($('#feedback').textContent!==message)$('#feedback').textContent=message;$('footer').className=warning?'warn':'';}
}
function setLock(control,reason){
 control.disabled=Boolean(reason);
 if(reason)control.dataset.disabledReason=reason;else delete control.dataset.disabledReason;
}
function updateLocks(){
 const busy=working||state.busy,host=state.connection?'关闭插件后，从达芬奇脚本菜单重新打开':'';
 const wait=busy?'请等当前操作完成':'';
 const changeLock=seedSiteLock();
 setLock($('#generate'),changeLock||wait||(mode!=='eleven'&&state.hasKey?host:''));
 setLock($('#demo'),changeLock||wait||host);
 const storageLock=changeLock||wait||(storageBusy?'正在更新视频存储配置':'');
 setLock($('#saveStorage'),storageLock);
 setLock($('#clearStorage'),storageLock||(!state.hasStorage?'尚未保存视频存储配置':''));
 for(const field of all('#storagePanel input'))field.disabled=!!storageLock;
 window.keySettings?.refresh();
 for(const b of all('[data-bind], #timelineAudio, #timelineVideo, [data-action=pool], [data-action^=export]'))setLock(b,wait||host);
}
async function long(fn,phase='正在处理'){
 if(working||state.busy)return;
 working=true;updateLocks();window.resultsUI.begin(phase);
 try{
   const result=await fn();
   if(typeof result==='string')feedback(result);
   else if(result){showResultLink(result.job);feedback(result.text,result.warn);}
 }
 finally{working=false;window.resultsUI.end();await refresh();}
}
async function addAssets(list,targetMode=mode){
 const d=drafts[targetMode],multi=['voice','video'].includes(targetMode);
 if(!list.length)return;if((multi?d.assets.length+list.length:list.length)>(multi?6:1))throw Error(multi?'最多六个参考音色':'本模式只接受一份素材');
 for(const a of list)if(a.needsDecode){
   const ctx=new AudioContext();try{const buf=await ctx.decodeAudioData(await (await fetch(a.url)).arrayBuffer());await rpc('metadata',{id:a.id,duration:buf.duration,channels:buf.numberOfChannels});}finally{await ctx.close();}
 }
 // MP3 解码期间可能另有一批导入完成，写入草稿前再核对总数。
 if(multi&&d.assets.length+list.length>6)throw Error('最多六个参考音色');
 d.assets=multi?[...d.assets,...list]:list;if(mode===targetMode){drawAssets();feedback('已加入 '+list.length+' 份参考');}
}
all('[data-bind]').forEach(b=>b.onclick=()=>action(async()=>{const result=await rpc('capture',{kind:b.dataset.bind});showAnchor(result);feedback('已绑定 '+result.start+' 帧');}));
all('[data-action]').forEach(b=>b.onclick=()=>action(async()=>{
 const a=b.dataset.action,targetMode=mode;
 if(a.startsWith('export'))return long(async()=>{const isVideo=a==='exportVideo',f=await rpc('exportRange',{kind:isVideo?'video':'audio'});if(!isVideo)await addAssets([f],targetMode);else if(mode===targetMode)setVideo(f);else drafts[targetMode].exported=f;return isVideo?'参考片已导入，点击生成时上传。':'已提取范围混音';});
 await addAssets(await rpc(a,{kind:mode==='image'?'image':'audio',multi:['voice','video'].includes(mode)}),targetMode);
}));
$('#revealExport').onclick=()=>action(()=>rpc('revealExport',{id:exported?.id}));
function needsVideo(){return ['video','translate'].includes(mode);}
function updatePrimary(){
 if(mode==='eleven'){
   const label=window.elevenPanel?.primaryLabel?.(state)||'生成配音';
   $('#generateLabel').textContent=label;$('#generate').setAttribute('aria-label',label);
   $('#cost').textContent=window.elevenPanel?.cost?.()||'生成使用 ElevenLabs 账号额度';return;
 }
 const site=seedSites[state.seedSite];
 const label=!state.hasKey?'配置模型密钥':needsVideo()&&!exported?'导入视频':needsVideo()&&!exported?.url&&!state.hasStorage?'配置视频存储':'生成';
 $('#generateLabel').textContent=label;$('#generate').setAttribute('aria-label',label);
 $('#cost').textContent=stateReady?site.label+' · '+(!state.hasKey?'请先配置密钥':needsVideo()?(exported?.url?'生成时发送视频链接，按账号计费':'生成时上传视频，按账号计费'):'生成按账号计费'):'正在读取账号设置…';
}
$('.skip').onclick=e=>{e.preventDefault();$('#editor').focus();};
$('#removeVideo').onclick=()=>{setVideo(null);feedback('已移除所选视频');$('#localVideo').focus();};
$('#generate').onclick=()=>action(async()=>{
 if(seedSiteLock())return;
 if(mode==='eleven')return window.elevenPanel.submit();
 if(!state.hasKey){$('#settings').click();$('#key').focus();return;}
 if(needsVideo()&&!exported){$('#localVideo').click();return;}
 if(needsVideo()&&!exported?.url&&!state.hasStorage){$('#settings').click();$('#storagePanel').open=true;$('#bucket').focus();return;}
 const issue=syncReferences();if(issue){selectReference(issue);throw Error(issue.message);}
 remember();const d=drafts[mode];
 await long(async()=>{const id=await rpc('generate',{site:state.seedSite,mode,prompt:d.prompt,refs:['voice','video'].includes(mode)?d.assets.map(a=>a.id):[],source:d.assets[0]?.id,videoId:exported?.id,video:exported?.url,language:d.language,subtitles:d.subtitles});return jobCompletion(id,'seed');},'正在提交 Seed Audio 任务');
});
$('#settings').onclick=()=>{$('#dialogMsg').textContent='';$('#storageReport').textContent='';$('#dialog').showModal();};
function clearStorageFields(){for(const id of ['bucket','access','secret'])$('#'+id).value='';}
function clearSeedDrafts(){
 clearStorageFields();$('#storageReport').textContent='';$('#dialogMsg').textContent='';
 window.keySettings?.clearSeed();
}
function seedSiteLock(){
 if(pendingSeedSite)return '正在切换 Seed 站点';
 return stateReady?'':'正在读取账号设置';
}
async function selectSeedSite(site){
 if(!Object.hasOwn(seedSites,site)||site===state.seedSite||seedSiteLock()||storageBusy||working||state.busy||window.keySettings.anyKeyBusy())return;
 pendingSeedSite=site;clearSeedDrafts();updateLocks();
 try{
   await rpc('setSeedSite',{site});
   // 只有读到新站点的密钥和存储状态后，才能重新开放提交。
   stateReady=false;await refresh(true);
 }finally{pendingSeedSite='';updateLocks();updatePrimary();}
}
$('#dialog').onclose=()=>{$('#key').value='';clearStorageFields();};
async function changeStorage(remove=false){
 if(seedSiteLock()||storageBusy||working||state.busy)return;
 const site=state.seedSite;
 if(remove&&!confirm('移除'+seedSites[site].label+'在本机保存的视频存储配置？'))return;
 const report=$('#storageReport');
 storageBusy=true;updateLocks();report.classList.remove('err');report.textContent=remove?'正在移除…':'正在保存…';
 try{
   if(remove)await rpc('forgetStorage',{site});
   else await rpc('saveStorage',{site,bucket:$('#bucket').value.trim(),accessKey:$('#access').value.trim(),secret:$('#secret').value.trim()});
   await refresh(true);
   if(site===state.seedSite){clearStorageFields();report.textContent=remove?'已移除本机视频存储配置':'视频存储配置已加密保存';}
 }catch(e){if(site===state.seedSite){report.classList.add('err');report.textContent=e.message;}}
 finally{storageBusy=false;updateLocks();}
}
$('#saveStorage').onclick=()=>changeStorage();
$('#clearStorage').onclick=()=>changeStorage(true);
$('#demo').onclick=()=>action(async()=>{
 if(seedSiteLock()||working||state.busy||state.connection)return;
 $('#dialog').close();
 await long(async()=>jobCompletion(await rpc('demo'),'seed'),'正在准备两条测试音');
});
$('#folder').onclick=()=>action(()=>rpc('folder',{}));$('#stop').onclick=()=>action(async()=>{await rpc('cancel');feedback('正在停止当前操作',true);});
(async()=>{await refresh();if(state.connection)throw Error(state.connection);showAnchor(await rpc('capture',{kind:'head'}));feedback(mode==='eleven'?'电影配音就绪，回填时读取播放头':'已绑定当前播放头',false,{quiet:true});})().catch(e=>{feedback(e.message,true);showAnchor(null);});
setInterval(()=>refresh().catch(e=>feedback(e.message,true)),650);
