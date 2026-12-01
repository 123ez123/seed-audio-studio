'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const {Host}=require('../app/host.cjs'),wave=require('../app/wave.cjs');
const cwd=path.resolve(__dirname,'..');

test('Eleven 回填在导入前获取点击时的播放头，并恢复素材箱',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'eleven-fill-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,'take.wav');wave.tone(file,330);
  const job={binding:{timelineId:'old',start:10}},anchor={timelineId:'current',start:45};
  const media={},oldFolder={},sequence=[];
  const bin={GetName:()=>'Seed Audio Studio',GetClipList:()=>[]};
  const pool={GetCurrentFolder:()=>oldFolder,GetRootFolder:()=>({GetSubFolderList:()=>[bin]}),
    SetCurrentFolder:folder=>{sequence.push(folder===bin?'bin':'restore');return true;},
    ImportMedia:files=>{sequence.push('import');assert.deepEqual(files,[file]);return [media];}};
  const host=new Host({});
  host.capture=async kind=>{assert.equal(kind,'head');sequence.push('head');return anchor;};
  host.check=async b=>{assert.equal(b,anchor);return {p:{GetMediaPool:()=>pool},t:{
    SeedFillEleven:(...args)=>{assert.deepEqual(args,[anchor,media,file,1]);sequence.push('fill');return {start:45,track:2,duplicate:false};}
  }};};
  assert.deepEqual(await host.fillEleven(job,{file}),{start:45,track:2,duplicate:false});
  assert.deepEqual(sequence,['head','bin','import','restore','fill']);
});

// 用生产 Lua 模块配一个小型 Resolve 替身，真正执行选轨逻辑；无需改动任何用户工程。
const {luaRunner}=require('./lua-runner.cjs');
const runtime=luaRunner();
const harness=`
local fill=dofile('app/eleven-track.lua')
local path='/out/take.wav'
local function media(file) return {GetClipProperty=function(self,key) assert(key=='File Path');return file end} end
local take=media(path)
local function track(kind,locked,enabled)
    return {layout=kind or 'mono',locked=locked or false,enabled=enabled~=false,clips={}}
end
local function session(tracks)
    local a={projectId='p',timelineId='t',start=45,fps=24}
    local t={id='t',tracks=tracks,head='00:00:01:21'}
    local p={id='p',current=t};local pool={appends=0}
    local r={GetProjectManager=function() return {GetCurrentProject=function() return p end} end}
    function p:GetUniqueId() return self.id end
    function p:GetCurrentTimeline() return self.current end
    function p:GetMediaPool() return pool end
    function t:GetUniqueId() return self.id end
    function t:GetSetting(k) assert(k=='timelineFrameRate');return '24' end
    function t:GetStartFrame() return 0 end
    function t:GetTrackCount(ty) assert(ty=='audio');return #self.tracks end
    function t:GetItemListInTrack(ty,i) return self.tracks[i].clips end
    function t:GetIsTrackEnabled(ty,i) return self.tracks[i].enabled end
    function t:GetIsTrackLocked(ty,i) return self.tracks[i].locked end
    function t:GetTrackSubType(ty,i) return self.tracks[i].layout end
    function t:AddTrack(ty,sub) assert(ty=='audio');table.insert(self.tracks,track(sub));return true end
    function t:GetCurrentTimecode() return self.head end
    function t:SetCurrentTimecode(h) self.head=h;return true end
    function pool:AppendToTimeline(args)
        assert(#args==1);local v=args[1];assert(v.mediaType==2 and v.mediaPoolItem==take)
        local record=v.recordFrame+(self.shift or 0);local index=v.trackIndex
        local clip={GetTrackTypeAndIndex=function() return {'audio',index} end,GetStart=function() return record end,
            GetEnd=function() return record+48 end,GetMediaPoolItem=function() return v.mediaPoolItem end}
        self.appends=self.appends+1;table.insert(t.tracks[index].clips,clip);t.head='00:00:03:21';return {clip}
    end
    return t,p,pool,a,function(channels,override)
        return fill(r,t,{a,take,override or path,channels or 1})
    end
end
`;
function luaCase(name,body){
  test(name,{skip:runtime?false:'安装 Lua 5.1+ 或在安装 Resolve Studio 的 macOS 下运行宿主模拟'},()=>{
    const r=spawnSync(runtime.cmd,runtime.args,{cwd,input:harness+body,encoding:'utf8',timeout:12000});
    assert.equal(r.status,0,String(r.error||r.stderr));
  });
}
luaCase('同一帧重复回填、移动播放头和跨时间线放置',`
local t,p,pool,a,go=session({track('Stereo')})
local first=go();assert(first.start==45 and first.track==1 and first.timelineId=='t' and first['end']==93 and not first.duplicate)
assert(t.head=='00:00:01:21')
local again=go();assert(again.duplicate and pool.appends==1 and #t.tracks==1)
a.start=90;local moved=go();assert(moved.start==90 and moved.track==2 and pool.appends==2)
local otherTimeline,_,nextPool,b,elsewhere=session({track()})
otherTimeline.id='otherTimeline';b.timelineId=otherTimeline.id
local other=elsewhere();assert(not other.duplicate and other.timelineId=='otherTimeline' and nextPool.appends==1)
`);
luaCase('全轨已占用、锁定、禁用或环绕声的轨道均跳过',`
local t,p,pool,a,go=session({track(),track('mono',true),track('mono',false,false),track('5.1'),track('Stereo')})
t.tracks[1].clips={{GetStart=function() return 1 end}}
local result=go();assert(result.track==5 and #t.tracks==5)
assert(#t.tracks[1].clips==1 and #t.tracks[2].clips==0 and #t.tracks[3].clips==0 and #t.tracks[4].clips==0)
`);
luaCase('立体声避免单声道轨，自动建立全空立体声轨',`
local t,p,pool,a,go=session({track('mono')})
local placed=go(2);assert(placed.track==2 and t.tracks[2].layout=='stereo')
`);
luaCase('切换时间线、源文件或目标轨状态会中止，返回帧不一致也能检测',`
local t,p,pool,a,go=session({track()})
p.current={GetUniqueId=function() return 'new-timeline' end}
assert(not pcall(go) and pool.appends==0)
p.current=t
assert(not pcall(go,1,'/other/file') and pool.appends==0)
local reads=0
function t:GetTrackSubType(ty,i)
 reads=reads+1;if reads==2 then t.tracks[i].clips={true} end
 return 'mono'
end
assert(not pcall(go) and pool.appends==0)
t.tracks[1].clips={};pool.shift=1;local ok,err=pcall(go)
assert(not ok and err:find('帧位置异常') and pool.appends==1)
`);
luaCase('SDK 无法读取轨道片段时不会误判为空轨',`
local t,p,pool,a,go=session({track()})
function t:GetItemListInTrack() return nil end
assert(not pcall(go) and pool.appends==0)
`);
