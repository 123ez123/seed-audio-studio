'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {buildSpeech, synthesize, listVoices, getQuota} = require('../app/eleven.cjs');

const line = {voiceId:'DemoVoiceFixture', text:'[whispers] 听到了吗？', languageCode:'zh'};
const credential = 'fixture-only';
function json(value, status = 200) {
  return Response.json(value, {status});
}

test('v4 保留标签与中文原句，发送真实参数；v3 使用三档稳定性', () => {
  assert.deepEqual(buildSpeech({...line, stability:.42, similarity:.78}), {
    text:line.text, model_id:'eleven_v4', language_code:'zh',
    voice_settings:{stability:.42, similarity_boost:.78}
  });
  assert.deepEqual(buildSpeech({...line, modelId:'eleven_v3', stability:0, similarity:.78}).voice_settings, {stability:0});
  assert.equal(buildSpeech(line).voice_settings, undefined);
  for (const overrides of [{stability:1.01}, {similarity:-1}, {stability:NaN}, {languageCode:'zh-CN'},
    {modelId:'eleven_v3',stability:.45}, {modelId:'eleven_v2'}, {text:' \n '}, {voiceId:'bad/id'},
    {modelId:'eleven_v3',text:'字'.repeat(5001)}]) {
    assert.throws(() => buildSpeech({...line, ...overrides}), e => e.submitted === false);
  }
});

test('一次计费请求得到 24kHz 单声道 PCM WAV，保持采样并读取真实耗用头', async () => {
  const pcm = Buffer.alloc(4800, 37);
  let count = 0;
  const result = await synthesize(line, credential, undefined, {fetch:async (url, request) => {
    count++;
    assert.equal(url, 'https://api.elevenlabs.io/v1/text-to-speech/DemoVoiceFixture?output_format=pcm_24000');
    assert.equal(request.method, 'POST'); assert.equal(request.redirect, 'manual');
    assert.equal(request.headers['xi-api-key'], credential);
    assert.deepEqual(JSON.parse(request.body), buildSpeech(line));
    return new Response(pcm, {headers:{'content-type':'audio/pcm','character-cost':'7','request-id':'demo-id'}});
  }});
  assert.equal(count, 1);
  assert.equal(result.wav.toString('ascii', 0, 4), 'RIFF');
  assert.equal(result.wav.toString('ascii', 8, 16), 'WAVEfmt ');
  assert.equal(result.wav.readUInt16LE(22), 1); assert.equal(result.wav.readUInt16LE(34), 16);
  assert.equal(result.wav.readUInt32LE(24), 24000); assert.equal(result.wav.readUInt32LE(40), pcm.length);
  assert(result.wav.subarray(44).equals(pcm));
  assert.deepEqual([result.rate, result.duration, result.characterCost, result.requestId], [24000, .1, 7, 'demo-id']);
  const noMetadata = await synthesize(line, credential, undefined, {fetch: async()=>new Response(pcm)});
  assert.equal(noMetadata.characterCost, null); assert.equal(noMetadata.requestId, null);
});

test('明确拒绝、连接中断和损坏回复分别标明提交状态，原始错误不泄露', async () => {
  for (const [response, rejected, pattern] of [
    [json({detail:{code:'quota_exceeded',message:credential}},401), true, /额度/],
    [json({detail:{message:line.text}},403), true, /无权/],
    [new Response(null,{status:307,headers:{location:'https://example.invalid'}}),false,/307/],
    [new Response(null,{status:503}), false, /503/],
    [new Response(Buffer.alloc(5)), false, /PCM/],
    [json({message:line.text}), false, /未携带音频/],
    [new Response(Buffer.alloc(2),{headers:{'content-length':'4'}}), false, /中途断开/]
  ]) {
    let count = 0;
    await assert.rejects(synthesize(line, credential, undefined, {fetch:async()=>{count++;return response;}}), e => {
      assert.equal(e.submitted, true); assert.equal(e.rejected,rejected);
      assert(!e.message.includes(credential)); assert(!e.message.includes(line.text)); assert.match(e.message, pattern); return true;
    });
    assert.equal(count, 1);
  }
  await assert.rejects(synthesize(line, credential, undefined,{fetch:async()=>{throw Error(credential);}}),
    e => e.submitted && !e.rejected && !e.message.includes(credential));
});

test('取消、超时与输入错误不重发，同步校验和发送后取消状态可区分', async () => {
  const canceled = AbortSignal.abort(); let count = 0;
  const fetch = async (_, init) => {
    count++;
    return new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason), {once:true}));
  };
  await assert.rejects(synthesize(line, credential, canceled, {fetch}), e=>!e.submitted && /取消/.test(e.message));
  await assert.rejects(synthesize({...line,voiceId:' /'}, credential, undefined,{fetch}), e=>!e.submitted);
  assert.equal(count, 0);
  const controller = new AbortController();
  const result = synthesize(line, credential, controller.signal, {fetch}); controller.abort();
  await assert.rejects(result, e=>e.submitted && !e.rejected && /停止/.test(e.message));
  await assert.rejects(synthesize(line, credential, undefined,{fetch,timeoutMs:10}), e=>e.submitted && !e.rejected && /超时/.test(e.message));
  assert.equal(count, 2);
});

test('声音列表按服务端游标查询并去重；额度只读且不要求提交语音', async () => {
  const requests = [];
  const fetch = async (url, options) => {
    const endpoint = new URL(url);
    assert.equal(endpoint.host, 'api.elevenlabs.io'); assert.equal(options.method, 'GET');
    requests.push(endpoint);
    if (endpoint.pathname === '/v1/user/subscription') return json({tier:'free',character_count:30,character_limit:100});
    if (endpoint.searchParams.has('next_page_token')) {
      assert.equal(endpoint.searchParams.get('next_page_token'), 'tok/2');
      return json({voices:[{voice_id:'a',name:'甲'},{voice_id:'b',name:'乙'}],has_more:false});
    }
    return json({voices:[{voice_id:'a',name:'甲'}],has_more:true,next_page_token:'tok/2'});
  };
  assert.deepEqual(await listVoices(credential, undefined, {fetch}), [{id:'a',name:'甲'},{id:'b',name:'乙'}]);
  assert.deepEqual(await getQuota(credential, undefined,{fetch}), {tier:'free',used:30,limit:100,remaining:70});
  assert.equal(requests.length, 3);
  const repeated = {fetch:async()=>json({voices:[],has_more:true,next_page_token:'repeated'})};
  await assert.rejects(listVoices(credential, undefined,repeated), /分页/);
  await assert.rejects(getQuota(credential, undefined,{fetch:async()=>json({tier:'custom'})}), /额度/);
});
test('接收声音时仅按已知的原始字节数报告进度',async()=>{
 for(const [headers,expected] of [
   [{'content-length':'8'},[0,.25,1]],[{},[null,null,null]],
   [{'content-length':'9','content-encoding':'gzip'},[null,null,null]]
 ]){
   const samples=[];
   const stream=new ReadableStream({start(c){c.enqueue(new Uint8Array(2));c.enqueue(new Uint8Array(6));c.close();}});
   await synthesize(line,credential,undefined,{fetch:async()=>new Response(stream,{headers}),onReceive:value=>samples.push(value)});
   assert.deepEqual(samples,expected);
 }
});
