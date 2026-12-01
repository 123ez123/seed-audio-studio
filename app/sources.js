'use strict';
// 用窗口内的提示层处理鼠标和键盘。系统 title 的显示延迟取决于操作系统，弹窗内也可能被遮住。
const tip=$('#iconTip');
const tips={
 '台词配音':'输入台词和表演要求，生成对白。','参考音色':'用 1–6 段样音指定角色声音。','看图配音':'参考角色图片生成台词。','视频配声':'按画面节奏生成对白与伴随声音。','视频翻译':'将视频里的对白翻译成另一种语言。','声音拆轨':'把一段混合录音拆成所需的音轨。',
 '连接与设置':'配置 API 密钥，或运行免费的本机回填测试。','绑定播放头':'记住此刻的播放头，生成结果从这里回填。','绑定选中片段':'用当前选中片段的起点作为回填位置。','绑定入点与出点':'记住时间线上 I 到 O 之间的范围。',
 '从电脑导入参考素材':'选择本机声音或图片，点击生成时发送给模型。','从电脑导入视频':'选择 MP4 或 MOV。点击生成时自动上传。','从时间线抓取声音':'选择音轨，抓播放头下的片段，或整轨批量抓取。','从时间线抓取视频':'选择视频轨，抓当前镜头或整轨镜头，带关联原声。',
 '从达芬奇媒体池选取':'使用媒体池里当前选中的源文件。','提取绑定范围的混合声音':'导出 I/O 或选中范围的整段混音。','将绑定范围导出为参考视频':'将已绑定的 I/O 或片段范围导出为参考视频。',
 '回填到原剪点':'将本次结果按原剪点放到独立音轨。','重新下载已有结果':'重取已生成的文件，不再提交生成。','打开结果目录':'在文件管理器中打开所有生成结果。',
 '生成':'提交一次云端生成，使用你的账号计费。','抓取所选':'把勾选的片段分别保存到本机素材列表。'
};
let tipTimer=0,tipButton=null;
function hideTip(){clearTimeout(tipTimer);tipButton?.removeAttribute('aria-describedby');tipButton=null;if(tip.matches(':popover-open'))tip.hidePopover();}
function targetButton(e){return e.target?.closest?.('button');}
function scheduleTip(b,keyboard=false){
 if(!b||!b.querySelector('svg'))return;hideTip();tipButton=b;
 const label=b.getAttribute('aria-label')||b.dataset.hint||b.title||b.textContent.trim();
 if(!label)return;b.dataset.hint=label;b.removeAttribute('title');
 tipTimer=setTimeout(()=>{
   if(!b.isConnected||b!==tipButton)return;
   tip.textContent=tips[label]?label+' · '+tips[label]:label;tip.showPopover();b.setAttribute('aria-describedby','iconTip');
   const box=b.getBoundingClientRect(),w=tip.offsetWidth,h=tip.offsetHeight;
   tip.style.left=Math.min(innerWidth-w-6,Math.max(6,box.left+(box.width-w)/2))+'px';
   tip.style.top=(box.bottom+h+10<=innerHeight?box.bottom+6:Math.max(4,box.top-h-6))+'px';
 },keyboard?25:180);
}
document.addEventListener('pointerover',e=>{const b=targetButton(e);if(b&&b!==tipButton)scheduleTip(b);});
document.addEventListener('pointerout',e=>{if(tipButton&&!tipButton.contains(e.relatedTarget))hideTip();});
document.addEventListener('focusin',e=>{const b=targetButton(e);if(b)scheduleTip(b,true);});
document.addEventListener('focusout',hideTip);document.addEventListener('pointerdown',hideTip);
document.addEventListener('keydown',e=>{if(e.key==='Escape')hideTip();});window.addEventListener('blur',hideTip);
const cap=$('#captureDialog');let sourceKind='audio',preview=null,serial=0,grabbing=false;
function grabNote(text){$('#grabStatus').textContent=text;}
$('#localVideo').onclick=()=>action(async()=>{const original=mode,a=await rpc('pickVideo');if(!a)return;if(original===mode)setVideo(a);else drafts[original].exported=a;});
async function chooseCapture(row,bind){
 const d=drafts[mode],multi=['voice','video'].includes(mode);
 if(row.kind==='audio'&&multi&&d.assets.length>=6)throw Error('已选六个样音，请先移除一个');
 const asset=await rpc('useCapture',{id:row.id,bind});
 if(row.kind==='video')setVideo(asset);
 else{if(!multi)d.assets=[];await addAssets([asset]);}
 cap.close();await refresh();feedback('已采用 '+row.name+(bind?'，回填已绑定原剪点':'，保留当前回填位置'));
}
async function drawLibrary(){
 const rows=(await rpc('captures')).filter(r=>r.kind===sourceKind),box=$('#capturedList');box.replaceChildren();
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
async function scan(){
 const id=++serial;preview=null;$('#runGrab').disabled=true;$('#candidates').replaceChildren();
 if(!$('#trackSelect').value){grabNote('时间线上没有这种轨道');return;}
 grabNote('正在读取剪点…');
 const plan=await rpc('scan',{kind:sourceKind,index:Number($('#trackSelect').value),scope:$('#grabScope').value});
 if(id!==serial)return;preview=plan;
 for(const c of plan.clips){
   const label=el('label','grabCandidate'),check=el('input');check.type='checkbox';check.value=c.id;check.checked=true;check.setAttribute('aria-label','抓取 '+c.name);
   label.append(check,document.createTextNode(c.name+' · '+c.start+' 帧 · '+c.duration.toFixed(1)+' s'));$('#candidates').append(label);
 }
 $('#runGrab').disabled=!plan.clips.length;grabNote(plan.clips.length?'已找到 '+plan.clips.length+' 个片段':'此处没有启用的片段，可换轨或移动播放头');
}
async function openSource(kind){
 sourceKind=kind;$('#grabTitle').textContent=kind==='audio'?'从时间线抓取声音':'从时间线抓取视频';$('#captureErrors').replaceChildren();$('#candidates').replaceChildren();$('#trackSelect').replaceChildren();$('#capturedList').replaceChildren();$('#runGrab').disabled=true;$('#grabScope').value='head';cap.showModal();
 const [data]=await Promise.all([rpc('tracks',{kind}),drawLibrary()]);
 for(const t of data.tracks){const o=el('option','',(kind==='audio'?'A':'V')+t.index+' · '+t.name);o.value=t.index;$('#trackSelect').append(o);}
 await scan();
}
$('#timelineAudio').onclick=()=>grabAction(()=>openSource('audio'));$('#timelineVideo').onclick=()=>grabAction(()=>openSource('video'));
$('#scan').onclick=()=>grabAction(scan);$('#trackSelect').onchange=()=>grabAction(scan);$('#grabScope').onchange=()=>grabAction(scan);
$('#stopGrab').onclick=()=>grabAction(async()=>{await rpc('stopCapture');grabNote('完成当前片段后停止');});
cap.addEventListener('cancel',e=>{if(grabbing)e.preventDefault();});
cap.querySelector('form').addEventListener('submit',e=>{if(grabbing)e.preventDefault();});
$('#runGrab').onclick=()=>grabAction(async()=>{
 if(grabbing||!preview)return;
 const ids=all('#candidates input:checked').map(c=>c.value);if(!ids.length)throw Error('请勾选需要抓取的片段');
 grabbing=true;$('#captureErrors').replaceChildren();['runGrab','scan','trackSelect','grabScope'].forEach(id=>$('#'+id).disabled=true);
 try{
   const r=await rpc('grab',{planId:preview.id,ids,role:sourceKind==='audio'&&['voice','video'].includes(mode)?'voice':sourceKind});
   const ok=r.results.filter(x=>x.ok),bad=r.results.filter(x=>!x.ok);
   await drawLibrary();
   for(const e of bad)$('#captureErrors').append(el('p','',e.name+' · '+e.error));
   const msg='已抓取 '+ok.length+' / '+r.total+' 段'+(bad.length?'，'+bad.length+' 段未成功':'')+(r.remaining?'，余下 '+r.remaining+' 段待抓取':'');
   grabNote(msg);feedback(msg,!!bad.length);
   if(r.total===1&&ok.length===1)await chooseCapture({id:ok[0].id,name:ok[0].name,kind:sourceKind},true);
 }finally{grabbing=false;$('#stopGrab').hidden=true;['runGrab','scan','trackSelect','grabScope'].forEach(id=>$('#'+id).disabled=false);}
});
