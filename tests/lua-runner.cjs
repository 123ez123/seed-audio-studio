'use strict';
const fs=require('node:fs'),{spawnSync}=require('node:child_process');
function luaRunner(){
  for(const cmd of ['lua','lua5.4','luajit','lua5.1']){
    if(spawnSync(cmd,['-v'],{encoding:'utf8'}).status===0)return {cmd,args:['-']};
  }
  const lib='/Applications/DaVinci Resolve/DaVinci Resolve.app/Contents/Libraries/Fusion/libluajit-5.1.2.dylib';
  if(process.platform!=='darwin'||!fs.existsSync(lib))return null;
  // Resolve Studio for macOS 随附 LuaJIT 动态库。在测试进程里单独加载，不需打开 Resolve。
  const loader=`
import ctypes as c,sys
lib=c.CDLL(sys.argv[1])
def fn(name,ret,*args):
 f=getattr(lib,name)
 f.restype=ret
 f.argtypes=args
 return f
p=c.c_void_p
state=fn('luaL_newstate',p)()
fn('luaL_openlibs',None,p)(state)
err=fn('luaL_loadstring',c.c_int,p,c.c_char_p)(state,sys.stdin.buffer.read())
if not err: err=fn('lua_pcall',c.c_int,p,c.c_int,c.c_int,c.c_int)(state,0,0,0)
if err: print(fn('lua_tolstring',c.c_char_p,p,c.c_int,p)(state,-1,None).decode(),file=sys.stderr)
fn('lua_close',None,p)(state)
sys.exit(1 if err else 0)
`;
  return {cmd:'python3',args:['-c',loader,lib]};
}
module.exports={luaRunner};
