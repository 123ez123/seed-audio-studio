'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const https = require('node:https');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {EventEmitter} = require('node:events');
const {Readable} = require('node:stream');
const {build, post, artifacts} = require('../app/provider.cjs');
const {getKeyPage, verifyConnection} = require('../app/connections.cjs');

const modelCN = 'doubao-seed-audio-1-5-261128';
const modelSG = 'dola-seed-audio-1-5-261128';
const hostCN = 'https://ark.cn-beijing.volces.com/api/v3';
const hostSG = 'https://ark.ap-southeast.bytepluses.com/api/v3';
const textTask = {mode:'text', prompt:'旁白轻声说：“我们出发吧。”'};
const dummyKey = 'local-test-fixture';
const response = {
  id:'fixture', content:{
    audios:[{description:'对白', url:'https://example.test/a.wav'}],
    subtitles:[{format:'srt', url:'https://example.test/a.srt'}],
    subtitles_source:[{format:'srt', url:'https://example.test/b.srt'}]
  }
};

test('北京与新加坡分别提交一次，并保持旧调用默认新加坡', async t => {
  const sent = [];
  t.mock.method(https, 'request', (url, options, callback) => {
    const req = new EventEmitter();
    req.setTimeout = () => {};
    req.end = data => {
      sent.push([url, options.method, options.headers.Authorization, JSON.parse(data).model]);
      const res = Readable.from([Buffer.from(JSON.stringify(response))]);
      res.statusCode = 200;
      callback(res);
    };
    return req;
  });
  const cn = build(textTask, new Map(), 'cn');
  const sg = build(textTask, new Map());
  assert.equal(cn.audio_config.sample_rate, 48000);
  assert.deepEqual(await post(cn, dummyKey, undefined, 'cn'), response);
  assert.deepEqual(await post(sg, dummyKey), response);
  for (const bad of [null, 'x', 'constructor', 'https://example.test']) {
    assert.throws(() => build(textTask, new Map(), bad), /地区/);
    await assert.rejects(post(cn, dummyKey, undefined, bad), /地区/);
  }
  await assert.rejects(post(sg, dummyKey, undefined, 'cn'), /不一致/);
  await assert.rejects(post(cn, dummyKey), /不一致/);
  assert.deepEqual(sent, [
    [hostCN + '/contents/generations', 'POST', 'Bearer ' + dummyKey, modelCN],
    [hostSG + '/contents/generations', 'POST', 'Bearer ' + dummyKey, modelSG]
  ]);
  assert.deepEqual(artifacts(response).map(entry => entry.name), ['对白','目标字幕','原语字幕']);
});

test('北京官方样音编号、字幕和提示词字符上限按任务处理', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seed-cn-provider-'));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  const file = path.join(dir, 'demo.wav');
  fs.writeFileSync(file, Buffer.from([0, 1]));
  const stat = fs.statSync(file);
  const assets = new Map([['recording', {path:file, kind:'audio', size:stat.size, mtime:stat.mtimeMs, duration:2, channels:1, mime:'audio/wav'}]]);
  const voice = {mode:'voice', refs:['recording'], prompt:'请用 @audio1 的声音说：“你好。”'};
  assert.equal(build(voice, assets, 'cn').content[0].text, voice.prompt.replace('@audio1','@音频1'));
  assert.equal(build(voice, assets).content[0].text, voice.prompt);
  assert.throws(() => build({...voice, prompt:'@音频2'}, assets, 'cn'), /样音/);
  assert.throws(() => build({...textTask, prompt:'字'.repeat(10001)}, assets, 'cn'), /10000/);
  assert.equal(build({...textTask, prompt:'🎧'.repeat(10000)}, assets, 'cn').content.length, 1);
  assert.equal(build({mode:'stems',source:'recording',prompt:'分离人声',subtitles:true}, assets, 'cn').include, undefined);
  assert.deepEqual(build({mode:'translate', video:'https://example.test/ref.mp4', language:'zh', subtitles:true}, assets, 'cn').include, ['subtitles.srt','subtitles_source.srt']);
});

test('国内取 Key 与只读验证仅请求官方北京站，并说明模型可见性', async () => {
  assert.equal(getKeyPage('seed-cn'), 'https://ark.volcengine.com/region:cn-beijing/apikey');
  for (const [items, expected] of [[[modelCN],/列表中可见/], [[modelSG],/未列出/], [[],/未列出/]]) {
    let count = 0;
    const checked = await verifyConnection('seed-cn', dummyKey, {fetch: async (url, opts) => {
      count++;
      assert.equal(url, hostCN + '/models');
      assert.equal(opts.method, 'GET');
      assert.equal(opts.redirect, 'manual');
      assert.equal(opts.headers.Authorization, 'Bearer ' + dummyKey);
      return new Response(JSON.stringify({data:items.map(id => ({id}))}));
    }});
    assert.equal(count, 1);
    assert.equal(checked.status, 'connected');
    assert.match(checked.message, expected);
  }
  let calls = 0;
  const result = await verifyConnection('seed-cn', dummyKey, {fetch: async () => {
    calls++;
    return new Response('', {status:302,headers:{location:hostSG}});
  }});
  assert.equal(result.status, 'unavailable');
  assert.equal(calls, 1);
});
