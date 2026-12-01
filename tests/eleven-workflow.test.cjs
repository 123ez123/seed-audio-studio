'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {ElevenPrefs}=require('../app/eleven-prefs.cjs'),{Jobs}=require('../app/jobs.cjs'),wave=require('../app/wave.cjs');
function fixture(t,services={},host=null){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dialogue-workflow-'));t.after(()=>fs.rmSync(dir,{force:true,recursive:true}));
 const secure={isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s),decryptString:b=>b.toString()};
 const jobs=new Jobs(dir,dir,secure,host,services);const prefs=new ElevenPrefs(dir,jobs,{});
 return {dir,jobs,prefs,secure};
}
const voice={id:'test-voice',name:'角色一',icon:'🎬'},input={text:'[whispers] 你听见了吗？',modelId:'eleven_v4',voiceId:'test-voice',stability:.4,similarity:.7,languageCode:'zh'};
test('本机角色及加密密钥状态重启后仍可使用，编辑角色不会复制收藏',t=>{
 const {dir,prefs,jobs}=fixture(t);prefs.setKey('local-test-key');prefs.saveVoice(voice);prefs.saveVoice({...voice,name:'角色二'});
 const reopened=new ElevenPrefs(dir,jobs,{});assert.deepEqual(reopened.state(),{hasKey:true,keySource:'stored',voices:[{...voice,name:'角色二'}]});
 assert.equal(reopened.key(),'local-test-key');assert(!JSON.stringify(reopened.state()).includes('local-test-key'));
 reopened.removeVoice(voice.id);reopened.forgetKey();assert.equal(reopened.state().voices.length,0);assert.equal(reopened.state().hasKey,false);
});
test('同一句的多个版本可独立试听、复录并按回填时位置写轨',async t=>{
 let writes=0;const host={fillEleven:async(_job,_e)=>({track:2,start:115,end:164,duplicate:++writes>1})};
 const {dir,jobs,prefs}=fixture(t,{},host);prefs.setKey('local-test-key');prefs.saveVoice(voice);
 const file=path.join(dir,'source.wav');wave.tone(file,300);
 jobs.services.synthesize=async take=>{assert.equal(take.voiceId,voice.id);return {wav:fs.readFileSync(file),requestId:'fixture',characterCost:9};};
 const id=await jobs.startEleven(input,prefs),j=jobs.find(id);
 assert.equal(j.state,'ready');assert.equal(j.characterCost,9);assert.equal(j.take.text,input.text);
 assert.equal(j.take.similarity,.7);assert.equal(await (await jobs.fill(id)).placement.start,115);
 assert.equal((await jobs.fill(id)).duplicates,1);
 prefs.removeVoice(voice.id);const second=await jobs.startEleven(j.take,prefs);assert.notEqual(id,second);
 assert.notEqual(j.entries[0].file,jobs.find(second).entries[0].file);
 assert.deepEqual(jobs.list.map(take=>take.takeNumber),[1,2]);
 for(const old of jobs.list)delete old.takeNumber;
 jobs.save();const restored=new Jobs(dir,dir,jobs.secure,host);
 assert.deepEqual(restored.list.map(take=>take.takeNumber),[1,2]);
});
test('已被平台拒绝时保留参数和错误状态，密钥不会出现在任务记录中',async t=>{
 let calls=0;const {jobs,prefs}=fixture(t,{synthesize:async()=>{calls++;throw Object.assign(Error('账号拒绝'),{rejected:true});}});
 prefs.saveVoice(voice);prefs.setKey('local-test-key');await assert.rejects(jobs.startEleven(input,prefs),/账号拒绝/);
 assert.equal(calls,1);assert.equal(jobs.list[0].state,'rejected');assert(!JSON.stringify(jobs.state()).includes('local-test-key'));
});
