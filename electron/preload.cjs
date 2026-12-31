const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('briefingX', {
  isElectron: true,
  platform: process.platform,
  fetchSimbrief: (params) => ipcRenderer.invoke('briefingx:fetchSimbrief', params),
  fetchWeatherAtis: (params) => ipcRenderer.invoke('briefingx:fetchWeatherAtis', params),
  fetchAirportCharts: (params) => ipcRenderer.invoke('briefingx:fetchAirportCharts', params),
  fetchChartDocument: (params) => ipcRenderer.invoke('briefingx:fetchChartDocument', params),
  openChartfoxWindow: (icao) => ipcRenderer.invoke('briefingx:openChartfoxWindow', icao),
  chartViewSync: (payload) => ipcRenderer.invoke('briefingx:chartViewSync', payload),
  chartViewAction: (payload) => ipcRenderer.invoke('briefingx:chartViewAction', payload),
  onChartViewState: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('briefingx:chartViewState', handler);
    return () => ipcRenderer.removeListener('briefingx:chartViewState', handler);
  },
  startChartfoxOAuth: (clientId) => ipcRenderer.invoke('briefingx:startChartfoxOAuth', clientId),
  getSecretsStatus: () => ipcRenderer.invoke('briefingx:getSecretsStatus'),
  setSecret: (keyName, value) => ipcRenderer.invoke('briefingx:setSecret', { keyName, value }),
  getSimBridgeStatus: () => ipcRenderer.invoke('briefingx:getSimBridgeStatus'),
  probeXPlane: () => ipcRenderer.invoke('briefingx:probeXPlane'),
  getUpdaterState: () => ipcRenderer.invoke('briefingx:getUpdaterState'),
  checkForUpdates: () => ipcRenderer.invoke('briefingx:checkForUpdates'),
  quitAndInstallUpdate: () => ipcRenderer.invoke('briefingx:quitAndInstallUpdate'),
  consumePendingChangelog: () => ipcRenderer.invoke('briefingx:consumePendingChangelog'),
  copyToClipboard: (text) => ipcRenderer.invoke('briefingx:copyToClipboard', text),
  setUiScale: (mode) => ipcRenderer.invoke('briefingx:setUiScale', mode),
  onUiScaleChanged: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('briefingx:uiScaleChanged', handler);
    return () => ipcRenderer.removeListener('briefingx:uiScaleChanged', handler);
  },
  onUpdaterEvent: (callback) => {
    const handler = (_event, state) => callback(state);
    ipcRenderer.on('briefingx:updaterEvent', handler);
    return () => ipcRenderer.removeListener('briefingx:updaterEvent', handler);
  },
});
