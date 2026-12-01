const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {LuaClient}=require('../app/lua-client.cjs');
test('宿主心跳失效、恢复和连接关闭能被界面读取',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-host-'));
 let failures=0;
 const bridge=new LuaClient(dir,{onFailure:()=>failures++});
 t.after(()=>{bridge.close();fs.rmSync(dir,{recursive:true,force:true});});
 const future=Date.now()+25000;
 assert(bridge.hostAvailable());
 assert(!bridge.hostAvailable(future));
 const heartbeat=path.join(dir,'host.clock');fs.writeFileSync(heartbeat,'');
 fs.utimesSync(heartbeat,new Date(future),new Date(future));
 assert(bridge.hostAvailable(future));assert(!bridge.hostAvailable(future+18000));
 bridge.fail(Error('测试'));bridge.fail(Error('测试'));assert.equal(failures,1);assert(!bridge.hostAvailable());
});
