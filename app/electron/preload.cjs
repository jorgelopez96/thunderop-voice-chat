// Marca que la interfaz corre en la app de Linux (Electron) y no en un navegador: ver plataforma.svelte.ts.
const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('thunderopElectron', { plataforma: process.platform });
