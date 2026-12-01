'use strict';

window.resultPlayer = (() => {
  const media = document.getElementById('player');
  const panel = document.getElementById('audition');
  const toggle = document.getElementById('auditionToggle');
  const title = document.getElementById('auditionName');
  const version = document.getElementById('auditionVersion');
  const seek = document.getElementById('auditionSeek');
  const time = document.getElementById('auditionTime');
  const status = document.getElementById('auditionStatus');
  const mute = document.getElementById('auditionMute');
  const playPath = 'M7 4l13 8-13 8z', pausePath = 'M8 5v14 M16 5v14';
  let current = null;

  function clock(seconds) {
    const value = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
    const tenths=Math.floor(value*10), whole=Math.floor(tenths/10);
    return Math.floor(whole/60)+':'+String(whole%60).padStart(2,'0')+'.'+tenths%10;
  }

  function updateTime() {
    if (!current) return;
    const duration = Number.isFinite(media.duration) ? media.duration : current.duration;
    const available = Number.isFinite(duration) && duration > 0;
    const elapsed = clock(media.currentTime);
    seek.disabled = !available || media.readyState < 1;
    seek.max = available ? duration : 1;
    seek.value = media.currentTime || 0;
    seek.setAttribute('aria-valuetext',elapsed + (available ? '，共 '+clock(duration) : ''));
    time.textContent = elapsed+' / '+(available ? clock(duration) : '—');
    seek.style.setProperty('--audition-position', (available ? (100*media.currentTime/duration) : 0)+'%');
  }

  function labelState(control, text) {
    control.setAttribute('aria-label',text);
    control.title=text;
  }

  function updateRow(control) {
    const selected = current?.jobId === control.dataset.auditionJob && String(current.index) === control.dataset.auditionIndex;
    const playing = selected && !media.paused && !media.ended;
    control.setAttribute('aria-pressed',String(Boolean(playing)));
    control.classList.toggle('audition-selected',Boolean(selected));
    labelState(control, (playing ? '暂停 ' : '试听 ') + control.dataset.auditionLabel);
    control.querySelector('path').setAttribute('d',playing ? pausePath : playPath);
  }

  function updateState() {
    for (const row of document.querySelectorAll('#history [data-audition-job]')) updateRow(row);
    if (!current) return;
    const playing = !media.paused && !media.ended;
    const action = playing ? '暂停' : media.ended ? '重新播放' : '播放';
    labelState(toggle,action+' '+current.label);
    toggle.querySelector('path').setAttribute('d',playing ? pausePath : playPath);
    toggle.disabled = current.loading;
    updateTime();
  }

  function setup() {
    if (toggle.firstElementChild) return;
    decorate(toggle,'play','播放');
  }

  function reset() {
    // 清空当前选择后再停止媒体，晚到的 URL、播放回调和媒体事件都不能重新激活上一版。
    current=null;
    media.pause();
    if (media.hasAttribute('src')) {media.removeAttribute('src');media.load();}
    panel.hidden=true;
    status.textContent='';
    updateState();
  }

  function failed(item, message) {
    if (item!==current) return;
    item.loading=false;
    item.error=true;
    media.pause();
    status.textContent=message;
    status.classList.add('err');
    updateState();
  }

  async function start(job,entry) {
    setup();
    if (current?.jobId===job.id && current.index===entry.index && !current.error) {
      if (!current.loading) await toggleCurrent();
      return;
    }
    reset();
    const versionText=job.take ? '第 '+(job.takeNumber || 1)+' 版' : '';
    const name=job.label+' · '+entry.name;
    const item=current={jobId:job.id,index:entry.index,label:name+(versionText?' · '+versionText:''),duration:entry.duration,job,entry,loading:true};
    panel.hidden=false;title.textContent=name;title.title=name;
    version.textContent=versionText;version.hidden=!versionText;
    status.classList.remove('err');status.textContent='正在载入试听…';
    updateState();
    try {
      const url=await rpc('play',{id:job.id,index:entry.index});
      if (item!==current) return;
      media.src=url;
      await media.play();
      if (item!==current) return;
      item.loading=false;status.textContent='';updateState();
    } catch(err) {
      failed(item,'无法试听，请确认声音文件仍在结果目录，再点击播放重试。');
    }
  }

  async function toggleCurrent() {
    const item=current;
    if (!item || item.loading) return;
    if (item.error) {await start(item.job,item.entry);return;}
    if (!media.paused) {media.pause();return;}
    try {
      if (media.ended) media.currentTime=0;
      await media.play();
    } catch(err) {failed(item,'无法播放，请检查声音文件后重试。');}
  }

  toggle.onclick=toggleCurrent;
  seek.oninput=()=>{if (!seek.disabled) {media.currentTime=Number(seek.value);updateTime();}};
  function updateMute() {
    mute.setAttribute('aria-pressed',String(media.muted));
    labelState(mute,media.muted?'取消静音':'静音');
  }
  mute.onclick=()=>{media.muted=!media.muted;updateMute();};
  media.addEventListener('volumechange',updateMute);
  for (const event of ['loadedmetadata','durationchange','timeupdate','seeked']) media.addEventListener(event,updateTime);
  for (const event of ['play','pause','ended']) media.addEventListener(event,updateState);
  media.addEventListener('error',()=>{if (current && media.error) failed(current,'读取声音失败，请检查结果目录中的文件后重试。');});
  return {start,reset,updateRow};
})();
