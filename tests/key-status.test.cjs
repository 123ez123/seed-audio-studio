'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {KeyStatus}=require('../app/key-status.cjs');
function account(initial=''){
 let key=initial;
 return {read:()=>key,save:next=>{key=next;},forget:()=>{key='';}};
}
test('分别校验现有密钥，候选失败不会替换原凭据或混用另一家的状态',async()=>{
 const accounts={seed:account('example-seed'),eleven:account('example-eleven')},calls=[];
 const keys=new KeyStatus(accounts,async(name,key)=>{
   calls.push([name,key]);return {status:key==='bad'?'invalid':'connected',message:'fixture'};
 });
 await keys.check('eleven');assert(keys.results.eleven.checkedAt);assert.equal(keys.results.seed,undefined);
 assert.equal((await keys.check('eleven','bad')).stored,false);assert.equal(accounts.eleven.read(),'example-eleven');
 await keys.check('seed','new-seed');assert.equal(accounts.seed.read(),'new-seed');
 assert.deepEqual(calls,[['eleven','example-eleven'],['eleven','bad'],['seed','new-seed']]);
 assert(!JSON.stringify(keys.results).includes('new-seed'));
 keys.forget('seed');assert(!keys.results.seed);assert(keys.results.eleven);
});
test('验证期间换钥后丢弃旧结果，同一家限制重复验证',async()=>{
 let finish;const accounts={seed:account('a')};
 const keys=new KeyStatus(accounts,()=>new Promise(r=>finish=r));
 const run=keys.check('seed','old');await assert.rejects(keys.check('seed'),/正在验证/);
 keys.save('seed','replacement');finish({status:'connected',message:'fixture'});
 await assert.rejects(run,/已切换密钥/);assert.equal(accounts.seed.read(),'replacement');assert.equal(keys.results.seed,undefined);
});
