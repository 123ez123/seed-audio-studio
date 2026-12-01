'use strict';
window.keySettings=(()=>{
 const rows=new Map();
 for(const [provider,name,id] of [['seed','Seed Audio · BytePlus','key'],['eleven','ElevenLabs','el-key']]){
   const container=document.createElement('section');container.className='credentialCard';container.dataset.provider=provider;
   const title=el('h3','',name),get=el('button','keyLink','获取 API Key ↗');
   title.id=provider+'-service-name';container.setAttribute('aria-labelledby',title.id);get.type='button';get.setAttribute('aria-label','获取 '+name+' API Key');get.onclick=()=>action(()=>rpc('openKeyPage',{provider}));
   const head=el('div','credentialHead');head.append(title,get);
   const input=el('input');input.id=id;input.type='password';input.autocomplete='off';input.spellcheck=false;
   input.setAttribute('aria-label',name+' API Key');input.placeholder='粘贴 API Key';
   const verify=el('button','keyVerify','验证连接'),remove=button('trash','移除 '+name+' 的本机密钥',async()=>{
     if(row.waiting||state.busy)return;
     if(!confirm('移除 '+name+' 在本插件中保存的密钥？'))return;
     row.waiting=true;draw(row);
     try{await rpc(provider==='seed'?'forgetKey':'forgetElevenKey');
       input.value='';row.note='已移除本机密钥。';row.tone='';row.allowSave=false;await refresh();
     }catch(e){row.note=e.message;row.tone='unavailable';}finally{row.waiting=false;draw(row);}
   });
   const line=el('div','credentialInput');line.append(input,verify,remove);
   const status=el('small','keyReport'),manual=el('button','keyLink','仅保存这把密钥');manual.type='button';manual.hidden=true;
   status.setAttribute('role','status');status.setAttribute('aria-live','polite');container.append(head,line,status,manual);
   $('#accountKeys').append(container);
   const row={provider,input,verify,remove,status,manual,waiting:false,allowSave:false,note:'',tone:''};rows.set(provider,row);
   verify.onclick=()=>action(async()=>{
     if(row.waiting)return;
     row.waiting=true;row.note='正在连接 '+name+'…';row.tone='';row.allowSave=false;draw(row);
     try{
       const candidate=input.value.trim();
       const r=await rpc('verifyKey',{provider,key:candidate});
       row.tone=r.status;row.allowSave=!!candidate&&['restricted','unavailable'].includes(r.status);
       row.note=(candidate&&r.stored?'已保存。':'')+r.message;
       if(r.stored)input.value='';
       if(!r.stored&&candidate)row.note+=' 输入的密钥尚未保存。';
       await refresh();
     }catch(e){row.note=e.message;row.tone='unavailable';}
     finally{row.waiting=false;draw(row);}
   });
   manual.onclick=()=>action(async()=>{
     if(row.waiting||state.busy)return;
     row.waiting=true;draw(row);
     try{await rpc(provider==='seed'?'saveKey':'saveElevenKey',{key:input.value.trim()});
       input.value='';row.note='已保存，可按账号权限使用。';row.tone='';row.allowSave=false;await refresh();
     }catch(e){row.note=e.message;row.tone='unavailable';}finally{row.waiting=false;draw(row);}
   });
   input.oninput=()=>{row.note='';row.tone='';row.allowSave=false;draw(row);};
   input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&!verify.disabled){e.preventDefault();verify.click();}};
 }
 function draw(row){
   const seed=row.provider==='seed',has=seed?state.hasKey:state.eleven?.hasKey,env=!seed&&state.eleven?.keySource==='env';
   const typed=Boolean(row.input.value.trim()),checked=state.keyChecks?.[row.provider];
   row.verify.textContent=typed?'保存并验证':'验证连接';
   if(!typed)row.verify.setAttribute('aria-label','验证连接（'+(seed?'Seed Audio':'ElevenLabs')+'）');else row.verify.removeAttribute('aria-label');
   setLock(row.verify,row.waiting?'正在处理这把密钥':state.busy?'请等生成任务完成':!typed&&!has?'先粘贴此服务的 API Key':'');
   row.input.disabled=row.waiting;
   setLock(row.remove,row.waiting||state.busy?'请等当前操作完成':'');row.remove.hidden=!has||env;
   row.input.placeholder=has?'已配置 · 输入新密钥可替换':'粘贴 API Key';
   const previous=checked&&!typed?checked.message+' · '+new Date(checked.checkedAt).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}):'';
   const msg=row.note||previous||(typed?'验证通过后保存。':has?(env?'使用环境变量':'已加密保存')+' · 本次尚未验证':'尚未配置');
   if(row.status.textContent!==msg)row.status.textContent=msg;
   row.status.dataset.tone=row.tone||(!typed&&checked?.status)||'';
   row.manual.hidden=!row.allowSave||!typed;setLock(row.manual,row.waiting||state.busy?'请等当前操作完成':'');
 }
 for(const row of rows.values())draw(row);
 $('#dialog').addEventListener('close',()=>{for(const row of rows.values()){row.input.value='';row.note='';row.allowSave=false;row.tone='';draw(row);}});
 return {refresh(){for(const row of rows.values())draw(row);}};
})();
