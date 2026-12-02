'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {remoteAddress} = require('../app/audio-download.cjs');

const bucket = 'arkdocs.tos-cn-beijing.volces.com';
const virtual = [{address:'198.18.0.154', family:4}, {address:'::ffff:0:c612:9a', family:6}];
const publicAddresses = [{address:'111.230.10.20', family:4}];

test('北京 TOS 在代理虚拟 DNS 下二次查询，仅向 DNS 发送域名', async () => {
  const url = 'https://' + bucket + '/result.wav?example=fixture';
  let calls = 0;
  const result = await remoteAddress(url, async () => virtual, async host => {
    calls++;
    assert.equal(host, bucket);
    return publicAddresses;
  });
  assert.equal(calls,1);
  assert.equal(result.url.href,url);
  assert.deepEqual(result.addresses,publicAddresses);
});

test('未知域名和普通内网地址均不触发备用解析', async () => {
  let calls = 0;
  const secondLookup = async () => { calls++; return publicAddresses; };
  const privateIP = [{address:'192.168.1.1',family:4}];
  const inputs = [
    ['example.test',virtual],
    [bucket + '.example.test',virtual],
    ['region.tos-cn-other.volces.com',virtual],
    [bucket,privateIP],
    [bucket,[...virtual,...privateIP]]
  ];
  for (const [host, list] of inputs) {
    await assert.rejects(remoteAddress('https://'+host,async () => list,secondLookup),/内部网络/);
  }
  assert.equal(calls,0);
});

test('北京站备用解析返回内网、空列表、出错均终止下载', async () => {
  const url = 'https://'+bucket+'/a.wav';
  for (const addresses of [[], [{address:'127.0.0.1',family:4}], [...publicAddresses,{address:'::1',family:6}]]) {
    await assert.rejects(remoteAddress(url,async () => virtual,async () => addresses),/内部网络/);
  }
  await assert.rejects(remoteAddress(url,async () => virtual,async () => {throw Error('failed');}),/公网解析失败/);
});

test('阿里与 Cloudflare 的单条 DNS 问题都必须匹配原域名和记录类型', () => {
  const {decodePublicDnsReply} = require('../app/public-dns.cjs');
  const question = {name:bucket+'.',type:1};
  const answer = {Status:0,TC:false,Answer:[
    {name:bucket,type:5,data:'tos27-cp-public.cn-beijing.tos.volces.com.'},
    {name:'tos27-cp-public.cn-beijing.tos.volces.com.',type:1,data:publicAddresses[0].address}
  ]};
  for (const q of [question,[question]]) {
    assert.deepEqual(decodePublicDnsReply({...answer,Question:q},bucket,1),publicAddresses);
  }
  for (const q of [null,{},[],[question,question],{...question,type:28},{...question,name:'other.test'}]) {
    assert.throws(() => decodePublicDnsReply({...answer,Question:q},bucket,1));
  }
});
