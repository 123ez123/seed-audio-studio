-- 唯一的宿主桥由 Electron 的单实例锁确定。再打开菜单时附带入口名，备用桥会收到 stop。
return function(root,plugin,entry,resolve)
    assert(entry=='seed' or entry=='eleven','无效的声音工作台入口')
    local f=io.open(root..'/electron.txt','rb')
    if not f then print('请重新运行安装器以定位达芬奇的窗口组件');return end
    local exe=f:read('*a')
    f:close()
    local windows=package.config:sub(1,1)=='\\'
    local function quote(s)
        if windows then return '"'..s..'"' end
        return "'"..s:gsub("'","'\\''").."'"
    end
    local dir=root..'/ipc/'..os.time()..'-'..tostring({}):gsub('[^%w]','')
    local args=quote(exe)..' '..quote(plugin..'/main.cjs')..' '..quote('--seed-bridge='..dir)..' '..quote('--studio-entry='..entry)
    if windows then
        os.execute('mkdir '..quote(dir)..' >nul 2>&1')
        os.execute('start "" '..args)
    else
        os.execute('umask 077 && mkdir -p '..quote(dir))
        os.execute(args..' > /dev/null 2>&1 &')
    end
    local ok,err=pcall(dofile(plugin..'/resolve-host.lua'),{dir=dir,plugin=plugin,resolve=resolve})
    if not ok then print('声音工作台 · '..tostring(err)) end
end
