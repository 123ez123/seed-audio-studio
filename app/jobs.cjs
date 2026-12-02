const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {atomic}=require('./store.cjs'),api=require('./provider.cjs'),wave=require('./wave.cjs');
const {download}=require('./audio-download.cjs');
const {getSeedSite}=require('./seed-sites.cjs');
function downloadReason(error,signal) {
  // 不向界面转发系统路径、签名 URL 或供应商原始正文。只将已识别的故障换成可操作的中文说明。
  const code=String(error?.code || ''), message=String(error?.message || '');
  if(signal.aborted) return '本机下载已停止，可以继续下载剩余文件。';
  if(['ENOSPC','EDQUOT'].includes(code) || /ENOSPC|磁盘已满|空间不足/i.test(message)) return '磁盘空间不足，请清理结果目录所在磁盘，再重新下载。';
  if(['EACCES','EPERM','EROFS'].includes(code)) return '结果目录不可写，请检查目录权限后重新下载。';
  if(/HTTP (401|403|404|410)\b/.test(message)) return '云端文件链接已失效或无访问权限，请在 ModelArk 控制台核对本次结果。';
  if(/HTTP 429\b/.test(message)) return '下载请求过于频繁，请稍后重新下载。';
  if(/下载上限/.test(message)) return '文件超过本插件的单文件下载上限，请在服务控制台查看结果。';
  if(/缺少|WAV|字幕时间码/.test(message)) return '文件内容不完整或格式无效，请重新下载。';
  if(/没有返回这一轨/.test(message)) return '云端没有提供这条文件的下载地址，请在服务控制台核对。';
  if(/地址禁止|地址不合法/.test(message)) return '下载地址未通过校验，请在服务控制台核对文件来源。';
  if(/DNS|网络|timeout|超时|HTTP 5\d\d/i.test(message) || /^(?:EAI_AGAIN|ENOTFOUND|EHOSTUNREACH|ENETUNREACH|ETIMEDOUT|ECONNRESET|ECONNREFUSED|ERR_STREAM_PREMATURE_CLOSE|ABORT_ERR)$/.test(code) || error?.name==='TimeoutError') return '网络传输未完成，请检查网络后重新下载。';
  return '文件未能保存，请检查网络、磁盘和结果目录，再重新下载。';
}
class Jobs{
  constructor(dir,output,secure,host,services={}){
    this.dir=dir;this.output=output;this.secure=secure;this.host=host;this.services={post:api.post,download,...services};this.assets=new Map();
    this.file=path.join(dir,'jobs.json');this.list=fs.existsSync(this.file)?JSON.parse(fs.readFileSync(this.file)):[];this.phase='';this.busy=false;
    const voiceTakes=new Map();
    for(const j of this.list){
      if(['submitting','downloading'].includes(j.state))j.state=j.receipt?'partial':'unknown';
      // 给早期生成的录音按角色和原有顺序补版号，已经显示给剪辑师的版号保持稳定。
      if(j.provider==='eleven'&&j.take?.voiceId){
        const previous=voiceTakes.get(j.take.voiceId)||0;
        if(!Number.isInteger(j.takeNumber)||j.takeNumber<=previous)j.takeNumber=previous+1;
        voiceTakes.set(j.take.voiceId,j.takeNumber);
      }
    }
    this.save();
  }
  save(){atomic(this.file,this.list);}
  pack(value){api.ensure(this.secure.isEncryptionAvailable(),'系统密钥库不可用');return this.secure.encryptString(value).toString('base64');}
  unpack(value){return this.secure.decryptString(Buffer.from(value,'base64'));}
  keyFile(site='sg'){
    getSeedSite(site);return path.join(this.dir,site==='cn'?'credential-cn.json':'credential.json');
  }
  setKey(key,site='sg'){api.ensure(typeof key==='string'&&key.trim().length>=8&&key.length<4096&&!/\s/.test(key.trim()),'密钥格式无效');atomic(this.keyFile(site),this.pack(key.trim()));}
  state(site='sg'){
    return {phase:this.phase,progress:this.busy?{value:this.stageFraction,startedAt:this.startedAt}:null,busy:this.busy,cancelable:!!this.controller,hasKey:fs.existsSync(this.keyFile(site)),output:this.output,jobs:this.list.slice().reverse().map(({id,label,binding,state,entries,error,demo,time,provider,seedSite,take,takeNumber,characterCost})=>({id,label,binding,state,error,demo,time,provider,seedSite,take,takeNumber,characterCost,entries:entries.map(({name,index,kind,ready,filled,duration,error})=>({name,index,kind,ready,filled,duration,error}))}))};
  }
  setPhase(label,value=null){
    this.phase=label;this.stageFraction=Number.isFinite(value)?Math.min(1,Math.max(0,value)):null;
  }
  async lock(stage,fn){
    api.ensure(!this.busy,'正在处理上一项操作');this.busy=true;this.startedAt=Date.now();this.setPhase(stage);
    try{return await fn();}finally{this.phase='';this.busy=false;this.controller=null;}
  }
  cancel(){this.controller?.abort();}
  async start(input,binding,demo=false,prepareVideo=null,site='sg'){
    const siteConfig=getSeedSite(site);
    return this.lock('准备素材',async()=>{
      api.ensure(this.host&&binding,'请先绑定达芬奇时间线');await this.host.check(binding);
      let body,key;
      if(!demo){
        api.ensure(fs.existsSync(this.keyFile(site)),'请先在设置里保存'+siteConfig.label+'密钥');
        key=this.unpack(JSON.parse(fs.readFileSync(this.keyFile(site))));
        const transfer=prepareVideo?.();
        body=api.build(transfer?{...input,video:transfer.url}:input,this.assets,site);
        this.controller=new AbortController();
        // 上传前先检查台词和素材。上传成功并再次核对工程后，才记录和提交计费任务。
        if(transfer){
          this.setPhase('上传视频',0);
          try{
            await transfer.upload(this.controller.signal,p=>this.setPhase('上传视频',p));
            await this.host.check(binding);
            this.controller.signal.throwIfAborted();
          }catch(e){
            if(this.controller.signal.aborted)throw Error('视频上传已停止，本次尚未提交生成');
            throw Error('本次尚未提交生成。'+String(e.message).replace(/https?:\/\/\S+/gi,'存储服务').slice(0,160));
          }
        }
      }
      const id=crypto.randomUUID(),dir=path.join(this.output,id);
      fs.mkdirSync(dir,{recursive:true,mode:0o700});
      const label=demo?'本机双轨测试':({text:'台词配音',voice:'参考音色',image:'看图配音',video:'视频配声',translate:'视频翻译',stems:'声音拆轨'})[input.mode];
      const job={id,label,demo,time:Date.now(),binding,state:'submitting',entries:[]};
      if(!demo)job.seedSite=site;
      this.list.push(job);this.save();
      try{
        if(demo){
          for(const [index,hz] of [330,495].entries()){
            const file=path.join(dir,'test-'+(index+1)+'.wav');wave.tone(file,hz);job.entries.push({index,name:'测试音 '+(index+1),kind:'audio',file,ready:true,duration:2});
          }
          job.state='ready';this.save();return id;
        }
        this.setPhase('等待 Seed Audio 生成声音');
        const response=await this.services.post(body,key,this.controller.signal,site);
        const artifacts=api.artifacts(response);
        // 已计费结果先留下可恢复的加密凭据。下载失败只重取文件，不重发生成请求。
        job.receipt=this.pack(JSON.stringify(artifacts.map(a=>a.url||null)));job.generation=String(response.id);
        job.entries=artifacts.map((a,i)=>({index:i,kind:a.kind,name:a.name,file:path.join(dir,String(i+1).padStart(2,'0')+(a.kind==='audio'?'.wav':'.srt')),ready:false}));
        job.state='downloading';this.save();await this.collect(job,this.controller.signal);return id;
      }catch(e){job.state=job.receipt?'partial':e.rejected?'rejected':'unknown';job.error=this.controller?.signal.aborted?'已停止本机等待，请先到控制台核对计费':String(e.message).replaceAll(key||'\0','***').slice(0,270);this.save();throw Object.assign(Error(job.error),{jobId:id});}
    });
  }
  async startEleven(input,prefs){
    return this.lock('准备电影配音',async()=>{
      const eleven=require('./eleven.cjs');
      const body=eleven.buildSpeech(input),key=prefs.key();
      const archived=this.list.find(j=>j.provider==='eleven'&&j.take?.voiceId===input.voiceId)?.take;
      const voice=prefs.state().voices.find(v=>v.id===input.voiceId)||
        (archived&&{id:archived.voiceId,name:archived.voiceName,icon:'🎙️'});
      api.ensure(voice,'请先保存角色或载入一条已有的配音');
      const take={voiceId:voice.id,voiceName:voice.name,text:body.text,modelId:body.model_id,
        languageCode:body.language_code,stability:body.voice_settings?.stability,similarity:body.voice_settings?.similarity_boost};
      const id=crypto.randomUUID(),dir=path.join(this.output,id),file=path.join(dir,'dialogue.wav');
      fs.mkdirSync(dir,{recursive:true,mode:0o700});
      const takeNumber=(this.list.findLast(j=>j.provider==='eleven'&&j.take?.voiceId===voice.id)?.takeNumber||0)+1;
      const job={id,provider:'eleven',label:voice.icon+' '+voice.name,time:Date.now(),take,takeNumber,state:'submitting',entries:[]};
      this.list.push(job);this.save();this.controller=new AbortController();this.setPhase('等待 ElevenLabs 生成配音');
      try{
        const audio=await (this.services.synthesize||eleven.synthesize)(take,key,this.controller.signal,{onReceive:value=>this.setPhase('接收 ElevenLabs 音频',value)});
        this.setPhase('校验并保存 WAV');
        // 先把完整的 WAV 写入临时文件，再改名。磁盘中保留每个版本的原始采样率。
        fs.writeFileSync(file+'.part',audio.wav,{mode:0o600,flag:'wx'});
        const meta=wave.inspect(file+'.part');fs.renameSync(file+'.part',file);
        job.characterCost=audio.characterCost;job.generation=audio.requestId;
        job.entries=[{index:0,name:'对白',kind:'audio',file,ready:true,duration:meta.duration}];
        job.state='ready';this.save();return id;
      }catch(e){
        job.state=e.rejected||e.submitted===false?'rejected':'unknown';
        job.error=this.controller.signal.aborted?'已停止等待，请核对 ElevenLabs 的生成记录':String(e.message).replaceAll(key,'***').slice(0,270);
        this.save();throw Object.assign(Error(job.error),{jobId:id});
      }finally{fs.rmSync(file+'.part',{force:true});}
    });
  }
  async collect(job,signal){
    const urls=JSON.parse(this.unpack(job.receipt));
    for(const e of job.entries){
      if(e.ready&&fs.existsSync(e.file))continue;
      e.ready=false;const stage='接收文件 '+(e.index+1)+' / '+job.entries.length;this.setPhase(stage);
      const tmp=e.file+'.part';
      try{
        api.ensure(typeof urls[e.index]==='string','服务没有返回这一轨的下载地址');
        await this.services.download(urls[e.index],tmp,signal,{maxBytes:e.kind==='audio'?270000000:4000000,onProgress:value=>this.setPhase(stage,value)});
        if(e.kind==='audio')e.duration=wave.inspect(tmp).duration;
        else api.ensure(fs.readFileSync(tmp,'utf8').includes('-->'),'下载内容没有有效字幕时间码');
        fs.renameSync(tmp,e.file);e.ready=true;delete e.error;
      }catch(error){e.error=downloadReason(error,signal);}finally{fs.rmSync(tmp,{force:true});}
      this.save();
      if(signal.aborted)break;
    }
    const ready=job.entries.filter(e=>e.ready).length, total=job.entries.length;
    job.state=ready===total?'ready':'partial';delete job.error;this.save();
    return {ready,total};
  }
  find(id){const j=this.list.find(j=>j.id===id);api.ensure(j,'找不到这次任务');return j;}
  async recover(id){return this.lock('重取已有结果',async()=>{const j=this.find(id);api.ensure(j.receipt,'没有可恢复的云端结果');this.controller=new AbortController();return this.collect(j,this.controller.signal);});}
  async fill(id){
    return this.lock('回填达芬奇',async()=>{
      const j=this.find(id);api.ensure(this.host,'达芬奇未连接');if(j.provider!=='eleven')await this.host.check(j.binding);
      const entries=j.entries.filter(e=>e.kind==='audio'&&e.ready);api.ensure(entries.length,'尚无可以回填的声音');let duplicates=0;
      for(const e of entries){
        api.ensure(fs.existsSync(e.file),'声音文件已被移动');e.filled=j.provider==='eleven'?await this.host.fillEleven(j,e):await this.host.fill(j,e);if(e.filled.duplicate)duplicates++;this.save();
      }
      return {count:entries.length,duplicates,placement:entries[0]?.filled};
    });
  }
}
module.exports={Jobs};
