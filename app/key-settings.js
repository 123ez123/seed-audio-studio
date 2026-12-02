'use strict';
window.keySettings=(()=>{
 const rows=new Map();
 const siteSelect=el('select');siteSelect.id='seedSite';
 const siteLabel=el('label','','Seed 服务站点');siteLabel.htmlFor=siteSelect.id;
 for(const [site,config] of Object.entries(seedSites))siteSelect.add(new Option(config.label,site));
 siteSelect.onchange=()=>action(()=>selectSeedSite(siteSelect.value));

 function credentials(row){
   if(row.seed)return {provider:seedSites[state.seedSite].provider,name:seedSites[state.seedSite].label,has:state.hasKey};
   return {provider:'eleven',name:'ElevenLabs',has:state.eleven?.hasKey,env:state.eleven?.keySource==='env'};
 }
 function clearRow(row){
   row.version++;row.input.value='';row.note='';row.tone='';row.allowSave=false;
 }
 async function changeKey(row,fn){
   if(row.waiting||working||state.busy||seedSiteLock())return;
   const version=row.version;
   row.waiting=true;refreshRows();
   try{
     const result=await fn(credentials(row));
     // 关闭设置或切换站点后，旧请求仍可完成，但它的结果不能覆盖新表单。
     if(row.version===version){
       if(result.clear)row.input.value='';
       row.note=result.note;row.tone=result.tone||'';row.allowSave=!!result.allowSave;
     }
     await refresh(true);
   }catch(e){
     if(row.version===version){row.note=e.message;row.tone='unavailable';}
   }finally{row.waiting=false;refreshRows();}
 }

 for(const [id,title] of [['seed','Seed Audio'],['eleven','ElevenLabs']]){
   const seed=id==='seed',row={seed,waiting:false,allowSave:false,note:'',tone:'',version:0};
   const container=el('section','credentialCard');container.dataset.provider=id;
   const heading=el('h3','',title);heading.id=id+'-service-name';container.setAttribute('aria-labelledby',heading.id);
   const get=el('button','keyLink','获取 API Key ↗');get.type='button';
   get.onclick=()=>action(()=>{if(!get.disabled)return rpc('openKeyPage',{provider:credentials(row).provider});});
   const head=el('div','credentialHead');head.append(heading,get);container.append(head);
   if(seed){
     const siteLine=el('div','seedSiteChoice');siteLine.append(siteLabel,siteSelect);container.append(siteLine);
   }

   const input=el('input');input.id=seed?'key':'el-key';input.type='password';input.autocomplete='off';input.spellcheck=false;
   const verify=el('button','keyVerify','验证连接');
   verify.onclick=()=>changeKey(row,async({provider,name})=>{
     const key=input.value.trim();
     row.note='正在连接 '+name+'…';row.tone='';row.allowSave=false;draw(row);
     const r=await rpc('verifyKey',{provider,key});
     return {clear:r.stored,tone:r.status,allowSave:key&&['restricted','unavailable'].includes(r.status),
       note:(key&&r.stored?'已保存。':'')+r.message+(key&&!r.stored?' 输入的密钥尚未保存。':'')};
   });
   const remove=button('trash','移除 '+title+' 的本机密钥',()=>{
     if(remove.disabled||!confirm('移除 '+credentials(row).name+' 在本插件中保存的密钥？'))return;
     return changeKey(row,async({provider})=>{
       if(seed)await rpc('forgetKey',{provider});else await rpc('forgetElevenKey');
       return {clear:true,note:'已移除本机密钥。'};
     });
   });
   const line=el('div','credentialInput');line.append(input,verify,remove);
   const status=el('small','keyReport');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
   const manual=el('button','keyLink','仅保存这把密钥');manual.type='button';manual.hidden=true;
   manual.onclick=()=>changeKey(row,async({provider})=>{
     const key=input.value.trim();
     if(seed)await rpc('saveKey',{provider,key});else await rpc('saveElevenKey',{key});
     return {clear:true,note:'已保存，可按账号权限使用。'};
   });
   container.append(line,status,manual);$('#accountKeys').append(container);
   Object.assign(row,{input,verify,remove,get,status,manual});rows.set(id,row);
   input.oninput=()=>{row.note='';row.tone='';row.allowSave=false;draw(row);};
   input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&!verify.disabled){e.preventDefault();verify.click();}};
 }
 function draw(row){
   const {provider,name,has,env}=credentials(row);
   const siteLock=seedSiteLock();
   const busy=working||state.busy?'请等当前操作完成':'';
   const lock=siteLock||(row.waiting?'正在处理这把密钥':busy);
   if(row.seed){
     siteSelect.value=pendingSeedSite||state.seedSite;
     setLock(siteSelect,lock||(anyKeyBusy()?'正在处理密钥':storageBusy?'正在更新视频存储配置':''));
   }
   const typed=Boolean(row.input.value.trim()),checked=state.keyChecks?.[provider];
   setLock(row.get,siteLock);row.get.setAttribute('aria-label','获取 '+name+' API Key');
   row.input.setAttribute('aria-label',name+' API Key');row.input.disabled=!!lock;
   row.input.placeholder=has?'已配置 · 输入新密钥可替换':'粘贴 API Key';
   row.verify.textContent=typed?'保存并验证':'验证连接';
   if(!typed)row.verify.setAttribute('aria-label','验证连接（'+name+'）');else row.verify.removeAttribute('aria-label');
   setLock(row.verify,lock||(!typed&&!has?'先粘贴此服务的 API Key':''));
   setLock(row.remove,lock);row.remove.hidden=!has||env;
   const previous=checked&&!typed?checked.message+' · '+new Date(checked.checkedAt).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}):'';
   const msg=siteLock||row.note||previous||(typed?'验证通过后保存。':has?(env?'使用环境变量':'已加密保存')+' · 本次尚未验证':'尚未配置');
   if(row.status.textContent!==msg)row.status.textContent=msg;
   row.status.dataset.tone=siteLock?'':row.tone||(!typed&&checked?.status)||'';
   row.manual.hidden=!row.allowSave||!typed;setLock(row.manual,lock);
 }
 function anyKeyBusy(){return Array.from(rows.values()).some(row=>row.waiting);}
 function refreshRows(){for(const row of rows.values())draw(row);}
 refreshRows();
 $('#dialog').addEventListener('close',()=>{for(const row of rows.values())clearRow(row);refreshRows();});
 return {refresh:refreshRows,clearSeed:()=>clearRow(rows.get('seed')),anyKeyBusy};
})();
