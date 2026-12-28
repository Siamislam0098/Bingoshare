const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('bingoshare', {
  // upload popup channels
  onMeta: (cb) => ipcRenderer.on('meta', (_e, data) => cb(data)),
  onStatus: (cb) => ipcRenderer.on('status', (_e, data) => cb(data)),
  onProgress: (cb) => ipcRenderer.on('progress', (_e, data) => cb(data)),
  onDone: (cb) => ipcRenderer.on('done', (_e, data) => cb(data)),

  // shared
  copyLink: (text) => ipcRenderer.invoke('copy-link', text),
  removeShare: (payload) => ipcRenderer.invoke('remove-share', payload),
  extendShare: (payload) => ipcRenderer.invoke('extend-share', payload),

  // dashboard channels
  getAccount: () => ipcRenderer.invoke('get-account'),
  getShares: () => ipcRenderer.invoke('get-shares'),
  getSettings: () => ipcRenderer.invoke('get-settings'),
  saveSettings: (partial) => ipcRenderer.invoke('save-settings', partial),
  signOut: () => ipcRenderer.invoke('sign-out'),

  // multi-account channels
  listAccounts: () => ipcRenderer.invoke('list-accounts'),
  startSignIn: () => ipcRenderer.invoke('start-signin'),
  switchAccount: (email) => ipcRenderer.invoke('switch-account', email),
  removeAccount: (email) => ipcRenderer.invoke('remove-account', email),
});
