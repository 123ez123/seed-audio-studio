const fs=require('node:fs'),https=require('node:https');
const {remoteAddress}=require('./audio-download.cjs'),{ensure}=require('./provider.cjs');
// 只检查容器中的视频轨元数据。达芬奇偶尔报告渲染成功，却只写出声音轨。
function inspect(file){
 const fd=fs.openSync(file,'r');
 try{
   const size=fs.fstatSync(fd).size;ensure(size<=200000000,'视频超过 200 MB，请缩短范围');
   function slice(pos,len){const b=Buffer.alloc(len);ensure(fs.readSync(fd,b,0,len,pos)===len,'视频文件不完整');return b;}
   function boxes(start,end){const out=[];while(start+8<=end){const h=slice(start,8);let n=h.readUInt32BE(),off=8;if(n===1){n=Number(slice(start+8,8).readBigUInt64BE());off=16;}else if(n===0)n=end-start;ensure(n>=off&&start+n<=end,'MP4 结构无效');out.push({name:h.toString('ascii',4,8),start:start+off,end:start+n});start+=n;}return out;}
   const child=(parent,name)=>parent&&boxes(parent.start,parent.end).find(x=>x.name===name);
   const moov=child({start:0,end:size},'moov');ensure(moov,'导出未生成完整 MP4');
   for(const t of boxes(moov.start,moov.end).filter(b=>b.name==='trak')){
     const mdia=child(t,'mdia'),handler=child(mdia,'hdlr');
     if(!handler||slice(handler.start+8,4).toString()!=='vide')continue;
     const mdhd=child(mdia,'mdhd'),tkhd=child(t,'tkhd'),stsz=child(child(child(mdia,'minf'),'stbl'),'stsz');
     ensure(mdhd&&tkhd&&stsz,'视频轨元数据不完整');
     const v=slice(mdhd.start,1)[0],meta=slice(mdhd.start+(v?20:12),v?12:8),scale=meta.readUInt32BE(),seconds=(v?Number(meta.readBigUInt64BE(4)):meta.readUInt32BE(4))/scale;
     const dims=slice(tkhd.end-8,8),width=dims.readUInt32BE()/65536,height=dims.readUInt32BE(4)/65536,frames=slice(stsz.start+8,4).readUInt32BE(),fps=frames/seconds;
     ensure(frames>0&&seconds>=4-0.001&&seconds<=360.001&&fps>=11.99&&fps<=60.01,'视频轨时长或帧率超出模型要求');
     ensure(width*height>=407696&&width*height<=2086876&&width/height>=.4&&width/height<=2.5,'视频画幅超出模型要求');
     return {size,width,height,seconds,fps,frames};
   }
   throw Error('导出只有声音，没有视频轨');
 }finally{fs.closeSync(fd);}
}
async function upload(file,raw,signal,onBytes){
 const {size}=inspect(file);
 const {url,addresses}=await remoteAddress(raw,undefined,undefined,signal);signal.throwIfAborted();
 // 仅向本机签名的存储端点发送视频；ModelArk 的密钥只用于生成请求。
 const lookup=(_host,opts,done)=>{const list=addresses.filter(a=>!opts.family||a.family===opts.family);if(!list.length)return done(Error('存储地址不可用'));if(opts.all)done(null,list);else done(null,list[0].address,list[0].family);};
 await new Promise((resolve,reject)=>{
   const source=fs.createReadStream(file);
   const req=https.request(url,{method:'PUT',agent:false,lookup,signal,headers:{'content-type':file.toLowerCase().endsWith('.mov')?'video/quicktime':'video/mp4','content-length':size}},res=>{
     res.resume();res.on('error',reject);res.on('end',()=>res.statusCode>=200&&res.statusCode<300?resolve():reject(Error('存储返回 HTTP '+res.statusCode+'，请核对上传权限、有效期和 Content-Type')));
   });
   req.setTimeout(180000,()=>req.destroy(Error('上传超时')));req.on('error',reject);req.on('close',()=>source.destroy());
   let bytes=0;source.on('data',chunk=>{bytes+=chunk.length;onBytes(bytes/size);});source.on('error',err=>req.destroy(err));source.pipe(req);
 });
}
module.exports={inspect,upload};
