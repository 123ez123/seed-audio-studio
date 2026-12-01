'use strict';
// 用窗口内的提示层处理鼠标和键盘。系统 title 的显示延迟取决于操作系统，弹窗内也可能被遮住。
const tip=$('#iconTip');
const tips={
 '电影配音':'用 ElevenLabs 给一句台词标记表演、试听不同版本，再写入当前播放头。','回填到当前播放头的空音轨':'在此刻的播放头写入一条对白，优先使用全空音轨。',
 '台词配音':'输入台词和表演要求，生成对白。','参考音色':'用 1–6 段样音指定角色声音。','看图配音':'参考角色图片生成台词。','视频配声':'按画面节奏生成对白与伴随声音。','视频翻译':'将视频里的对白翻译成另一种语言。','声音拆轨':'把一段混合录音拆成所需的音轨。',
 '连接与设置':'配置 API 密钥，或运行免费的本机回填测试。','绑定播放头':'记住此刻的播放头，生成结果从这里回填。','绑定选中片段':'用当前选中片段的起点作为回填位置。','绑定入点与出点':'记住时间线上 I 到 O 之间的范围。',
 '从电脑导入参考素材':'选择本机声音或图片，点击生成时发送给模型。','从电脑导入视频':'选择 MP4 或 MOV。点击生成时自动上传。','从时间线抓取声音':'选择音轨，抓播放头下的片段，或整轨批量抓取。','从时间线抓取视频':'选择视频轨，抓当前镜头或整轨镜头，带关联原声。',
 '从达芬奇媒体池选取':'使用媒体池里当前选中的源文件。','提取绑定范围的混合声音':'导出 I/O 或选中范围的整段混音。','将绑定范围导出为参考视频':'将已绑定的 I/O 或片段范围导出为参考视频。',
 '回填到原剪点':'将本次结果按原剪点放到独立音轨。','重新下载已有结果':'重取已生成的文件，不再提交生成。','打开结果目录':'在文件管理器中打开所有生成结果。',
 '生成':'提交一次云端生成，使用你的账号计费。','抓取所选':'把勾选的片段分别保存到本机素材列表。'
};
let tipTimer=0,tipButton=null, nativeTitle='';
// 提示层只增删自己的描述，保留回填按钮本身关联的落点说明。
function tooltipRelation(b,show){
 const ids=new Set((b.getAttribute('aria-describedby')||'').split(/\s+/).filter(Boolean));
 if(show)ids.add('iconTip');else ids.delete('iconTip');
 if(ids.size)b.setAttribute('aria-describedby',[...ids].join(' '));else b.removeAttribute('aria-describedby');
}
function hideTip(){
 clearTimeout(tipTimer);
 if(tipButton){
   tooltipRelation(tipButton,false);
   if(nativeTitle&&!tipButton.hasAttribute('title'))tipButton.title=nativeTitle;
 }
 nativeTitle='';tipButton=null;if(tip.matches(':popover-open'))tip.hidePopover();
}
function targetButton(e){return e.target?.closest?.('button,[data-disabled-reason]');}
function reasonFor(control){
 if(!control.disabled&&control.getAttribute('aria-disabled')!=='true')return '';
 if(control.dataset.disabledReason)return control.dataset.disabledReason;
 if(control.id==='el-cloud')return state.eleven?.hasKey?'正在读取账号声音。':'请先配置 ElevenLabs 密钥。';
 if(control.classList.contains('keyVerify'))return '请先输入密钥，或等待正在进行的验证结束。';
 if(control.id==='clearStorage')return '目前没有可移除的存储配置。';
 if(working||state.busy)return '请等待当前操作完成。';
 return '';
}
function scheduleTip(b,keyboard=false){
 hideTip();if(!b)return;
 const reason=reasonFor(b);
 if(!b.querySelector('svg')&&!b.title&&!b.dataset.hint&&!reason)return;
 const label=b.getAttribute('aria-label')||b.dataset.hint||b.title||b.textContent.trim();
 if(!label)return;
 const description=reason||tips[label]||b.dataset.hint||b.title;
 tipButton=b;nativeTitle=b.title;if(nativeTitle)b.removeAttribute('title');
 tipTimer=setTimeout(()=>{
   if(!b.isConnected||b!==tipButton)return;
   tip.textContent=description&&description!==label?label+' · '+description:label;
   tip.showPopover();tooltipRelation(b,true);
   const box=b.getBoundingClientRect(),w=tip.offsetWidth,h=tip.offsetHeight;
   tip.style.left=Math.min(innerWidth-w-6,Math.max(6,box.left+(box.width-w)/2))+'px';
   tip.style.top=(box.bottom+h+10<=innerHeight?box.bottom+6:Math.max(4,box.top-h-6))+'px';
 },keyboard?25:180);
}
document.addEventListener('pointerover',e=>{const b=targetButton(e);if(b&&b!==tipButton)scheduleTip(b);});
document.addEventListener('pointerout',e=>{if(tipButton&&!tipButton.contains(e.relatedTarget))hideTip();});
document.addEventListener('focusin',e=>{const b=targetButton(e);if(b)scheduleTip(b,true);});
document.addEventListener('focusout',hideTip);document.addEventListener('pointerdown',hideTip);
document.addEventListener('scroll',hideTip,true);
document.addEventListener('keydown',e=>{if(e.key==='Escape')hideTip();});
window.addEventListener('blur',hideTip);window.addEventListener('resize',hideTip);

const cap=$('#captureDialog');let sourceKind='audio',preview=null,serial=0,dialogSerial=0,grabbing=false,choosing=false,stopRequested=false;
function grabNote(text){$('#grabStatus').textContent=text;}
const grabMeter=el('div','task-progress-bar');
grabMeter.setAttribute('role','progressbar');grabMeter.setAttribute('aria-label','时间线抓取进度');
grabMeter.append(el('span'));grabMeter.hidden=true;
cap.querySelector('.grabActions').after(grabMeter);
function drawCaptureProgress(current){
 const active=grabbing&&cap.open;
 grabMeter.hidden=!active;
 const stop=$('#stopGrab');stop.hidden=!(active&&current.capturing);
 stop.disabled=stopRequested;
 if(!active)return;
 const fraction=current.capturing?current.progress?.value:null;
 const percent=Number.isFinite(fraction)?Math.round(fraction*100):null;
 grabMeter.classList.toggle('is-indeterminate',percent===null);
 if(percent===null){
   grabMeter.removeAttribute('aria-valuenow');grabMeter.firstChild.style.removeProperty('width');
 }else{
   grabMeter.setAttribute('aria-valuenow',String(percent));grabMeter.firstChild.style.width=percent+'%';
 }
 const phase=current.capturing&&current.phase?current.phase:'正在准备抓取…';
 grabNote(stopRequested?'正在完成当前片段，之后停止。':phase+(percent===null?'':' · '+percent+'%'));
}
window.drawCaptureProgress=drawCaptureProgress;
function captureSelection(){
 const selected=all('#candidates input:checked').length;
 const run=$('#runGrab');
 run.disabled=grabbing||!preview||!selected;
 run.dataset.disabledReason=grabbing?'正在抓取所选片段。':!preview?'请先读取时间线上的片段。':!selected?'请勾选需要抓取的片段。':'';
 // 保留按钮已有的图标与无障碍名称。
 let count=run.querySelector('.selection-count');
 if(!count){count=el('span','selection-count');count.setAttribute('aria-hidden','true');run.append(count);}
 count.textContent=selected?'（'+selected+'）':'';
}
$('#candidates').addEventListener('change',()=>{
 captureSelection();
 const selected=all('#candidates input:checked').length;
 grabNote(selected?'已选择 '+selected+' / '+(preview?.clips.length||0)+' 个片段':'请勾选需要抓取的片段。');
});
$('#localVideo').onclick=()=>action(async()=>{const original=mode,a=await rpc('pickVideo');if(!a)return;if(original===mode)setVideo(a);else drafts[original].exported=a;});
async function chooseCapture(row,bind){
 if(choosing)return;
 const targetMode=mode, session=dialogSerial;
 const d=drafts[targetMode],multi=['voice','video'].includes(targetMode);
 if(row.kind==='audio'&&multi&&d.assets.length>=6)throw Error('已选六个样音，请先移除一个');
 choosing=true;
 try{
   const asset=await rpc('useCapture',{id:row.id,bind});
   if(row.kind==='video'){
     if(mode===targetMode)setVideo(asset);else d.exported=asset;
   }else await addAssets([asset],targetMode);
   if(cap.open&&session===dialogSerial)cap.close();
   await refresh();feedback('已采用 '+row.name+(bind?'，回填已绑定原剪点':'，保留当前回填位置'));
 }finally{choosing=false;}
}
async function drawLibrary(session=dialogSerial){
 const kind=sourceKind, rows=(await rpc('captures')).filter(r=>r.kind===kind);
 if(!cap.open||session!==dialogSerial)return;
 const box=$('#capturedList');box.replaceChildren();
 if(!rows.length)return;
 box.append(el('h3','','已抓取 · '+rows.length));
 for(const r of rows){
   const row=el('div','libraryRow'),title=el('span','',r.name+' · '+(r.kind==='audio'?'A':'V')+r.track[1]+' · '+r.start+' 帧 · '+r.duration.toFixed(1)+' s');
   title.title=r.timeline;const actions=el('div');
   actions.append(button('head','采用并绑定原剪点',()=>grabAction(()=>chooseCapture(r,true))));
   if(r.kind==='audio'&&['voice','video'].includes(mode))actions.append(button('file','加入参考音色，保持当前回填位置',()=>grabAction(()=>chooseCapture(r,false))));
   row.append(title,actions);box.append(row);
 }
}
async function grabAction(fn){try{return await fn();}catch(e){grabNote(e.message);feedback(e.message,true);}}
async function scan(reloadTracks=false){
 const request=++serial, kind=sourceKind, track=$('#trackSelect');
 preview=null;$('#candidates').replaceChildren();captureSelection();
 const current=()=>request===serial&&cap.open;
 try{
   if(reloadTracks){
     grabNote('正在读取轨道…');
     const data=await rpc('tracks',{kind});
     if(!current())return;
     const selected=track.value;
     track.replaceChildren(...data.tracks.map(t=>new Option((kind==='audio'?'A':'V')+t.index+' · '+t.name,String(t.index))));
     if([...track.options].some(o=>o.value===selected))track.value=selected;
   }
   if(!track.value){grabNote('没有可用轨道，请在达芬奇添加轨道后点击刷新。');return;}
   grabNote('正在读取剪点…');
   const plan=await rpc('scan',{kind,index:Number(track.value),scope:$('#grabScope').value});
   if(!current())return;
   preview=plan;
   for(const c of plan.clips){
     const label=el('label','grabCandidate'),check=el('input');check.type='checkbox';check.value=c.id;check.checked=true;check.setAttribute('aria-label','抓取 '+c.name);
     label.append(check,document.createTextNode(c.name+' · '+c.start+' 帧 · '+c.duration.toFixed(1)+' s'));$('#candidates').append(label);
   }
   captureSelection();grabNote(plan.clips.length?'已选择 '+plan.clips.length+' 个片段':'此处没有启用的片段，可换轨或移动播放头');
 }catch(error){
   // 只有最新的读取能改动窗口。快速切轨时忽略先前请求迟到的响应或错误。
   if(current())throw error;
 }
}
async function openSource(kind){
 sourceKind=kind;++dialogSerial;
 $('#grabTitle').textContent=kind==='audio'?'从时间线抓取声音':'从时间线抓取视频';
 for(const id of ['captureErrors','candidates','trackSelect','capturedList'])$('#'+id).replaceChildren();
 $('#grabScope').value='head';cap.showModal();
 await Promise.all([scan(true),drawLibrary()]);
}
$('#timelineAudio').onclick=()=>grabAction(()=>openSource('audio'));$('#timelineVideo').onclick=()=>grabAction(()=>openSource('video'));
$('#scan').onclick=()=>grabAction(()=>scan(true));$('#trackSelect').onchange=()=>grabAction(()=>scan());$('#grabScope').onchange=()=>grabAction(()=>scan());
cap.addEventListener('close',()=>{++serial;++dialogSerial;preview=null;hideTip();});
$('#stopGrab').onclick=()=>grabAction(async()=>{
 if(stopRequested)return;
 stopRequested=true;drawCaptureProgress(state);
 try{await rpc('stopCapture');}catch(error){stopRequested=false;drawCaptureProgress(state);throw error;}
});
cap.addEventListener('cancel',e=>{if(grabbing||choosing)e.preventDefault();});
cap.querySelector('form').addEventListener('submit',e=>{if(grabbing||choosing)e.preventDefault();});
$('#runGrab').onclick=()=>grabAction(async()=>{
 if(grabbing||!preview)return;
 const ids=all('#candidates input:checked').map(c=>c.value);if(!ids.length)throw Error('请勾选需要抓取的片段');
 grabbing=true;stopRequested=false;$('#captureErrors').replaceChildren();captureSelection();drawCaptureProgress(state);
 const frozen=all('#candidates input, #capturedList button, #scan, #trackSelect, #grabScope');
 frozen.forEach(control=>control.disabled=true);
 try{
   const r=await rpc('grab',{planId:preview.id,ids,role:sourceKind==='audio'&&['voice','video'].includes(mode)?'voice':sourceKind});
   const ok=r.results.filter(x=>x.ok),bad=r.results.filter(x=>!x.ok);
   await drawLibrary();
   for(const e of bad)$('#captureErrors').append(el('p','',e.name+' · '+e.error));
   const msg='已抓取 '+ok.length+' / '+r.total+' 段'+(bad.length?'，'+bad.length+' 段未成功':'')+(r.remaining?'，余下 '+r.remaining+' 段待抓取':'');
   grabNote(msg);feedback(msg,!!bad.length);
   if(r.total===1&&ok.length===1)await chooseCapture({id:ok[0].id,name:ok[0].name,kind:sourceKind},true);
 }finally{grabbing=false;stopRequested=false;drawCaptureProgress(state);frozen.forEach(control=>control.disabled=false);captureSelection();}
});
