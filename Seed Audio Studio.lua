-- Resolve 的脚本菜单是入口。应用路径由安装器记录，所有本机请求只经过当前用户的私有目录。
local win=package.config:sub(1,1)=="\\"
local root=win and (os.getenv('APPDATA')..'/Seed Audio Studio') or (os.getenv('HOME')..'/Library/Application Support/Seed Audio Studio')
local function read(p) local f=io.open(p,'rb');if not f then return nil end local s=f:read('*a');f:close();return s end
local function quote(s) return win and ('"'..s..'"') or ("'"..s:gsub("'","'\\''").."'") end
local installed=read(root..'/active.txt')
if not installed or not installed:match('^release%-%x+$') then print('请重新安装 Seed Audio Studio');return end
local plugin=root..'/'..installed
local exe=read(root..'/electron.txt')
if not exe then print('请重新安装以定位达芬奇窗口组件');return end
local dir=root..'/ipc/'..os.time()..'-'..tostring({}):gsub('[^%w]','')
local command
if win then os.execute('mkdir '..quote(dir)..' >nul 2>&1');command='start "" '..quote(exe)..' '..quote(plugin..'/main.cjs')..' '..quote('--seed-bridge='..dir)
else os.execute('umask 077 && mkdir -p '..quote(dir));command=quote(exe)..' '..quote(plugin..'/main.cjs')..' '..quote('--seed-bridge='..dir)..' > /dev/null 2>&1 &' end
os.execute(command)
local ok,err=pcall(dofile(plugin..'/resolve-host.lua'),{dir=dir,plugin=plugin,resolve=resolve or bmd.scriptapp('Resolve')})
if not ok then print('Seed Audio Studio · '..tostring(err)) end
