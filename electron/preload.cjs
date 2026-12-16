const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('briefingX', {
  isElectron: true,
  platform: process.platform,
  fetchSimbrief: (params) => ipcRenderer.invoke('briefingx:fetchSimbrief', params),
  fetchWeatherAtis: (params) => ipcRenderer.invoke('briefingx:fetchWeatherAtis', params),
  synthesizeOpenAITts: (params) => ipcRenderer.invoke('briefingx:synthesizeOpenAITts', params),
  synthesizeElevenLabsTts: (params) => ipcRenderer.invoke('briefingx:synthesizeElevenLabsTts', params),
  getSimBridgeStatus: () => ipcRenderer.invoke('briefingx:getSimBridgeStatus'),
  probeXPlane: () => ipcRenderer.invoke('briefingx:probeXPlane'),
  getUpdaterState: () => ipcRenderer.invoke('briefingx:getUpdaterState'),
  checkForUpdates: () => ipcRenderer.invoke('briefingx:checkForUpdates'),
  quitAndInstallUpdate: () => ipcRenderer.invoke('briefingx:quitAndInstallUpdate'),
  onUpdaterEvent: (callback) => {
    const handler = (_event, state) => callback(state);
    ipcRenderer.on('briefingx:updaterEvent', handler);
    return () => ipcRenderer.removeListener('briefingx:updaterEvent', handler);
  },
});
