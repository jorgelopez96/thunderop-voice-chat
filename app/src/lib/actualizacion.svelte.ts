import { enElectron, esEscritorio } from './plataforma.svelte';
import { pb } from './pb';
import type { Update } from '@tauri-apps/plugin-updater';

// Al abrir, si el servidor tiene una versión nueva se descarga e instala antes de dejar entrar
// (Windows cierra la app y la reabre). Si algo falla, se avisa y se deja entrar igual.
// `silenciosa` (el chequeo periódico, con la app ya abierta): la baja de fondo y la deja en `pendiente`
// para que la campanita ofrezca reiniciar; si falla sigue como estaba.
export const actualizacion = $state<{ estado: 'buscando' | 'descargando' | 'error' | 'lista'; version: string; progreso: number; error: string; pendiente: string }>({
  estado: 'buscando', version: '', progreso: 0, error: '', pendiente: '',
});
let bajada: Update | null = null;

/** Fracción descargada, 0..1. Sin total conocido → 0. */
export function progresoDe(bajado: number, total: number | undefined): number {
  if (!total) return 0;
  return Math.min(1, Math.max(0, bajado / total));
}

// App de Linux (Electron, ver electron/main.cjs): siempre de fondo, sin cartel al abrir. Cuando la nueva está bajada
// aparece el mismo botón Actualizar; instalar pide la contraseña (.deb) o reemplaza el AppImage, y reabre la app.
type ActualizarElectron = { buscar(token: string): Promise<string | null>; instalar(): Promise<void> };
const deElectron = () => (window as unknown as { thunderopElectron: { actualizar: ActualizarElectron } }).thunderopElectron.actualizar;

async function buscarEnLinux() {
  if (!pb.authStore.token) return;
  try {
    const v = await deElectron().buscar(pb.authStore.token);
    if (v) actualizacion.pendiente = v;
  } catch (e) { console.error(e); }
}

export async function buscarActualizacion(silenciosa = false) {
  if (enElectron && !import.meta.env.DEV) { actualizacion.estado = 'lista'; void buscarEnLinux(); return; }
  if (import.meta.env.DEV || !esEscritorio) { actualizacion.estado = 'lista'; return; }
  if (silenciosa && bajada) return;
  try {
    const { check } = await import('@tauri-apps/plugin-updater');
    // Con la sesión: desde la 0.14.2 el servidor solo da actualizaciones a cuentas (sin sesión, se busca al entrar).
    const headers = pb.authStore.token ? { Authorization: pb.authStore.token } : undefined;
    const u = await check({ headers });
    if (!u) { if (!silenciosa) actualizacion.estado = 'lista'; return; }
    if (silenciosa) { await u.download(undefined, { headers }); bajada = u; actualizacion.pendiente = u.version; return; }
    Object.assign(actualizacion, { estado: 'descargando', version: u.version, progreso: 0 });
    let total: number | undefined, bajado = 0;
    await u.downloadAndInstall((e) => {
      if (e.event === 'Started') total = e.data.contentLength;
      else if (e.event === 'Progress') { bajado += e.data.chunkLength; actualizacion.progreso = progresoDe(bajado, total); }
      else actualizacion.progreso = 1;
    }, { headers });
  } catch (e) {
    console.error(e);
    if (silenciosa) { actualizacion.estado = 'lista'; return; }
    Object.assign(actualizacion, { estado: 'error', error: 'No se pudo actualizar. Podés entrar igual y se va a reintentar la próxima vez.' });
  }
}

/** Instala la versión ya bajada; el instalador de Windows cierra la app y la vuelve a abrir. */
export async function reiniciarParaActualizar() {
  if (enElectron) return deElectron().instalar();
  await bajada?.install();
}
