'use strict';
const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)];
const paths={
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
const modes={text:'台词配音',voice:'参考音色',image:'看图配音',video:'视频配声',translate:'视频翻译',stems:'声音拆轨'};
const hints={text:'写下要说的话、人物和表演。例：她压低声音说：“灯还亮着。”',voice:'例：@audio1 疲惫地说：“我到家了。”',image:'描述画中角色的音色、台词与情绪。',video:'写下镜头里的台词和声音发生的时间。',stems:'例：把男声对白和雨声分别输出。'};
const languages='zh en ja ko de fr pt-BR th id vi ms fil it ru nl pl tr sv es-ES es-MX ar pt-PT fi da no cs hu el ro hi'.split(' ');
const names=new Intl.DisplayNames(['zh-CN'],{type:'language'});
languages.forEach(code=>{const opt=el('option','',names.of(code));opt.value=code;$('#lang').append(opt);});
let exported=null;
const drafts=Object.fromEntries(Object.keys(modes).map(m=>[m,{prompt:'',language:'zh',subtitles:false,assets:[]}]));
let mode='text',state={},working=false,polling=false,historyKey='',message='就绪',warning=false,timerStart=0;
function feedback(txt,warn=false){message=txt;warning=warn;if(!state.busy){$('#feedback').textContent=txt;$('footer').className=warn?'warn':'';}}
async function rpc(name,p){const r=await window.studio[name](p);if(!r.ok)throw Error(r.error);return r.value;}
async function action(fn){try{return await fn();}catch(e){feedback(e.message,true);if($('#dialog').open)$('#dialogMsg').textContent=e.message;}}
function remember(){Object.assign(drafts[mode],{prompt:$('#prompt').value,language:$('#lang').value,subtitles:$('#subs').checked});}
function drawAssets(){
 const box=$('#assets');box.replaceChildren();
 drafts[mode].assets.forEach((a,i)=>{const row=el('div','asset'),multi=['voice','video'].includes(mode);
 row.append(el('span','',(multi?'@audio'+(i+1)+' · ':'')+a.name),button('close','移除 '+a.name,()=>{drafts[mode].assets.splice(i,1);drawAssets();}));box.append(row);});
}
function switchMode(next){
 remember();drafts[mode].exported=exported;mode=next;const d=drafts[mode];exported=d.exported||null;drawVideo();$('#title').textContent=modes[mode];$('#videoBox').hidden=!['video','translate'].includes(mode);
 $('#timelineAudio').hidden=mode==='image';
 $('#sourceBox').hidden=!['voice','video','image','stems'].includes(mode);$('#sourceLabel').textContent=({voice:'参考音色 · 按编号添加',video:'参考音色 · 可选',image:'角色参考图',stems:'待拆分录音'})[mode]||'参考素材';
 $('[data-action=exportAudio]').hidden=mode==='image';$('#promptBox').hidden=mode==='translate';$('#langBox').hidden=mode!=='translate';
 $('#promptLabel').textContent=mode==='stems'?'分轨要求':mode==='video'?'对白与声音设计':'台词与表演';$('#prompt').placeholder=hints[mode]||'';
 $('#prompt').value=d.prompt;$('#lang').value=d.language;$('#subs').checked=d.subtitles;
 all('#modes button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)));drawAssets();updatePrimary();
}
function drawVideo(){
 $('#exported').hidden=!exported;
 if(exported){const meta=[exported.width&&exported.height?exported.width+' × '+exported.height:'',exported.duration?exported.duration.toFixed(1)+' 秒':''].filter(Boolean);$('#exportName').textContent=[exported.name,...meta].join(' · ');$('#exportName').title=exported.name;}
}
function setVideo(asset){exported=asset;drawVideo();updatePrimary();if(asset)feedback('已导入 '+asset.name+'，点击生成时上传');}
Object.entries(modes).forEach(([k,v])=>{const b=button(k,v,()=>switchMode(k));b.dataset.mode=k;$('#modes').append(b);});
switchMode('text');
function showAnchor(b){if(!b){$('#timeline').textContent='等待绑定时间线';$('#position').textContent='请选择播放头、片段或 I/O';all('[data-bind]').forEach(x=>x.setAttribute('aria-pressed','false'));return;}$('#timeline').textContent=b.timeline;$('#timeline').title=b.project+' / '+b.timeline;
 $('#position').textContent=(b.kind==='head'?b.tc:b.clipName||'I / O')+' · '+b.start+' 帧'+(b.end?' · '+((b.end-b.start)/b.fps).toFixed(2)+' s':'');all('[data-bind]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.bind===b.kind)));}
function renderHistory(jobs){
 const token=JSON.stringify(jobs);if(token===historyKey)return;historyKey=token;
 const h=$('#history');h.replaceChildren();if(!jobs.length){h.append(el('p','empty muted','生成的声音会出现在这里。'));return;}
 for(const job of jobs){
   const r=el('article','job');r.append(el('b','jobTitle',job.label));
   const note=({submitting:'正在提交',downloading:'保存中',ready:'已就绪',partial:'部分文件待重取',unknown:'请核对云端记录'})[job.state]||job.state;
   r.append(el('small','',new Date(job.time).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'})+' · '+note));
   for(const e of job.entries){const row=el('div','entry');const name=el('span','',e.name+(e.duration?' · '+e.duration.toFixed(1)+' s':'')+(e.filled?' · A'+e.filled.track:''));name.title=e.error||e.name;row.append(name);
   if(e.ready&&e.kind==='audio')row.append(button('play','试听 '+e.name,async()=>{const a=$('#player');a.src=await rpc('play',{id:job.id,index:e.index});a.hidden=false;await a.play();feedback('试听 · '+e.name);}));r.append(row);}
   if(job.error)r.append(el('small','err',job.error));const acts=el('div','rowActions');
   if(job.entries.some(e=>e.ready&&e.kind==='audio'))acts.append(button('fill','回填到原剪点',()=>long(async()=>{const res=await rpc('fill',{id:job.id});return res.duplicates===res.count?'已核对，结果已在原位':'已回填 '+res.count+' 条音轨';})));
   if(job.state==='partial')acts.append(button('recover','重新下载已有结果',()=>long(async()=>{await rpc('recover',{id:job.id});return '已核对下载结果';})));
   acts.append(button('folder','打开本次结果目录',()=>rpc('folder',{id:job.id})));r.append(acts);h.append(r);
 }
}
async function refresh(){if(polling)return;polling=true;try{
 state=await rpc('state');showAnchor(state.binding);renderHistory(state.jobs);$('#keyStatus').textContent=state.hasKey?'已保存':'尚未配置';$('#storageStatus').textContent=state.hasStorage?'已保存':'尚未配置';$('#clearStorage').disabled=!state.hasStorage;
 $('#stopGrab').hidden=!state.capturing;if(state.capturing)$('#grabStatus').textContent=state.phase;
 $('#forgetKey').disabled=!state.hasKey;$('#generate').disabled=working||state.busy;$('#stop').hidden=!state.cancelable;
 updatePrimary();
 if(state.busy){if(!timerStart)timerStart=Date.now();$('#feedback').textContent=state.phase+' · '+Math.floor((Date.now()-timerStart)/1000)+' 秒';$('footer').className='working';}
 else{timerStart=0;if($('#feedback').textContent!==message)$('#feedback').textContent=message;$('footer').className=warning?'warn':'';}
 }finally{polling=false;}}
async function long(fn){if(working||state.busy)return;working=true;$('#generate').disabled=true;try{const msg=await fn();feedback(msg);}finally{working=false;await refresh();}}
async function addAssets(list,targetMode=mode){
 const d=drafts[targetMode],multi=['voice','video'].includes(targetMode);
 if(!list.length)return;if((multi?d.assets.length+list.length:list.length)>(multi?6:1))throw Error(multi?'最多六个参考音色':'本模式只接受一份素材');
 for(const a of list)if(a.needsDecode){
   const ctx=new AudioContext();try{const buf=await ctx.decodeAudioData(await (await fetch(a.url)).arrayBuffer());await rpc('metadata',{id:a.id,duration:buf.duration,channels:buf.numberOfChannels});}finally{await ctx.close();}
 }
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
 const label=!state.hasKey?'配置模型密钥':needsVideo()&&!exported?'导入视频':needsVideo()&&!state.hasStorage?'配置视频存储':'生成';
 $('#generateLabel').textContent=label;$('#generate').setAttribute('aria-label',label);
 $('#cost').textContent=!state.hasKey?'首次使用需连接 ModelArk':needsVideo()?'生成时上传视频，按账号计费':'生成按 BytePlus 账号计费';
}
$('.skip').onclick=e=>{e.preventDefault();$('#editor').focus();};
$('#removeVideo').onclick=()=>{setVideo(null);feedback('已移除所选视频');$('#localVideo').focus();};
$('#generate').onclick=()=>action(async()=>{
 if(!state.hasKey){$('#settings').click();$('#key').focus();return;}
 if(needsVideo()&&!exported){$('#localVideo').click();return;}
 if(needsVideo()&&!state.hasStorage){$('#settings').click();$('#storagePanel').open=true;$('#bucket').focus();return;}
 remember();const d=drafts[mode];
 await long(async()=>{await rpc('generate',{mode,prompt:d.prompt,refs:['voice','video'].includes(mode)?d.assets.map(a=>a.id):[],source:d.assets[0]?.id,videoId:exported?.id,language:d.language,subtitles:d.subtitles});return '请求完成，请查看右侧音轨状态';});
});
$('#settings').onclick=()=>{$('#dialogMsg').textContent='';$('#dialog').showModal();};
$('#saveKey').onclick=()=>action(async()=>{await rpc('saveKey',{key:$('#key').value});$('#key').value='';await refresh();$('#dialogMsg').textContent='密钥已加密保存';});
function clearStorageFields(){for(const id of ['bucket','access','secret'])$('#'+id).value='';}
$('#dialog').onclose=()=>{$('#key').value='';clearStorageFields();};
$('#saveStorage').onclick=()=>action(async()=>{
 await rpc('saveStorage',{bucket:$('#bucket').value.trim(),accessKey:$('#access').value.trim(),secret:$('#secret').value.trim()});
 clearStorageFields();await refresh();$('#dialogMsg').textContent='视频存储配置已加密保存';
});
$('#clearStorage').onclick=()=>action(async()=>{if(!confirm('移除本机保存的视频存储配置？'))return;await rpc('forgetStorage');await refresh();$('#dialogMsg').textContent='已移除本机视频存储配置';});
$('#forgetKey').onclick=()=>action(async()=>{if(!confirm('移除本机保存的模型密钥？'))return;await rpc('forgetKey');await refresh();$('#dialogMsg').textContent='已移除本机密钥';});
$('#demo').onclick=()=>action(async()=>{$('#dialog').close();await long(async()=>{await rpc('demo');return '本机双轨测试已就绪，可试听或回填';});});
$('#folder').onclick=()=>action(()=>rpc('folder',{}));$('#stop').onclick=()=>action(async()=>{await rpc('cancel');feedback('正在停止当前操作',true);});
(async()=>{await refresh();if(state.connection)throw Error(state.connection);showAnchor(await rpc('capture',{kind:'head'}));feedback('已绑定当前播放头');})().catch(e=>{feedback(e.message,true);$('#timeline').textContent='等待绑定时间线';});
setInterval(()=>refresh().catch(e=>feedback(e.message,true)),650);
