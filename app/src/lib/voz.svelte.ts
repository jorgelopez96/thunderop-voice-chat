import type { ProcesadorMic } from './ruido';
import type { LocalAudioTrack, LocalVideoTrack, Participant, RemoteTrack, RemoteTrackPublication, Room, Track } from 'livekit-client';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { pb } from './pb';
import { mensajeError } from './sesion.svelte';
import { leerPrefs, guardarPrefs, CALIDADES, volumenPantallaDe, guardarVolumenPantalla, type Calidad, type CalidadCam, type FondoCam, type ModoPrevia, type TonoCam } from './prefs';
import { iniciarAudioPantalla, detenerAudioPantalla } from './audioPantalla';
import { mensajeTransmision } from './transmision';
import { duenio, esPantallaNativa, iniciarNativo, detenerNativo, calidadNativo, cortarSimulado, SUFIJO_PANTALLA } from './transmisorNativo';
import { esCelular } from './plataforma.svelte';
import { empezarLlamada, micEnPantalla, terminarLlamada } from './segundoPlano';
import { ajustar, escribirCam, inicioCam, leerCam, type Cam } from './camEnPantalla';

/** `silenciado`: no está mandando audio (muteado, sin permiso del dueño o sin micrófono publicado). */
/** `pantalla`: sid de la pantalla que comparte. `espectadores`: cuántos lo están mirando. `camara`: sid de su cámara prendida. */
export type Participante = { id: string; nombre: string; hablando: boolean; silenciado: boolean; ensordecido: boolean; camara: string | undefined; giro: number; tono: TonoCam; local: boolean; transmite: boolean; pantalla: string | undefined; espectadores: number };

/** `sinPermiso`: el dueño nos silenció (los permisos de LiveKit no dejan publicar el micrófono). `viendo`: sids de las pantallas que miramos
 *  (en el orden en que se eligieron). */
/** `sinSonido`: el navegador no deja reproducir hasta que se toque la pantalla (celular que volvió solo a la llamada). */
export const voz = $state<{ salaId: string | null; salaNombre: string; grupoId: string | null; conectando: boolean; error: string; muteado: boolean; ensordecido: boolean; sinPermiso: boolean; supresion: boolean; supresionFuerte: boolean; participantes: Participante[]; senal: 'buena' | 'regular' | 'mala'; transmitiendo: boolean; viendo: string[]; previa: ModoPrevia; calidadEnVivo: Calidad | null; sinSonido: boolean; camara: boolean; giroCam: number; camEnPantalla: Cam | null;
  previaCam: boolean; fondoCam: FondoCam; fondoListo: boolean; fondoSoportado: boolean; camTrasera: boolean; tonoCam: TonoCam; espejoCam: boolean }>({
  salaId: null, salaNombre: '', grupoId: null, conectando: false, error: '', muteado: false, ensordecido: false, sinPermiso: false, supresion: leerPrefs().supresion, supresionFuerte: leerPrefs().supresionFuerte, participantes: [], senal: 'buena', transmitiendo: false, viendo: [], previa: leerPrefs().previa, calidadEnVivo: null, sinSonido: false, camara: false, giroCam: 0, camEnPantalla: null,
  previaCam: false, fondoCam: leerPrefs().fondoCam, fondoListo: true, fondoSoportado: true, camTrasera: false, tonoCam: leerPrefs().tonoCam, espejoCam: leerPrefs().espejoCam,
});

// LiveKit se carga recién al entrar a la voz: el arranque de la app no lo paga. Mientras haya `room`, `lk` está cargado.
let lk: typeof import('livekit-client');
let room: Room | null = null;
let ctx: AudioContext | null = null;
let intento = 0; // invalida un `entrarVoz` en curso si se sale o se entra a otra sala
const audios = new WeakMap<RemoteTrack, HTMLMediaElement>(); // <audio data-voz> creado por cada pista remota

// Ganchos para la botonera (sin lógica de ella acá): contexto/sala actuales y listeners de datos que sobreviven a los cambios de sala.
type OyenteDatos = (payload: Uint8Array, topic?: string, de?: string) => void;
const oyentesDatos = new Set<OyenteDatos>();
export const contextoVoz = () => ctx;
/** Publica datos a la sala (false si no hay sala conectada). */
export async function publicarDatos(data: Uint8Array<ArrayBuffer>, topic: string) {
  if (!room || voz.conectando) return false;
  try { await room.localParticipant.publishData(data, { reliable: true, topic }); return true; } catch { return false; }
}
/** Escucha `DataReceived` de cualquier sala presente o futura. Devuelve la función para dejar de escuchar. */
export function alRecibirDatos(f: OyenteDatos) { oyentesDatos.add(f); return () => { oyentesDatos.delete(f); }; }
// Gancho para la música: sala conectada (id) o ninguna (null, en `limpiar`).
type OyenteSala = (salaId: string | null) => void;
const oyentesSala = new Set<OyenteSala>();
const avisarSala = (id: string | null) => { for (const f of oyentesSala) f(id); };
export function alCambiarSala(f: OyenteSala) { oyentesSala.add(f); return () => { oyentesSala.delete(f); }; }

const microfono = () => room?.localParticipant.getTrackPublication(lk.Track.Source.Microphone)?.track as LocalAudioTrack | undefined;

// "Hablando" se sostiene un rato después de la última vez que LiveKit lo marcó: sin esto titila en cada pausa entre palabras.
const SOSTENER = 700;
const hablo = new Map<string, number>();
let relojHablando: ReturnType<typeof setTimeout> | undefined;
function hablandoAhora(x: Participant) {
  const ahora = Date.now();
  if (x.isSpeaking) hablo.set(x.identity, ahora);
  return ahora - (hablo.get(x.identity) ?? -Infinity) < SOSTENER;
}

function actualizar() {
  clearTimeout(relojHablando);
  if (!room) { voz.participantes = []; voz.sinPermiso = false; return; }
  const r = room;
  const mirando = [...r.remoteParticipants.values()].flatMap(mirandoDe);
  const p = (x: Participant, local: boolean): Participante => {
    const pantalla = pantallaDe(r, x);
    const cam = x.getTrackPublication(lk.Track.Source.Camera);
    return { id: x.identity, nombre: x.name || x.identity, hablando: hablandoAhora(x), silenciado: !x.isMicrophoneEnabled, local,
      // Ensordecido viaja como atributo (las apps viejas no lo mandan: se ven como antes).
      ensordecido: local ? voz.ensordecido : x.attributes.ensordecido === '1', camara: cam && !cam.isMuted ? cam.trackSid : undefined,
      giro: local ? voz.giroCam : Number(x.attributes.giroCam) || 0, tono: local ? voz.tonoCam : tonoDe(x.attributes.tonoCam),
      transmite: !!pantalla || (local && voz.transmitiendo), pantalla, espectadores: mirando.filter((m) => duenio(m) === x.identity).length };
  };
  // El transmisor nativo no es una persona: su pantalla se le muestra a su dueño.
  voz.participantes = [p(r.localParticipant, true), ...[...r.remoteParticipants.values()].filter((x) => !esPantallaNativa(x.identity)).map((x) => p(x, false))];
  // Alguien quedó "hablando" por el sostén: se vuelve a mirar cuando vence.
  if (voz.participantes.some((x) => x.hablando)) relojHablando = setTimeout(actualizar, SOSTENER);
  // Misma regla que usa LiveKit para dejar publicar (sin fuentes listadas = todas permitidas).
  const perm = room.localParticipant.permissions;
  voz.sinPermiso = !!perm && (!perm.canPublish || (perm.canPublishSources.length > 0
    && !perm.canPublishSources.map(lk.Track.sourceFromProto).includes(lk.Track.Source.Microphone)));
  previaNativa(r)?.setSubscribed(nativo && voz.transmitiendo && voz.previa !== 'oculta');
}

/** La pantalla del transmisor nativo propio. Para la vista previa hay que suscribirse (bajarla entera: sin simulcast
 *  el servidor no la achica), así que solo mientras se muestra. */
const previaNativa = (r: Room) => r.remoteParticipants.get(r.localParticipant.identity + SUFIJO_PANTALLA)?.getTrackPublication(lk.Track.Source.ScreenShare);

/** Publica el micrófono si el usuario no está muteado. Sin permiso del dueño (403 de LiveKit) falla en silencio: queda `silenciado`. */
/** La salida guardada en Configuración. Si ya no existe (o falta el permiso), sigue la predeterminada de Windows. */
function aplicarSalida() {
  const salida = leerPrefs().salida;
  if (salida) room?.switchActiveDevice('audiooutput', salida).catch(() => {});
}

async function publicarMic() {
  if (!room || voz.muteado) return;
  try {
    // Un string es "exacto, y si no está, cualquiera" en LiveKit: un micrófono guardado que ya no existe cae al predeterminado.
    // No se consulta enumerateDevices antes: sin permiso de micrófono WebView2 oculta los ids y se perdería el guardado.
    await room.localParticipant.setMicrophoneEnabled(true, opcionesMic(), { dtx: false });
    aplicarSalida(); // con el permiso del micrófono recién concedido ya se puede elegir otra salida
  } catch (e) {
    const n = (e as Error)?.name;
    if (n === 'NotAllowedError') voz.error = 'No hay permiso para usar el micrófono. Habilitalo en el navegador para hablar.';
    else if (n === 'NotFoundError' || n === 'OverconstrainedError') voz.error = 'No se encontró un micrófono.';
    else if (!(n === 'PublishTrackError' && (e as { status?: number }).status === 403)) voz.error = 'No se pudo usar el micrófono.';
  }
  actualizar();
}

// Celular: la supresión es la del propio navegador. RNNoise corre en un AudioContext, y el sistema lo frena con la
// pantalla bloqueada: el micrófono mandaría silencio. Por lo mismo ahí no hay ganancia del micrófono.
const opcionesMic = () => ({ deviceId: leerPrefs().entrada ?? 'default', noiseSuppression: esCelular && voz.supresion, echoCancellation: true, autoGainControl: true });

// En serie: LiveKit recién registra el procesador cuando termina su init (import + wasm), así que dos
// cambios rápidos sin cola pondrían dos procesadores. Cada paso decide al llegar su turno.
let cola = Promise.resolve();
function aplicarProcesador() {
  cola = cola.then(async () => {
    const t = microfono();
    if (!t) return;
    if (esCelular) return;
    const op = { supresion: voz.supresion, fuerte: voz.supresionFuerte, gananciaDb: leerPrefs().gananciaDb };
    try {
      let p = t.getProcessor() as ProcesadorMic | undefined;
      if (p) await p.ajustar(op);
      else { p = (await import('./ruido')).crearProcesador(op); await t.setProcessor(p); }
      if (p.fallo) voz.error = `No se pudo activar la supresión de ruido (${p.fallo}). El micrófono anda igual.`;
    } catch (e) { console.error(e); voz.error = `No se pudo activar el procesador del micrófono (${e instanceof Error ? e.message : e}).`; }
  });
  return cola;
}

/** Tono corto que va de `desde` a `hasta` Hz, `en` segundos desde ahora. Ensordecido no suena (salvo `siempre`). */
function tono(desde: number, hasta: number, en = 0, siempre = false) {
  const c = ctx;
  if (!c || (voz.ensordecido && !siempre)) return;
  const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + en;
  o.frequency.setValueAtTime(desde, t);
  o.frequency.linearRampToValueAtTime(hasta, t + 0.12);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.35, t + 0.02); // antes 0.12: no se oía bien quién entraba o salía
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
  o.connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + 0.2);
}

/** Corta la sala actual y la olvida. El contexto se cierra después de desconectar (LiveKit desarma el procesador ahí). */
function limpiar() {
  const r = room, c = ctx;
  room = null; ctx = null; tx++;
  if (typeof document !== 'undefined') for (const el of document.querySelectorAll('audio[data-voz]')) el.remove();
  if (voz.ensordecido && !muteadoAntes) voz.muteado = false; // la sordera no deja el mic apagado para la próxima sala
  Object.assign(voz, { salaId: null, salaNombre: '', grupoId: null, conectando: false, ensordecido: false, sinPermiso: false, participantes: [], senal: 'buena', transmitiendo: false, viendo: [], sinSonido: false, camara: false, giroCam: 0, camEnPantalla: null });
  camPorTransmision = false;
  cancelarPreviaCamara();
  if (esCelular) terminarLlamada();
  void detenerAudioPantalla();
  if (nativo) { nativo = false; voz.calidadEnVivo = null; void detenerNativo(); }
  if (navegador) { navegador = false; voz.calidadEnVivo = null; }
  avisarSala(null);
  (r?.disconnect() ?? Promise.resolve()).catch(() => {}).finally(() => c?.close().catch(() => {}));
}

/** `vuelta`: entra solo, sin que el usuario lo pida (después de una caída); el servidor lo rechaza si mientras tanto un
 *  moderador lo desconectó. Devuelve 'red' si no pudo entrar por falta de conexión (vale la pena reintentar). */
export async function entrarVoz(roomId: string, salaNombre = '', grupoId: string | null = null, vuelta = false): Promise<'red' | undefined> {
  salirVoz();
  const mio = ++intento;
  // El contexto se crea antes de cualquier await, dentro del gesto del usuario (autoplay). 48 kHz: lo exige RNNoise.
  const c = new AudioContext({ sampleRate: 48000 });
  ctx = c;
  Object.assign(voz, { salaId: roomId, salaNombre, grupoId, conectando: true, error: '' });
  const vigente = () => mio === intento;
  try { if (!lk) lk = await import('livekit-client'); }
  catch { if (!vigente()) return; voz.error = 'No se pudo conectar a la voz.'; salirVoz(); return 'red'; }
  if (!vigente()) return;
  const { Room, RoomEvent, Track } = lk;
  // Celular: el sonido sale por <audio> comunes y no por el AudioContext, que el sistema frena con la pantalla
  // bloqueada (se dejaba de escuchar). El precio es que ahí el volumen no pasa del 100% de lo que llega.
  const r = new Room({ adaptiveStream: true, dynacast: true, ...(esCelular ? {} : { webAudioMix: { audioContext: c } }) });
  room = r;

  // Al entrar alguien (o yo) sube; al irse baja.
  const pitido = (sube: boolean) => (sube ? tono(520, 780) : tono(700, 460));
  r.on(RoomEvent.Connected, () => pitido(true));
  // Calidad de mi conexión (la mide LiveKit): excelente o buena = verde, pobre = naranja, perdida o reconectando = rojo.
  r.on(RoomEvent.ConnectionQualityChanged, (q, part) => {
    if (part.identity === r.localParticipant.identity) voz.senal = q === 'poor' ? 'regular' : q === 'lost' ? 'mala' : 'buena';
  });
  r.on(RoomEvent.Reconnecting, () => (voz.senal = 'mala'));
  r.on(RoomEvent.Reconnected, () => (voz.senal = 'buena'));
  r.on(RoomEvent.ParticipantConnected, (x) => { if (!esPantallaNativa(x.identity)) pitido(true); });
  r.on(RoomEvent.ParticipantDisconnected, (x) => { if (!esPantallaNativa(x.identity)) pitido(false); });
  // Alguien empieza a transmitir: dos notas que suben. A quien transmite: una nota aguda cuando alguien se pone a mirarlo.
  r.on(RoomEvent.TrackPublished, (pub) => { if (pub.source === Track.Source.ScreenShare) { tono(660, 660); tono(990, 990, 0.14); } });
  const meMiran = new Set<string>();
  r.on(RoomEvent.ParticipantAttributesChanged, (cambios, part) => {
    if (part === r.localParticipant || cambios.mirando === undefined) return;
    const mira = mirandoDe(part).map(duenio).includes(r.localParticipant.identity);
    if (mira && !meMiran.has(part.identity)) tono(1100, 1320);
    if (mira) meMiran.add(part.identity); else meMiran.delete(part.identity);
  });
  r.on(RoomEvent.TrackSubscribed, (t: RemoteTrack, pub, part) => {
    if (t.source === Track.Source.Camera) topeCamara(pub, part.identity);
    if (t.kind !== Track.Kind.Audio) return;
    const el = t.attach(); el.dataset.voz = ''; document.body.append(el); audios.set(t, el);
    part.setVolume(voz.ensordecido ? 0 : ganancia(leerPrefs().volumenes[part.identity]));
    // El sonido de una transmisión arranca en el volumen que se le dejó la última vez a esa persona.
    if (t.source === Track.Source.ScreenShareAudio) part.setVolume(voz.ensordecido ? 0 : volumenPantallaDe(duenio(part.identity)), Track.Source.ScreenShareAudio);
  });
  // LiveKit ya desenganchó la pista de todos sus elementos (también el <video> de la vista): se borra solo el <audio> propio.
  r.on(RoomEvent.TrackUnsubscribed, (t: RemoteTrack) => { audios.get(t)?.remove(); audios.delete(t); });
  // Suscripción manual: micrófonos siempre; pantallas solo las que se miran (`ver`), y su audio aunque llegue después.
  r.on(RoomEvent.TrackPublished, (pub, part) => {
    if (pub.source === Track.Source.Microphone || pub.source === Track.Source.Camera || (pub.source === Track.Source.ScreenShareAudio && miroA(r, part))) pub.setSubscribed(true);
  });
  // Red de seguridad: tras una reconexión (o una suscripción que falló) algún micrófono podía quedar sin suscribir y dejaba
  // de escucharse a esa persona hasta que saliera y volviera. Se revisa al reconectar, al fallar y cada 10 s.
  r.on(RoomEvent.Reconnected, () => asegurarSuscripciones(r));
  // Lo que se publicó como atributo (ensordecido, la cámara sobre la pantalla) se vuelve a mandar al reconectar.
  r.on(RoomEvent.Reconnected, () => reenviarAtributos(r));
  r.on(RoomEvent.TrackSubscriptionFailed, () => setTimeout(() => asegurarSuscripciones(r), 2000));
  const revisar = setInterval(() => (room === r ? asegurarSuscripciones(r) : clearInterval(revisar)), 10_000);
  r.on(RoomEvent.TrackUnpublished, (pub) => { if (voz.viendo.includes(pub.trackSid)) aplicarVista(voz.viendo.filter((s) => s !== pub.trackSid)); });
  r.on(RoomEvent.ParticipantDisconnected, () => aplicarVista(voz.viendo.filter((s) => pubPantalla(s))));
  r.on(RoomEvent.DataReceived, (payload, part, _kind, topic) => {
    // El dueño nos movió a otra sala: el aviso lo manda el servidor (sin participante), nunca otro usuario.
    if (topic === 'mover' && !part) {
      try {
        const { sala, nombre } = JSON.parse(new TextDecoder().decode(payload));
        if (typeof sala === 'string' && sala !== voz.salaId) void entrarVoz(sala, typeof nombre === 'string' ? nombre : '', voz.grupoId);
      } catch { /* aviso roto: se ignora */ }
      return;
    }
    for (const f of oyentesDatos) f(payload, topic, part?.name || part?.identity);
  });
  r.on(RoomEvent.LocalTrackPublished, () => { aplicarProcesador(); actualizar(); });
  r.on(RoomEvent.ParticipantPermissionsChanged, (_prev, part) => {
    // El dueño nos des-silenció: se vuelve a publicar el micrófono (LiveKit lo despublicó al silenciar).
    if (part === r.localParticipant && !r.localParticipant.isMicrophoneEnabled) publicarMic();
    actualizar();
  });
  for (const ev of [RoomEvent.ParticipantConnected, RoomEvent.ParticipantDisconnected, RoomEvent.ActiveSpeakersChanged,
    RoomEvent.TrackMuted, RoomEvent.TrackUnmuted, RoomEvent.TrackPublished, RoomEvent.TrackUnpublished,
    RoomEvent.LocalTrackUnpublished, RoomEvent.ParticipantNameChanged, RoomEvent.ParticipantAttributesChanged, RoomEvent.TrackSubscribed, RoomEvent.TrackUnsubscribed]) r.on(ev, actualizar);
  // Desconexión iniciada por el servidor (echado, sala borrada) o red perdida sin recuperación. Si salimos
  // nosotros (`salirVoz`), el intento ya no está vigente y no hay aviso. `limpiar` no toca `voz.error`.
  r.on(RoomEvent.Disconnected, (motivo) => {
    if (!vigente()) return;
    const D = lk.DisconnectReason;
    const buscadas: (typeof motivo)[] = [D.CLIENT_INITIATED, D.PARTICIPANT_REMOVED, D.ROOM_DELETED, D.DUPLICATE_IDENTITY];
    const caida = !buscadas.includes(motivo);
    const volver = caida ? { sala: roomId, nombre: salaNombre, grupo: grupoId, hasta: Date.now() + VOLVER_HASTA } : null;
    if (motivo !== D.CLIENT_INITIATED && !volver) {
      voz.error = motivo === D.PARTICIPANT_REMOVED ? 'Te sacaron de la llamada.'
        : motivo === D.ROOM_DELETED ? 'La sala de voz se borró.'
        : motivo === D.DUPLICATE_IDENTITY ? 'Te conectaste a la voz desde otro dispositivo.'
        : 'Se perdió la conexión de voz.';
    }
    salirVoz();
    if (volver) { volverA = volver; volverALaLlamada(); }
  });
  // Entró sin un toque en la pantalla (volvió solo): el navegador no deja sonar hasta el próximo toque.
  r.on(RoomEvent.AudioPlaybackStatusChanged, () => { voz.sinSonido = !r.canPlaybackAudio; });

  let token: string, url: string;
  try {
    ({ token, url } = await pb.send(`/api/rooms/${roomId}/token`, { method: 'POST', ...(vuelta ? { body: { vuelta: true } } : {}) }));
  } catch (e) {
    if (!vigente()) return;
    voz.error = mensajeError(e); salirVoz();
    const status = (e as { status?: number } | null)?.status ?? 0; // 0: sin red; 5xx: el servidor no responde
    return status === 0 || status >= 500 ? 'red' : undefined;
  }
  try {
    if (!vigente()) return;
    await r.connect(url, token, { autoSubscribe: false });
  } catch {
    if (!vigente()) return;
    voz.error = 'No se pudo conectar a la voz.'; salirVoz();
    return 'red';
  }
  if (!vigente()) { r.disconnect(); return; } // por si el connect terminó pese al disconnect de limpiar()
  voz.conectando = false;
  reenviarAtributos(r); // por si se ensordeció mientras conectaba
  voz.sinSonido = !r.canPlaybackAudio || c.state !== 'running';
  if (esCelular) empezarLlamada(salaNombre, voz.muteado, { colgar: salirVoz, alternarMic: () => void alternarMute(), ponerMic: (prendido) => { if (voz.muteado === prendido) void alternarMute(); } });
  avisarSala(roomId);
  for (const p of r.remoteParticipants.values()) for (const pub of p.trackPublications.values()) if (pub.source === Track.Source.Microphone || pub.source === Track.Source.Camera) pub.setSubscribed(true);
  actualizar();
  await publicarMic();
  // La salida elegida, sin mirar antes enumerateDevices: entrando muteado no se pide el micrófono, sin ese permiso los
  // ids vienen vacíos y la salida guardada no se aplicaba (todo sonaba por la predeterminada de Windows).
  // Si ya no existe, setSinkId falla y se sigue con la predeterminada.
  if (vigente()) aplicarSalida();
  // "Prender la cámara al entrar": abre la vista previa (nadie la ve hasta tocar Compartir). Al reconectar solo, no.
  if (vigente() && !vuelta && leerPrefs().camAlEntrar) void abrirPreviaCamara();
}

export function salirVoz() {
  intento++;
  volverA = null;
  limpiar();
}

/** Con un toque del usuario: vuelve a sonar la llamada (y los pitidos y la botonera). */
export async function activarSonido() {
  await Promise.all([room?.startAudio(), ctx?.resume()].map((p) => p?.catch(() => {})));
  voz.sinSonido = !!room && (!room.canPlaybackAudio || ctx?.state !== 'running');
}

// La llamada se cayó sin que nadie la cortara (se fue la red, se reinició el router o la placa de red, el celular congeló
// la página en segundo plano): vuelve sola a la misma sala. Sin red todavía, reintenta cada 5 s hasta media hora.
// En el celular espera a que la app esté a la vista, porque en segundo plano el sistema la congela igual.
const VOLVER_HASTA = 30 * 60_000;
const REINTENTO = 5_000;
let volverA: { sala: string; nombre: string; grupo: string | null; hasta: number } | null = null;
function volverALaLlamada() {
  const v = volverA;
  if (!v || (esCelular && document.visibilityState !== 'visible')) return;
  volverA = null;
  if (voz.salaId) return;
  if (Date.now() >= v.hasta) { voz.error = esCelular ? 'Se cortó la llamada mientras estabas en otra app.' : 'Se perdió la conexión de voz.'; return; }
  void entrarVoz(v.sala, v.nombre, v.grupo, true).then((r) => {
    // Si mientras tanto entró a otra sala, salirVoz ya olvidó la vuelta y este reintento no corre.
    if (r !== 'red' || voz.salaId || volverA) return;
    volverA = v;
    voz.error = 'Sin conexión. Volviendo a entrar a la llamada…';
    setTimeout(volverALaLlamada, REINTENTO);
  });
}
if (esCelular) {
  document.addEventListener('visibilitychange', volverALaLlamada);
  // El primer toque después de volver solo destraba el sonido.
  document.addEventListener('click', () => { if (voz.sinSonido) void activarSonido(); }, true); // pointerdown no cuenta como gesto para el audio
}

/** Prende o apaga el micrófono con un pitido (baja al silenciarse, sube al prenderlo), como la sordera. */
export async function alternarMute() {
  tono(...(voz.muteado ? [360, 480] : [480, 360]) as [number, number], 0, true); // prenderlo también saca la sordera
  await cambiarMic();
}

async function cambiarMic() {
  voz.muteado = !voz.muteado;
  if (!voz.muteado && voz.ensordecido) { // prender el mic también devuelve el sonido
    voz.ensordecido = false; aplicarSordera(); room?.localParticipant.setAttributes({ ensordecido: '' }).catch(() => {});
  }
  if (!room) return;
  if (voz.muteado) await room.localParticipant.setMicrophoneEnabled(false).catch(() => {});
  else await publicarMic();
  if (esCelular) micEnPantalla(voz.muteado);
  actualizar();
}

export async function cambiarSupresion(si: boolean) {
  voz.supresion = si;
  guardarPrefs({ supresion: si });
  if (esCelular) await microfono()?.restartTrack(opcionesMic()).catch(() => {});
  else await aplicarProcesador();
}

/** Supresión "Fuerte" (DeepFilterNet, saca más ruido pero usa más el procesador) o "Normal" (RNNoise). Se guarda. */
export async function cambiarSupresionFuerte(si: boolean) {
  voz.supresionFuerte = si;
  guardarPrefs({ supresionFuerte: si });
  await aplicarProcesador();
}

/** Ganancia del micrófono en dB (−20 a +20), después de la supresión. Se guarda y se aplica en vivo. */
export async function cambiarGanancia(db: number) {
  guardarPrefs({ gananciaDb: db });
  await aplicarProcesador();
}

export async function elegirEntrada(deviceId: string) {
  guardarPrefs({ entrada: deviceId });
  await room?.switchActiveDevice('audioinput', deviceId).catch(() => {}); // el procesador se reinicia solo (restart)
}

export async function elegirSalida(deviceId: string) {
  guardarPrefs({ salida: deviceId });
  await room?.switchActiveDevice('audiooutput', deviceId).catch(() => {});
}

// El 100% de la barrita es el doble de lo que llega (con todos al 200% se pidió que ese fuera el 100% nuevo).
// Con webAudioMix la ganancia puede pasar de 1; en el celular (sin webAudioMix) un <audio> no pasa de 1.
const ganancia = (v: number | undefined) => Math.min(esCelular ? 1 : Infinity, (v ?? 1) * 2);

/** Volumen de un usuario como lo muestra la barrita (0 a 2 = 0% a 200%). Se guarda en prefs. */
export function volumen(userId: string, v: number) {
  if (!Number.isFinite(v)) return;
  v = Math.min(2, Math.max(0, v));
  guardarPrefs({ volumenes: { [userId]: v } });
  if (!voz.ensordecido) room?.remoteParticipants.get(userId)?.setVolume(ganancia(v));
}

/** Ensordecerse (auriculares): no escucho a nadie y apago el micrófono; al volver, el micrófono vuelve como estaba. */
let muteadoAntes = false;
// setVolume de LiveKit lleva el volumen con una rampa (se escuchaba bajar hasta 0 en medio segundo) y en el iPhone no
// hace nada (iOS no deja cambiar el volumen de un <audio>). La sordera corta y devuelve el sonido de una.
function aplicarSordera() {
  const vols = leerPrefs().volumenes;
  for (const p of room?.remoteParticipants.values() ?? []) {
    const v = voz.ensordecido ? 0 : ganancia(vols[p.identity]);
    p.setVolume(v);
    const t = p.getTrackPublication(lk.Track.Source.Microphone)?.track as { gainNode?: GainNode; attachedElements: HTMLMediaElement[] } | undefined;
    if (t?.gainNode) { t.gainNode.gain.cancelScheduledValues(0); t.gainNode.gain.setValueAtTime(v, 0); }
    else for (const el of t?.attachedElements ?? []) el.muted = voz.ensordecido;
  }
}
export async function ensordecer(si: boolean) {
  voz.ensordecido = si;
  aplicarSordera();
  tono(...(si ? [400, 260] : [260, 400]) as [number, number], 0, true);
  room?.localParticipant.setAttributes({ ensordecido: si ? '1' : '' }).catch(() => {});
  if (si) { muteadoAntes = voz.muteado; if (!voz.muteado) await cambiarMic(); }
  else if (voz.muteado && !muteadoAntes) await cambiarMic();
}

/** Suscribe lo que tiene que estar suscrito y no lo está: todos los micrófonos y cámaras y las pantallas que se miran (con su sonido). */
function asegurarSuscripciones(r: Room) {
  if (r.state !== lk.ConnectionState.Connected) return;
  for (const p of r.remoteParticipants.values()) {
    const miro = miroA(r, p);
    for (const pub of p.trackPublications.values()) {
      const quiero = pub.source === lk.Track.Source.Microphone || pub.source === lk.Track.Source.Camera || voz.viendo.includes(pub.trackSid) || (miro && pub.source === lk.Track.Source.ScreenShareAudio);
      if (quiero && !pub.isSubscribed) pub.setSubscribed(true);
    }
  }
}

/** Sid de la pantalla que comparte `x`: la suya o la de su transmisor nativo. La propia nativa no (no nos miramos). */
function pantallaDe(r: Room, x: Participant) {
  const suya = x.getTrackPublication(lk.Track.Source.ScreenShare)?.trackSid;
  if (suya || x === r.localParticipant) return suya;
  return r.remoteParticipants.get(x.identity + SUFIJO_PANTALLA)?.getTrackPublication(lk.Track.Source.ScreenShare)?.trackSid;
}
/** ¿Miramos alguna pantalla de `x` (la suya o la de su transmisor nativo)? Su sonido va con ella. */
function miroA(r: Room, x: Participant) {
  const nat = r.remoteParticipants.get(x.identity + SUFIJO_PANTALLA);
  return voz.viendo.some((s) => x.trackPublications.has(s) || !!nat?.trackPublications.has(s));
}

// El atributo `mirando` lleva las identidades de quienes miro, separadas por coma.
// Quien tiene la 0.4.0 pone la identidad del transmisor nativo (`<id>.pantalla`) y no la del dueño: se cuenta igual.
const mirandoDe = (x: Participant) => (x.attributes.mirando ?? '').split(',').filter(Boolean);

async function despublicarAudio(r: Room) {
  const t = r.localParticipant.getTrackPublication(lk.Track.Source.ScreenShareAudio)?.track;
  if (t) await r.localParticipant.unpublishTrack(t).catch(() => {});
}

// En la bandeja y sin llamada, WebView2 libera memoria; al abrir la ventana vuelve a lo normal (lib.rs).
if ('__TAURI_INTERNALS__' in globalThis) {
  void getCurrentWindow().listen('a-la-bandeja', () => {
    if (!voz.salaId) import('@tauri-apps/api/core').then(({ invoke }) => invoke('memoria_baja')).catch(() => {});
  });
}

// `tx` invalida un `transmitir` en curso (cortar, salir de la sala o que el transmisor termine).
// `arrancando` rechaza un segundo `transmitir` (doble clic) hasta que termine el primero:
// el audio nativo es uno solo y una llamada vieja no puede publicar otra pista ni frenar la captura de una nueva.
let tx = 0;
let arrancando = false;
let nativo = false; // hay una transmisión andando
let navegador = false; // transmitiendo con el compartir pantalla del navegador (versión web)

/** `fuente`: un monitor o una ventana (ids de `fuentes_transmisor`); `id: 'pantalla'` es el monitor principal.
 *  `pid`: el programa de la ventana, para mandar solo su sonido. */
export async function transmitir(calidad: Calidad, fuente: { tipo: 'monitor' | 'ventana'; id: string; pid: number }, conCamara = false) {
  const r = room, c = ctx;
  if (!r || !c || voz.transmitiendo || arrancando) return;
  arrancando = true;
  try { await arrancarNativo(r, c, ++tx, calidad, fuente); }
  finally { arrancando = false; }
  if (conCamara && voz.transmitiendo && room === r) await camEnTransmision(true);
}

async function arrancarNativo(r: Room, c: AudioContext, mio: number, calidad: Calidad, fuente: { tipo: 'monitor' | 'ventana'; id: string; pid: number }) {
  const vigente = () => room === r && mio === tx;
  const { alto, fps, mbps } = CALIDADES[calidad];
  const que = fuente.id === 'pantalla' ? 'pantalla' : `${fuente.tipo}:${fuente.id}`;
  voz.error = '';
  let url: string, token: string;
  try { ({ token, url } = await pb.send(`/api/rooms/${voz.salaId}/token-pantalla`, { method: 'POST' })); }
  catch { if (vigente()) voz.error = mensajeTransmision(5); return; }
  if (!vigente()) return;
  const res = await iniciarNativo({ url, token, que, fps, mbps, alto }, (codigo) => {
    // Terminó después de arrancar: se cerró la ventana (0), se rindió (4) o se cayó.
    if (!vigente() || !nativo) return;
    tx++;
    nativo = false;
    void camEnTransmision(false);
    voz.calidadEnVivo = null;
    voz.transmitiendo = false;
    void detenerAudioPantalla();
    void despublicarAudio(r);
    actualizar();
    voz.error = mensajeTransmision(codigo);
    // Se cortó sin que lo pidiera: dos notas que bajan (se puede apagar en Configuración → Transmisión).
    if (leerPrefs().avisoCorte) { tono(700, 520); tono(520, 330, 0.2); }
  });
  if (res !== 'ok') { if (vigente()) voz.error = mensajeTransmision(res); return; }
  if (!vigente()) { void detenerNativo(); return; }
  nativo = true;
  voz.calidadEnVivo = calidad;
  voz.transmitiendo = true;
  guardarPrefs({ calidad });
  actualizar();
  await compartirSonido(r, c, vigente, fuente.tipo === 'ventana' ? fuente.pid : undefined);
}

/** Versión web: comparte con el selector del navegador (él elige pantalla, ventana o pestaña, y su audio si lo ofrece).
 *  Cancelar el selector no es un error: no queda nada a medias. */
export async function transmitirNavegador(calidad: Calidad, conCamara = false) {
  const r = room;
  if (!r || voz.transmitiendo || arrancando) return;
  arrancando = true;
  const mio = ++tx;
  const { alto, fps, mbps } = CALIDADES[calidad];
  voz.error = '';
  try {
    const pub = await r.localParticipant.setScreenShareEnabled(true,
      // restrictOwnAudio: el audio del sistema no incluye lo que suena en esta pestaña (las voces de la llamada), si no
      // los demás se escuchan a sí mismos. Los navegadores que no lo conocen lo ignoran.
      { audio: { restrictOwnAudio: true } as import('livekit-client').AudioCaptureOptions, resolution: { width: Math.round((alto * 16) / 9), height: alto, frameRate: fps }, contentHint: 'motion' },
      { videoEncoding: { maxBitrate: mbps * 1_000_000, maxFramerate: fps } });
    if (!pub) return;
    if (room !== r || mio !== tx) { await r.localParticipant.setScreenShareEnabled(false); return; }
    navegador = true;
    voz.transmitiendo = true;
    voz.calidadEnVivo = calidad;
    guardarPrefs({ calidad });
    // "Dejar de compartir" del propio navegador
    pub.track?.mediaStreamTrack.addEventListener('ended', () => { if (navegador && room === r) void dejarDeTransmitir(); });
    actualizar();
    if (conCamara) await camEnTransmision(true);
  } catch (e) {
    if (!(e instanceof DOMException && e.name === 'NotAllowedError')) voz.error = 'No se pudo compartir la pantalla.';
  } finally { arrancando = false; }
}

/** Cambia la calidad de la transmisión nativa sin cortarla (`voz.calidadEnVivo` dice si se puede). */
export async function cambiarCalidad(calidad: Calidad) {
  if (navegador && calidad !== voz.calidadEnVivo) {
    const { alto, fps } = CALIDADES[calidad];
    const t = room?.localParticipant.getTrackPublication(lk.Track.Source.ScreenShare)?.track;
    try { await t?.mediaStreamTrack.applyConstraints({ height: alto, frameRate: fps }); voz.calidadEnVivo = calidad; guardarPrefs({ calidad }); }
    catch { voz.error = 'No se pudo cambiar la calidad.'; }
    return;
  }
  if (!nativo || calidad === voz.calidadEnVivo) return;
  const { alto, fps, mbps } = CALIDADES[calidad];
  if (!await calidadNativo(fps, mbps, alto)) { voz.error = 'No se pudo cambiar la calidad.'; return; }
  // ponytail: por software el transmisor topea en 720p30 y el rótulo puede decir más; el frontend recién ve el registro al terminar (Estado 'fin'), no en vivo. Si molesta, que el transmisor emita un evento con el codificador.
  voz.calidadEnVivo = calidad;
  guardarPrefs({ calidad });
}

/** Sonido de la PC (captura nativa de audio.rs), publicado desde la identidad del usuario. */
async function compartirSonido(r: Room, c: AudioContext, vigente: () => boolean, pid?: number) {
  const t = await iniciarAudioPantalla(c, pid);
  // Mientras arrancaba el audio se pudo salir de la sala o cortar la transmisión: no queda captura huérfana.
  if (!vigente()) { await detenerAudioPantalla(); return; }
  if (!t) { if ('__TAURI_INTERNALS__' in globalThis) voz.error = 'No se pudo compartir el sonido de la PC.'; return; }
  try {
    await r.localParticipant.publishTrack(t, { source: lk.Track.Source.ScreenShareAudio, dtx: false, red: false, audioPreset: lk.AudioPresets.musicHighQualityStereo, forceStereo: true });
  } catch {
    await detenerAudioPantalla();
    if (vigente()) voz.error = 'No se pudo compartir el sonido de la PC.';
    return;
  }
  if (!vigente()) { await despublicarAudio(r); await detenerAudioPantalla(); }
}

export async function dejarDeTransmitir() {
  const r = room;
  if (!r) return;
  tx++;
  // La cámara va después y sin esperar: su atributo puede tardar hasta 5 s en confirmarse si la conexión anda mal,
  // y la pantalla se tiene que cortar ya.
  queueMicrotask(() => void camEnTransmision(false));
  if (navegador) {
    navegador = false;
    voz.calidadEnVivo = null;
    voz.transmitiendo = false;
    await r.localParticipant.setScreenShareEnabled(false).catch(() => {});
    actualizar();
    return;
  }
  if (!nativo) return;
  nativo = false;
  voz.calidadEnVivo = null;
  voz.transmitiendo = false;
  void detenerNativo();
  void detenerAudioPantalla();
  await despublicarAudio(r);
  actualizar();
}

// "Pantalla + cámara": la cámara viaja aparte y cada uno la dibuja sobre la pantalla donde dice el atributo
// `camEnPantalla` de quien transmite (camEnPantalla.ts). Si la transmisión prendió la cámara, al cortar la apaga.
let camPorTransmision = false;
async function camEnTransmision(si: boolean) {
  const r = room;
  if (!r) return;
  if (si) {
    const mio = tx;
    if (!voz.camara) {
      await prenderCamaraDirecto();
      // Mientras arrancaba la cámara se pudo cortar la transmisión (o salir): se apaga la que prendimos y listo.
      if (mio !== tx || !voz.transmitiendo || room !== r) { if (voz.camara && room === r) await apagarCamara(true); return; }
      camPorTransmision = voz.camara;
    }
    if (!voz.camara) return; // sin cámara: la transmisión sigue sola (el aviso ya salió)
    calidadCamara(r, true);
    const { camEsquina, camTamano } = leerPrefs();
    voz.camEnPantalla = inicioCam(camEsquina, camTamano);
    await r.localParticipant.setAttributes({ camEnPantalla: escribirCam(voz.camEnPantalla) }).catch(() => {});
    return;
  }
  if (!voz.camEnPantalla && !camPorTransmision) return;
  voz.camEnPantalla = null;
  calidadCamara(r, false);
  await r.localParticipant.setAttributes({ camEnPantalla: '' }).catch(() => {});
  if (camPorTransmision && voz.camara) await apagarCamara(true);
  camPorTransmision = false;
}

/** Con la pantalla saliendo al mismo tiempo, la cámara (que va chica, en la ventanita) baja a 720p30: la pantalla y la
 *  cámara juntas en calidad máxima saturaban la subida y la transmisión se cortaba de a ratos. Al cortar, vuelve. */
function calidadCamara(r: Room, liviana: boolean) {
  const pub = r.localParticipant.getTrackPublication(lk.Track.Source.Camera)?.track as LocalVideoTrack | undefined;
  const t = pub && pistaFuente(pub);
  t?.applyConstraints(liviana ? { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 } }
    : { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 60 } }).catch(() => {});
}

/** Quien transmite acomoda la ventanita de su cámara (se ve al toque en su previa; a los demás les llega cada 150 ms). */
let relojCam: ReturnType<typeof setTimeout> | undefined;
export function moverCamEnPantalla(c: Cam) {
  if (!voz.camEnPantalla) return;
  voz.camEnPantalla = ajustar(c);
  if (relojCam) return;
  relojCam = setTimeout(() => {
    relojCam = undefined;
    if (voz.camEnPantalla) room?.localParticipant.setAttributes({ camEnPantalla: escribirCam(voz.camEnPantalla) }).catch(() => {});
  }, 150);
}

/** La cámara que va encima de la pantalla de `identidad` (dueño), si la transmite con "Pantalla + cámara". */
export function camSobrePantalla(identidad: string): { cam: Cam; pista: Track; tono: TonoCam } | undefined {
  const x = room?.remoteParticipants.get(identidad);
  const cam = leerCam(x?.attributes.camEnPantalla);
  const pista = x?.getTrackPublication(lk.Track.Source.Camera)?.track;
  return cam && pista ? { cam, pista, tono: tonoDe(x?.attributes.tonoCam) } : undefined;
}

const pubPantalla = (sid: string) => {
  for (const p of room?.remoteParticipants.values() ?? []) { const pub = p.trackPublications.get(sid); if (pub) return { p, pub }; }
};

/** Suma (`si`) o saca la pantalla `sid` (de cualquiera de la sala) de las que se miran. */
export function ver(sid: string, si: boolean) {
  const lista = voz.viendo.filter((s) => s !== sid);
  if (si) lista.push(sid);
  aplicarVista(lista);
}

// Solo se suscribe a las pantallas que se miran, y al sonido de quienes las comparten. El atributo `mirando`
// (identidades) le sirve al resto para contar espectadores (necesita canUpdateOwnMetadata en el token).
function aplicarVista(lista: string[]) {
  for (const s of voz.viendo) if (!lista.includes(s)) pubPantalla(s)?.pub.setSubscribed(false);
  voz.viendo = lista;
  const r = room;
  if (!r) return;
  for (const s of lista) pubPantalla(s)?.pub.setSubscribed(true);
  const personas = [...new Set(lista.map((s) => pubPantalla(s)?.p.identity).filter((x): x is string => !!x).map(duenio))];
  for (const p of r.remoteParticipants.values()) p.getTrackPublication(lk.Track.Source.ScreenShareAudio)?.setSubscribed(personas.includes(p.identity));
  r.localParticipant.setAttributes({ mirando: personas.join(',') }).catch(() => {});
}

/** Pista de video de la pantalla `sid` (si ya está suscrita, para hacerle `attach`) y de quién es. */
export function pistaPantalla(sid: string): { pista: RemoteTrack | undefined; identidad: string } | undefined {
  const x = pubPantalla(sid);
  return x && { pista: x.pub.track as RemoteTrack | undefined, identidad: duenio(x.p.identity) };
}

/** Pista de video de nuestra propia transmisión, para la vista previa (en el navegador, la pantalla que se comparte). */
export function pistaPantallaPropia(): Track | undefined {
  if (room && navegador) return room.localParticipant.getTrackPublication(lk.Track.Source.ScreenShare)?.track;
  return room && nativo ? previaNativa(room)?.track as RemoteTrack | undefined : undefined;
}

/** Muestra u oculta la vista previa de nuestra transmisión (se guarda). */
/** Cómo se ve uno su propia transmisión: grande (como las de los demás), chica u oculta. */
export function vistaPrevia(v: ModoPrevia) { voz.previa = v; guardarPrefs({ previa: v }); actualizar(); }

/** Volumen del sonido de la pantalla de `identidad` (0 a 2). Se recuerda por persona para las próximas transmisiones. */
export function volumenPantalla(identidad: string, v: number) {
  if (!Number.isFinite(v)) return;
  const n = Math.min(2, Math.max(0, v));
  guardarVolumenPantalla(duenio(identidad), n);
  room?.remoteParticipants.get(identidad)?.setVolume(esCelular ? Math.min(1, n) : n, lk.Track.Source.ScreenShareAudio);
}

function reenviarAtributos(r: Room) {
  const a: Record<string, string> = {};
  if (voz.ensordecido) a.ensordecido = '1';
  if (voz.camEnPantalla) a.camEnPantalla = escribirCam(voz.camEnPantalla);
  if (voz.giroCam) a.giroCam = String(voz.giroCam);
  if (voz.tonoCam !== 'natural') a.tonoCam = voz.tonoCam;
  if (Object.keys(a).length) r.localParticipant.setAttributes(a).catch(() => {});
}

// Cámara: el botón abre una vista previa que solo ve uno (con el fondo elegido) y "Compartir" publica esa misma pista,
// sin reabrir la cámara. La mejor calidad que dé (tope 1080p60), con simulcast: a quien la ve chica le llega una versión
// liviana y una tarjeta fuera de la vista no baja video (adaptiveStream). Las capas livianas son 360p y 720p (las de
// fábrica, 180p y 360p, con la subida justa dejaban a todos viendo 180p).
let camPrevia = $state.raw<LocalVideoTrack | undefined>(undefined);
let genPrevia = 0; // cada apertura o cierre de la previa: lo que termina de abrir tarde se descarta
// Mientras se publica (o "Pantalla + cámara" la está abriendo) no se puede abrir otra: quedaban dos cámaras publicadas.
let camOcupada = $state(false);
export const camaraOcupada = () => camOcupada;
let fondoMod: Promise<typeof import('./fondo')> | undefined;
// MediaPipe pesa: se carga recién al usar la cámara. Si falla (p. ej. la web se actualizó y el archivo ya no está), se reintenta la próxima vez.
const fondoLib = () => (fondoMod ??= import('./fondo').catch((e) => { fondoMod = undefined; throw e; }));

// LiveKit devuelve en `mediaStreamTrack` la pista ya procesada (con el fondo): los constraints van a la de la cámara.
const pistaFuente = (t: LocalVideoTrack) => (t as unknown as { _mediaStreamTrack: MediaStreamTrack })._mediaStreamTrack;
const camPublicada = () => room?.localParticipant.getTrackPublication(lk.Track.Source.Camera)?.track as LocalVideoTrack | undefined;
const marcarListo = () => { if (!voz.fondoListo) voz.fondoListo = true; };

function errorCamara(e: unknown) {
  const n = (e as Error)?.name;
  return n === 'NotAllowedError' ? 'No hay permiso para usar la cámara. Habilitala en el navegador.'
    : n === 'NotFoundError' || n === 'OverconstrainedError' ? 'No se encontró una cámara.'
    : n === 'NotReadableError' ? 'La cámara la está usando otro programa. Cerralo y probá de nuevo.' : 'No se pudo usar la cámara.';
}

const RESOLUCION_CAM = { width: 1920, height: 1080, frameRate: 60 };
// Celular: 1080p a 30. Pedir 60 hacía que muchas cámaras (sobre todo la frontal) eligieran un modo de menos resolución.
const RESOLUCION_CAM_CELULAR = { width: 1920, height: 1080, frameRate: 30 };
// En el celular se elige frontal o trasera; en la PC, el dispositivo guardado en Configuración.
const opcionesCamara = () => (esCelular ? { facingMode: voz.camTrasera ? 'environment' as const : 'user' as const, resolution: RESOLUCION_CAM_CELULAR }
  : { deviceId: leerPrefs().camara ?? 'default', resolution: RESOLUCION_CAM });

/** Abre la cámara con el fondo guardado, sin publicarla. Si el fondo falla, la cámara anda igual sin él. */
async function crearPistaCamara(): Promise<LocalVideoTrack> {
  const t = await lk.createLocalVideoTrack(opcionesCamara());
  try {
    const f = await fondoLib();
    voz.fondoSoportado = f.fondoDisponible();
    voz.fondoListo = voz.fondoCam === 'no' || !voz.fondoSoportado;
    await f.aplicarFondo(t, voz.fondoCam, marcarListo);
  } catch { voz.fondoSoportado = false; voz.fondoListo = true; }
  return t;
}

/** Si mientras cargaba el difuminado se eligió otro fondo, se pone el último elegido. */
async function alinearFondo(t: LocalVideoTrack) {
  try {
    const f = await fondoLib();
    if (f.fondoAplicado(t) !== voz.fondoCam) await f.aplicarFondo(t, voz.fondoCam, marcarListo);
  } catch { /* sin efecto: la cámara sigue igual */ }
}

async function soltar(t: LocalVideoTrack) {
  try { await (await fondoLib()).quitarFondo(t); }
  catch { /* stop() igual desarma el procesador */ }
  finally { t.stop(); }
}

// Celular: H.264 lo codifica el chip (VP8 iba por software, el procesador no daba y WebRTC bajaba la resolución sola),
// con 6 Mbps para la capa de 1080p (la de fábrica, 3 Mbps, se pixelaba al moverse) y, si falta red o procesador, baja
// los cuadros por segundo antes que la nitidez.
const CAM_CELULAR = { videoCodec: 'h264', videoEncoding: { maxBitrate: 6_000_000, maxFramerate: 30 }, degradationPreference: 'maintain-resolution' } as const;

async function publicarCamara(r: Room, t: LocalVideoTrack) {
  camOcupada = true;
  try {
    await r.localParticipant.publishTrack(t, { source: lk.Track.Source.Camera, simulcast: true, videoSimulcastLayers: [lk.VideoPresets.h360, lk.VideoPresets.h720], ...(esCelular ? CAM_CELULAR : {}) });
    if (room === r) { voz.camara = true; await alinearFondo(t); }
    else await soltar(t);
  } catch {
    voz.error = 'No se pudo compartir la cámara.';
    voz.camara = false;
    await soltar(t);
  } finally { camOcupada = false; }
  actualizar();
}

// Configuración → Cámara: la cámara con el fondo guardado, para probarla sin compartirla (también fuera de una llamada).
let camPrueba = $state.raw<LocalVideoTrack | undefined>(undefined);
let genPrueba = 0;
export const pistaPruebaCam = () => camPrueba;
/** Abre la cámara de prueba; devuelve el error para mostrar, si no se pudo. */
export async function abrirPruebaCamara(): Promise<string | undefined> {
  const g = ++genPrueba;
  try {
    if (!lk) lk = await import('livekit-client');
    const t = await crearPistaCamara();
    if (g !== genPrueba) { await soltar(t); return; } // se cerró mientras abría
    camPrueba = t;
    await alinearFondo(t);
  } catch (e) { return g === genPrueba ? errorCamara(e) : undefined; }
}
export function cerrarPruebaCamara() {
  genPrueba++;
  const t = camPrueba;
  camPrueba = undefined;
  if (t) void soltar(t);
}

/** La pista de la vista previa (solo mientras está abierta y la cámara ya arrancó). */
export const pistaPreviaCam = () => (voz.previaCam ? camPrevia : undefined);

/** Abre la vista previa: la ventana aparece al toque ("Abriendo la cámara…") y la pista llega cuando arranca. */
export async function abrirPreviaCamara() {
  const r = room;
  if (!r || voz.conectando || voz.camara || voz.previaCam || camOcupada) return;
  const g = ++genPrevia;
  voz.previaCam = true;
  voz.camTrasera = false;
  try {
    const t = await crearPistaCamara();
    if (g !== genPrevia || room !== r || voz.camara) { await soltar(t); return; } // se cerró o se salió mientras abría
    camPrevia = t;
    await alinearFondo(t);
  } catch (e) {
    if (g !== genPrevia) return;
    voz.error = errorCamara(e);
    voz.previaCam = false;
  }
}

/** Cierra la vista previa sin compartir: la cámara se apaga y nadie vio nada. */
export function cancelarPreviaCamara() {
  genPrevia++;
  voz.previaCam = false;
  const t = camPrevia;
  camPrevia = undefined;
  if (t) void soltar(t);
}

/** Publica la pista de la vista previa (la misma: no titila ni se reabre la cámara). */
export async function compartirCamara() {
  const r = room, t = camPrevia;
  if (!r || !t || voz.camara) return;
  camPorTransmision = false; // la tocó a mano: al cortar la transmisión queda como la dejó
  genPrevia++;
  camPrevia = undefined;
  voz.previaCam = false;
  await publicarCamara(r, t);
}

/** "Pantalla + cámara": se prende sin vista previa (ya se eligió a propósito), con el fondo guardado. */
async function prenderCamaraDirecto() {
  const r = room;
  if (!r || voz.camara || camOcupada) return;
  if (voz.previaCam) cancelarPreviaCamara();
  camOcupada = true;
  let t: LocalVideoTrack;
  try { t = await crearPistaCamara(); }
  catch (e) { camOcupada = false; voz.error = errorCamara(e); voz.camara = false; return; }
  if (room !== r || voz.camara) { camOcupada = false; await soltar(t); return; }
  await publicarCamara(r, t); // deja camOcupada en false al terminar
}

/** Apaga la cámara al toque: deja de publicarla y la frena. */
export async function apagarCamara(desdeTransmision = false) {
  const r = room;
  if (!r) return;
  if (!desdeTransmision) camPorTransmision = false;
  const t = camPublicada();
  voz.camara = false;
  if (t) {
    await r.localParticipant.unpublishTrack(t, false).catch(() => {});
    await soltar(t);
  }
  actualizar();
}

/** Celular: pasa de la cámara frontal a la trasera o al revés, en la vista previa o ya compartida (sigue con el mismo fondo).
 *  Cada vez que se prende arranca con la frontal. */
export async function voltearCamara() {
  const t = camPrevia ?? camPublicada();
  voz.camTrasera = !voz.camTrasera;
  if (!t) return;
  try { await t.restartTrack(opcionesCamara()); }
  catch (e) {
    voz.camTrasera = !voz.camTrasera;
    voz.error = errorCamara(e);
    await t.restartTrack(opcionesCamara()).catch(() => {}); // vuelve a la que andaba
  }
}

/** Cambia el fondo (se guarda) en la vista previa o en la cámara ya compartida, sin apagarla. */
export async function cambiarFondo(f: FondoCam) {
  guardarPrefs({ fondoCam: f });
  voz.fondoCam = f;
  if (camPrueba) void alinearFondo(camPrueba);
  const t = camPrevia ?? camPublicada();
  if (!t) return; // todavía abriendo o publicando: alinearFondo lo pone cuando llega
  try {
    const lib = await fondoLib();
    if (f !== 'no' && voz.fondoSoportado && lib.cuadrosProcesados(t) === 0) voz.fondoListo = false;
    await lib.aplicarFondo(t, f, marcarListo);
  } catch { voz.fondoSoportado = false; voz.fondoListo = true; }
}

const tonoDe = (s: string | undefined): TonoCam => (s === 'calido' || s === 'frio' || s === 'byn' ? s : 'natural');
/** Tono de la cámara propia: se guarda y viaja como atributo (cada uno lo aplica al mostrarla, como el giro). */
export function cambiarTono(t: TonoCam) {
  voz.tonoCam = t;
  guardarPrefs({ tonoCam: t });
  room?.localParticipant.setAttributes({ tonoCam: t === 'natural' ? '' : t }).catch(() => {});
  actualizar();
}
/** Verse en espejo (solo para uno: a los demás les llega derecha). */
export function cambiarEspejo(si: boolean) { voz.espejoCam = si; guardarPrefs({ espejoCam: si }); }

/** Gira la cámara un cuarto de vuelta para todos (celular: el iPhone la manda parada aunque se lo ponga de costado).
 *  No toca el video: viaja como atributo y cada uno lo gira al mostrarlo (Voz.svelte, data-giro). */
export function girarCamara() {
  voz.giroCam = (voz.giroCam + 90) % 360;
  room?.localParticipant.setAttributes({ giroCam: voz.giroCam ? String(voz.giroCam) : '' }).catch(() => {});
  actualizar();
}

// Con adaptiveStream la calidad que se pide es un tope: nunca llega más de lo que entra en la tarjeta.
const TOPE_CAM = { media: 'MEDIUM', baja: 'LOW' } as const; // 720p y 360p (capas de publicarCamara)
function topeCamara(pub: RemoteTrackPublication, identidad: string) {
  const c = leerPrefs().calidadCam[identidad];
  pub.setVideoQuality(lk.VideoQuality[c ? TOPE_CAM[c] : 'HIGH']);
}

/** Hasta qué calidad ver la cámara de `identidad` (null: automática). Se recuerda por persona. */
export function calidadCamaraDe(identidad: string, c: CalidadCam | null) {
  const { [identidad]: _, ...resto } = leerPrefs().calidadCam;
  guardarPrefs({ calidadCam: c ? { ...resto, [identidad]: c } : resto });
  const pub = room?.remoteParticipants.get(identidad)?.getTrackPublication(lk.Track.Source.Camera);
  if (pub?.isSubscribed) topeCamara(pub, identidad);
}

/** Cambia la cámara (se guarda); si está prendida, sigue con la nueva. */
export async function elegirCamara(deviceId: string) {
  guardarPrefs({ camara: deviceId });
  if (camPrueba) await camPrueba.setDeviceId(deviceId).catch(() => {});
  if (camPrevia) await camPrevia.setDeviceId(deviceId).catch(() => {});
  else if (voz.camara) await room?.switchActiveDevice('videoinput', deviceId).catch(() => {});
}

/** La pista de cámara de alguien de la sala (o la propia), para hacerle `attach`. */
export function pistaCamara(identidad: string): Track | undefined {
  if (!room) return undefined;
  const x = identidad === room.localParticipant.identity ? room.localParticipant : room.remoteParticipants.get(identidad);
  return x?.getTrackPublication(lk.Track.Source.Camera)?.track;
}

/** Windows lista el mismo dispositivo hasta tres veces (Predeterminado, Comunicaciones y con su nombre): queda el
 *  Predeterminado y el resto de los dispositivos, sin Comunicaciones ni el que ya es el predeterminado. */
export function sinRepetidos<T extends { deviceId: string; groupId: string }>(lista: T[]): T[] {
  const pred = lista.find((x) => x.deviceId === 'default');
  return lista.filter((x) => x.deviceId !== 'communications' && (x.deviceId === 'default' || !pred || x.groupId !== pred.groupId));
}

export type Dispositivo = { deviceId: string; groupId: string; label: string };

/** Sin repetidos y con el nombre del dispositivo real en el Predeterminado ("Predeterminado · Micrófono (Realtek)"). */
export function conNombres(lista: Dispositivo[]): Dispositivo[] {
  const pred = lista.find((x) => x.deviceId === 'default');
  const real = pred && lista.find((x) => x.deviceId !== 'default' && x.deviceId !== 'communications' && x.groupId === pred.groupId);
  // Sin el real, Chromium a veces lo trae en la etiqueta: "Predeterminado - Micrófono (...)".
  // Windows agrega el código USB al final ("Micrófono (Yeti Orb) (046d:0ad5)"): no le dice nada a nadie.
  const limpio = (l: string) => l.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)$/i, '');
  const nombre = limpio(real?.label || pred?.label.split(' - ').slice(1).join(' - ') || '');
  return sinRepetidos(lista).map(({ deviceId, groupId, label }) =>
    ({ deviceId, groupId, label: deviceId === 'default' ? (nombre ? `Predeterminado · ${nombre}` : 'Predeterminado') : limpio(label) }));
}

export async function dispositivos(): Promise<{ entradas: Dispositivo[]; salidas: Dispositivo[]; camaras: Dispositivo[] }> {
  try {
    const d = await navigator.mediaDevices.enumerateDevices();
    const camaras = d.filter((x) => x.kind === 'videoinput' && x.deviceId).map(({ deviceId, groupId, label }) => ({ deviceId, groupId, label }));
    return { entradas: conNombres(d.filter((x) => x.kind === 'audioinput')), salidas: conNombres(d.filter((x) => x.kind === 'audiooutput')), camaras };
  } catch { return { entradas: [], salidas: [], camaras: [] }; }
}

// Solo para los E2E (en el build de producción no existe): micrófono local y, por nombre de cada
// remoto, si publica micrófono y los bytes de audio recibidos de él; frames de cada pantalla y si transmitimos.
if (import.meta.env.DEV) {
  (globalThis as unknown as { __voz: unknown }).__voz = {
    terminarCaptura: cortarSimulado,
    // LiveKit se dio por vencido reconectando (lo que pasa cuando el celular congela la página).
    caer: () => room?.emit(lk.RoomEvent.Disconnected, lk.DisconnectReason.UNKNOWN_REASON),
    // Fondo de la cámara propia (previa o compartida) y cuántos cuadros pasaron por el difuminado; null sin cámara.
    async fondo() {
      const t = camPrevia ?? camPublicada();
      const f = await fondoLib();
      return t ? { modo: f.fondoAplicado(t), cuadros: f.cuadrosProcesados(t) } : null;
    },
    // Pistas de cámara propias vivas (previa + publicada): tiene que haber como mucho una.
    camara: () => { const t = camPrevia ?? camPublicada(); return t ? { trasera: voz.camTrasera, facingMode: t.constraints.facingMode } : null; },
    pistasCamara: () => [camPrevia, camPublicada()].filter((t) => t && t.mediaStreamTrack?.readyState === 'live').length,
    webAudioMix: () => !!room?.options.webAudioMix,
    // Cuánto procesador usa el filtro fuerte: > 0 cuando el modelo ya procesó cuadros en el hilo de audio.
    cargaDfn: async () => (await import('./ruido')).cargaDfn.porcentaje,
    // Volumen al que suena el micrófono de cada uno ahora mismo (sin rampa: la sordera corta de una).
    ganancias: () => Object.fromEntries([...room?.remoteParticipants.values() ?? []].map((p) =>
      [p.name || p.identity, (p.getTrackPublication(lk.Track.Source.Microphone)?.track as { gainNode?: GainNode } | undefined)?.gainNode?.gain.value])),
    async stats() {
      const remotos: Record<string, { mic: boolean; bytes: number }> = {};
      for (const p of room?.remoteParticipants.values() ?? []) {
        const pub = p.getTrackPublication(lk.Track.Source.Microphone);
        let bytes = 0;
        (await pub?.track?.getRTCStatsReport())?.forEach((s) => { if (s.type === 'inbound-rtp') bytes += s.bytesReceived ?? 0; });
        remotos[p.name || p.identity] = { mic: !!pub && !pub.isMuted, bytes };
      }
      const pantallas: Record<string, { frames: number }> = {};
      for (const p of room?.remoteParticipants.values() ?? []) {
        const pub = p.getTrackPublication(lk.Track.Source.ScreenShare);
        if (!pub) continue;
        let frames = 0;
        (await pub.track?.getRTCStatsReport())?.forEach((s) => { if (s.type === 'inbound-rtp' && s.kind === 'video') frames += s.framesDecoded ?? 0; });
        pantallas[p.name || p.identity] = { frames };
      }
      const camaras: Record<string, { frames: number }> = {};
      for (const p of room?.remoteParticipants.values() ?? []) {
        const pub = p.getTrackPublication(lk.Track.Source.Camera);
        if (!pub) continue;
        let frames = 0;
        (await pub.track?.getRTCStatsReport())?.forEach((s) => { if (s.type === 'inbound-rtp' && s.kind === 'video') frames += s.framesDecoded ?? 0; });
        camaras[p.name || p.identity] = { frames };
      }
      return { mic: room?.localParticipant.isMicrophoneEnabled ?? false, remotos, pantallas, camaras, transmitiendo: voz.transmitiendo };
    },
  };
}

/** Solo el dueño: lleva a un miembro que está en la llamada a otra sala de voz del grupo. */
export async function moverA(groupId: string, userId: string, sala: string) {
  await pb.send(`/api/groups/${groupId}/mover`, { method: 'POST', body: { user: userId, sala } });
}

/** Solo el dueño: saca a un miembro de la voz y no lo deja volver (`bloqueado`), o lo vuelve a dejar. */
export async function bloquearVoz(groupId: string, userId: string, bloqueado: boolean) {
  await pb.send(`/api/groups/${groupId}/bloquear-voz`, { method: 'POST', body: { user: userId, bloqueado } });
}

/** Solo el dueño: saca a un miembro de la llamada (puede volver a entrar). */
export async function desconectar(groupId: string, userId: string) {
  await pb.send(`/api/groups/${groupId}/desconectar`, { method: 'POST', body: { user: userId } });
}

/** Solo el dueño: silencia o des-silencia a un miembro en todas las salas de voz del grupo. */
export async function silenciar(groupId: string, userId: string, silenciado: boolean) {
  await pb.send(`/api/groups/${groupId}/silenciar`, { method: 'POST', body: { user: userId, silenciado } });
}
