-- 由达芬奇脚本直接承载官方 API。通过本机私有目录传递 JSON，不开启网络端口。
return function(config)
local json = dofile(config.plugin..'/vendor/dkjson.lua')
local fillEleven=dofile(config.plugin..'/eleven-track.lua')
local trackSource=dofile(config.plugin..'/track-source.lua')
local r = config.resolve or fusion:GetResolve()
local objects = {[1]=r}
local count = 1
local allowed = {}
for name in string.gmatch([[GetProjectManager GetCurrentProject GetCurrentTimeline GetUniqueId GetName GetStartTimecode GetCurrentTimecode SetCurrentTimecode GetSetting GetStartFrame GetEndFrame SetMarkInOut ClearMarkInOut DuplicateTimeline SetCurrentTimeline DeleteTimelines GetSourceStartFrame GetMarkInOut GetSelectedClips GetCurrentVideoItem GetMediaPool GetMediaPoolItem GetClipProperty GetTrackCount GetTrackSubType GetTrackName GetItemListInTrack GetStart GetEnd GetTrackTypeAndIndex GetIsTrackLocked GetIsTrackEnabled AddTrack SetTrackName ImportMedia AppendToTimeline GetCurrentFolder GetRootFolder GetSubFolderList AddSubFolder SetCurrentFolder GetClipList GetMediaId GetMarkers AddMarker SaveProject GetCurrentPage OpenPage SaveAsNewRenderPreset DeleteRenderPreset LoadRenderPreset GetCurrentRenderMode SetCurrentRenderMode GetCurrentRenderFormatAndCodec SetCurrentRenderFormatAndCodec GetRenderCodecs SetRenderSettings AddRenderJob StartRendering GetRenderJobList GetRenderJobStatus IsRenderingInProgress DeleteRenderJob]], '%S+') do allowed[name]=true end
local function read(file)
    local f=io.open(file,'rb');if not f then return nil end
    local data=f:read('*a');f:close();return data
end
local function write(file,value)
    local f=assert(io.open(file..'.tmp','wb'));f:write(json.encode(value));f:close();assert(os.rename(file..'.tmp',file))
end
local function encode(value)
    if type(value)=='userdata' then count=count+1;objects[count]=value;return {_object=count} end
    -- Resolve 的 Lua 列表带 __flags 元数据，不能把它当成第 N 个片段返回。
    if type(value)=='table' then local out={};for k,v in pairs(value) do if k~='__flags' then out[k]=encode(v) end end;return out end
    if value==nil then return json.null end
    return value
end
local function decode(value)
    if type(value)=='table' then
        if value._object then return assert(objects[value._object],'远程对象已失效') end
        local out={};for k,v in pairs(value) do out[k]=decode(v) end;return out
    end
    return value
end
write(config.dir..'/ready.json',{ready=true})
local started=os.time()
local lastHeartbeat=0
while true do
    if read(config.dir..'/stop') then break end
    -- 单独记录宿主的心跳。面板可以识别达芬奇已退出，也能在系统从睡眠恢复后重新显示连接状态。
    local now=os.time()
    if now-lastHeartbeat>=2 then
        local tick=io.open(config.dir..'/host.clock','wb')
        if tick then tick:write(tostring(now));tick:close() end
        lastHeartbeat=now
    end
    local alive=read(config.dir..'/alive.json')
    if alive then local data=json.decode(alive);if data and os.time()-data.time>30 then break end
    elseif os.time()-started>120 then break end
    local raw=read(config.dir..'/request.json')
    if raw then
        os.remove(config.dir..'/request.json')
        local request,_,err=json.decode(raw)
        if request and type(request.id)=='string' and request.id:match('^[a-f0-9%-]+$') then
            local ok,value=pcall(function()
                if request.method=='SeedFillEleven' then
                    return encode(fillEleven(r,assert(objects[request.handle]),decode(request.args or {})))
                end
                if request.method=='SeedTrackSnapshot' or request.method=='SeedIsolateClip' then
                    return encode(trackSource(assert(objects[request.handle]),request.method,decode(request.args or {})))
                end
                assert(allowed[request.method],'不支持的达芬奇方法：'..tostring(request.method))
                local object=assert(objects[request.handle],'对象已失效')
                local method=assert(object[request.method],'达芬奇版本不支持此方法')
                local args=decode(request.args or {})
                return encode(method(object,unpack(args)))
            end)
            write(config.dir..'/response-'..request.id..'.json',ok and {ok=true,value=value} or {ok=false,error=tostring(value)})
        end
    end
    bmd.wait(0.01)
end
end
