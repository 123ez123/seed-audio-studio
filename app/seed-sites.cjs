'use strict';

// 站点、模型和地址成套固定在主进程，站点名称错误时也不会把密钥发往默认地址。
const sites = new Map([
  ['sg', {
    label: '新加坡 ModelArk', model: 'dola-seed-audio-1-5-261128',
    base: 'https://ark.ap-southeast.bytepluses.com/api/v3',
    keyPage: 'https://ai.byteplus.com/ark/region:ap-southeast-1/apiKey',
    maxRequestMB: 64
  }],
  ['cn', {
    label: '火山方舟北京', model: 'doubao-seed-audio-1-5-261128',
    base: 'https://ark.cn-beijing.volces.com/api/v3',
    keyPage: 'https://ark.volcengine.com/region:cn-beijing/apikey',
    maxRequestMB: 128
  }]
]);

function getSeedSite(site = 'sg') {
  const config = sites.get(site);
  if (!config) throw Error('无法识别 Seed 服务地区，请在设置中重新选择。');
  return config;
}
module.exports = {getSeedSite};
