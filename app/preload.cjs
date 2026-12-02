const {contextBridge,ipcRenderer}=require('electron');
const methods=['setSeedSite','verifyKey','openKeyPage','saveElevenKey','forgetElevenKey','saveElevenVoice','removeElevenVoice','listElevenVoices','generateEleven','state','capture','pick','pool','metadata','saveKey','forgetKey','generate','demo','cancel','recover','fill','play','folder','exportRange','saveStorage','forgetStorage','revealExport','pickVideo','tracks','scan','grab','useCapture','captures','stopCapture'];
contextBridge.exposeInMainWorld('studio',Object.fromEntries(methods.map(m=>[m,p=>ipcRenderer.invoke('studio',m,p)])));
