// Preferencias locales de voz (dispositivos, supresión, ganancia, volúmenes por usuario, transmisión) en `localStorage['dm.voz']`.
export type Calidad = '720p30' | '720p60' | '1080p30' | '1080p60';
// Límites de la transmisión de pantalla. `mbps`: tope del transmisor nativo. Antes 1080p60 iba a 20 Mbps, pero el servidor
// sale por una conexión de casa y cada espectador gasta eso de la subida: con varios mirando no entraban las cámaras.
export const CALIDADES: Record<Calidad, { alto: number; fps: number; mbps: number }> = {
  '720p30': { alto: 720, fps: 30, mbps: 4 },
  '720p60': { alto: 720, fps: 60, mbps: 6 },
  '1080p30': { alto: 1080, fps: 30, mbps: 6 },
  '1080p60': { alto: 1080, fps: 60, mbps: 8 },
};
/** Hasta qué calidad baja la cámara de alguien, para quien mira. Sin dato: automática (lo que entra en la tarjeta). */
export type CalidadCam = 'media' | 'baja';
/** Fondo de la cámara propia: sin efecto, difuminado suave o fuerte (fondo.ts). */
export type FondoCam = 'no' | 'suave' | 'fuerte';
const FONDOS: FondoCam[] = ['no', 'suave', 'fuerte'];
/** Vista previa de la transmisión propia: grande (una transmisión más en la sala), chica (abajo) u oculta. */
export type ModoPrevia = 'grande' | 'chica' | 'oculta';
/** Tono de la cámara propia: viaja como atributo y cada uno lo aplica al mostrarla (un filtro de CSS, no toca el video). */
export type TonoCam = 'natural' | 'calido' | 'frio' | 'byn';
export const FILTRO_TONO: Record<TonoCam, string> = {
  natural: 'none', calido: 'sepia(.25) saturate(1.25) hue-rotate(-8deg)', frio: 'saturate(.9) hue-rotate(12deg) brightness(1.04)', byn: 'grayscale(1) contrast(1.08)',
};
/** Dónde arranca la cámara sobre la pantalla en "Pantalla + cámara": a (arriba) / b (abajo) + i (izquierda) / d (derecha). */
export type EsquinaCam = 'ai' | 'ad' | 'bi' | 'bd';
export type TamanoCam = 'chica' | 'mediana' | 'grande';
export type PrefsVoz = { entrada?: string; salida?: string; camara?: string; conCamara: boolean; supresion: boolean; supresionFuerte: boolean; volumenes: Record<string, number>; calidadCam: Record<string, CalidadCam>; calidad: Calidad; previa: ModoPrevia; volBotonera: number; volMusica: number; gananciaDb: number; sonidoMensajes: boolean; notificaciones: boolean;
  avisoMensajes: boolean; avisoMenciones: boolean; hora24: boolean; fondoCam: FondoCam; espejoCam: boolean; tonoCam: TonoCam; camEsquina: EsquinaCam;
  camTamano: TamanoCam; camAlEntrar: boolean; avisoCorte: boolean };

const CLAVE = 'dm.voz';
// Versión del formato: lo guardado antes de la 2 tenía la supresión apagada por defecto; se reenciende una vez.
// Antes de la 3, los volúmenes eran la ganancia directa; ahora la ganancia es el doble (ver voz.svelte.ts): se dividen a la mitad.
const VERSION = 4;
const DEFAULTS: PrefsVoz = { conCamara: false, supresion: true, supresionFuerte: false, volumenes: {}, calidadCam: {}, calidad: '1080p60', previa: 'grande', volBotonera: 0.8, volMusica: 70, gananciaDb: 0, sonidoMensajes: true, notificaciones: true, avisoMensajes: true, avisoMenciones: true, hora24: true, fondoCam: 'no',
  espejoCam: true, tonoCam: 'natural', camEsquina: 'bd', camTamano: 'mediana', camAlEntrar: false, avisoCorte: true };

export function leerPrefs(): PrefsVoz {
  try {
    const p = JSON.parse(localStorage.getItem(CLAVE) ?? '{}');
    const texto = (v: unknown) => (typeof v === 'string' ? v : undefined);
    const viejos = !(p.v >= 3);
    const volumenes = Object.fromEntries(Object.entries(p.volumenes ?? {}).filter(([, v]) => typeof v === 'number')
      .map(([k, v]) => [k, viejos ? (v as number) / 2 : v])) as Record<string, number>;
    const calidadCam = Object.fromEntries(Object.entries(p.calidadCam ?? {}).filter(([, v]) => v === 'media' || v === 'baja')) as Record<string, CalidadCam>;
    const calidad = (Object.keys(CALIDADES) as Calidad[]).find((c) => c === p.calidad) ?? DEFAULTS.calidad;
    const rango = (v: unknown, max: number, def: number) => (typeof v === 'number' && v >= 0 && v <= max ? v : def); // NaN falla la comparación
    return { entrada: texto(p.entrada), salida: texto(p.salida), camara: texto(p.camara), conCamara: p.conCamara === true, supresion: p.v >= 2 ? p.supresion === true : true, supresionFuerte: p.supresionFuerte === true, volumenes, calidadCam, calidad,
      // La música antes iba lineal (v < 4): se pasa a la barra con curva para que suene igual que antes.
      // Antes era sí/no (`vistaPrevia`): el que la había ocultado la sigue teniendo oculta.
      previa: (['grande', 'chica', 'oculta'] as const).find((m) => m === p.previa) ?? (p.vistaPrevia === false ? 'oculta' : DEFAULTS.previa),
      volBotonera: rango(p.volBotonera, 1, DEFAULTS.volBotonera), volMusica: ((v) => (!(p.v >= 4) && v === p.volMusica ? Math.round(Math.sqrt(v * 100)) : v))(rango(p.volMusica, 100, DEFAULTS.volMusica)),
      sonidoMensajes: p.sonidoMensajes !== false, notificaciones: p.notificaciones !== false,
      avisoMensajes: p.avisoMensajes !== false, avisoMenciones: p.avisoMenciones !== false, hora24: p.hora24 !== false,
      fondoCam: FONDOS.find((f) => f === p.fondoCam) ?? DEFAULTS.fondoCam,
      espejoCam: p.espejoCam !== false, camAlEntrar: p.camAlEntrar === true, avisoCorte: p.avisoCorte !== false,
      tonoCam: (Object.keys(FILTRO_TONO) as TonoCam[]).find((t) => t === p.tonoCam) ?? DEFAULTS.tonoCam,
      camEsquina: (['ai', 'ad', 'bi', 'bd'] as const).find((e) => e === p.camEsquina) ?? DEFAULTS.camEsquina,
      camTamano: (['chica', 'mediana', 'grande'] as const).find((t) => t === p.camTamano) ?? DEFAULTS.camTamano,
      gananciaDb: typeof p.gananciaDb === 'number' && p.gananciaDb >= -20 && p.gananciaDb <= 20 ? p.gananciaDb : DEFAULTS.gananciaDb };
  } catch { return { ...DEFAULTS, volumenes: {}, calidadCam: {} }; }
}

export function guardarPrefs(p: Partial<PrefsVoz>): void {
  const actual = leerPrefs();
  try { localStorage.setItem(CLAVE, JSON.stringify({ ...actual, ...p, v: VERSION, volumenes: { ...actual.volumenes, ...p.volumenes } })); }
  catch { /* almacenamiento bloqueado: la preferencia dura solo esta sesión */ }
}

/** Volumen (0 a 2) de la transmisión de `dueno` (id del usuario, también para la pantalla nativa `<id>.pantalla`). */
export const volumenPantallaDe = (dueno: string) => leerPrefs().volumenes[`pantalla:${dueno}`] ?? 1;
export const guardarVolumenPantalla = (dueno: string, v: number) =>
  guardarPrefs({ volumenes: { ...leerPrefs().volumenes, [`pantalla:${dueno}`]: v } });

/** Volumen (0 a 100) de YouTube juntos, aparte del de la música. */
export const volumenYoutube = () => leerPrefs().volumenes.youtube ?? 70;
export const guardarVolumenYoutube = (v: number) => guardarPrefs({ volumenes: { youtube: v } });
