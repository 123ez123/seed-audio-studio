'use strict';
const {ensure}=require('./provider.cjs');

class KeyStatus {
  constructor(accounts,verify){
    this.accounts=accounts;this.verify=verify;
    this.results={};this.revisions={};this.pending=new Set();
  }
  account(name){ensure(Object.hasOwn(this.accounts,name),'请选择已支持的声音服务');return this.accounts[name];}
  save(name,key){this.account(name).save(key);this.revisions[name]=(this.revisions[name]||0)+1;delete this.results[name];}
  forget(name){this.account(name).forget();this.revisions[name]=(this.revisions[name]||0)+1;delete this.results[name];}
  async check(name,typed){
    const account=this.account(name),candidate=typeof typed==='string'?typed.trim():'';
    ensure(!this.pending.has(name),'该服务正在验证，请稍候');
    ensure(candidate.length<=4096,'密钥长度异常');
    const key=candidate||account.read();
    ensure(typeof key==='string'&&key.length,'请先填写该服务的 API Key');
    const revision=this.revisions[name];this.pending.add(name);
    try {
      const result=await this.verify(name,key);
      // 先拿新密钥做只读验证。输入错误或服务中断时，本机原有的密钥仍然可用。
      ensure(revision===this.revisions[name],'已切换密钥，请重新验证');
      if(candidate&&result.status==='connected')this.save(name,candidate);
      const stored=!candidate||result.status==='connected';
      const report={...result,checkedAt:Date.now()};
      if(stored)this.results[name]=report;
      return {...report,stored};
    }finally{this.pending.delete(name);}
  }
}
module.exports={KeyStatus};
