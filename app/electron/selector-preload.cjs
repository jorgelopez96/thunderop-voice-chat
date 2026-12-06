const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('selector', {
  lista: () => ipcRenderer.invoke('selector:lista'),
  elegir: (id) => ipcRenderer.send('selector:elegir', id),
});
