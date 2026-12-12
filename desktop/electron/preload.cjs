'use strict'
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('sunshine', {
  status: () => ipcRenderer.invoke('host:status'),
  save: (password, confirmRotation) => ipcRenderer.invoke('host:save', password, confirmRotation),
  copyAddress: address => ipcRenderer.invoke('host:copy-address', address),
  minimize: () => ipcRenderer.invoke('window:minimize'),
  close: () => ipcRenderer.invoke('window:close')
})
