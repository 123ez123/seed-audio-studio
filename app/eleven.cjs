'use strict';

const ORIGIN = 'https://api.elevenlabs.io';
const RATE = 24000;
const MAX_AUDIO_BYTES = 512 * 1024 * 1024;
const LIMITS = Object.freeze({eleven_v4: 100000, eleven_v3: 5000});

function failure(message, submitted = false, status = null) {
  const error = new Error(message);
  error.submitted = submitted;
  // 明确拒绝时可以改正参数。发送后断线、超时或回复损坏时，费用仍需到官方记录核实。
  error.rejected = status !== null && status >= 400 && status < 500 && status !== 408;
  error.status = status;
  return error;
}

function validVoiceId(value) {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
}

function setting(value, label) {
  if (!Number.isFinite(value) || value < 0 || value > 1) throw failure(label + '应在 0 到 1 之间');
  return value;
}

function buildSpeech(input = {}) {
  if (!validVoiceId(input.voiceId)) throw failure('请先选择有效的 ElevenLabs 声音 ID');
  const model = input.modelId ?? 'eleven_v4';
  if (!Object.hasOwn(LIMITS, model)) throw failure('请选择 Eleven v4 或 Eleven v3');
  if (typeof input.text !== 'string' || !input.text.trim()) throw failure('请输入配音台词');
  if ([...input.text].length > LIMITS[model]) throw failure('当前模型每次最多接收 ' + LIMITS[model] + ' 个字符，包含标签');
  const body = {model_id: model, text: input.text};
  if (input.languageCode) {
    if (!/^[a-z]{2}$/.test(input.languageCode)) throw failure('语言代码应为两位小写字母，例如 zh');
    body.language_code = input.languageCode;
  }
  const settings = {};
  if (input.stability != null) {
    settings.stability = setting(input.stability, '稳定性');
    if (model === 'eleven_v3' && ![0, 0.5, 1].includes(settings.stability)) throw failure('v3 稳定性可选择 0、0.5 或 1');
  }
  if (model === 'eleven_v4' && input.similarity != null) settings.similarity_boost = setting(input.similarity, '音色相似度');
  if (Object.keys(settings).length) body.voice_settings = settings;
  return body;
}

const reasons = new Map([
  ['invalid_api_key', '密钥无效，请检查 ElevenLabs 密钥'],
  ['missing_permissions', '密钥缺少此操作的权限，请核对 ElevenLabs 密钥权限'],
  ['quota_exceeded', 'ElevenLabs 可用额度不足，请检查账号和密钥的额度'],
  ['paid_plan_required', '这个声音或功能需要付费方案，可换用账号中可用的声音'],
  ['voice_not_found', '账号无法使用这个声音，请核对已收藏的声音 ID'],
  ['model_not_found', '该账号无法使用所选模型，请核对模型权限'],
  ['detected_unusual_activity', 'ElevenLabs 暂停了本次请求，请在官网核对账号状态'],
  ['too_many_concurrent_requests', '账号的并发任务已满，请稍后再生成']
]);

function httpFailure(status, detail, submitted) {
  const standard = {400:'参数不符合要求，请核对文本、模型和声音',
    401:'请核对 ElevenLabs 密钥及其权限', 402:'请核对 ElevenLabs 套餐和剩余额度',
    403:'此密钥或账号无权使用该声音或功能', 404:'未找到指定声音或模型',
    408:'ElevenLabs 等待超时', 422:'ElevenLabs 无法使用本次参数，请核对声音与模型',
    429:'达到 ElevenLabs 并发或速率限制'};
  const reason = reasons.get(detail?.status) || reasons.get(detail?.code) || standard[status] || 'ElevenLabs 服务暂时无法完成请求';
  return failure('HTTP ' + status + ' · ' + reason, submitted, status);
}

async function readLimited(response, limit, submitted, onReceive) {
  const announced = response.headers.get('content-length');
  if (announced && Number(announced) > limit) throw failure('ElevenLabs 响应超过本机单次接收上限', submitted);
  // 云端合成时使用等待状态；只有已获知未压缩响应长度才计算下载比例。
  const total=response.headers.has('content-encoding')?0:Number(announced);
  onReceive?.(total>0?0:null);
  const chunks = [];
  let size = 0;
  if (!response.body) throw failure('ElevenLabs 响应为空', submitted);
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > limit) throw failure('ElevenLabs 响应超过本机单次接收上限', submitted);
    chunks.push(chunk);onReceive?.(total>0?size/total:null);
  }
  if (announced && !response.headers.has('content-encoding') && Number(announced) !== size) {
    throw failure('ElevenLabs 响应中途断开', submitted);
  }
  return Buffer.concat(chunks, size);
}

async function request(route, key, signal, body, limit, options) {
  if (typeof key !== 'string' || !/^[!-~]+$/.test(key.trim())) throw failure('请配置 ElevenLabs API 密钥');
  if (signal?.aborted) throw failure('本次操作已取消');
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort, {once:true});
  const submitted = body !== undefined;
  const timer = setTimeout(abort, options?.timeoutMs ?? (submitted ? 20 * 60000 : 30000));
  try {
    // 语音转换会计费。只发送一次，禁止重定向把凭据带往其他服务，也不自动重新提交。
    const fetcher = options?.fetch ?? globalThis.fetch;
    const response = await fetcher(ORIGIN + route, {
      method: submitted ? 'POST' : 'GET', redirect:'manual', signal:controller.signal,
      headers: {'xi-api-key':key.trim(), ...(submitted ? {'Content-Type':'application/json'} : {})},
      body: submitted ? JSON.stringify(body) : undefined
    });
    if (!response.ok) {
      let detail;
      try { detail = JSON.parse(await readLimited(response, 32768, submitted)).detail; } catch {}
      // 原始错误可能回显台词、凭据或私有声音信息，只向界面返回本地整理过的说明。
      throw httpFailure(response.status, detail, submitted);
    }
    return {bytes: await readLimited(response, limit, submitted,options?.onReceive), headers: response.headers};
  } catch (error) {
    if (typeof error.submitted === 'boolean') throw error;
    if (signal?.aborted) throw failure('本机已停止等待', submitted);
    if (controller.signal.aborted) throw failure('等待 ElevenLabs 响应超时', submitted);
    throw failure('无法完成 ElevenLabs 网络传输，请检查连接', submitted);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
    controller.abort();
  }
}

function wrapMonoPcm(bytes) {
  if (bytes.length < 2 || bytes.length % 2 !== 0 || ['RIFF','OggS','fLaC'].includes(bytes.toString('ascii', 0, 4)) || bytes.toString('ascii', 0, 3) === 'ID3') {
    throw failure('模型没有返回完整的 16 位 PCM 音频，请检查云端生成记录', true);
  }
  // pcm_24000 返回小端单声道的裸采样。加 WAV 文件头即可导入剪辑软件，不重采样或二次压缩。
  const header = Buffer.alloc(44);
  header.write('RIFF', 0); header.writeUInt32LE(36 + bytes.length, 4);
  header.write('WAVEfmt ', 8); header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22);
  header.writeUInt32LE(RATE, 24); header.writeUInt32LE(RATE * 2, 28);
  header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34);
  header.write('data', 36); header.writeUInt32LE(bytes.length, 40);
  return Buffer.concat([header, bytes]);
}

async function synthesize(input, key, signal, options) {
  const body = buildSpeech(input);
  const route = '/v1/text-to-speech/' + input.voiceId + '?output_format=pcm_24000';
  const {bytes, headers} = await request(route, key, signal, body, MAX_AUDIO_BYTES, options);
  const mime = headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if (mime && !(mime.startsWith('audio/') || mime === 'application/octet-stream')) throw failure('模型回复未携带音频，请核对云端记录', true);
  const cost = headers.get('character-cost');
  const requestId = headers.get('request-id');
  return {wav:wrapMonoPcm(bytes), duration:bytes.length / (RATE * 2), rate:RATE,
    requestId:requestId && /^[\w-]{1,160}$/.test(requestId) ? requestId : null,
    characterCost:cost !== null && /^\d+$/.test(cost) && Number.isSafeInteger(Number(cost)) ? Number(cost) : null};
}

async function getJson(route, key, signal, options) {
  const {bytes} = await request(route, key, signal, undefined, 16 * 1024 * 1024, options);
  try { return JSON.parse(bytes); } catch { throw failure('ElevenLabs 回复的数据无法读取'); }
}

async function listVoices(key, signal, options) {
  const voices = new Map(), seenTokens = new Set();
  let token = '';
  do {
    const query = new URLSearchParams({page_size:'100', include_total_count:'false'});
    if (token) query.set('next_page_token', token);
    const page = await getJson('/v2/voices?' + query, key, signal, options);
    if (!Array.isArray(page?.voices)) throw failure('ElevenLabs 没有返回可读取的声音列表');
    for (const voice of page.voices) {
      if (validVoiceId(voice.voice_id) && typeof voice.name === 'string') voices.set(voice.voice_id, {id:voice.voice_id, name:voice.name});
    }
    if (!page.has_more) break;
    token = page.next_page_token;
    if (typeof token !== 'string' || !token || seenTokens.has(token)) throw failure('声音列表分页异常，请稍后重试');
    seenTokens.add(token);
  } while (token);
  return [...voices.values()];
}

async function getQuota(key, signal, options) {
  const info = await getJson('/v1/user/subscription', key, signal, options);
  const used = info?.character_count, limit = info?.character_limit;
  if (![used, limit].every(n => Number.isSafeInteger(n) && n >= 0)) throw failure('ElevenLabs 尚未返回可核对的额度');
  return {used, limit, remaining:Math.max(0, limit - used), tier:typeof info.tier === 'string' ? info.tier : null};
}

module.exports = {buildSpeech, synthesize, listVoices, getQuota};
