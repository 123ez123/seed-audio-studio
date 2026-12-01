const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {ensure}=require('./provider.cjs'),{atomic}=require('./store.cjs');
class Captures{
 constructor(dir,jobs){
    this.file=path.join(dir,'captures.json');this.jobs=jobs;
    this.rows=fs.existsSync(this.file)?JSON.parse(fs.readFileSync(this.file,'utf8')):[];this.plan=null;this.scanSerial=0;this.stopping=false;this.active=false;
 }
 async tracks(kind){
    ensure(['audio','video'].includes(kind),'附加类型无效');const h=this.jobs.host;ensure(h,'达芬奇未连接');
    const b=await h.capture('head'),{t}=await h.ctx(),tracks=[];
    for(let i=1;i<=await t.GetTrackCount(kind);i++)tracks.push({index:i,name:await t.GetTrackName(kind,i)});
    return {binding:b,tracks};
 }
 async preview({kind,index,scope}){
    const h=this.jobs.host;ensure(['head','track'].includes(scope),'请选择抓取方式');ensure(['audio','video'].includes(kind)&&Number.isInteger(index)&&index>=1,'请选择轨道');
    const request=++this.scanSerial;this.plan=null;
    const b=await h.capture('head'),{t}=await h.check(b);
    const clips=Object.values(await t.SeedTrackSnapshot(kind,index)||{}).filter(s=>s.enabled&&(scope==='track'||s.start<=b.start&&s.finish>b.start)).sort((a,b)=>a.start-b.start);
    // 同一轨同一帧若落在多个剪点的重叠处，列表允许显式选择，不猜测用户想要哪一条。
    // 切轨时慢请求可能更晚返回，只让最新请求成为可执行的抓取计划。
    const id=crypto.randomUUID();if(request===this.scanSerial)this.plan={id,b,clips,kind};
    return {id,clips:clips.map(s=>({id:s.id,name:s.name,start:s.start,end:s.finish,duration:(s.finish-s.start)/b.fps})),head:b.start};
 }
 async run({planId,ids,role}){
   return this.jobs.lock('准备抓取',async()=>{
     const plan=this.plan;ensure(plan?.id===planId&&Array.isArray(ids)&&ids.length,'请先预览并选择片段');
     const selection=plan.clips.filter(c=>ids.includes(c.id));ensure(selection.length===new Set(ids).size,'预览已变化，请重新读取');
     this.active=true;this.stopping=false;const results=[];
     try{
       for(const [i,clip] of selection.entries()){
         if(this.stopping)break;
         const binding={...plan.b,kind:'clip',start:clip.start,end:clip.finish,clipId:clip.id,clipName:clip.name,track:[plan.kind,clip.index],signature:clip};
         const prefix='抓取 '+(i+1)+' / '+selection.length+' · '+clip.name;this.jobs.setPhase(prefix);
         try{
           await this.jobs.host.check(binding);
           const seconds=(clip.finish-clip.start)/binding.fps;
           ensure(seconds>=(plan.kind==='video'?4:2)&&seconds<=(role==='voice'?30:360),'时长超出本模式范围');
           const id=crypto.randomUUID();
           const file=await this.jobs.host.exportRange(binding,plan.kind,path.join(this.jobs.output,'抓取',id),pct=>this.jobs.setPhase(prefix,typeof pct==='number'?pct/100:null),clip);
           const row={id,kind:plan.kind,file,name:clip.name,binding,duration:seconds,time:Date.now()};
           this.rows.unshift(row);atomic(this.file,this.rows);results.push({id,name:clip.name,ok:true});
         }catch(e){results.push({name:clip.name,ok:false,error:e.message});if(/请切回|连接已|连接超时/.test(e.message))break;}
       }
       return {results,total:selection.length,remaining:selection.length-results.length};
     }finally{this.active=false;this.stopping=false;}
   });
 }
 list(){return this.rows.map(({id,kind,name,binding,duration})=>({id,kind,name,start:binding.start,track:binding.track,timeline:binding.timeline,duration}));}
 get(id){const row=this.rows.find(r=>r.id===id);ensure(row&&fs.existsSync(row.file),'抓取文件已移动，请重新抓取');return row;}
}
module.exports={Captures};
