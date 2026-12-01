const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {ensure}=require('./provider.cjs');
const values=x=>Object.values(x||{});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function frame(tc,fps,drop){
  const m=/^(\d+):(\d\d):(\d\d)[:;](\d{2,3})$/.exec(tc);
  ensure(m&&fps>0,'无法读取当前时间码');
  const [h,min,s,f]=m.slice(1).map(Number),nominal=Math.round(fps),minutes=h*60+min;
  let result=((minutes*60)+s)*nominal+f;
  if(drop||tc.includes(';')){ensure([30,60,120].includes(nominal),'当前丢帧时码格式不受支持');result-=Math.round(nominal/15)*(minutes-Math.floor(minutes/10));}
  return result;
}
async function restoreMarks(t,saved){
    const current=await t.GetMarkInOut();
    for(const kind of ['video','audio']){
      const old=saved?.[kind]||{},now=current?.[kind]||{};
      if(old.in===now.in&&old.out===now.out)continue;
      if(Number.isInteger(old.in)&&Number.isInteger(old.out))ensure(await t.SetMarkInOut(old.in,old.out,kind),'请核对时间线原有的入点和出点');
      else if(!Number.isInteger(old.in)&&!Number.isInteger(old.out))await t.ClearMarkInOut(kind);
    }
}
// 媒体箱按生成文件的完整路径复用，以便从历史结果回填同一个音频版本。
async function importResult(pool,file){
    let media;
    const original=await pool.GetCurrentFolder(),root=await pool.GetRootFolder();
    let bin;
    for(const f of values(await root.GetSubFolderList()))if(await f.GetName()==='Seed Audio Studio'){bin=f;break;}
    bin=bin||await pool.AddSubFolder(root,'Seed Audio Studio');ensure(bin&&await pool.SetCurrentFolder(bin),'无法建立结果素材箱');
    try{
      for(const f of values(await bin.GetClipList()))if(await f.GetClipProperty('File Path')===file){media=f;break;}
      if(!media)media=values(await pool.ImportMedia([file]))[0];
    }finally{if(original)await pool.SetCurrentFolder(original);}
    ensure(media,'达芬奇无法导入这个 WAV');
    return media;
}
class Host{
  constructor(resolve){this.resolve=resolve;}
  async ctx(){
    const pm=await this.resolve.GetProjectManager(),p=await pm.GetCurrentProject(),t=p&&await p.GetCurrentTimeline();
    ensure(t,'请先打开工程和时间线');return {pm,p,t};
  }
  async capture(kind='head'){
    const {p,t}=await this.ctx(),fps=parseFloat(await t.GetSetting('timelineFrameRate')),tc=await t.GetCurrentTimecode();
    const drop=(await t.GetSetting('timelineDropFrameTimecode'))==='1';
    const startFrame=await t.GetStartFrame(),delta=frame(tc,fps,drop)-frame(await t.GetStartTimecode(),fps,drop);
    const b={projectId:await p.GetUniqueId(),timelineId:await t.GetUniqueId(),project:await p.GetName(),timeline:await t.GetName(),fps,tc,start: startFrame+(delta<0?delta+frame('24:00:00:00',fps,drop):delta),kind};
    if(kind==='clip'){
      const selected=values(await t.GetSelectedClips());
      ensure(selected.length,'请先在时间线选中一个片段');let item=selected[0];
      // 链接的音画片段常会同时选中，起止相同才视为同一个剪点。
      for(const other of selected.slice(1))ensure(await item.GetStart()===await other.GetStart()&&await item.GetEnd()===await other.GetEnd(),'选中了多个不同剪点，请选一个镜头');
      Object.assign(b,{clipId:await item.GetUniqueId(),clipName:await item.GetName(),start:await item.GetStart(),end:await item.GetEnd(),track:values(await item.GetTrackTypeAndIndex())});
    }else if(kind==='range'){
      const marks=await t.GetMarkInOut(),m=marks?.video||marks?.audio;
      ensure(m&&Number.isInteger(m.in)&&Number.isInteger(m.out)&&m.out>=m.in,'请先在时间线上设置入点 I 和出点 O');
      b.start=startFrame+m.in;b.end=startFrame+m.out+1;
    }
    ensure(Number.isSafeInteger(b.start)&&b.start>=startFrame,'绑定帧无效');return b;
  }
  async check(b){
    const ctx=await this.ctx(),{p,t}=ctx;
    ensure(await p.GetUniqueId()===b.projectId && await t.GetUniqueId()===b.timelineId,'请切回「'+b.project+' / '+b.timeline+'」再操作');
    ensure(parseFloat(await t.GetSetting('timelineFrameRate'))===b.fps,'时间线帧率已改变，请重新定位');
    if(b.clipId){
      const list=values(await t.GetItemListInTrack(b.track[0],b.track[1]));let matched=false;
      for(const clip of list)if(await clip.GetUniqueId()===b.clipId){matched=await clip.GetStart()===b.start&&await clip.GetEnd()===b.end;if(matched&&b.signature){const media=await clip.GetMediaPoolItem();matched=(!media?'':await media.GetUniqueId())===b.signature.media&&await clip.GetSourceStartFrame()===b.signature.source;}break;}
      ensure(matched,'原片段已移动、裁剪或删除，请重新绑定');
    }
    return ctx;
  }
  async selectedFiles(){
    const {p}=await this.ctx(),pool=await p.GetMediaPool(),files=[];
    for(const item of values(await pool.GetSelectedClips())){const file=await item.GetClipProperty('File Path');if(file)files.push(file);}
    ensure(files.length,'请先在达芬奇媒体池选中源文件');return files;
  }
  async fill(job,entry){
    const {p,t}=await this.check(job.binding),pool=await p.GetMediaPool(),start=job.binding.start;
    const count=await t.GetTrackCount('audio'),key=job.id+'-'+entry.index;
    const name='SA · '+(entry.name||'音轨').slice(0,26)+' · '+key.slice(0,8)+'-'+(entry.index+1);
    // 专属轨与绝对文件名联合去重。即使写入后程序意外关闭，下一次也能找回片段。
    let track;
    for(let i=1;i<=count;i++)if(await t.GetTrackName('audio',i)===name){
      track=i;
      for(const item of values(await t.GetItemListInTrack('audio',i))){
        const media=await item.GetMediaPoolItem();
        if(media&&await media.GetClipProperty('File Path')===entry.file){
          ensure(await item.GetStart()===start,'此版本已被移动，请在时间线核对原片段');
          return {track,start,end:await item.GetEnd(),duplicate:true};
        }
        throw Error('该结果轨已有其他素材，已停止以保护剪辑');
      }
      break;
    }
    ensure(!entry.filled,'原回填片段已经移除或轨道被改名，请在达芬奇核对');
    const before=await t.GetCurrentTimecode(),marks=await t.GetMarkInOut();
    const media=await importResult(pool,entry.file);
    await this.check(job.binding);
    if(!track){ensure(await t.AddTrack('audio','stereo'),'无法新建音轨');track=await t.GetTrackCount('audio');ensure(await t.SetTrackName('audio',track,name),'新音轨命名失败');}
    ensure(!await t.GetIsTrackLocked('audio',track),'结果音轨已锁定，请解锁后重试');
    await this.check(job.binding);
    const item=values(await pool.AppendToTimeline([{mediaPoolItem:media,trackIndex:track,recordFrame:start,mediaType:2}]))[0];
    ensure(item,'时间线写入失败，请检查轨道编辑权限');const actual=await item.GetStart(),end=await item.GetEnd();await restoreMarks(t,marks);
    ensure(actual===start&&end>start,'写入后帧位置异常，请检查刚新增的结果轨');
    await sleep(180);
    if(await t.GetCurrentTimecode()!==before){const after=await this.capture();if(after.start===end&&after.timelineId===job.binding.timelineId)await t.SetCurrentTimecode(before);}
    return {track,start:actual,end,duplicate:false};
  }
  async fillEleven(job,entry){
    // 此任务以按下回填时的播放头为准。素材导入可能耗时，先记住点击时所在的工程、时间线和帧。
    const anchor=await this.capture('head');
    const channels=require('./wave.cjs').inspect(entry.file).channels;
    ensure(channels===1||channels===2,'配音回填只支持单声道或立体声 WAV');
    const {p,t}=await this.check(anchor);
    const media=await importResult(await p.GetMediaPool(),entry.file);
    // 把最终复核、去重、选择空轨和写入放进同一个宿主调用，缩短用户同时编辑时的竞态窗口。
    return t.SeedFillEleven(anchor,media,entry.file,channels);
  }
  async exportRange(binding,kind,dir,onProgress=()=>{},isolate=null){
    const page=await this.resolve.GetCurrentPage();
    const {p,t}=await this.check(binding),video=kind==='video',seconds=(binding.end-binding.start)/binding.fps;
    ensure(Number.isFinite(seconds)&&seconds>0,'请先绑定选中片段或 I/O 范围');
    ensure(seconds>=(video?4:2)&&seconds<=360,'当前范围须为 '+(video?4:2)+' 至 360 秒');
    const originalId=await t.GetUniqueId(),head=await t.GetCurrentTimecode(),marks=await t.GetMarkInOut();
    ensure(!await p.IsRenderingInProgress(),'达芬奇正在导出其他任务，请稍后再试');
    const preset='SeedAudio_'+crypto.randomUUID(),mode=await p.GetCurrentRenderMode(),format=await p.GetCurrentRenderFormatAndCodec();
    ensure(await p.SaveAsNewRenderPreset(preset),'无法备份当前导出设置');
    let id,work,finished=false;
    try{
      fs.mkdirSync(dir,{recursive:true,mode:0o700});
      // 渲染在复制的时间线上执行，避免交付页改掉原片的入出点。
      work=await t.DuplicateTimeline('SA Reference '+crypto.randomUUID());
      ensure(work&&await p.SetCurrentTimeline(work),'无法建立参考导出时间线');
      if(isolate)ensure(await work.SeedIsolateClip(isolate,await work.GetUniqueId()),'无法隔离目标片段');
      ensure(await this.resolve.OpenPage('deliver'),'无法打开达芬奇交付页');
      await sleep(250);ensure(await p.SetCurrentTimeline(work),'交付页未绑定临时副本');await sleep(200);
      ensure(await p.SetCurrentRenderMode(1),'无法切换为单片导出');
      let opts={SelectAllFrames:false,MarkIn:binding.start,MarkOut:binding.end-1,TargetDir:dir,CustomName:'reference',ExportAudio:true,ExportVideo:video};
      if(video){
        ensure(await p.LoadRenderPreset('H.264 Master'),'找不到达芬奇内置 H.264 Master 导出预设');
        const codecs=await p.GetRenderCodecs('mp4'),pair=Object.entries(codecs||{}).find(([k,v])=>/h\.?264/i.test(k)||/h264/i.test(v));
        ensure(pair&&await p.SetCurrentRenderFormatAndCodec('mp4',pair[1]),'达芬奇未提供 MP4 / H.264 编码器');
        const h=Number(await t.GetSetting('timelineResolutionHeight')),w=Number(await t.GetSetting('timelineResolutionWidth')),aspect=w/h;
        ensure(aspect>=0.4&&aspect<=2.5,'画幅超出模型要求');ensure(binding.fps>=12&&binding.fps<=60,'视频帧率需为 12–60');
        const scale=Math.sqrt(921600/(w*h));Object.assign(opts,{VideoQuality:2500,FrameRate:binding.fps,FormatWidth:Math.round(w*scale/2)*2,FormatHeight:Math.round(h*scale/2)*2});
      }else Object.assign(opts,{AudioFormat:'wav',AudioCodec:'lpcm',AudioBitDepth:16,AudioSampleRate:48000});
      ensure(await p.SetRenderSettings(opts),'设置导出范围失败');id=await p.AddRenderJob();ensure(id,'无法建立参考导出任务');
      const queued=values(await p.GetRenderJobList()).find(j=>j.JobId===id);
      ensure(queued&&queued.TimelineName===await work.GetName()&&Number(queued.MarkIn)===binding.start&&Number(queued.MarkOut)===binding.end-1,'交付页任务与临时副本或剪点不一致，已停止导出');
      ensure(await p.StartRendering([id],false),'达芬奇未启动参考渲染');
      const until=Date.now()+30*60000;
      while(Date.now()<until){
        const s=await p.GetRenderJobStatus(id);onProgress(s.CompletionPercentage);
        if(/^(complete|completed|完成)$/i.test(s.JobStatus)){finished=true;break;}
        if(/fail|cancel|失败|取消/i.test(s.JobStatus))throw Error('导出中止，请检查达芬奇交付页');
        await sleep(400);
      }
      ensure(finished,'渲染等待超时，请检查交付页');const f=fs.readdirSync(dir).find(f=>f.toLowerCase().endsWith(video?'.mp4':'.wav'));ensure(f,'未找到导出文件');const file=path.join(dir,f);if(video){const meta=require('./video.cjs').inspect(file);ensure(Math.abs(meta.seconds-seconds)<=1/binding.fps,'参考片与绑定范围时长不符');}return file;
    }finally{
      if(!await p.IsRenderingInProgress()){
        if(id)await p.DeleteRenderJob(id);
        const current=await p.GetCurrentTimeline(),active=await current?.GetUniqueId(),workId=work&&await work.GetUniqueId();
        if(work&&active===workId){
          ensure(await p.SetCurrentTimeline(t),'请手动切回原时间线');await t.SetCurrentTimecode(head);await restoreMarks(t,marks);
        }
        if(work&&workId!==originalId)ensure(await (await p.GetMediaPool()).DeleteTimelines([work]),'参考已导出，请在媒体池核对临时时间线');

        const ok=await p.LoadRenderPreset(preset);
        if(format.format&&format.codec)await p.SetCurrentRenderFormatAndCodec(format.format,format.codec);
        await p.SetCurrentRenderMode(mode);
        ensure(ok,'请在交付页恢复已备份的设置 '+preset);await p.DeleteRenderPreset(preset);
        // 预设恢复会延迟切换交付页。先等待达芬奇完成该动作，再复核页面与播放头。
        if(active===workId||active===originalId){
          await sleep(350);
          for(let attempt=0;attempt<3;attempt++){
            if(page)await this.resolve.OpenPage(page);await sleep(180);
            await t.SetCurrentTimecode(head);await sleep(120);
            if((!page||await this.resolve.GetCurrentPage()===page)&&await t.GetCurrentTimecode()===head)break;
          }
        }

      }
    }
  }
}
module.exports={Host,frame};
