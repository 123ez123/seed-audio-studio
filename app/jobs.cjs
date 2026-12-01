const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {atomic}=require('./store.cjs'),api=require('./provider.cjs'),wave=require('./wave.cjs');
const {download}=require('./audio-download.cjs');
class Jobs{
  constructor(dir,output,secure,host,services={}){
    this.dir=dir;this.output=output;this.secure=secure;this.host=host;this.services={post:api.post,download,...services};this.assets=new Map();
    this.file=path.join(dir,'jobs.json');this.list=fs.existsSync(this.file)?JSON.parse(fs.readFileSync(this.file)):[];this.phase='';this.busy=false;
    for(const j of this.list)if(['submitting','downloading'].includes(j.state))j.state=j.receipt?'partial':'unknown';
    this.save();
  }
  save(){atomic(this.file,this.list);}
  pack(value){api.ensure(this.secure.isEncryptionAvailable(),'系统密钥库不可用');return this.secure.encryptString(value).toString('base64');}
  unpack(value){return this.secure.decryptString(Buffer.from(value,'base64'));}
  keyFile(){return path.join(this.dir,'credential.json');}
  setKey(key){api.ensure(typeof key==='string'&&key.trim().length>=8&&key.length<4096&&!/\s/.test(key.trim()),'密钥格式无效');atomic(this.keyFile(),this.pack(key.trim()));}
  state(){
    return {phase:this.phase,busy:this.busy,cancelable:!!this.controller,hasKey:fs.existsSync(this.keyFile()),output:this.output,jobs:this.list.slice().reverse().map(({id,label,binding,state,entries,error,demo,time})=>({id,label,binding,state,error,demo,time,entries:entries.map(({name,index,kind,ready,filled,duration,error})=>({name,index,kind,ready,filled,duration,error}))}))};
  }
  async lock(stage,fn){
    api.ensure(!this.busy,'正在处理上一项操作');this.busy=true;this.phase=stage;
    try{return await fn();}finally{this.phase='';this.busy=false;this.controller=null;}
  }
  cancel(){this.controller?.abort();}
  async start(input,binding,demo=false,prepareVideo=null){
    return this.lock('准备素材',async()=>{
      api.ensure(this.host&&binding,'请先绑定达芬奇时间线');await this.host.check(binding);
      let body,key;
      if(!demo){
        api.ensure(fs.existsSync(this.keyFile()),'请先在齿轮里保存新加坡 ModelArk 密钥');
        key=this.unpack(JSON.parse(fs.readFileSync(this.keyFile())));
        const transfer=prepareVideo?.();
        body=api.build(transfer?{...input,video:transfer.url}:input,this.assets);
        this.controller=new AbortController();
        // 上传前先检查台词和素材。上传成功并再次核对工程后，才记录和提交计费任务。
        if(transfer){
          this.phase='上传视频 0%';
          try{
            await transfer.upload(this.controller.signal,p=>{this.phase='上传视频 '+Math.round(p*100)+'%';});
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
      this.list.push(job);this.save();
      try{
        if(demo){
          for(const [index,hz] of [330,495].entries()){
            const file=path.join(dir,'test-'+(index+1)+'.wav');wave.tone(file,hz);job.entries.push({index,name:'测试音 '+(index+1),kind:'audio',file,ready:true,duration:2});
          }
          job.state='ready';this.save();return id;
        }
        this.phase='等待云端生成';
        const response=await this.services.post(body,key,this.controller.signal);
        const artifacts=api.artifacts(response);
        // 已计费结果先留下可恢复的加密凭据。下载失败只重取文件，不重发生成请求。
        job.receipt=this.pack(JSON.stringify(artifacts.map(a=>a.url||null)));job.generation=String(response.id);
        job.entries=artifacts.map((a,i)=>({index:i,kind:a.kind,name:a.name,file:path.join(dir,String(i+1).padStart(2,'0')+(a.kind==='audio'?'.wav':'.srt')),ready:false}));
        job.state='downloading';this.save();await this.collect(job,this.controller.signal);return id;
      }catch(e){job.state=job.receipt?'partial':'unknown';job.error=this.controller?.signal.aborted?'已停止本机等待，请先到控制台核对计费':String(e.message).replaceAll(key||'\0','***').slice(0,270);this.save();throw Error(job.error);}
    });
  }
  async collect(job,signal){
    const urls=JSON.parse(this.unpack(job.receipt));let errors=0;
    for(const e of job.entries){
      if(e.ready&&fs.existsSync(e.file))continue;
      e.ready=false;this.phase='保存文件 '+(e.index+1)+' / '+job.entries.length;
      const tmp=e.file+'.part';
      try{
        api.ensure(typeof urls[e.index]==='string','服务没有返回这一轨的下载地址');
        await this.services.download(urls[e.index],tmp,signal,{maxBytes:e.kind==='audio'?270000000:4000000});
        if(e.kind==='audio')e.duration=wave.inspect(tmp).duration;
        else api.ensure(fs.readFileSync(tmp,'utf8').includes('-->'),'下载内容没有有效字幕时间码');
        fs.renameSync(tmp,e.file);e.ready=true;delete e.error;
      }catch{errors++;e.error='下载或文件校验失败，可重取';}finally{fs.rmSync(tmp,{force:true});}
      this.save();
      if(signal.aborted)break;
    }
    job.state=!errors&&job.entries.every(e=>e.ready)?'ready':'partial';delete job.error;this.save();
  }
  find(id){const j=this.list.find(j=>j.id===id);api.ensure(j,'找不到这次任务');return j;}
  async recover(id){return this.lock('重取已有结果',async()=>{const j=this.find(id);api.ensure(j.receipt,'没有可恢复的云端结果');this.controller=new AbortController();await this.collect(j,this.controller.signal);});}
  async fill(id){
    return this.lock('回填达芬奇',async()=>{
      const j=this.find(id);api.ensure(this.host,'达芬奇未连接');await this.host.check(j.binding);
      const entries=j.entries.filter(e=>e.kind==='audio'&&e.ready);api.ensure(entries.length,'尚无可以回填的声音');let duplicates=0;
      for(const e of entries){
        api.ensure(fs.existsSync(e.file),'声音文件已被移动');e.filled=await this.host.fill(j,e);if(e.filled.duplicate)duplicates++;this.save();
      }
      return {count:entries.length,duplicates};
    });
  }
}
module.exports={Jobs};
