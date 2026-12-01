'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Captures}=require('../app/captures.cjs');

test('旧轨道预览最后返回时，抓取仍使用最近一次选中的轨道',async t=>{
 const cache=fs.mkdtempSync(path.join(os.tmpdir(),'seed-track-scan-'));
 t.after(()=>fs.rmSync(cache,{recursive:true,force:true}));
 let signalStarted,finishOld;
 const started=new Promise(resolve=>{signalStarted=resolve;});
 const host={
   capture:async()=>({start:0,fps:24}),
   check:async()=>({t:{SeedTrackSnapshot:async(_kind,index)=>{
     if(index===1){
       signalStarted();
       await new Promise(resolve=>{finishOld=resolve;});
     }
     return [{id:'clip-'+index,name:'镜头',enabled:true,start:0,finish:96}];
   }}})
 };
 const captures=new Captures(cache,{host});
 const old=captures.preview({kind:'audio',scope:'head',index:1});
 await started;
 const latest=await captures.preview({kind:'audio',scope:'head',index:2});
 finishOld();await old;
 assert.equal(captures.plan.id,latest.id);
 assert.equal(captures.plan.clips[0].id,'clip-2');
});
