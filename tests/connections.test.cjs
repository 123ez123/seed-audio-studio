'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {getKeyPage, verifyConnection} = require('../app/connections.cjs');
const fakeKey = 'test-not-a-secret';
const answer = (data, status = 200) => async () => new Response(JSON.stringify(data), {status});

test('密钥按钮只允许两个固定管理页', () => {
  assert.equal(getKeyPage('seed'),'https://ai.byteplus.com/ark/region:ap-southeast-1/apiKey');
  assert.equal(getKeyPage('eleven'),'https://elevenlabs.io/app/developers/api-keys');
  for (const name of ['https://example.org','constructor','__proto__']) assert.throws(() => getKeyPage(name));
});

test('两家各自用只读 GET 和独立认证头，合法空列表也能验证连接', async () => {
  for (const [provider, url, header, value, body] of [
    ['seed','https://ark.ap-southeast.bytepluses.com/api/v3/models','Authorization','Bearer '+fakeKey,{data:[]}],
    ['eleven','https://api.elevenlabs.io/v2/voices?page_size=1&include_total_count=false','xi-api-key',fakeKey,{voices:[{voice_id:'voice-demo', name:'私有的声音名称'}]}]
  ]) {
    let calls=0;
    const result=await verifyConnection(provider, fakeKey, {fetch:async(target,opts)=>{
      calls++;
      assert.equal(target,url);assert.equal(opts.method,'GET');assert.equal(opts.redirect,'manual');assert.equal(opts.credentials,'omit');
      assert.deepEqual(opts.headers,{[header]:value,Accept:'application/json'});assert.equal(opts.body,undefined);
      return new Response(JSON.stringify(body));
    }});
    assert.equal(calls,1);assert.equal(result.status,'connected');assert(!JSON.stringify(result).includes('私有'));
  }
});

test('HTTP 鉴权、受限、限流和异常响应各有反馈，忽略供应商回显', async () => {
  for(const [http,data,expected] of [
    [401,{detail:{status:'invalid_api_key',message:fakeKey}},'invalid'],
    [401,{detail:{status:'missing_permissions',message:fakeKey}},'restricted'],
    [403,{detail:{message:fakeKey}},'restricted'],
    [429,{message:fakeKey},'unavailable'],[502,{},'unavailable'],[302,{},'unavailable'],
    [200,{detail:fakeKey},'unavailable'],[200,{voices:[{}]},'unavailable']
  ]){
    const r=await verifyConnection('eleven',fakeKey,{fetch:answer(data,http)});
    assert.equal(r.status,expected);assert(!JSON.stringify(r).includes(fakeKey));
  }
});

test('拒绝内容错误、网络错误和超时，格式错误的密钥不会发出请求', async () => {
  let calls=0;
  const fail=async()=>{calls++;throw Error(fakeKey);};
  for (const key of [null,'  ','a\nb']) assert.equal((await verifyConnection('seed',key,{fetch:fail})).status,'invalid');
  assert.equal(calls,0);
  const broken=await verifyConnection('seed',fakeKey,{fetch:fail});
  assert.equal(broken.status,'unavailable');assert(!JSON.stringify(broken).includes(fakeKey));
  assert.equal((await verifyConnection('seed',fakeKey,{fetch:async()=>new Response('<html>')})).status,'unavailable');
  const timed=await verifyConnection('seed',fakeKey,{timeoutMs:10,fetch:async(_,options)=>new Promise((_,reject)=>{
    options.signal.addEventListener('abort',()=>reject(Error(fakeKey)),{once:true});
  })});
  assert.equal(timed.status,'unavailable');assert.match(timed.message,/超时/);
  await assert.rejects(verifyConnection('somewhere',fakeKey,{fetch:fail}),/无法识别/);
  assert.equal(calls,1);
});
