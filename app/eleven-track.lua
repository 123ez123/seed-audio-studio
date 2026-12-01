-- 在达芬奇宿主内完成最后一次核验与写入，避免逐个剪点往返调用插件。
local function items(t,index)
    local list=t:GetItemListInTrack('audio',index)
    assert(type(list)=='table','无法读取音轨上的片段，请重新回填')
    return list
end

local function writable(t,index,channels)
    if t:GetIsTrackEnabled('audio',index)~=true or t:GetIsTrackLocked('audio',index)~=false then return false end
    local layout=string.lower(t:GetTrackSubType('audio',index) or '')
    return layout=='stereo' or (channels==1 and layout=='mono')
end

local function sameFile(media,file)
    if not media then return false end
    local actual=media:GetClipProperty('File Path')
    if actual==file then return true end
    -- Windows 宿主可能使用反斜杠、大小写不同的盘符返回同一个绝对路径。
    if type(actual)=='string' and (file:match('^%a:[/\\]') or file:match('^[/\\][/\\]')) then
        return actual:gsub('\\','/'):lower()==file:gsub('\\','/'):lower()
    end
    return false
end

local function checkContext(resolve,t,a)
    local project=resolve:GetProjectManager():GetCurrentProject()
    local current=project and project:GetCurrentTimeline()
    assert(project and project:GetUniqueId()==a.projectId and current and current:GetUniqueId()==a.timelineId
        and t:GetUniqueId()==a.timelineId,'回填期间已切换工程或时间线，请在目标时间线重新点击回填')
    assert(tonumber(t:GetSetting('timelineFrameRate'))==a.fps,'时间线帧率已改变，请重新回填')
    return project
end

local function placement(a,index,clip,duplicate)
    local where=clip:GetTrackTypeAndIndex()
    local start,finish=clip:GetStart(),clip:GetEnd()
    assert(where and where[1]=='audio' and where[2]==index and start==a.start and type(finish)=='number' and finish>start,
        '达芬奇返回的轨道或帧位置异常，请在时间线核对刚新增的片段')
    return {projectId=a.projectId,timelineId=a.timelineId,track=index,start=start,['end']=finish,duplicate=duplicate}
end

return function(resolve,t,args)
    local a,media,file,channels=args[1],args[2],args[3],args[4]
    local project=checkContext(resolve,t,a)
    assert(type(a.start)=='number' and a.start==math.floor(a.start) and a.start>=t:GetStartFrame(),'回填目标帧无效')
    assert(channels==1 or channels==2,'无法确认配音声道')
    assert(sameFile(media,file),'媒体池中的配音文件已更换，请重新导入')
    local count=t:GetTrackCount('audio')
    assert(type(count)=='number' and count>=0,'无法读取当前时间线的音轨')
    local track
    for i=1,count do
        local list=items(t,i)
        if not track and #list==0 and writable(t,i,channels) then track=i end
        -- 位置和生成文件共同标记一次回填。改轨名、调轨序或重开插件后仍可去重。
        -- 只查起点相同的片段的媒体属性，长时间线也无需逐个读取全部素材信息。
        for _,clip in ipairs(list) do
            if clip:GetStart()==a.start and sameFile(clip:GetMediaPoolItem(),file) then
                checkContext(resolve,t,a)
                return placement(a,i,clip,true)
            end
        end
    end
    project=checkContext(resolve,t,a)
    if not track then
        assert(t:GetTrackCount('audio')==count,'音轨数量已改变，请重新回填')
        assert(t:AddTrack('audio',channels==1 and 'mono' or 'stereo'),'无法新建配音轨')
        track=count+1
        assert(t:GetTrackCount('audio')==track,'新音轨位置已改变，请重新回填')
    end
    -- 写入之前重新逐项确认，轨道刚被锁定、静音或放入其他素材时即停。
    assert(writable(t,track,channels) and #items(t,track)==0,'目标轨道已经变化，请重新点击回填')
    local pool=checkContext(resolve,t,a):GetMediaPool()
    local previous=t:GetCurrentTimecode()
    local added=pool:AppendToTimeline({{mediaPoolItem=media,trackIndex=track,recordFrame=a.start,mediaType=2}})
    assert(type(added)=='table' and #added==1,'达芬奇未能确认配音片段，请在时间线核对后重试')
    local clip=added[1]
    assert(sameFile(clip:GetMediaPoolItem(),file),'写入的文件与所选台词不同，请检查时间线')
    local result=placement(a,track,clip,false)
    -- 宿主可能在写入后把播放头推到片尾。仅复位本次宿主调用期间产生的变化。
    local current=project:GetCurrentTimeline()
    if current and current:GetUniqueId()==a.timelineId and t:GetCurrentTimecode()~=previous then
        t:SetCurrentTimecode(previous)
    end
    return result
end
