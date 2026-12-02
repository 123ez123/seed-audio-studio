'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {presign,VideoStorage}=require('../app/storage.cjs'),{Jobs}=require('../app/jobs.cjs'),wave=require('../app/wave.cjs');
const config={bucket:'examplebucket',accessKey:'testAK',secret:'testSK'};
const fixed=new Date('2026-12-01T14:50:14Z');
test('上传和只读签名与 TOS Python SDK 2.9.3 的固定样例一致',()=>{
 const expected={GET:'585445f1949fde8354d68f9c1b5ce2c8fec614cd21b69edf17aa05a56d20edae',PUT:'00b0c1f0c1d6ca1ca0ffb47268a8c1c74c8e2a20856001ae5ba9d1c9e6b156c6'};
 for(const method of Object.keys(expected)){
  const u=new URL(presign(config,method,'seed-audio-studio/test.mp4',fixed));
  assert.equal(u.host,'examplebucket.tos-ap-southeast-1.bytepluses.com');assert.equal(u.searchParams.get('X-Tos-Signature'),expected[method]);
 }
});
function setup(t,services={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'seed-storage-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 // 测试替身只在临时目录使用。正式的系统加密接口由 Electron 提供。
 const secure={isEncryptionAvailable:()=>true,encryptString:v=>Buffer.from(v),decryptString:v=>v.toString()};
 const jobs=new Jobs(dir,dir,secure,{check:async()=>{}},services);jobs.setKey('test-model-key');return {dir,jobs};
}
test('配置、移除和文件变更检测；选中素材时不上传',async t=>{
 const {dir,jobs}=setup(t);let uploads=0;
 const storage=new VideoStorage(dir,jobs,async()=>{uploads++;});const file=path.join(dir,'clip.mp4');fs.writeFileSync(file,'fixture');
 const s=fs.statSync(file),asset={file,size:s.size,modified:s.mtimeMs};
 assert.throws(()=>storage.prepare(asset),/配置/);assert.throws(()=>storage.save({...config,bucket:'https://example.com'}),/桶名称/);
 storage.save(config);const transfer=storage.prepare(asset);assert.equal(uploads,0);assert(!transfer.url.includes('testSK'));
 await transfer.upload(new AbortController().signal,()=>{});assert.equal(uploads,1);fs.appendFileSync(file,'changed');assert.throws(()=>storage.prepare(asset),/改变/);
 storage.clear();assert.equal(storage.configured(),false);
});
test('无效输入、存储拒绝、上传取消均未提交模型',async t=>{
 let posts=0,uploads=0;const {jobs}=setup(t,{post:async()=>{posts++;}});
 const binding={start:0},input={mode:'video',prompt:'雨声'},url='https://example.com/movie.mp4';
 const fail=()=>({url,upload:async()=>{uploads++;throw Error('存储返回 HTTP 403');}});
 await assert.rejects(jobs.start({...input,prompt:''},binding,false,fail),/填写/);assert.equal(uploads,0);
 await assert.rejects(jobs.start(input,binding,false,fail),/尚未提交生成.*403/);
 let started;const ready=new Promise(r=>started=r);
 const work=jobs.start(input,binding,false,()=>({url,upload:signal=>new Promise((_,reject)=>{started();signal.addEventListener('abort',()=>reject(Error('stop')));})}));
 await ready;jobs.cancel();await assert.rejects(work,/尚未提交生成/);assert.equal(posts,0);assert.equal(jobs.list.length,0);
});
for(const mode of ['video','translate'])test(mode+' 上传后只提交一次，模型读取本机签名地址',async t=>{
 const events=[],url='https://example.com/read-only';
 const {jobs}=setup(t,{post:async body=>{events.push('post');assert.equal(body.content.find(x=>x.type==='video_url').video_url.url,url);
 return {id:'fixture',content:{audios:[{url:'https://example.com/sound'}]}};},download:async(_,file)=>wave.tone(file,330)});
 jobs.host.check=async()=>events.push('check');
 const id=await jobs.start({mode,prompt:'镜头内的脚步声',language:'zh',video:'https://example.com/unused'},{start:0},false,()=>({url,upload:async()=>events.push('upload')}));
 assert.deepEqual(events,['check','upload','check','post']);assert.equal(jobs.find(id).state,'ready');
});

test('北京桶的读取和上传签名与 TOS Python SDK 2.9.3 离线计算值一致',()=>{
 const expected={
  GET:'04f8a05a379166984f446f44c95e0331152a577009ce37946ba90878de3c5519',
  PUT:'fc5004a9b1079d6124383e39978863a71fd30fd258aff63264f8664d867fc0fa'
 };
 for(const [method,signature] of Object.entries(expected)){
  const u=new URL(presign(config,method,'seed-audio-studio/test.mp4',fixed,3600,'cn'));
  assert.equal(u.host,'examplebucket.tos-cn-beijing.volces.com');
  assert.equal(u.searchParams.get('X-Tos-Credential'),'testAK/20261201/cn-beijing/tos/request');
  assert.equal(u.searchParams.get('X-Tos-Signature'),signature);
 }
});

test('北京和海外各自保存、签名及移除存储凭据，海外沿用旧文件',async t=>{
 const {dir,jobs}=setup(t),uploads=[];
 // 模拟升级前保存在旧文件名中的海外桶，上传替身只记录地址。
 fs.writeFileSync(path.join(dir,'video-storage.json'),JSON.stringify(jobs.pack(JSON.stringify(config))));
 const sg=new VideoStorage(dir,jobs,async(_,url)=>uploads.push(new URL(url)),'sg');
 const cn=new VideoStorage(dir,jobs,async(_,url)=>uploads.push(new URL(url)),'cn');
 const cnConfig={bucket:'beijing-bucket',accessKey:'beijingAK',secret:'beijingSK'};
 const file=path.join(dir,'clip.mp4');
 fs.writeFileSync(file,'fixture');
 const stat=fs.statSync(file),asset={file,size:stat.size,modified:stat.mtimeMs};
 assert.equal(sg.configured(),true);
 assert.equal(cn.configured(),false);
 assert.throws(()=>cn.prepare(asset),/配置/);
 assert.throws(()=>new VideoStorage(dir,jobs,undefined,'unknown'),/地区/);
 cn.save(cnConfig);
 for(const [storage,host,accessKey,region] of [
  [cn,'beijing-bucket.tos-cn-beijing.volces.com','beijingAK','cn-beijing'],
  [sg,'examplebucket.tos-ap-southeast-1.bytepluses.com','testAK','ap-southeast-1']
 ]){
  const transfer=storage.prepare(asset),get=new URL(transfer.url);
  await transfer.upload(new AbortController().signal,()=>{});
  const put=uploads.at(-1);
  assert.equal(put.pathname,get.pathname);
  for(const [url,expires] of [[get,'14400'],[put,'3600']]){
   const [ak,,scopeRegion]=url.searchParams.get('X-Tos-Credential').split('/');
   assert.equal(ak,accessKey);
   assert.equal(scopeRegion,region);
   assert.equal(url.host,host);
   assert.equal(url.searchParams.get('X-Tos-Expires'),expires);
  }
 }
 cn.clear();
 assert.equal(cn.configured(),false);
 assert.equal(sg.configured(),true);
 cn.save(cnConfig);
 sg.clear();
 assert.equal(cn.configured(),true);
 assert.equal(sg.configured(),false);
});
