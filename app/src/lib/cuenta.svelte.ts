import { isTauri } from '@tauri-apps/api/core';
import { pb } from './pb';
import { appMovil, enElectron } from './plataforma.svelte';
import { anotar, mensajeError } from './sesion.svelte';

export type Falta = 'verificar' | 'invitacion' | 'terminos' | 'perfil';

/** Lo que le falta a la cuenta actual (null = todavía no se consultó). */
export const cuenta = $state<{ falta: Falta[] | null; menor: boolean; terminosVigente: number; error: string }>({ falta: null, menor: false, terminosVigente: 0, error: '' });

// Un 403 de cuenta incompleta (también de pedidos en segundo plano) vuelve a la pantalla de completar.
// Se engancha acá y no en pb.ts: así pb.ts no importa nada y no hay ciclo al arrancar.
pb.afterSend = (res, data) => {
  if (res.status === 403 && Array.isArray(data?.falta)) cuenta.falta = data.falta;
  return data;
};

const post = (ruta: string, body: object) => pb.send(`/api/cuenta/${ruta}`, { method: 'POST', body });

/** No lanza. Si falla y ya había un estado, lo conserva (un corte suelto no saca de la pantalla actual); si no había,
 *  deja `falta` en null y el motivo en `cuenta.error` (la pantalla de carga ofrece reintentar o salir). */
export async function cargarEstado() {
  try {
    const e = await pb.send('/api/cuenta/estado', {});
    cuenta.falta = e.falta;
    cuenta.menor = e.menor;
    cuenta.terminosVigente = e.terminosVigente;
    cuenta.error = '';
  } catch (e) {
    if (cuenta.falta !== null) return;
    cuenta.error = mensajeError(e);
  }
}

/** Versión de términos vigente (sin sesión); es la que hay que mandar al registrarse. */
export async function leerTerminos(): Promise<number> {
  cuenta.terminosVigente = (await pb.send('/api/cuenta/terminos', {})).version;
  return cuenta.terminosVigente;
}

export const pedirCodigo = (email: string, tipo: 'verificar' | 'restablecer') => post('codigo', { email, tipo });
export const verificar = (email: string, codigo: string) => post('verificar', { email, codigo });
export const restablecer = (email: string, codigo: string, password: string) => post('restablecer', { email, codigo, password });

export async function ponerInvitacion(codigo: string) { await post('invitacion', { codigo }); await cargarEstado(); }
// authRefresh trae el usuario elegido (la sesión guardada tenía el que se puso al azar al entrar con Google/Microsoft).
export async function completar(datos: { username: string; nacimiento: string; terminos: number }) {
  await post('completar', datos);
  await pb.collection('users').authRefresh().catch(() => {}); // ya quedó completo: si falla, se ve al reabrir
  await cargarEstado();
}
export async function aceptarTerminos(version: number) { await post('terminos', { version }); await cargarEstado(); }

export async function entrarCon(proveedor: 'google' | 'microsoft') {
  if (appMovil) return entrarDesdeCelular(proveedor);
  // App de PC: el navegador del sistema (el WebView no abre ventanas). Navegador: el popup normal de PocketBase.
  if (isTauri()) {
    const { openUrl } = await import('@tauri-apps/plugin-opener');
    await pb.collection('users').authWithOAuth2({ provider: proveedor, urlCallback: (url) => { void openUrl(url); } });
  } else if (enElectron) {
    // App de Linux: Google no deja entrar desde un navegador embebido; window.open lo manda al del sistema (electron/main.cjs).
    await pb.collection('users').authWithOAuth2({ provider: proveedor, urlCallback: (url) => { window.open(url, '_blank'); } });
  } else await pb.collection('users').authWithOAuth2({ provider: proveedor });
  anotar(true, '');
  await cargarEstado();
}

// App del celular: Android congela la app mientras el navegador está adelante y se corta el realtime por donde
// PocketBase devuelve el login. Se arma el link a mano con un state "movil-…"; el servidor (pb_hooks/oauth.pb.js)
// devuelve el navegador a thunderop://oauth y acá se canjea el code con el verifier, que nunca sale del celular.
// Queda en localStorage por si Android cierra la app mientras tanto: al reabrirse con el link, getCurrent lo termina.
const OAUTH_MOVIL = 'oauth.movil';
const redireccion = () => pb.buildURL('/api/oauth2-redirect');
let esperando: { resolve: () => void; reject: (e: unknown) => void } | null = null;

async function entrarDesdeCelular(proveedor: string) {
  const p = (await pb.collection('users').listAuthMethods()).oauth2.providers.find((x) => x.name === proveedor);
  if (!p) throw new Error('Esa forma de entrar no está disponible.');
  const state = 'movil-' + crypto.randomUUID().replaceAll('-', '');
  localStorage.setItem(OAUTH_MOVIL, JSON.stringify({ state, proveedor, verifier: p.codeVerifier }));
  const url = new URL(p.authURL + encodeURIComponent(redireccion()));
  url.searchParams.set('state', state);
  const listo = new Promise<void>((resolve, reject) => { esperando = { resolve, reject }; });
  const { openUrl } = await import('@tauri-apps/plugin-opener');
  await openUrl(url.toString());
  return listo;
}

async function terminarEnCelular(link: string) {
  // Se mira el texto y no `url.host`: los WebView viejos (Chrome < 130) dejan vacío el host de un esquema propio.
  if (!/^thunderop:\/\/oauth\/?\?/.test(link)) return;
  const url = new URL(link);
  let guardado: { state: string; proveedor: string; verifier: string } | null = null;
  try { guardado = JSON.parse(localStorage.getItem(OAUTH_MOVIL) ?? 'null'); } catch { /* nada guardado */ }
  const q = url.searchParams;
  if (!guardado || q.get('state') !== guardado.state) return; // link viejo o de otro intento
  localStorage.removeItem(OAUTH_MOVIL);
  const e = esperando;
  esperando = null;
  try {
    const code = q.get('code');
    if (!code) throw new Error(q.get('error') === 'access_denied' ? 'Cancelaste el ingreso.' : 'No se pudo entrar. Probá de nuevo.');
    await pb.collection('users').authWithOAuth2Code(guardado.proveedor, code, guardado.verifier, redireccion());
    anotar(true, '');
    await cargarEstado();
    e?.resolve();
  } catch (err) {
    if (e) e.reject(err); else console.warn('Entrar desde el celular falló', err);
  }
}

if (appMovil) void import('@tauri-apps/plugin-deep-link').then(({ onOpenUrl, getCurrent }) => {
  void onOpenUrl((links) => void terminarEnCelular(links[0]));
  void getCurrent().then((links) => { if (links?.[0]) void terminarEnCelular(links[0]); });
});
