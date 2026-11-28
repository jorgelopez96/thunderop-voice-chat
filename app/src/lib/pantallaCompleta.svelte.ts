import { invoke } from '@tauri-apps/api/core';
import { esEscritorio } from './plataforma.svelte';

// Pantalla completa de las transmisiones: va la página entera (<html>) y la transmisión se agranda con CSS (`.completa`).
// Con la transmisión misma en pantalla completa, todo lo demás (la barrita de la llamada, sus menús) quedaba debajo y
// no recibía clics. En la app, Tauri ya lleva la ventana a pantalla completa solo; si estaba maximizada se restaura
// antes (maximizada y sin bordes, Windows le deja el lugar de la barra de tareas: franja negra) y se vuelve a
// maximizar al salir. La sombra de la ventana se apaga mientras dura.
// `girada`: en el celular, la transmisión rotada 90° con CSS para verla de costado con el celu en vertical.
export const completa = $state<{ sid: string | null; girada: boolean }>({ sid: null, girada: false }); // la transmisión agrandada, o 'todas'
let estabaMax = false;

const ventana = async () => (await import('@tauri-apps/api/window')).getCurrentWindow();
// Sin la animación de Windows de maximizar/restaurar mientras salta (la tapa el telón): se veía achicarse y agrandarse.
const animaciones = (si: boolean) => invoke('animaciones_ventana', { si }).catch(() => {});
// En vez de unmaximize/maximize de Tauri: des-maximiza ya del tamaño del monitor (con unmaximize pasaba un instante por
// su tamaño normal, más chico, y se veía una ventana que aparecía y parpadeaba) y al volver le devuelve ese tamaño.
const maximizada = (si: boolean) => invoke('maximizada', { si });
// maximize/unmaximize vuelven antes de que Windows cambie el tamaño: se espera el resize (o medio segundo).
const acomodada = () => new Promise((ok) => { const t = setTimeout(ok, 500); addEventListener('resize', () => { clearTimeout(t); setTimeout(ok, 50); }, { once: true }); });

// Telón: en la app, entrar y salir son dos saltos de la ventana (des-maximizar y pantalla completa, o al revés) y se
// veía achicarse y agrandarse de golpe. Mientras salta, un negro la tapa con un fundido corto (.telon en app.css).
let telonEl: HTMLDivElement | null = null;
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function bajarTelon(fundido = true) {
  if (!esEscritorio) return;
  const t = (telonEl ??= Object.assign(document.createElement('div'), { className: 'telon' }));
  document.body.append(t);
  if (!fundido) t.style.transitionDuration = '0ms';
  void t.getBoundingClientRect(); // que arranque transparente y el fundido se vea
  t.classList.add('bajo');
  if (fundido) await esperar(130);
  t.style.transitionDuration = '';
}
function subirTelon() {
  const t = telonEl;
  if (!t) return;
  // Un toque después del último salto, para que la ventana ya esté en su tamaño final.
  setTimeout(() => { t.classList.remove('bajo'); setTimeout(() => { if (!t.classList.contains('bajo')) t.remove(); }, 250); }, 140);
}

async function devolverVentana() {
  if (!esEscritorio) return;
  try {
    const w = await ventana();
    await w.setShadow(true);
    if (estabaMax) await Promise.all([acomodada(), maximizada(true)]);
  } catch { /* la ventana se está cerrando */ }
  estabaMax = false;
  void animaciones(true);
}

export async function entrarPantallaCompleta(sid: string) {
  await bajarTelon();
  if (esEscritorio) {
    try {
      const w = await ventana();
      estabaMax = await w.isMaximized();
      await animaciones(false);
      // Si se entraba antes de que se achicara, Tauri la veía todavía maximizada y la pantalla completa quedaba del
      // tamaño del área de trabajo (franja negra abajo).
      if (estabaMax) await Promise.all([acomodada(), maximizada(false)]);
      await w.setShadow(false);
    } catch { /* sigue la del navegador sola */ }
  }
  try {
    await document.documentElement.requestFullscreen();
    completa.sid = sid;
  } catch { void devolverVentana(); }
  subirTelon();
}

export async function salirPantallaCompleta() {
  await bajarTelon();
  await document.exitFullscreen().catch(() => {});
}

// Se sale también con Esc o al dejar de mirar: se vuelve todo a como estaba.
if (typeof document !== 'undefined') {
  document.addEventListener('fullscreenchange', () => {
    if (document.fullscreenElement || completa.sid === null) return;
    completa.sid = null;
    completa.girada = false;
    // Con Esc el navegador ya salió: el telón cae de golpe para tapar el maximizar.
    void bajarTelon(false).then(devolverVentana).then(subirTelon);
  });
}

// Celular en vertical: el botón Girar solo aparece así; si se lo gira de verdad, la rotación con CSS se saca sola.
const vertical = typeof matchMedia === 'function' ? matchMedia('(orientation: portrait)') : null;
export const orientacion = $state({ vertical: vertical?.matches ?? true });
vertical?.addEventListener('change', (e) => { orientacion.vertical = e.matches; if (!e.matches) completa.girada = false; });
