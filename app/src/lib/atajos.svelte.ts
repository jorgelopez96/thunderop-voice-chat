import { invoke } from '@tauri-apps/api/core';
import { esWindows } from './plataforma.svelte';
import { voz, alternarMute, ensordecer } from './voz.svelte';
import { musica, pausar, reanudar } from './musica/musica.svelte';
import { puedoEnLaLlamada } from './grupos.svelte';

// Atajos de teclado y mouse que andan con la app atrás (ganchos en src-tauri/src/atajos.rs), solo en la app de escritorio
// y mientras se está en una sala de voz. Se guardan en este dispositivo: `localStorage['dm.atajos']` = { acción: tecla }.
export type Accion = 'silenciar' | 'ensordecer' | 'hablar' | 'musica';
export type Tecla = { codigo: number; nombre: string };
const CLAVE = 'dm.atajos';
const ACCIONES: Accion[] = ['silenciar', 'ensordecer', 'hablar', 'musica'];
export const ESC = 0x1b; // al asignar, cancela
export const BOTONES_MOUSE = 0x1_0000; // los códigos desde acá son botones del mouse, no teclas

function leer(): Partial<Record<Accion, Tecla>> {
  try {
    const a = JSON.parse(localStorage.getItem(CLAVE) ?? '{}');
    return Object.fromEntries(ACCIONES.filter((k) => Number.isInteger(a?.[k]?.codigo) && typeof a[k].nombre === 'string')
      .map((k) => [k, { codigo: a[k].codigo, nombre: a[k].nombre }]));
  } catch { return {}; }
}
export const atajos = $state(leer());

const avisarAsignadas = () => invoke('atajos_asignar', { codigos: Object.values(atajos).map((t) => t!.codigo) }).catch(() => {});

/** Asigna `t` a la acción (la saca de otra que la tuviera) o, con `null`, deja la acción sin atajo. */
export function guardarAtajo(a: Accion, t: Tecla | null) {
  for (const k of ACCIONES) if (t && atajos[k]?.codigo === t.codigo) delete atajos[k];
  if (t) atajos[a] = t; else delete atajos[a];
  try { localStorage.setItem(CLAVE, JSON.stringify(atajos)); } catch { /* sin almacenamiento: dura esta sesión */ }
  void avisarAsignadas();
}

// El gancho de Windows puede no estar (un antivirus o anticheat no lo deja poner) o Windows lo pudo haber sacado sin avisar.
// `falla`: se apretó una tecla con Thunderop adelante y el gancho no la vio, o no se pudo poner; Configuración lo avisa.
export const gancho = $state({ falla: false });
type EstadoGancho = { puesto: boolean; error: number; ultimoMs: number };

/** Mira si el gancho quedó puesto (al abrir la solapa de atajos). */
export async function revisarGancho() {
  const e = await invoke<EstadoGancho>('atajos_estado').catch(() => null);
  if (e && !e.puesto) gancho.falla = true;
}

const BOTON_DOM: Record<number, [number, string]> = { 1: [0x1_0004, 'Botón de la rueda'], 3: [0x1_0005, 'Botón lateral de atrás'], 4: [0x1_0006, 'Botón lateral de adelante'] };
const nombreDom = (e: KeyboardEvent) => (e.key.length === 1 ? e.key.toUpperCase() : e.code || e.key);

/** Espera la próxima tecla o botón del mouse que se apriete (en cualquier ventana). `cancelar()` la corta con null.
 *  Con Thunderop adelante la página también la ve: si el gancho no la mandó enseguida, no está andando; se usa la de la
 *  página (en Windows `keyCode` es el mismo código de tecla), se avisa y se vuelve a poner el gancho. */
export function capturar(): { tecla: Promise<Tecla | null>; cancelar: () => void } {
  let fin: (t: Tecla | null) => void = () => {};
  let listo = false;
  const tecla = new Promise<Tecla | null>((ok) => (fin = (t) => { if (!listo) { listo = true; ok(t); } }));
  const oyente = import('@tauri-apps/api/event').then(({ once }) => once<Tecla>('atajo-capturado', (e) => fin(e.payload)));
  oyente.then(() => invoke('atajos_capturar', { si: true })).catch(() => fin(null));

  const porLaPagina = (t: Tecla) => setTimeout(async () => {
    if (listo) return;
    const e = await invoke<EstadoGancho>('atajos_estado').catch(() => null);
    if (listo || (e && Date.now() - e.ultimoMs < 1500)) return; // el gancho la vio: ya va a llegar
    gancho.falla = true;
    invoke('atajos_capturar', { si: false }).catch(() => {});
    invoke('atajos_reenganchar').catch(() => {});
    fin(t);
  }, 400);
  const tecladoDom = (e: KeyboardEvent) => { if (!e.repeat && e.keyCode) { e.preventDefault(); porLaPagina({ codigo: e.keyCode, nombre: nombreDom(e) }); } };
  const mouseDom = (e: MouseEvent) => { const b = BOTON_DOM[e.button]; if (b) { e.preventDefault(); porLaPagina({ codigo: b[0], nombre: b[1] }); } };
  addEventListener('keydown', tecladoDom, true);
  addEventListener('mousedown', mouseDom, true);

  void tecla.finally(() => {
    removeEventListener('keydown', tecladoDom, true);
    removeEventListener('mousedown', mouseDom, true);
    oyente.then((f) => f()).catch(() => {});
  });
  return { tecla, cancelar: () => { invoke('atajos_capturar', { si: false }).catch(() => {}); fin(null); } };
}

let porTecla = false; // pulsar para hablar: el micrófono lo prendió la tecla y se apaga al soltarla
function alApretar(codigo: number, abajo: boolean) {
  const que = ACCIONES.find((k) => atajos[k]?.codigo === codigo);
  if (!que || !voz.salaId) return;
  // Escribiendo en la app, una tecla común es texto y no un atajo.
  if (codigo < BOTONES_MOUSE && document.hasFocus() && document.activeElement?.matches('input, textarea, [contenteditable]')) return;
  if (que === 'hablar') {
    if (abajo && voz.muteado) { porTecla = true; void alternarMute(); }
    else if (!abajo && porTecla) { porTecla = false; if (!voz.muteado) void alternarMute(); }
  } else if (abajo) {
    if (que === 'silenciar') void alternarMute();
    else if (que === 'ensordecer') void ensordecer(!voz.ensordecido);
    // La música es de toda la sala: solo con el permiso de la cola (como el botón de pausa).
    else if (musica.actual && puedoEnLaLlamada('cola')) void (musica.pausado ? reanudar() : pausar());
  }
}

/** Arranca los atajos (una vez, al abrir la app). Devuelve la limpieza. */
export function iniciarAtajos(): () => void {
  if (!esWindows) return () => {};
  void avisarAsignadas();
  const parar = import('@tauri-apps/api/event').then(({ listen }) => listen<{ codigo: number; abajo: boolean }>('atajo', (e) => alApretar(e.payload.codigo, e.payload.abajo)));
  return () => { parar.then((f) => f()).catch(() => {}); };
}
