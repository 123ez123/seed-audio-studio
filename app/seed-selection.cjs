'use strict';
const fs=require('node:fs'),path=require('node:path');
const {atomic}=require('./store.cjs'),{getSeedSite}=require('./seed-sites.cjs');

function readSite(dir){
  const file=path.join(dir,'seed-site.json');
  if(fs.existsSync(file)){
    const site=JSON.parse(fs.readFileSync(file,'utf8'));
    getSeedSite(site);return site;
  }
  // 旧版本只有海外站，升级时沿用它原有的模型密钥和视频桶。
  const legacy=['credential.json','video-storage.json'].some(name=>fs.existsSync(path.join(dir,name)));
  return legacy?'sg':'cn';
}
function saveSite(dir,site){
  getSeedSite(site);atomic(path.join(dir,'seed-site.json'),site);
}
module.exports={readSite,saveSite};
