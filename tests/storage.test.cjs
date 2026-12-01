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
