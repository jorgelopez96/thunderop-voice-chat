<script lang="ts">
  import Apodo from './Apodo.svelte';
  import { EyeOff, Maximize2, Minimize2 } from '@lucide/svelte';
  import { voz, pistaPantallaPropia, pistaCamara, vistaPrevia, moverCamEnPantalla } from '../voz.svelte';
  import { sesion } from '../sesion.svelte';
  import Video from './Video.svelte';
  import { FILTRO_TONO } from '../prefs';

  // Vista previa de la pantalla propia (solo la ve quien transmite). Grande: una transmisión más en la sala, del mismo
  // tamaño que las de los demás; chica: un recuadro abajo de las tarjetas. Ocultarla no corta la transmisión.
  let { grande }: { grande: boolean } = $props();
  // Se recalcula cuando cambian los participantes (llega o se va la pista).
  const pista = $derived((void voz.participantes, pistaPantallaPropia()));

  // "Pantalla + cámara": la ventanita de la cámara se arrastra (mover) o desde la esquina (tamaño).
  let caja = $state<HTMLElement>();
  function acomodar(e: PointerEvent, que: 'mover' | 'tamano') {
    const c = voz.camEnPantalla, r = caja?.getBoundingClientRect();
    if (!c || !r) return;
    e.preventDefault(); e.stopPropagation();
    const desde = { x: e.clientX, y: e.clientY }, inicio = { ...c };
    const mover = (ev: PointerEvent) => {
      const dx = (ev.clientX - desde.x) / r.width, dy = (ev.clientY - desde.y) / r.height;
      moverCamEnPantalla(que === 'mover' ? { ...inicio, x: inicio.x + dx, y: inicio.y + dy } : { ...inicio, w: inicio.w + dx });
    };
    const soltar = () => { for (const [t, f] of [['pointermove', mover], ['pointerup', soltar], ['pointercancel', soltar]] as const) window.removeEventListener(t, f as EventListener); };
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', soltar);
    window.addEventListener('pointercancel', soltar);
  }
  // Con el teclado: flechas mueven la ventanita y + / − le cambian el tamaño.
  function acomodarConTeclas(e: KeyboardEvent) {
    const c = voz.camEnPantalla;
    if (!c) return;
    const paso = 0.02;
    const d: Record<string, Partial<typeof c>> = { ArrowLeft: { x: c.x - paso }, ArrowRight: { x: c.x + paso }, ArrowUp: { y: c.y - paso }, ArrowDown: { y: c.y + paso },
      '+': { w: c.w + paso }, '=': { w: c.w + paso }, '-': { w: c.w - paso } };
    if (!d[e.key]) return;
    e.preventDefault();
    moverCamEnPantalla({ ...c, ...d[e.key] });
  }
</script>

{#snippet pantallaConCam()}
  <div class="caja" bind:this={caja}>
    {#if pista}<Video {pista} clase="previa" etiqueta="Vista previa de tu transmisión" />{/if}
    {#if voz.camEnPantalla && voz.camara && sesion.usuario}{@const c = voz.camEnPantalla}
      <div class="cam-mover" role="slider" tabindex="0" aria-label="Mover la cámara sobre tu pantalla" aria-valuenow={Math.round(c.x * 100)}
        style:left="{c.x * 100}%" style:top="{c.y * 100}%" style:width="{c.w * 100}%" style:filter={FILTRO_TONO[voz.tonoCam]} onpointerdown={(e) => acomodar(e, 'mover')} onkeydown={acomodarConTeclas}>
        {#if pistaCamara(sesion.usuario.id)}<Video pista={pistaCamara(sesion.usuario.id)!} clase="video-cam" etiqueta="Tu cámara" />{/if}
        <span class="tamano" aria-hidden="true" onpointerdown={(e) => acomodar(e, 'tamano')}></span>
      </div>
    {/if}
  </div>
{/snippet}

{#if grande}
  <div class="escenario">
    {@render pantallaConCam()}
    <span class="solo">Tu vista previa · solo la ves vos</span>
    <span class="etiqueta"><span class="vivo">EN VIVO</span><Apodo nombre={sesion.usuario?.name ?? ''} fuente={sesion.usuario?.fuente} /> (vos)</span>
    <div class="herramientas">
      <button class="icono" onclick={() => vistaPrevia('chica')} aria-label="Achicar la vista previa" title="Achicar"><Minimize2 size={16} strokeWidth={1.75} /></button>
      <button class="plano" onclick={() => vistaPrevia('oculta')} aria-label="Ocultar vista previa"><EyeOff size={16} strokeWidth={1.75} />Ocultar</button>
    </div>
  </div>
{:else}
  <div class="chica">
    {@render pantallaConCam()}
    <span class="botones">
      <button class="plano" onclick={() => vistaPrevia('grande')}><Maximize2 size={15} strokeWidth={1.75} />Agrandar</button>
      <button class="plano" onclick={() => vistaPrevia('oculta')}>Ocultar vista previa</button>
    </span>
  </div>
{/if}

<style>
  /* Grande: igual que una transmisión de otro (Pantalla.svelte). La caja mide lo que ocupa el video (16:9) para que la cámara
     quede en el mismo lugar que la ven los demás. */
  .escenario { container-type: size; position: relative; min-width: 0; height: 100%; min-height: 0; display: grid; place-items: center;
    background: var(--hondo); border: 1px solid var(--borde); border-radius: var(--radio-grande); overflow: hidden; box-shadow: var(--sombra-2); }
  :global([data-modo='moderno']) .escenario { animation: aparece 280ms var(--curva-salida); }
  @keyframes aparece { from { opacity: 0; transform: scale(.985); } }
  .escenario .caja { width: min(100cqw, 100cqh * 16 / 9); }
  .caja { position: relative; aspect-ratio: 16 / 9; }
  .caja :global(.previa) { display: block; width: 100%; height: 100%; object-fit: contain; background: var(--hondo); }
  .solo { position: absolute; top: 12px; left: 12px; height: 24px; display: inline-flex; align-items: center; padding: 0 10px; border-radius: var(--radio-pildora);
    font-size: 11.5px; font-weight: 600; color: var(--tenue); background: rgb(8 9 13 / .75); }
  .etiqueta { position: absolute; left: 12px; bottom: 12px; display: flex; align-items: center; gap: 8px; height: 28px; padding: 0 12px 0 6px; font-size: 13px; font-weight: 600;
    background: rgb(8 9 13 / .75); border-radius: var(--radio-pildora); }
  .vivo { height: 18px; display: inline-flex; align-items: center; padding: 0 6px; border-radius: var(--radio); font-size: 10.5px; font-weight: 750; letter-spacing: .03em; color: #07210F; background: var(--ok); }
  .herramientas { position: absolute; top: 12px; right: 12px; display: flex; gap: 6px; opacity: 0; transition: opacity var(--dur-media); }
  .herramientas button { background: rgb(8 9 13 / .75); color: var(--texto); }
  .escenario:hover .herramientas, .herramientas:focus-within { opacity: 1; }
  @media (hover: none) { .herramientas { opacity: 1; } }
  .chica { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; }
  .chica .caja { width: 240px; max-width: 100%; border-radius: var(--radio); overflow: hidden; }
  .botones { display: flex; gap: 4px; }
  .cam-mover { position: absolute; aspect-ratio: 16 / 9; border-radius: 6px; overflow: hidden; outline: 2px solid var(--acento); cursor: grab; touch-action: none; background: #000; }
  .cam-mover :global(.video-cam) { width: 100%; height: 100%; object-fit: cover; pointer-events: none; }
  .tamano { position: absolute; right: 0; bottom: 0; width: 14px; height: 14px; background: var(--acento); cursor: nwse-resize; border-top-left-radius: 4px; }
</style>
