<script lang="ts">
  import { lleno } from '../rango';
  import { Volume2, VolumeX, Maximize, X, Eye, RotateCw, PictureInPicture2 } from '@lucide/svelte';
  import { voz, ver, pistaPantalla, volumenPantalla, camSobrePantalla } from '../voz.svelte';
  import Video from './Video.svelte';
  import { volumenPantallaDe, FILTRO_TONO } from '../prefs';
  import { duenio } from '../transmisorNativo';
  import { completa, entrarPantallaCompleta, salirPantallaCompleta, orientacion } from '../pantallaCompleta.svelte';
  import { esCelular } from '../plataforma.svelte';
  import { zoomTactil, type Zoom } from '../zoomTactil';

  // Una pantalla que se está mirando: video, quién transmite, espectadores, volumen, pantalla completa y cerrar.
  let { sid }: { sid: string } = $props();
  // Se recalcula con cada cambio de `voz.participantes`: así se entera de que llegó la pista.
  const info = $derived((void voz.participantes, pistaPantalla(sid)));
  const pista = $derived(info?.pista);
  const p = $derived(voz.participantes.find((x) => x.id === info?.identidad));
  // Arranca en el volumen que se le dejó la última vez a esta persona.
  let pct = $state(100);
  $effect(() => { if (info) pct = Math.round(volumenPantallaDe(duenio(info.identidad)) * 100); });
  let ultimo = 100;
  // "Pantalla + cámara": la cámara de quien transmite, donde la acomodó él. Esconderla (✕) es solo para uno.
  const encima = $derived((void voz.participantes, info ? camSobrePantalla(duenio(info.identidad)) : undefined));
  let camEscondida = $state(false);
  // Con varias a la vez, pantalla completa muestra todas juntas (cada una ocupa su parte); con una, solo esa.
  // Si deja de existir (dejó de transmitir, cerraste esta o colgaste) mientras está agrandada, se sale de la pantalla completa.
  $effect(() => () => { if (completa.sid === sid || (completa.sid === 'todas' && !voz.viendo.length)) void salirPantallaCompleta(); });
  function pantallaCompleta() {
    if (completa.sid !== null) void salirPantallaCompleta();
    else void entrarPantallaCompleta(voz.viendo.length > 1 ? 'todas' : sid);
  }
  // Celular en pantalla completa: zoom con dos dedos y el botón para girarla 90°.
  const agrandada = $derived(completa.sid === sid || completa.sid === 'todas');
  let zoom = $state<Zoom>({ s: 1, x: 0, y: 0 });
  // Imagen con imagen (la ventanita flotante del navegador): solo donde el motor la tiene. Es del video, no del escenario:
  // la cámara de encima no va. LiveKit sigue bajando el video aunque la app quede atrás o minimizada.
  const hayImagenEnImagen = typeof document !== 'undefined' && document.pictureInPictureEnabled && !esCelular;
  let escenario = $state<HTMLDivElement>();
  let enVentanita = $state(false);
  async function imagenEnImagen() {
    const video = escenario?.querySelector<HTMLVideoElement>('.lienzo > video');
    if (!video) return;
    if (document.pictureInPictureElement === video) { await document.exitPictureInPicture().catch(() => {}); return; }
    video.addEventListener('leavepictureinpicture', () => (enVentanita = false), { once: true });
    enVentanita = await video.requestPictureInPicture().then(() => true, () => false);
  }
  function sonar(v: number) {
    if (v) ultimo = v;
    pct = v;
    if (info) volumenPantalla(info.identidad, v / 100);
  }
</script>

<!-- Pantalla completa sobre el contenedor (no el <video>): el mute nativo del video no toca el audio, que va por otra pista. -->
<div class="escenario" bind:this={escenario} class:completa={completa.sid === sid} class:girada={completa.sid === sid && completa.girada}
  use:zoomTactil={{ activo: esCelular && agrandada, girada: completa.girada, alCambiar: (z) => (zoom = z) }}>
  <div class="lienzo" style:transform={zoom.s > 1 ? `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.s})` : undefined}>
  {#if pista}<Video {pista} etiqueta={`Pantalla de ${p?.nombre ?? ''}`} />{/if}
  <span class="arriba"><span class="vivo"><span class="punto"></span>EN VIVO</span>
    <span class="espectadores num" title="Personas mirando"><Eye size={14} strokeWidth={1.75} />{p?.espectadores ?? 0}</span></span>
  {#if encima && !camEscondida}
    <div class="cam-encima" style:filter={FILTRO_TONO[encima.tono]} style:left="{encima.cam.x * 100}%" style:top="{encima.cam.y * 100}%" style:width="{encima.cam.w * 100}%">
      <Video pista={encima.pista} etiqueta={`Cámara de ${p?.nombre ?? ''}`} />
      <button class="icono esconder" onclick={() => (camEscondida = true)} aria-label="Esconder la cámara" title="Esconder la cámara"><X size={12} strokeWidth={2} /></button>
    </div>
  {/if}
  </div>
  <span class="etiqueta">{p?.nombre ?? ''}</span>
  <button class="icono cerrar" onclick={() => ver(sid, false)} aria-label="Dejar de ver" title="Dejar de ver"><X size={16} strokeWidth={1.75} /></button>
  <div class="controles">
    <button class="icono" onclick={() => sonar(pct ? 0 : ultimo)} aria-label={pct ? 'Silenciar transmisión' : 'Activar sonido'}>
      {#if pct}<Volume2 size={16} strokeWidth={1.75} />{:else}<VolumeX size={16} strokeWidth={1.75} />{/if}</button>
    <input type="range" min="0" max="200" step="5" bind:value={pct} style={lleno(pct, 0, 200)} aria-label="Volumen de la transmisión" oninput={() => sonar(pct)} />
    {#if esCelular && agrandada && (orientacion.vertical || completa.girada)}
      <button class="icono" onclick={() => (completa.girada = !completa.girada)} aria-pressed={completa.girada}
        aria-label={completa.girada ? 'Volver a vertical' : 'Girar la transmisión'} title="Girar"><RotateCw size={16} strokeWidth={1.75} /></button>
    {/if}
    {#if hayImagenEnImagen}
      <button class="icono" onclick={imagenEnImagen} aria-pressed={enVentanita} aria-label="Imagen con imagen"
        title={enVentanita ? 'Volver a la app' : 'Imagen con imagen'}><PictureInPicture2 size={16} strokeWidth={1.75} /></button>
    {/if}
    <button class="icono" onclick={pantallaCompleta} aria-label="Pantalla completa" title="Pantalla completa"><Maximize size={16} strokeWidth={1.75} /></button>
  </div>
</div>

<style>
  .escenario { position: relative; min-width: 0; display: grid; place-items: center; background: var(--hondo); border: 1px solid var(--borde);
    border-radius: var(--radio-grande); overflow: hidden; box-shadow: var(--sombra-2); }
  :global([data-modo='moderno']) .escenario { animation: aparece 280ms var(--curva-salida); }
  @keyframes aparece { from { opacity: 0; transform: scale(.985); } }
  /* El alto lo pone quien la usa (--alto): con una sola pantalla es más alta que con varias. */
  .escenario { height: 100%; min-height: 0; }
  /* Absoluto: dentro del grid, height:100% no se resolvía y el video tomaba su alto natural (se recortaba arriba y abajo). */
  .escenario :global(video) { position: absolute; inset: 0; display: block; width: 100%; height: 100%; object-fit: contain; }
  .arriba { position: absolute; top: 12px; left: 12px; display: flex; gap: 6px; z-index: 1; }
  .cam-encima { position: absolute; aspect-ratio: 16 / 9; border-radius: var(--radio-menu); overflow: hidden; box-shadow: var(--sombra-2); background: #000; }
  .cam-encima :global(video) { object-fit: cover; }
  .esconder { position: absolute; top: 4px; right: 4px; min-height: 0; width: 20px; height: 20px; padding: 0; border-radius: 50%; background: rgb(8 9 13 / .7);
    opacity: 0; transition: opacity var(--dur-media); }
  .cam-encima:hover .esconder, .esconder:focus-visible { opacity: 1; }
  .vivo, .espectadores { display: inline-flex; align-items: center; gap: 5px; height: 24px; padding: 0 8px; border-radius: var(--radio); font-size: 11.5px; font-weight: 750; }
  .vivo { color: #07210F; background: var(--ok); letter-spacing: .03em; }
  .punto { width: 6px; height: 6px; border-radius: 50%; background: #07210F; }
  :global([data-modo='moderno']) .punto { animation: latido 2s ease-in-out infinite; }
  @keyframes latido { 50% { opacity: .35; } }
  .espectadores { color: #fff; background: rgb(8 9 13 / .75); font-weight: 650; }
  .etiqueta { position: absolute; left: 12px; bottom: 12px; display: flex; align-items: center; height: 28px; padding: 0 12px; font-size: 13px; font-weight: 600;
    background: rgb(8 9 13 / .75); border-radius: var(--radio-pildora); }
  /* Controles arriba a la derecha y abajo: aparecen al pasar el mouse (por opacidad). */
  .cerrar, .controles { opacity: 0; transition: opacity var(--dur-media); }
  .escenario:hover .cerrar, .escenario:hover .controles, .cerrar:focus-visible, .controles:focus-within { opacity: 1; }
  /* Pantalla táctil: sin mouse no hay hover y quedaban invisibles (no se encontraba pantalla completa ni girar). */
  @media (hover: none) { .cerrar, .controles { opacity: 1; } }
  .cerrar { position: absolute; top: 12px; right: 12px; background: rgb(8 9 13 / .75); }
  .controles { position: absolute; right: 12px; bottom: 12px; display: flex; align-items: center; gap: 4px; padding: 2px 6px; background: rgb(8 9 13 / .75); border-radius: var(--radio-menu); }
  .controles input { width: 100px; }
  /* Varias en pantalla completa: la barrita de la llamada va abajo al centro y tapaba el volumen de la de la izquierda. */
  :global(.escenarios.completa) .controles { bottom: 92px; }
  /* Pantalla completa (la página entera va a pantalla completa): tapa todo lo demás. */
  .escenario.completa { position: fixed; inset: 0; z-index: 100; height: auto; border: 0; border-radius: 0; background: #000; }
  /* Agrandada: los dedos son del zoom (zoomTactil), no del navegador. */
  .escenario.completa, :global(.escenarios.completa) .escenario { touch-action: none; }
  .lienzo { position: absolute; inset: 0; transform-origin: center; }
  /* Girada (celular): rotada 90° y del tamaño de la pantalla de costado. */
  .escenario.completa.girada { inset: auto; top: 50%; left: 50%; width: 100dvh; height: 100dvw; transform: translate(-50%, -50%) rotate(90deg); }
  /* Al agrandarse, la transmisión crece suave desde su lugar en vez de saltar. */
  :global([data-modo='moderno']) .escenario.completa { animation: agrandar 220ms var(--curva-salida); }
  @keyframes agrandar { from { opacity: .5; transform: scale(.96); } }

</style>
