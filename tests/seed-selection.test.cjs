'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {Jobs}=require('../app/jobs.cjs'),{readSite,saveSite}=require('../app/seed-selection.cjs');
function temp(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'seed-sites-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;
}
test('新装使用北京，旧密钥或视频桶保留海外地区，手选地区优先',t=>{
  const dir=temp(t);assert.equal(readSite(dir),'cn');
  for(const name of ['credential.json','video-storage.json']){
    const file=path.join(dir,name);fs.writeFileSync(file,'{}');
    assert.equal(readSite(dir),'sg');fs.unlinkSync(file);
  }
  saveSite(dir,'sg');assert.equal(readSite(dir),'sg');
  saveSite(dir,'cn');assert.equal(readSite(dir),'cn');
  assert.throws(()=>saveSite(dir,'invalid'));assert.equal(readSite(dir),'cn');
});
test('配音只使用所选地区的凭据、模型和地址标识',async t=>{
  const dir=temp(t),calls=[];
  const vault={isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s),decryptString:b=>b.toString()};
  const db=new Jobs(dir,dir,vault,{check:async()=>{}},{post:async(body,key,signal,site)=>{
    calls.push([body.model,key,site]);throw Error('模拟拒绝');
  }});
  db.setKey('example-singapore');const input={mode:'text',prompt:'测试'},bind={start:0};
  assert.equal(db.state('cn').hasKey,false);
  await assert.rejects(db.start(input,bind,false,null,'cn'),/北京/);assert.equal(calls.length,0);
  db.setKey('example-beijing','cn');
  await assert.rejects(db.start(input,bind,false,null,'cn'),/模拟拒绝/);
  await assert.rejects(db.start(input,bind),/模拟拒绝/);
  assert.deepEqual(calls,[['doubao-seed-audio-1-5-261128','example-beijing','cn'],['dola-seed-audio-1-5-261128','example-singapore','sg']]);
  assert.deepEqual(db.state('cn').jobs.map(j=>j.seedSite),['sg','cn']);
  assert.doesNotMatch(JSON.stringify(db.state('cn')),/example-/);
});
