import { isTauri } from '@tauri-apps/api/core';

// Dónde corre la app: escritorio (Tauri en la PC), app del celular (Tauri en Android/iOS) o navegador,
// y si la pantalla es de celular (768 px o menos). La app del celular se porta como la web en el celular.
const sistemaMovil = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
export const esEscritorio = isTauri() && !sistemaMovil;
/** App instalada en el celular (APK): Tauri en Android/iOS. */
export const appMovil = isTauri() && sistemaMovil;
/** App de Linux (Electron, ver app/electron): por dentro se porta como la web, pero los links y el login van al navegador del sistema. */
export const enElectron = typeof window !== 'undefined' && 'thunderopElectron' in window;
/** App de escritorio en Windows: transmisor nativo, sonido de la PC, atajos globales e inactividad salen de ganchos de Windows. */
export const esWindows = esEscritorio && /Windows/i.test(navigator.userAgent);

// Celular: angosto, o pantalla táctil y bajita (celular apaisado). En el escritorio nunca (el zoom no lo cambia).
const consulta = typeof matchMedia === 'function' && !esEscritorio ? matchMedia('(max-width: 768px), (pointer: coarse) and (max-height: 500px)') : null;
export const pantalla = $state({ movil: consulta?.matches ?? false });
consulta?.addEventListener('change', (e) => (pantalla.movil = e.matches));

/** Celular o tablet en el navegador, por el sistema (no por el ancho). El iPad se presenta como Mac, pero es táctil. */
export const esCelular = !esEscritorio && typeof navigator !== 'undefined'
  && (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent)));

/** En el escritorio transmite el nativo; en el navegador, solo si existe el compartir pantalla (no en celulares). */
export const puedeTransmitir = () => esEscritorio || typeof navigator.mediaDevices?.getDisplayMedia === 'function';
