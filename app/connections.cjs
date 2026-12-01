'use strict';

// 仅主进程使用这张固定地址表。界面传入服务名，不能传入接收凭据的网址。
const providers = new Map([
  ['seed', {
    keyPage: 'https://ai.byteplus.com/ark/region:ap-southeast-1/apiKey',
    endpoint: 'https://ark.ap-southeast.bytepluses.com/api/v3/models',
    headers: key => ({Authorization: 'Bearer ' + key}),
    valid: data => Array.isArray(data?.data) && data.data.every(model => typeof model?.id === 'string' && model.id.length > 0),
    verified: data => data.data.length ? '已接通，可读取当前项目的模型列表。' : '已接通，当前项目的可见模型列表为空。',
    restricted: '模型列表读取受限，请核对项目权限和 IP 白名单。生成权限需按模型确认。'
  }],
  ['eleven', {
    keyPage: 'https://elevenlabs.io/app/developers/api-keys',
    endpoint: 'https://api.elevenlabs.io/v2/voices?page_size=1&include_total_count=false',
    headers: key => ({'xi-api-key': key}),
    valid: data => Array.isArray(data?.voices) && data.voices.every(voice => typeof voice?.voice_id === 'string' && voice.voice_id.length > 0),
    verified: () => '已接通，可读取账号声音列表。',
    restricted: '声音列表读取受限，请核对 Voices Read 权限和 IP 白名单。仅开启语音生成的密钥也可能出现此提示。'
  }]
]);

function providerFor(name) {
  const provider = providers.get(name);
  if (!provider) throw Error('无法识别的声音服务');
  return provider;
}

function getKeyPage(name) {
  return providerFor(name).keyPage;
}

async function readJson(response, maxBytes) {
  if (!response.body || Number(response.headers.get('content-length')) > maxBytes) return null;
  let size = 0;
  const chunks = [];
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > maxBytes) return null;
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks, size)); }
  catch { return null; }
}

async function verifyConnection(name, rawKey, options = {}) {
  const provider = providerFor(name);
  const key = typeof rawKey === 'string' ? rawKey.trim() : '';
  if (!key || key.length > 4096 || !/^[!-~]+$/.test(key)) {
    return {status: 'invalid', message: '请填写完整密钥，检查是否含空格或换行。'};
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 15000);
  try {
    const fetcher = options.fetch ?? globalThis.fetch;
    const response = await fetcher(provider.endpoint, {
      method: 'GET', credentials: 'omit', redirect: 'manual', cache: 'no-store',
      headers: {...provider.headers(key), Accept: 'application/json'}, signal: controller.signal
    });
    if (response.status === 200) {
      const body = await readJson(response, 4 * 1024 * 1024);
      if (!provider.valid(body)) return {status: 'unavailable', message: '服务回复的格式异常，请稍后再验证。'};
      return {status: 'connected', message: provider.verified(body)};
    }
    if (response.status === 401 || response.status === 403) {
      // ElevenLabs 也会用 401 报告缺少只读权限。只判断固定错误码，绝不展示原始错误正文。
      const body = await readJson(response, 32 * 1024);
      const code = body?.detail?.status ?? body?.detail?.code ?? body?.error?.code;
      if (code === 'invalid_api_key') return {status: 'invalid', message: '服务拒绝了这个密钥，请检查密钥是否完整或已停用。'};
      if (response.status === 403 || code === 'missing_permissions') return {status: 'restricted', message: provider.restricted};
      return {status: 'invalid', message: '密钥认证失败，请检查密钥和所属账号。'};
    }
    if (response.status === 429) return {status: 'unavailable', message: '服务正在限流，请稍后再验证。'};
    return {status: 'unavailable', message: '验证服务暂时不可用（HTTP ' + response.status + '），请稍后重试。'};
  } catch {
    return {status: 'unavailable', message: controller.signal.aborted ? '连接超时，请检查网络后重试。' : '无法连接或完整接收服务响应，请检查网络和代理设置。'};
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

module.exports = {getKeyPage, verifyConnection};
