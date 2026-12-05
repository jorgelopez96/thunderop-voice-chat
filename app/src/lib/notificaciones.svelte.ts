import { isTauri } from '@tauri-apps/api/core';
import { pb } from './pb';
import { leerPrefs } from './prefs';
import { esGif } from './links';
import { mostrar } from './notifNavegador';
import { queAvisar } from './reglasAviso';
import type { Ir } from './ir.svelte';

// Aviso de mensaje nuevo (privados y salas): sonido y, si la ventana no está a la vista, notificación de Windows
// y el ícono de la barra de tareas destacado (barraTareas.svelte.ts).
// Cada chat se puede silenciar hasta una fecha o para siempre; se guarda en este dispositivo:
// `localStorage['dm.silencio.<usuario>']` = { chat: hasta (ms) }.
const SIEMPRE = Number.MAX_SAFE_INTEGER;
export const DURACIONES = [['1 día', 1], ['1 semana', 7], ['1 mes', 30], ['Hasta que lo vuelva a activar', null]] as const;

const clave = () => `dm.silencio.${pb.authStore.record?.id}`;
function leer(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(clave()) ?? '{}'); } catch { return {}; }
}
export const silencio = $state<{ hasta: Record<string, number> }>({ hasta: leer() });

/** Hasta cuándo está silenciado (ms), o 0 si no lo está. */
export function silenciadoHasta(chat: string): number {
  const h = silencio.hasta[chat] ?? 0;
  return h > Date.now() ? h : 0;
}
export const esParaSiempre = (h: number) => h === SIEMPRE;

/** `dias` null = hasta que lo cambie; 0 = quitar el silencio. */
export function silenciar(chat: string, dias: number | null) {
  const hasta = { ...leer() };
  if (dias === 0) delete hasta[chat];
  else hasta[chat] = dias === null ? SIEMPRE : Date.now() + dias * 86_400_000;
  silencio.hasta = hasta;
  try { localStorage.setItem(clave(), JSON.stringify(hasta)); } catch { /* sin almacenamiento: dura esta sesión */ }
}

// Historial de la campanita (menciones y privados), en este dispositivo:
// `localStorage['dm.avisos.<usuario>']`, los 50 más nuevos.
type Aviso = { id: string; titulo: string; texto: string; fecha: string; leido: boolean; ir?: Ir };
const claveAvisos = () => `dm.avisos.${pb.authStore.record?.id}`;
function leerAvisos(): Aviso[] {
  try { return JSON.parse(localStorage.getItem(claveAvisos()) ?? '[]'); } catch { return []; }
}
export const avisos = $state<{ lista: Aviso[] }>({ lista: leerAvisos() });
function guardarAvisos(lista: Aviso[]) {
  avisos.lista = lista;
  try { localStorage.setItem(claveAvisos(), JSON.stringify(lista)); } catch { /* sin almacenamiento: dura esta sesión */ }
}
const anotar = (titulo: string, texto: string, ir?: Ir) =>
  guardarAvisos([{ id: crypto.randomUUID(), titulo, texto, fecha: new Date().toISOString(), leido: false, ir }, ...avisos.lista].slice(0, 50));
export const marcarAvisosLeidos = () => { if (avisos.lista.some((a) => !a.leido)) guardarAvisos(avisos.lista.map((a) => ({ ...a, leido: true }))); };
export const borrarAvisos = () => guardarAvisos([]);
/** Abrir un chat (desde donde sea) da por leídos sus avisos: `chat` es el id del amigo o de la sala. */
export function leerAvisosDe(chat: string) {
  const es = (a: Aviso) => !a.leido && (a.ir?.tipo === 'privado' ? a.ir.id : a.ir?.sala) === chat;
  if (avisos.lista.some(es)) guardarAvisos(avisos.lista.map((a) => (es(a) ? { ...a, leido: true } : a)));
}

// No molestar (menú de perfil): hasta esa hora los mensajes no suenan ni notifican, solo quedan en la campanita.
// En este dispositivo: `localStorage['dm.nomolestar.<usuario>']` = hasta (ms).
const claveNoMolestar = () => `dm.nomolestar.${pb.authStore.record?.id}`;
const leerNoMolestar = () => { try { return Number(localStorage.getItem(claveNoMolestar())) || 0; } catch { return 0; } };
export const noMolestar = $state({ hasta: leerNoMolestar() });
/** Hasta cuándo (ms) está en No molestar, o 0. */
export const noMolestarHasta = () => (noMolestar.hasta > Date.now() ? noMolestar.hasta : 0);
/** `minutos` 0 = apagar. */
export function ponerNoMolestar(minutos: number) {
  noMolestar.hasta = minutos ? Date.now() + minutos * 60_000 : 0;
  try { localStorage.setItem(claveNoMolestar(), String(noMolestar.hasta)); } catch { /* sin almacenamiento: dura esta sesión */ }
}

// Chats a la vista: no avisan mientras la ventana tenga el foco.
const viendo = new Set<string>();
/** La vista que muestra el chat lo llama al abrirlo; devuelve la función para dejar de verlo. */
export function ver(chat: string) {
  viendo.add(chat);
  return () => viendo.delete(chat);
}

/** Avisos que llegaron con la ventana sin foco; la barra de tareas los muestra hasta que se vuelve a la app. */
export const atencion = $state({ nuevos: 0 });

let ctx: AudioContext | undefined;
function ding() {
  ctx ??= new AudioContext();
  // Por la salida elegida en Configuración ('' es la predeterminada de Windows para un AudioContext).
  const salida = leerPrefs().salida, sink = salida === 'default' ? '' : salida ?? '';
  const c = ctx as AudioContext & { sinkId?: string; setSinkId?: (id: string) => Promise<void> };
  if (c.setSinkId && c.sinkId !== sink) c.setSinkId(sink).catch(() => {});
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
  o.type = 'sine';
  o.frequency.setValueAtTime(880, t);
  o.frequency.setValueAtTime(1175, t + 0.09);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.1, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + 0.32);
}

/** `aunSilenciado`: te mencionaron con @, avisa aunque el chat esté silenciado (si los avisos de menciones están prendidos).
 * `guardar`: además queda en la campanita (`ir`: adónde lleva tocarla). */
export async function avisar(chat: string, titulo: string, texto: string, aunSilenciado = false, guardar = false, ir?: Ir) {
  const aLaVista = document.visibilityState === 'visible' && document.hasFocus();
  const p = leerPrefs();
  const q = queAvisar({ mencion: aunSilenciado, avisoMenciones: p.avisoMenciones, avisoMensajes: p.avisoMensajes, notificaciones: p.notificaciones,
    silenciado: !!silenciadoHasta(chat), aLaVista, viendoChat: viendo.has(chat) });
  if (!q.avisa) return;
  if (guardar) anotar(titulo, texto, ir);
  if (noMolestarHasta()) return; // queda en la campanita, sin sonido ni notificación
  if (p.sonidoMensajes) ding();
  if (q.destacar) atencion.nuevos++;
  if (q.notificar) await notificar(titulo, texto);
}

async function notificar(titulo: string, texto: string) {
  if (!isTauri()) { mostrar(titulo, texto); return; }
  try {
    const n = await import('@tauri-apps/plugin-notification');
    if (!(await n.isPermissionGranted()) && (await n.requestPermission()) !== 'granted') return;
    n.sendNotification({ title: titulo, body: texto });
  } catch { /* sin notificación: quedó el sonido y el contador */ }
}

/** Configuración → "Probar una notificación": como llega un aviso, aunque la ventana tenga el foco. */
export async function probarNotificacion() {
  const p = leerPrefs();
  if (p.sonidoMensajes) ding();
  if (p.notificaciones) await notificar('Thunderop', 'Así te van a llegar los avisos.');
}

/** Texto corto para la notificación. */
export const resumen = (m: { [k: string]: unknown }) =>
  (m.text ? (esGif(String(m.text)) ? 'Mandó un GIF' : String(m.text).slice(0, 120)) : m.file ? 'Mandó un archivo' : '');
