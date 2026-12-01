const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Jobs}=require('../app/jobs.cjs'),{build,artifacts,videoURL}=require('../app/provider.cjs'),wave=require('../app/wave.cjs'),{frame}=require('../app/host.cjs');
function setup(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'seed-qa-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const wav=path.join(dir,'demo.wav');wave.tone(wav,300);const img=path.join(dir,'image.png');fs.writeFileSync(img,Buffer.from([1,2,3]));
 function asset(file,info){const stat=fs.statSync(file);return {path:file,size:stat.size,mtime:stat.mtimeMs,...info};}
 const assets=new Map([['a',asset(wav,{kind:'audio',mime:'audio/wav',duration:2,channels:1})],['i',asset(img,{kind:'image',mime:'image/png',width:600,height:400})]]);
 return {dir,wav,assets};
}
const video='https://example.com/ref.mp4',base={prompt:'“天亮了。”',subtitles:true};
for(const [mode,extra,roles] of [
 ['text',{},[]],['voice',{refs:['a'],prompt:'@audio1 说：“走吧。”'},['reference_audio']],
 ['image',{source:'i'},['reference_image']],['video',{video,refs:['a']},['reference_audio','reference_video']],
 ['translate',{video,language:'zh'},['dubbing_video']],['stems',{source:'a'},['separate_audio']]
])test('构造请求 '+mode,t=>{
 const {assets}=setup(t),body=build({...base,mode,...extra},assets);
 assert.equal(body.model,'dola-seed-audio-1-5-261128');assert.equal(body.audio_config.sample_rate,48000);
 assert.deepEqual(body.content.filter(x=>x.role).map(x=>x.role),roles);
 assert.equal(body.content.some(x=>x.type==='text'),mode!=='translate');
 assert.equal(!!body.dubbing_config,mode==='translate');assert(body.include.includes('subtitles.srt'));
});
test('输入边界、顺序和变化的源文件',t=>{const {assets,wav}=setup(t);
 for(const input of [{mode:'voice',refs:[]},{mode:'voice',refs:Array(7).fill('a')},{mode:'voice',refs:['a'],prompt:'@audio2'},{mode:'image',source:'a'},{mode:'translate',language:'xx',video},{mode:'text',prompt:' '}])assert.throws(()=>build({...base,...input},assets));
 fs.appendFileSync(wav,'changed');assert.throws(()=>build({...base,mode:'stems',source:'a'},assets),/改变/);
 assert.throws(()=>videoURL('file:///tmp'));assert.equal(videoURL('tos://my-bucket/a.mp4'),'tos://my-bucket/a.mp4');
});
test('字幕与分轨保持返回顺序',()=>{const a=artifacts({content:{audios:[{type:'对白',url:'A'},{description:'雨',url:'B'}],subtitles_source:[{format:'srt',url:'C'}]}});assert.deepEqual(a.map(x=>x.url),['A','B','C']);});
test('整数和丢帧时间码',()=>{assert.equal(frame('01:00:01:08',24,false),86432);assert.equal(frame('01:00:00;00',29.97,true),107892);});
test('中断一条下载后重启恢复，只发一次生成',async t=>{
 const {dir,wav}=setup(t),binding={start:32},host={check:async()=>{}},vault={isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s),decryptString:b=>b.toString()};
 let posts=0,fail=true;
 const svc={post:async()=>{posts++;return {id:'fixture',content:{audios:[{url:'A'},{url:'B'}]}};},download:async(url,dest)=>{if(url==='B'&&fail)throw Error('fixture');fs.copyFileSync(wav,dest);}};
 const db=new Jobs(dir,dir,vault,host,svc);await assert.rejects(db.start({...base,mode:'text'},binding),/密钥/);
 db.setKey('qa-fake-key');const id=await db.start({...base,mode:'text'},binding);
 assert.equal(db.find(id).state,'partial');assert.deepEqual(db.find(id).entries.map(e=>e.ready),[true,false]);
 const loaded=new Jobs(dir,dir,vault,host,svc);fail=false;await loaded.recover(id);
 assert.equal(loaded.find(id).state,'ready');assert.equal(posts,1);assert(!JSON.stringify(loaded.state()).includes('qa-fake-key'));
});
test('等待中双击与取消均不会再次提交',async t=>{
 const {dir}=setup(t);let signalStart,started=new Promise(r=>signalStart=r),posts=0;
 const services={post:async(b,k,s)=>{posts++;signalStart();await new Promise((_,reject)=>s.addEventListener('abort',()=>reject(Error('cancel'))));}};
 const jobs=new Jobs(dir,dir,{isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s),decryptString:b=>b.toString()},{check:async()=>{}},services);
 jobs.setKey('qa-fake-key');const work=jobs.start({...base,mode:'text'},{start:0});await started;
 await assert.rejects(jobs.start({...base,mode:'text'},{start:0}),/正在处理/);jobs.cancel();await assert.rejects(work,/停止/);assert.equal(posts,1);assert.equal(jobs.list[0].state,'unknown');
});
test('零文件和部分成功保留可处理的失败原因，只重取缺失文件',async t=>{
 const {dir,wav}=setup(t),vault={isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s),decryptString:b=>b.toString()};
 let phase=0,posts=0;const attempts=[];
 const jobs=new Jobs(dir,dir,vault,{check:async()=>{}},{
   post:async()=>{posts++;return {id:'paid-once',content:{audios:[{url:'A'},{url:'B'}]}};},
   download:async(url,dest)=>{
     attempts.push(url);
     if(!phase)throw Object.assign(Error('private-path/fake-secret'),{code:'ENOSPC'});
     if(phase===1&&url==='B')throw Object.assign(Error('private-query/fake-secret'),{code:'ETIMEDOUT'});
     fs.copyFileSync(wav,dest);
   }
 });
 jobs.setKey('qa-fake-key');
 const id=await jobs.start({mode:'text',prompt:'测试一句'},{start:0});
 let job=jobs.find(id);assert.equal(job.state,'partial');assert(job.entries.every(e=>!e.ready&&e.error.includes('磁盘空间不足')));
 phase=1;assert.deepEqual(await jobs.recover(id),{ready:1,total:2});
 job=jobs.find(id);assert.equal(job.entries[0].error,undefined);assert.match(job.entries[1].error,/网络/);
 phase=2;assert.deepEqual(await jobs.recover(id),{ready:2,total:2});assert.equal(job.state,'ready');
 assert.deepEqual(attempts,['A','B','A','B','B']);assert.equal(posts,1);
 assert.doesNotMatch(fs.readFileSync(jobs.file,'utf8'),/private-path|fake-secret/);
});
