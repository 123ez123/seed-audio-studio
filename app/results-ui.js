'use strict';

window.resultsUI = (() => {
  const stateNames = {submitting:'生成中', downloading:'保存中', ready:'已就绪', partial:'部分文件待重取', rejected:'请求未完成', unknown:'待核对云端'};
  const cards = new Map(), notices = new Map(), expandedGroups = new Set();
  const shortTime = new Intl.DateTimeFormat('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
  let historyBox, topList, older, olderTitle, olderList, empty, scope, records = [];
  let progressView, pending, fallbackStart, busyControls=false, hostIssue='';

  function summaryView() {
    historyBox = $('#history');
    topList = el('div','result-current-list');
    older = el('details','result-older');
    olderTitle = el('summary');
    olderList = el('div');
    older.append(olderTitle,olderList);
    empty = el('p','empty muted','生成的声音会出现在这里。');
    historyBox.replaceChildren(topList,older,empty);
    older.ontoggle = () => {
      if (older.open) { expandedGroups.add(scope); drawLists(); }
      else expandedGroups.delete(scope);
    };
  }

  function audioEntries(job) {
    return (job.entries || []).filter(entry => entry.ready && entry.kind === 'audio');
  }

  function makeAction(icon, label, key, fn, visibleText) {
    const control = button(icon,label,fn);
    control.type = 'button';
    control.dataset.resultAction = key;
    if (key==='fill' || key==='recover') updateAvailability(control);
    if (visibleText) control.append(document.createTextNode(visibleText));
    return control;
  }

  function updateAvailability(control) {
    const reason = control.dataset.resultAction==='fill' && hostIssue ? hostIssue : busyControls ? '请等待当前操作完成。' : '';
    control.disabled=Boolean(reason);
    if (reason) control.dataset.disabledReason=reason;
    else delete control.dataset.disabledReason;
  }

  function positionText(job) {
    if (job.provider === 'eleven') return '先移动播放头，再点回填。优先使用空音轨。';
    const binding = job.binding;
    return binding && Number.isFinite(binding.start)
      ? '回到原剪点 · ' + (binding.timeline ? binding.timeline + ' · ' : '') + '第 ' + binding.start + ' 帧'
      : '写入生成时绑定的原剪点。';
  }

  function formatPlacement(result) {
    const position = result.placement;
    const where = position && Number.isInteger(position.track) && Number.isFinite(position.start)
      ? ' · A' + position.track + ' · 第 ' + position.start + ' 帧' : '';
    if (result.duplicates === result.count) return '已核对原有片段' + where;
    if (result.count > 1) return '已回填 ' + result.count + ' 条音轨' + (where ? '，第一轨' + where : '');
    return '已回填' + where;
  }

  function setNotice(view, text, error = false) {
    notices.set(view.job.id,{text,error});
    if (view.notice) {
      view.notice.textContent = text;
      view.notice.classList.toggle('err',error);
    }
  }

  async function fill(view) {
    const job = view.job;
    await long(async () => {
      try {
        const result = await rpc('fill',{id:job.id});
        const msg = formatPlacement(result);
        setNotice(view,msg);
        return msg;
      } catch (err) {
        setNotice(view,'回填失败 · ' + err.message,true);
        throw err;
      }
    },'正在回填达芬奇时间线');
  }

  function makeDetails(job) {
    const details = el('details','result-info'), summary = el('summary','',job.take ? '台词与参数' : '任务信息');
    summary.dataset.resultAction = 'info';
    details.append(summary);
    // 旧版任务可能只有绑定剪点和返回的音轨；只呈现记录中实际保存过的值。
    const lines = [];
    if (job.take) {
      const t = job.take;
      if (t.text) details.append(el('p','result-script',t.text));
      if (t.modelId) lines.push(t.modelId.replace('eleven_v','Eleven v'));
      if (Number.isFinite(t.stability)) lines.push('稳定性 ' + Math.round(t.stability*100) + '%');
      if (Number.isFinite(t.similarity)) lines.push('音色相似度 ' + Math.round(t.similarity*100) + '%');
    }
    if (Number.isInteger(job.characterCost)) lines.push(job.characterCost + ' 个计费字符');
    if (job.binding?.timeline) lines.push(job.binding.timeline);
    if (lines.length) details.append(el('p','result-parameters',lines.join(' · ')));
    if (!lines.length && !job.take?.text) return null;
    return details;
  }

  function body(view) {
    const job = view.job, box = view.body;
    const infoOpen = box.querySelector('.result-info')?.open;
    const focusKey = box.contains(document.activeElement) ? document.activeElement.dataset.resultAction : null;
    box.replaceChildren();
    for (const entry of job.entries || []) {
      const row = el('div','entry'), duration = Number.isFinite(entry.duration) ? ' · ' + entry.duration.toFixed(1) + ' s' : '';
      const name = el('span','',entry.name + duration + (entry.filled ? ' · A' + entry.filled.track : ''));
      name.title = entry.error || entry.name;
      row.append(name);
      if (entry.ready && entry.kind === 'audio') {
        const control=makeAction('play','试听 '+entry.name,'play-'+entry.index,() => window.resultPlayer.start(job,entry));
        control.dataset.auditionJob=job.id;
        control.dataset.auditionIndex=entry.index;
        control.dataset.auditionLabel=entry.name;
        window.resultPlayer.updateRow(control);
        row.append(control);
      }
      box.append(row);
      if (entry.error) box.append(el('small','err result-line',entry.error));
    }
    if (job.error) box.append(el('small','err result-line',job.error));
    if (audioEntries(job).length) {
      const target = el('small','result-destination',positionText(job));
      target.id = 'result-target-' + job.id;
      const control = makeAction('fill','回填到时间线','fill',() => fill(view),'回填到时间线');
      control.className = 'result-fill'; control.setAttribute('aria-describedby',target.id);
      if (job.state==='partial') target.append(' · 本次可回填 '+audioEntries(job).length+' 条音轨');
      box.append(control,target);
    }
    const notice = notices.get(job.id);
    view.notice = el('small','result-notice' + (notice?.error ? ' err' : ''),notice?.text || '');
    view.notice.setAttribute('role','status'); box.append(view.notice);
    const tools = el('div','result-tools'), details = makeDetails(job);
    if (details) { details.open = Boolean(infoOpen); box.append(details); }
    if (job.take) tools.append(makeAction('recover','载入这版台词和表演参数','retake',() => window.elevenPanel.loadTake(view.job.take)));
    if (job.state === 'partial') {
      const recovery=makeAction('recover','重新下载失败文件','recover',() => long(async () => {
        try {
          await rpc('recover',{id:job.id});
          return await jobCompletion(job.id,'seed');
        } catch (error) {
          setNotice(view,'重取失败 · '+error.message,true);
          throw error;
        }
      },'正在重取已有结果'),'重新下载');
      recovery.classList.add('result-recover');box.append(recovery);
    }
    tools.append(makeAction('folder','打开本次结果目录','folder',() => rpc('folder',{id:job.id})));
    box.append(tools);
    if (focusKey) {
      const next = Array.from(box.querySelectorAll('[data-result-action]')).find(x=>x.dataset.resultAction===focusKey);
      (next || view.summary).focus({preventScroll:true});
    }
  }

  function card(job, marker, featured) {
    let view = cards.get(job.id);
    if (!view) {
      const node = el('details','result-card'), summary = el('summary','result-summary'), head = el('div','result-heading');
      const badge = el('span','result-marker'), name = el('b','result-name'), stamp = el('small','result-stamp'), content = el('div','result-body');
      const edition=el('b','result-version');
      head.append(badge,name,edition); summary.append(head,stamp); node.append(summary,content);
      view = {node,summary,badge,name,edition,stamp,body:content,job};
      cards.set(job.id,view);
      summary.onclick=()=>{ view.userOpen=!node.open; };
      node.ontoggle = () => { if(node.open && view.dirty) { body(view); view.dirty=false; } };
    }
    if (view.name.textContent !== job.label) {view.name.textContent=job.label;view.name.title=job.label;}
    const version=job.take ? '第 '+(job.takeNumber || 1)+' 版' : '';
    if (view.edition.textContent!==version) view.edition.textContent=version;
    view.edition.hidden=!version;
    if (view.badge.textContent !== marker) view.badge.textContent = marker;
    view.badge.hidden = !marker;
    const fileState = job.state==='partial' ? '已保存 '+job.entries.filter(e=>e.ready).length+'/'+job.entries.length+' 个文件' : stateNames[job.state] || job.state;
    const stamp = [Number.isFinite(job.time) ? shortTime.format(job.time) : '',fileState].filter(Boolean).join(' · ');
    if (view.stamp.textContent !== stamp) view.stamp.textContent = stamp;
    if (view.featured !== featured) {
      view.node.open = view.userOpen ?? (featured || view.keepOpen === true);
      view.keepOpen=false;
      view.featured = featured;
    }
    // 650ms 的轮询不重建相同的行，打开的台词和键盘焦点因而可以保留。
    const signature = JSON.stringify([job.state,job.error,job.entries,job.binding,job.characterCost,job.take?.modelId,job.take?.stability,job.take?.similarity]);
    if (view.signature !== signature || view.job.take?.text !== job.take?.text) view.dirty = true;
    view.job=job; view.signature=signature;
    if (view.node.open && view.dirty) { body(view); view.dirty = false; }
    return view.node;
  }

  function reconcile(parent, rows) {
    // 只有新增或排序发生变化时才移动 DOM，避免每次轮询把键盘光标移走。
    rows.forEach((node,index) => { if(parent.children[index]!==node) parent.insertBefore(node,parent.children[index]||null); });
    while (parent.children.length > rows.length) parent.lastElementChild.remove();
  }

  function drawLists() {
    const newest = records[0], usable = records.find(job=>audioEntries(job).length);
    const featured = newest ? [newest] : [];
    if (usable && usable!==newest) featured.push(usable);
    const latestLabel = job => job===usable ? (job===newest ? '最新版本' : '最新可用版本') : '最新任务';
    const rest = records.filter(job=>!featured.includes(job));
    const focused = document.activeElement;
    const focusView = rest.map(job=>cards.get(job.id)).find(view=>view?.featured && view.node.contains(focused));
    // 用户正在操作原来的最新版时，让旧卡片带着焦点进入历史区。
    if(focusView){older.open=true;focusView.keepOpen=true;}
    reconcile(topList, featured.map(job=>card(job,latestLabel(job),true)));
    const text = '历史记录（' + rest.length + '）';
    if (olderTitle.textContent!==text) olderTitle.textContent=text;
    older.hidden=!rest.length; empty.hidden=!!records.length;
    if(older.open) reconcile(olderList, rest.map(job=>card(job,'',false)));
    else reconcile(olderList,[]);
    if(focusView && focused.isConnected && document.activeElement===document.body) focused.focus({preventScroll:true});
  }

  function history(jobs, currentScope) {
    if (!historyBox) summaryView();
    if (scope!==currentScope) {
      scope=currentScope;
      older.open=expandedGroups.has(scope);
    }
    records=[...jobs].sort((a,b)=>(b.time||0)-(a.time||0));
    drawLists();
  }

  function reveal(id) {
    const record = records.find(job=>job.id===id);
    if (!record) return false;
    let view = cards.get(id);
    // 目标可能位于尚未渲染的历史分组，先展开分组再创建并聚焦目标卡片。
    if (!view || !topList.contains(view.node)) {
      older.open=true;expandedGroups.add(scope);drawLists();view=cards.get(id);
    }
    view.userOpen=true;view.node.open=true;
    if (view.dirty) {body(view);view.dirty=false;}
    view.node.scrollIntoView({block:'nearest'});
    view.summary.focus({preventScroll:true});
    return true;
  }

  function prepareProgress() {
    const box=$('#taskProgress');
    const header=el('div','task-progress-head'), phase=el('span'), info=el('small');
    phase.setAttribute('role','status'); header.append(phase,info);
    const bar=el('div','task-progress-bar');
    bar.setAttribute('role','progressbar'); bar.setAttribute('aria-label','当前阶段进度');
    bar.append(el('span')); box.replaceChildren(header,bar);
    progressView={box,phase,info,bar};
  }

  function progress(current) {
    if (!progressView) prepareProgress();
    const {box,phase,info,bar}=progressView;
    const active=!!(current.busy || pending);
    const connection=current.connection ?? state.connection ?? '';
    if(busyControls!==active || hostIssue!==connection){
      busyControls=active;hostIssue=connection;
      for(const control of all('#history [data-result-action="fill"], #history [data-result-action="recover"]'))updateAvailability(control);
    }
    if (!current.busy && !pending) {box.hidden=true;fallbackStart=null;return;}
    const meta=current.busy ? current.progress || {} : {};
    const text=current.busy && current.phase || pending?.phase || '正在处理';
    const startedAt=meta.startedAt ?? pending?.startedAt ?? (fallbackStart ||= Date.now());
    const seconds=Math.max(0,Math.floor((Date.now()-startedAt)/1000));
    const elapsed=seconds<60 ? seconds+' 秒' : Math.floor(seconds/60)+' 分 '+seconds%60+' 秒';
    const determinate=Number.isFinite(meta.value) && meta.value>=0 && meta.value<=1;
    const percentage=determinate ? Math.floor(meta.value*100) : null;
    const label=determinate ? text.replace(/\s*\d+(?:\.\d+)?%$/,'') : text;
    if(phase.textContent!==label) phase.textContent=label;
    info.textContent=(determinate ? percentage+'% · ' : '')+'已用 '+elapsed;
    box.hidden=false;bar.classList.toggle('is-indeterminate',!determinate);
    if(determinate){
      bar.setAttribute('aria-valuenow',String(percentage));
      bar.firstElementChild.style.width=percentage+'%';
    }else{
      bar.removeAttribute('aria-valuenow');bar.firstElementChild.style.removeProperty('width');
    }
  }

  function begin(phase='正在准备'){
    pending={phase,startedAt:Date.now()};
    progress({busy:false});
  }
  function end(){pending=null;progress({busy:false});}
  return {history,progress,begin,end,reveal,resetPlayer:()=>window.resultPlayer.reset()};
})();
