'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const {atomic} = require('./store.cjs');
const {ensure} = require('./provider.cjs');
const {upload} = require('./video.cjs');

const region = 'ap-southeast-1';
const hmac = (key, value) => crypto.createHmac('sha256', key).update(value).digest();
const sha = value => crypto.createHash('sha256').update(value).digest('hex');

function validate({bucket, accessKey, secret}){
  ensure(typeof bucket==='string' && /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket), '请输入亚太柔佛 TOS 桶名称，仅限小写字母、数字和连字符');
  ensure(typeof accessKey==='string' && /^[A-Za-z0-9_-]{3,256}$/.test(accessKey), '请检查存储 Access Key ID');
  ensure(typeof secret==='string' && secret.length>=4 && secret.length<=4096 && !/\s/.test(secret), '请检查存储 Secret Access Key');
}
function presign(config,method,object,now=new Date(),expires=3600){
  validate(config);
  // 对象路径由本机生成。上传和只读请求分别签名，两者不能互换。
  const host=config.bucket+'.tos-'+region+'.bytepluses.com';
  const date=now.toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');
  const day=date.slice(0,8), scope=[day,region,'tos','request'].join('/');
  const resource='/'+object.split('/').map(encodeURIComponent).join('/');
  const fields={'X-Tos-Algorithm':'TOS4-HMAC-SHA256','X-Tos-Credential':config.accessKey+'/'+scope,
    'X-Tos-Date':date,'X-Tos-Expires':String(expires),'X-Tos-SignedHeaders':'host'};
  const query=Object.entries(fields).map(([k,v])=>k+'='+encodeURIComponent(v)).join('&');
  const canonical=[method,resource,query,'host:'+host+'\n','host','UNSIGNED-PAYLOAD'].join('\n');
  const signingKey=[day,region,'tos','request'].reduce(hmac,Buffer.from(config.secret));
  const signature=hmac(signingKey,['TOS4-HMAC-SHA256',date,scope,sha(canonical)].join('\n')).toString('hex');
  return 'https://'+host+resource+'?'+query+'&X-Tos-Signature='+signature;
}
class VideoStorage {
  constructor(dir,vault,send=upload){this.file=path.join(dir,'video-storage.json');this.vault=vault;this.send=send;}
  configured(){return fs.existsSync(this.file);}
  save(config){validate(config);atomic(this.file,this.vault.pack(JSON.stringify(config)));}
  clear(){fs.rmSync(this.file,{force:true});}
  prepare(asset){
    ensure(asset,'请从电脑导入视频或抓取时间线镜头');
    ensure(this.configured(),'请在设置里配置视频存储');
    const config=JSON.parse(this.vault.unpack(JSON.parse(fs.readFileSync(this.file,'utf8'))));
    const current=fs.statSync(asset.file);
    ensure(current.size===asset.size && current.mtimeMs===asset.modified,'视频已改变，请重新导入');
    const key='seed-audio-studio/'+crypto.randomUUID()+path.extname(asset.file).toLowerCase();
    return {url:presign(config,'GET',key,new Date(),14400),
      upload:(signal,onProgress)=>this.send(asset.file,presign(config,'PUT',key),signal,onProgress)};
  }
}
module.exports={presign,VideoStorage};
