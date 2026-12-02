'use strict';
const https = require('node:https');
const fs = require('node:fs');
const {getSeedSite} = require('./seed-sites.cjs');
const modes = ['text','voice','image','video','translate','stems'];
const languages = 'zh en ja ko de fr pt-BR th id vi ms fil it ru nl pl tr sv es-ES es-MX ar pt-PT fi da no cs hu el ro hi'.split(' ');
function ensure(ok, message) { if (!ok) throw Error(message); }
function videoURL(raw) {
  let url;
  try { url = new URL(raw); } catch { throw Error('请填写云端可读取的视频 HTTPS 或 tos:// 地址'); }
  const tos = url.protocol === 'tos:' && /^[a-z0-9][a-z0-9.-]+[a-z0-9]$/.test(url.hostname) && url.pathname.length > 1 && !url.search;
  ensure((tos || url.protocol === 'https:') && !url.username && !url.password && !url.hash, '视频地址格式无效');
  return url.href;
}
function build(input, assets, site = 'sg') {
  const config = getSeedSite(site);
  const {mode, prompt = '', refs = [], source, language, video, subtitles} = input;
  ensure(modes.includes(mode), '请选择任务');
  const content = [];
  if (mode !== 'translate') {
    ensure(typeof prompt === 'string' && prompt.trim(), mode === 'stems' ? '请描述需要拆出的声音' : '请填写台词与表演说明');
    if (mode==='voice' || mode==='video') ensure(!/【待选音色 · [^】]*】/u.test(prompt),'台词里有尚未指定的样音，请重新选择角色声音');
    // 本地角色按钮插入 @audio1。北京站官方示例用 @音频1，发送前统一编号写法。
    const text = site === 'cn' && (mode === 'voice' || mode === 'video')
      ? prompt.trim().replace(/@audio(\d+)/gi, '@音频$1') : prompt.trim();
    if (site === 'cn') ensure(Array.from(text).length <= 10000, '火山方舟的提示词最多支持 10000 个字符，请缩短后重试');
    content.push({type:'text',text});
  }
  ensure(Array.isArray(refs) && refs.length <= 6, '最多支持六个参考音色');
  function media(id, type, role) {
    const asset = assets.get(id);
    ensure(asset && asset.kind === type, '请重新选择参考素材');
    const stat = fs.statSync(asset.path);
    ensure(asset.size === stat.size && asset.mtime === stat.mtimeMs, '素材选择后已改变，请重新选择');
    const separation = role === 'separate_audio';
    const limit = type === 'image' ? (site === 'cn' ? 10000000 : 9999999) : separation ? 90000000 : 15000000;
    ensure(stat.size <= limit && (site === 'cn' || stat.size < 47998000), '素材超过请求上限，请缩短或压缩后再选');
    if (type === 'audio') ensure(asset.duration >= 2 && asset.duration <= (separation ? 360 : 30) && [1,2].includes(asset.channels), separation?'拆轨需要 2–360 秒的单声道或立体声录音':'样音需要 2–30 秒的单声道或立体声录音');
    if (type === 'image') ensure([asset.width,asset.height].every(n=>n>=300&&n<=6000) && asset.width/asset.height>=0.4 && asset.width/asset.height<=2.5, '图片尺寸或宽高比超出范围');
    const data = 'data:'+asset.mime+';base64,'+fs.readFileSync(asset.path).toString('base64');
    content.push({type:type+'_url',[type+'_url']:{url:data},role});
  }
  if (mode === 'voice' || mode === 'video') for (const id of refs) media(id,'audio','reference_audio');
  if (mode === 'voice') ensure(refs.length, '请添加至少一段参考音色');
  if (mode !== 'translate') for (const tag of prompt.matchAll(site === 'cn' ? /@(?:audio|音频)(\d+)/gi : /@audio(\d+)/gi)) ensure(+tag[1]>=1 && +tag[1]<=refs.length && ['voice','video'].includes(mode),'台词中的 @audio 编号没有对应样音');
  if (mode === 'image') media(source,'image','reference_image');
  if (mode === 'video' || mode === 'translate') content.push({type:'video_url',video_url:{url:videoURL(video)},role:mode==='translate'?'dubbing_video':'reference_video'});
  if (mode === 'stems') media(source,'audio','separate_audio');
  const body = {model:config.model,content,output_format:'wav',audio_config:{sample_rate:48000}};
  if (!['stems','translate'].includes(mode)) Object.assign(body.audio_config,{speech_rate:0,loudness_rate:0,pitch_rate:0});
  if (mode==='translate') {
    ensure(languages.includes(language),'请选择目标语言');
    body.dubbing_config={target_language:language};
  }
  if (subtitles && (site !== 'cn' || mode !== 'stems')) body.include=mode==='translate'?['subtitles.srt','subtitles_source.srt']:['subtitles.srt'];
  ensure(Buffer.byteLength(JSON.stringify(body))<=config.maxRequestMB * 1000000,'请求超过 '+config.maxRequestMB+' MB，请减少或缩短素材');
  return body;
}
async function post(body,key,signal,site = 'sg') {
  const config = getSeedSite(site);
  ensure(body?.model === config.model, '请求中的模型和当前地区不一致，请重新生成');
  const data=JSON.stringify(body);
  return new Promise((resolve,reject)=>{
    // 同步计费接口只发送一次。断线后无法确定云端状态，禁止网络层自动重试。
    const req=https.request(config.base + '/contents/generations',{method:'POST',signal,headers:{Authorization:'Bearer '+key,'Content-Type':'application/json','Content-Length':Buffer.byteLength(data)}},res=>{
      const chunks=[];let length=0;
      res.on('data',b=>{length+=b.length;if(length>4000000)res.destroy(Error('模型响应过大'));else chunks.push(b);});
      res.on('error',reject);
      res.on('end',()=>{
        const code=res.statusCode;
        const messages={401:'密钥无效，请检查'+config.label+'的 API Key',403:'该密钥无权调用模型，请检查模型开通状态、项目权限和 IP 白名单',404:'请确认当前项目已开通该地区的 Seed Audio 1.5 模型',429:'达到账号限额，请检查额度或并发'};
        if(code<200||code>=300){
          // 只显示供应商的错误代号。原始正文可能包含项目地址、素材链接或用户台词。
          let reason='';
          try{
            const errorCode=JSON.parse(Buffer.concat(chunks)).error?.code;
            if(typeof errorCode==='string' && /^[A-Za-z][A-Za-z0-9_.-]{0,79}$/.test(errorCode) && !key.includes(errorCode))reason=errorCode;
          }catch{}
          const hints={AccountOverdueError:'账号欠费或余额不足，请在火山方舟检查余额',ModelNotOpen:'请在控制台开通此模型'};
          const error=Error('HTTP '+code+(reason?' · '+reason:'')+' · '+(Object.hasOwn(hints,reason)?hints[reason]:messages[code]||'服务端未返回成功，请检查控制台记录'));
          if([400,401,403,404,422,429].includes(code))error.rejected=true;
          return reject(error);
        }
        try{const response=JSON.parse(Buffer.concat(chunks));ensure(response.id&&Array.isArray(response.content?.audios)&&response.content.audios.length,'响应中缺少音轨，请在控制台核对本次生成');resolve(response);}catch(e){reject(e);}
      });
    });
    req.on('error',reject);req.setTimeout(20*60000,()=>req.destroy(Error('等待超时，请先核对云端账单')));req.end(data);
  });
}
function artifacts(response) {
  const list=response.content.audios.map((track,i)=>({kind:'audio',name:String(track?.description||track?.type||('音轨 '+(i+1))).slice(0,90),url:track?.url}));
  for (const [field,name] of [['subtitles','目标字幕'],['subtitles_source','原语字幕']]) {
    for (const sub of response.content[field]||[]) if(sub?.format==='srt')list.push({kind:'subtitle',name,url:sub.url});
  }
  return list;
}
module.exports={build,post,artifacts,ensure,languages,videoURL};
