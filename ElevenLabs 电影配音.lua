-- 两个菜单读取同一个活动版本；密钥、声音和生成记录使用同一用户目录。
local windows = package.config:sub(1,1) == '\\'
local root = windows and os.getenv('APPDATA')..'/Seed Audio Studio' or os.getenv('HOME')..'/Library/Application Support/Seed Audio Studio'
local pointer = io.open(root..'/active.txt','rb')
if not pointer then print('请先安装声音工作台'); return end
local version = pointer:read('*a')
pointer:close()
if not version:match('^release%-%x+$') then print('安装记录无效，请重新运行安装器'); return end
local plugin = root..'/'..version
local loader = loadfile(plugin..'/menu-launch.lua')
if not loader then print('请重新安装声音工作台，然后重新打开脚本'); return end
loader()(root,plugin,'eleven',resolve or bmd.scriptapp('Resolve'))
