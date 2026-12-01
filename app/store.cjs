const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
function atomic(file,data){
  fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
  const tmp=file+'.'+crypto.randomUUID()+'.tmp';
  try {fs.writeFileSync(tmp,JSON.stringify(data),{mode:0o600,flag:'wx',flush:true});fs.renameSync(tmp,file);}
  finally {fs.rmSync(tmp,{force:true});}
}
module.exports={atomic};
