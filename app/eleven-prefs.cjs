'use strict';
const fs=require('node:fs'),path=require('node:path');
const {atomic}=require('./store.cjs'),{ensure}=require('./provider.cjs');

class ElevenPrefs {
  constructor(dir,vault,env=process.env){
    this.vault=vault;this.env=env;
    this.keyFile=path.join(dir,'eleven-credential.json');
    this.voicesFile=path.join(dir,'eleven-voices.json');
    this.voices=fs.existsSync(this.voicesFile)?JSON.parse(fs.readFileSync(this.voicesFile,'utf8')):[];
  }
  state(){
    const keySource=fs.existsSync(this.keyFile)?'stored':this.env.ELEVENLABS_API_KEY?'env':'';
    return {hasKey:!!keySource,keySource,voices:this.voices};
  }
  key(){
    if(fs.existsSync(this.keyFile))return this.vault.unpack(JSON.parse(fs.readFileSync(this.keyFile,'utf8')));
    ensure(this.env.ELEVENLABS_API_KEY,'请先在设置中保存 ElevenLabs 密钥');
    return this.env.ELEVENLABS_API_KEY.trim();
  }
  setKey(value){
    ensure(typeof value==='string'&&value.trim().length>=12&&value.length<4096&&!/\s/.test(value.trim()),'请检查 ElevenLabs API Key 的格式');
    atomic(this.keyFile,this.vault.pack(value.trim()));
  }
  forgetKey(){fs.rmSync(this.keyFile,{force:true});}
  saveVoice({id,name,icon}){
    ensure(typeof id==='string'&&/^[\w-]{1,128}$/.test(id),'声音 ID 只能包含字母、数字、下划线或短横线');
    ensure(typeof name==='string'&&name.trim()&&Array.from(name).length<=60,'角色名称需要 1 至 60 字');
    ensure(typeof icon==='string'&&icon.trim()&&Array.from(icon).length<=16&&!/[\x00-\x1f\x7f]/.test(icon),'请选择一个角色图标');
    const voice={id,name:name.trim(),icon:icon.trim()};
    const next=this.voices.filter(x=>x.id!==id);
    ensure(next.length<300,'最多可存 300 个角色');
    const index=this.voices.findIndex(x=>x.id===id);
    next.splice(index<0?next.length:index,0,voice);
    atomic(this.voicesFile,next);this.voices=next;
  }
  removeVoice(id){const next=this.voices.filter(x=>x.id!==id);atomic(this.voicesFile,next);this.voices=next;}
}
module.exports={ElevenPrefs};
