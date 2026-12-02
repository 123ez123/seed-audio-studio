const {app,BrowserWindow,dialog,ipcMain,safeStorage,protocol,net,shell,nativeImage}=require('electron');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {pathToFileURL}=require('node:url'),{Jobs}=require('./jobs.cjs'),{Host}=require('./host.cjs'),{LuaClient}=require('./lua-client.cjs'),{ensure}=require('./provider.cjs'),wave=require('./wave.cjs');
app.setName('Seed Audio Studio');
const dir=path.join(app.getPath('appData'),'Seed Audio Studio');
app.setPath('userData',path.join(dir,'browser'));protocol.registerSchemesAsPrivileged([{scheme:'seed-media',privileges:{standard:true,secure:true,stream:true,supportFetchAPI:true}}]);
const url=pathToFileURL(path.join(__dirname,'index.html')).href,media=new Map();
let window,client,jobs,binding,connection='';const exportsById=new Map();
const bridgeArg=process.argv.find(x=>x.startsWith('--seed-bridge='))?.slice(14);
function stopSpare(){if(bridgeArg&&path.dirname(path.resolve(bridgeArg))===path.join(dir,'ipc'))fs.writeFileSync(path.join(bridgeArg,'stop'),'');}
function entryFrom(args){const flag=args.find(a=>/^--studio-entry=(seed|eleven)$/.test(a));return flag?.split('=')[1];}
const initialEntry=entryFrom(process.argv);let entrySerial=0,menuEntry=null;
function requestEntry(entry){if(entry==='eleven'||entry==='seed')menuEntry={entry,serial:++entrySerial};}
requestEntry(initialEntry);
if(!app.requestSingleInstanceLock({entry:initialEntry||''})){stopSpare();app.quit();}
else{
app.on('second-instance',(_event,args,_cwd,data)=>{requestEntry(data?.entry||entryFrom(args));if(window){window.restore();window.show();window.focus();}});
app.whenReady().then(async()=>{
  if(bridgeArg&&path.dirname(fs.realpathSync(bridgeArg))===path.join(dir,'ipc')){
    client=new LuaClient(bridgeArg,{onFailure:()=>{connection='达芬奇连接已中断，请关闭插件后从脚本菜单重新打开';binding=null;}});
  }else connection='请从达芬奇工作区的脚本菜单启动';
  jobs=new Jobs(dir,path.join(app.getPath('videos'),'Seed Audio Studio'),safeStorage,client?new Host(client.root):null);
  protocol.handle('seed-media',req=>{
    const file=media.get(new URL(req.url).hostname);
    return file?net.fetch(pathToFileURL(file).href,{headers:req.headers}):new Response('',{status:404});
  });
  const mediaURL=file=>{const id=crypto.randomUUID();media.set(id,file);return 'seed-media://'+id+'/media';};
  function asset(file,kind){
    const ext=path.extname(file).toLowerCase(),mime={'.wav':'audio/wav','.mp3':'audio/mpeg','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg'}[ext];
    ensure(mime?.startsWith(kind+'/'),'请选择 '+(kind==='audio'?'WAV 或 MP3':'PNG 或 JPEG')+' 源文件');
    const stat=fs.statSync(file);ensure(stat.isFile()&&stat.size<=(kind==='audio'?90000000:9999999),'文件过大');
    const id=crypto.randomUUID(),a={path:file,kind,mime,size:stat.size,mtime:stat.mtimeMs};
    if(ext==='.wav')Object.assign(a,wave.inspect(file));
    if(kind==='image')Object.assign(a,nativeImage.createFromPath(file).getSize());
    jobs.assets.set(id,a);return {id,name:path.basename(file),url:mediaURL(file),needsDecode:ext==='.mp3',duration:a.duration};
  }
  const eleven=new (require('./eleven-prefs.cjs').ElevenPrefs)(dir,jobs);
  const connections=require('./connections.cjs');
  const {readSite,saveSite}=require('./seed-selection.cjs');
  let seedSite=readSite(dir);
  function activeSite(requested){
    // 界面可能刚切换了地区。只允许提交给用户此刻选中的地区，旧界面的请求固定归海外站。
    ensure((requested??'sg')===seedSite,'服务地区已改变，请核对当前地区后再操作');return seedSite;
  }
  function seedAccount(provider='seed'){
    ensure(provider==='seed'||provider==='seed-cn','请选择 Seed 服务地区');
    activeSite(provider==='seed-cn'?'cn':'sg');return provider;
  }
  function accountFor(site){
    const file=jobs.keyFile(site);
    return {read:()=>fs.existsSync(file)?jobs.unpack(JSON.parse(fs.readFileSync(file,'utf8'))):'',
      save:key=>jobs.setKey(key,site),forget:()=>fs.rmSync(file,{force:true})};
  }
  const keyStatus=new (require('./key-status.cjs').KeyStatus)({
    seed:accountFor('sg'),'seed-cn':accountFor('cn'),
    eleven:{read:()=>eleven.key(),save:key=>eleven.setKey(key),forget:()=>eleven.forgetKey()}
  },connections.verifyConnection);
  const {VideoStorage}=require('./storage.cjs');
  const stores={cn:new VideoStorage(dir,jobs,undefined,'cn'),sg:new VideoStorage(dir,jobs,undefined,'sg')};
  const captures=new (require('./captures.cjs').Captures)(dir,jobs);
  function videoAsset(file,name,anchor){
    const meta=require('./video.cjs').inspect(file);const id=crypto.randomUUID();exportsById.set(id,{file,binding:anchor,size:meta.size,modified:fs.statSync(file).mtimeMs});
    return {id,name:name||path.basename(file),duration:meta.seconds,width:meta.width,height:meta.height};
  }
  const handlers={
    tracks:p=>captures.tracks(p.kind),scan:p=>captures.preview(p),grab:p=>captures.run(p),captures:()=>captures.list(),stopCapture:()=>{captures.stopping=true;},
    useCapture:async p=>{
      const r=captures.get(p.id);await jobs.host.check(r.binding);
      const a=r.kind==='audio'?asset(r.file,'audio'):videoAsset(r.file,r.name,r.binding);
      if(p.bind!==false)binding=r.binding;return {...a,name:r.name};
    },
    pickVideo:async()=>{const d=await dialog.showOpenDialog(window,{title:'从电脑选择视频',properties:['openFile'],filters:[{name:'视频',extensions:['mp4','mov']}]});return d.canceled?null:videoAsset(d.filePaths[0],null,binding);},
    state:()=>({...jobs.state(seedSite),seedSite,binding,connection:connection||(client&&!client.hostAvailable()?'达芬奇未响应，请检查达芬奇是否仍在运行':''),menuEntry,keyChecks:keyStatus.results,hasStorage:stores[seedSite].configured(),eleven:eleven.state(),capturing:captures.active}),
    capture:async p=>{ensure(jobs.host,'请从达芬奇打开');ensure(['head','clip','range'].includes(p.kind),'定位类型无效');binding=null;binding=await jobs.host.capture(p.kind);return binding;},
    pick:async p=>{const kind=p.kind==='image'?'image':'audio';const r=await dialog.showOpenDialog(window,{title:kind==='image'?'角色参考图':'参考音频',properties:p.multi?['openFile','multiSelections']:['openFile'],filters:[{name:kind,extensions:kind==='image'?['png','jpg','jpeg']:['wav','mp3']}]});return r.canceled?[]:r.filePaths.map(f=>asset(f,kind));},
    pool:async p=>{ensure(jobs.host,'达芬奇未连接');return (await jobs.host.selectedFiles()).map(f=>asset(f,p.kind));},
    metadata:p=>{const a=jobs.assets.get(p.id);ensure(a?.mime==='audio/mpeg'&&p.duration>0&&[1,2].includes(p.channels),'MP3 需要可解码的单声道或立体声');Object.assign(a,{duration:p.duration,channels:p.channels});},
    setSeedSite:p=>{
      ensure(!jobs.busy&&!keyStatus.pending.size,'请等待当前任务或密钥验证结束');
      saveSite(dir,p.site);seedSite=p.site;return seedSite;
    },
    verifyKey:p=>{ensure(!jobs.busy,'请等当前任务结束');return keyStatus.check(p.provider==='eleven'?'eleven':seedAccount(p.provider),p.key);},
    openKeyPage:p=>shell.openExternal(connections.getKeyPage(p.provider==='eleven'?'eleven':seedAccount(p.provider))),
    saveKey:p=>{ensure(!jobs.busy,'请等任务结束');keyStatus.save(seedAccount(p.provider),p.key);},forgetKey:p=>{ensure(!jobs.busy,'请等任务结束');keyStatus.forget(seedAccount(p.provider));},
    saveElevenKey:p=>{ensure(!jobs.busy,'请等当前任务结束');keyStatus.save('eleven',p.key);},
    forgetElevenKey:()=>{ensure(!jobs.busy,'请等当前任务结束');keyStatus.forget('eleven');},
    saveElevenVoice:p=>eleven.saveVoice(p),removeElevenVoice:p=>eleven.removeVoice(p.id),
    listElevenVoices:()=>require('./eleven.cjs').listVoices(eleven.key()),
    generateEleven:p=>jobs.startEleven(p,eleven),
    saveStorage:p=>{ensure(!jobs.busy,'请等任务结束');stores[activeSite(p.site)].save(p);},
    forgetStorage:p=>{ensure(!jobs.busy,'请等任务结束');stores[activeSite(p.site)].clear();},
    generate:p=>{
      const site=activeSite(p.site);
      return jobs.start(p,binding,false,['video','translate'].includes(p.mode)&&!p.video?()=>stores[site].prepare(exportsById.get(p.videoId)):null,site);
    },demo:()=>jobs.start({},binding,true),cancel:()=>jobs.cancel(),recover:p=>jobs.recover(p.id),fill:p=>jobs.fill(p.id),
    play:p=>{const e=jobs.find(p.id).entries[p.index];ensure(e?.ready&&e.kind==='audio','声音尚未就绪');return mediaURL(e.file);},
    folder:async p=>{const dest=p.id?path.join(jobs.output,jobs.find(p.id).id):jobs.output;fs.mkdirSync(dest,{recursive:true});const err=await shell.openPath(dest);ensure(!err,'无法打开结果目录');},
    revealExport:p=>{const exp=exportsById.get(p.id);ensure(exp,'请先导出参考视频');shell.showItemInFolder(exp.file);},
    exportRange:async p=>jobs.lock('导出时间线参考',async()=>{
      ensure(binding&&jobs.host,'请先绑定时间线范围');const kind=p.kind==='video'?'video':'audio';
      const file=await jobs.host.exportRange(binding,kind,path.join(jobs.output,'参考',crypto.randomUUID()),pct=>jobs.setPhase('导出时间线参考',typeof pct==='number'?pct/100:null));
      if(kind==='audio')return asset(file,'audio');return videoAsset(file,null,{...binding});
    })
  };
  ipcMain.handle('studio',async(e,m,p={})=>{
    if(e.sender!==window.webContents||e.senderFrame!==e.sender.mainFrame||e.senderFrame.url!==url||!Object.hasOwn(handlers,m))return {ok:false,error:'请求来源无效'};
    try{return {ok:true,value:await handlers[m](p||{})};}catch(err){return {ok:false,error:String(err.message).slice(0,350),jobId:err.jobId};}
  });
  window=new BrowserWindow({title:'达芬奇声音工作室',width:820,height:690,minWidth:620,minHeight:535,backgroundColor:'#28282e',autoHideMenuBar:true,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,preload:path.join(__dirname,'preload.cjs')}});
  window.webContents.setWindowOpenHandler(()=>({action:'deny'}));window.webContents.on('will-navigate',e=>e.preventDefault());
  window.webContents.session.setPermissionRequestHandler((wc,perm,cb)=>cb(false));
  window.on('close',e=>{if(jobs.busy){e.preventDefault();dialog.showMessageBox(window,{message:'任务进行中',detail:'请等待本次操作结束，或先停止云端等待。',buttons:['知道了']});}});
  await window.loadURL(url);
}).catch(e=>{dialog.showErrorBox('Seed Audio Studio 启动失败',e.message);app.quit();});
app.on('window-all-closed',()=>app.quit());app.on('before-quit',()=>client?.close());
}
