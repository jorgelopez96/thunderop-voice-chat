// Marca que la interfaz corre en la app de Linux (Electron) y no en un navegador: ver plataforma.svelte.ts.
// `actualizar`: buscar (con la sesión) y bajar la versión nueva de fondo; instalar cierra y vuelve a abrir la app.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('thunderopElectron', {
  plataforma: process.platform,
  actualizar: {
    buscar: (token) => ipcRenderer.invoke('actualizar:buscar', token),
    instalar: () => ipcRenderer.invoke('actualizar:instalar'),
  },
});
