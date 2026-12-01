-- 片段列表一次跨进程返回。含几百个剪点时，避免每个属性都单独等待一次通讯。
local function signature(item,kind,index)
    local media=item:GetMediaPoolItem()
    return {id=item:GetUniqueId(),name=item:GetName(),start=item:GetStart(),finish=item:GetEnd(),
      source=item:GetSourceStartFrame(),media=media and media:GetUniqueId() or '',kind=kind,index=index}
end
local function matches(item,source,kind,index)
    if source.kind~=kind or source.index~=index then return false end
    local s=signature(item,kind,index)
    return s.start==source.start and s.finish==source.finish and s.name==source.name and s.media==source.media and s.source==source.source
end
return function(t,method,args)
    if method=='SeedTrackSnapshot' then
        local kind,index=args[1],args[2]
        assert((kind=='audio' or kind=='video') and type(index)=='number' and index>=1 and index<=t:GetTrackCount(kind),'轨道不存在')
        local result={}
        for _,item in ipairs(t:GetItemListInTrack(kind,index) or {}) do
            local s=signature(item,kind,index);s.enabled=item:GetClipEnabled();s.linked={}
            if kind=='video' then for _,link in ipairs(item:GetLinkedItems() or {}) do
                local ti=link:GetTrackTypeAndIndex()
                if ti and ti[1]=='audio' and link:GetClipEnabled() then table.insert(s.linked,signature(link,'audio',ti[2])) end
            end end
            table.insert(result,s)
        end
        return result
    end
    -- 仅对本次创建的临时时间线调整可见性，原工程的轨道开关和剪辑状态不动。
    local clip,workId=args[1],args[2]
    assert(t:GetUniqueId()==workId and t:GetName():match('^SA Reference '),'只允许隔离临时时间线')
    local wanted={clip};for _,a in ipairs(clip.linked or {}) do table.insert(wanted,a) end
    local found,remove,kept={},{},{}
    -- 导出器可能忽略用于预览的轨道开关。只在副本上移除无关片段，再逐项确认余下的对象。
    local kinds=clip.kind=='video' and {'video','audio'} or {'audio'}
    for _,kind in ipairs(kinds) do
        for i=1,t:GetTrackCount(kind) do
            if t:GetIsTrackLocked(kind,i) then assert(t:SetTrackLock(kind,i,false),'无法解锁临时轨道') end
            for _,item in ipairs(t:GetItemListInTrack(kind,i) or {}) do
                local keep=false
                for n,s in ipairs(wanted) do if matches(item,s,kind,i) then
                    assert(not found[n],'临时轨道上存在重叠同源片段，无法唯一识别');found[n]=true;keep=true
                end end
                if keep then
                    kept[item:GetUniqueId()]=true
                    if not t:GetIsTrackEnabled(kind,i) then assert(t:SetTrackEnable(kind,i,true),'无法启用临时轨道') end
                else table.insert(remove,item) end
            end
        end
    end
    assert(found[1],'目标片段已改变，请重新读取轨道')
    if #remove>0 then assert(t:DeleteClips(remove,false),'无法从临时副本隔离无关片段') end
    for _,kind in ipairs(kinds) do for i=1,t:GetTrackCount(kind) do
        for _,item in ipairs(t:GetItemListInTrack(kind,i) or {}) do
            local id=item:GetUniqueId();assert(kept[id],'临时副本仍含无关片段');kept[id]=nil
        end
    end end
    assert(next(kept)==nil,'临时副本缺少目标片段')
    return true
end
