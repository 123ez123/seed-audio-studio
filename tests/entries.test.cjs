'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const {luaRunner}=require('./lua-runner.cjs');
const menuFiles={'Seed Audio Studio.lua':'seed','ElevenLabs 电影配音.lua':'eleven'};
const cwd=path.join(__dirname,'..'),runtime=luaRunner();
const python=([process.platform==='win32'?'python':'python3','python'].find(exe=>spawnSync(exe,['--version']).status===0));

for(const [menu,entry] of Object.entries(menuFiles)){
  for(const windows of [false,true]){
    test((windows?'Windows':'macOS')+' 菜单入口 '+entry+' 传入正确的模式并复用同一安装', {skip:!runtime},()=>{
      const script=String.raw`
local original=loadfile
local run=assert(original([[${menu}]]))
local windows=${windows}
local home=windows and [[C:/Users/Film Editor/AppData/Roaming]] or [[/Users/Studio Film]]
local root=home..(windows and '/Seed Audio Studio' or '/Library/Application Support/Seed Audio Studio')
local plugin=root..'/release-abc12'
local exe=windows and [[C:/Program Files/DaVinci Resolve/Electron.exe]] or [[/Applications/DaVinci Resolve/Electron]]
local cmds={}
local context
local version='release-abc12'
-- 仅在独立 Lua 进程中替换宿主环境。真实的用户目录、脚本菜单和 Resolve 工程都不会被触及。
package.config=windows and [[\]] or '/'
os.getenv=function(name) assert(name==(windows and 'APPDATA' or 'HOME'));return home end
os.execute=function(cmd) table.insert(cmds,cmd);return 0 end
io.open=function(name,mode)
    assert(mode=='rb')
    local value
    if name==root..'/active.txt' then value=version
    elseif name==root..'/electron.txt' then value=exe
    else error('unexpected file: '..name) end
    return {read=function() return value end, close=function() end}
end
resolve={}
loadfile=function(p) assert(p==plugin..'/menu-launch.lua');return original('app/menu-launch.lua') end
dofile=function(p) assert(p==plugin..'/resolve-host.lua');return function(c) context=c end end
run()
assert(#cmds==2 and context.resolve==resolve and context.plugin==plugin)
local command=cmds[2]
assert(command:find(exe,1,true) and command:find(plugin..'/main.cjs',1,true))
assert(command:find('--studio-entry=${entry}',1,true) and command:find('--seed-bridge='..context.dir,1,true))
assert(context.dir:find(root..'/ipc/',1,true)==1 and cmds[1]:find(context.dir,1,true))
if windows then assert(command:find('start "" ',1,true)==1) else assert(command:sub(-1)=='&') end
version='../not-a-release'
print=function() end
run()
assert(#cmds==2)
`;
      const r=spawnSync(runtime.cmd,runtime.args,{cwd,input:script,encoding:'utf8',timeout:10000});
      assert.equal(r.status,0,String(r.error||r.stderr));
    });
  }
}

test('两个分发包均包含经过校验的中文菜单、英文菜单和共用启动器', {skip:!python},t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'seed-dual-package-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  // 在临时副本生成校验清单，运行测试不会改动源码目录中的发布清单。
  for(const name of [...Object.keys(menuFiles),'app','docs','package.json','使用说明.txt','README.md','LICENSE','THIRD_PARTY_NOTICES.md','Install-Mac.command','Install-Windows.cmd']){
    fs.cpSync(path.join(cwd,name),path.join(dir,name),{recursive:true});
  }
  fs.mkdirSync(path.join(dir,'tests'));fs.copyFileSync(path.join(cwd,'tests','package.py'),path.join(dir,'tests','package.py'));
  const output=path.join(dir,'dist');
  // Windows 检出文件不保存 POSIX +x 位。由打包机显式设置 Mac 安装器权限。
  const pack=spawnSync(python,[path.join(dir,'tests','package.py'),output],{cwd:dir,encoding:'utf8'});
  assert.equal(pack.status,0,pack.stderr);
  const check=spawnSync(python,['-c',`
from pathlib import Path
from zipfile import ZipFile
zips=list(Path('dist').glob('*.zip'))
assert len(zips)==2
for z in zips:
    with ZipFile(z) as a:
        for name in ['Seed Audio Studio.lua','ElevenLabs 电影配音.lua','app/menu-launch.lua']:
            assert a.read(z.stem+'/'+name)==Path(name).read_bytes()
        assert a.getinfo(z.stem+'/ElevenLabs 电影配音.lua').flag_bits & 0x800
`],{cwd:dir,encoding:'utf8'});
  assert.equal(check.status,0,check.stderr);
});
