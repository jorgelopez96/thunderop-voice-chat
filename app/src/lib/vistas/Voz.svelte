<script lang="ts">
  import MenuPersona from './MenuPersona.svelte';
  import EstadoVoz from './EstadoVoz.svelte';
  import { lleno } from '../rango';
  import Insignia from './Insignia.svelte';
  import type { RecordModel } from 'pocketbase';
  import { MicOff, Users, ChevronRight, MessageSquare, Eye, EyeOff, Volume2, Menu, ChevronLeft, SwitchCamera, Maximize } from '@lucide/svelte';
  import { pantalla, esCelular } from '../plataforma.svelte';
  import { mantener } from '../mantener';
  import { navMovil, cerrarCapa } from '../navMovil.svelte';
  import { foto } from '../foto';
  import { mensajeError, sesion } from '../sesion.svelte';
  import { grupos, asignarRol } from '../grupos.svelte';
  import { puedo, rolesDe, rolesDeMiembro, type Permiso } from '../permisos';
  import { abrirChat, enviar, borrar } from '../chat.svelte';
  import AhoraSuena from './AhoraSuena.svelte';
  import Chat from './Chat.svelte';
  import { voz, volumen, silenciar, desconectar, moverA, bloquearVoz, ver, pistaPantallaPropia, pistaCamara, vistaPrevia, moverCamEnPantalla, voltearCamara } from '../voz.svelte';
  import Pantalla from './Pantalla.svelte';
  import EscenarioYoutube from './EscenarioYoutube.svelte';
  import EscenarioMusica from './EscenarioMusica.svelte';
  import { musica } from '../musica/musica.svelte';
  import { youtube } from '../youtube/youtube.svelte';
  import { completa, entrarPantallaCompleta, salirPantallaCompleta } from '../pantallaCompleta.svelte';
  import Video from './Video.svelte';
  import { leerPrefs } from '../prefs';
  import { abrirEnPunto } from '../menu';
  import { mirar as mirarSala } from '../noLeidos.svelte';
  import { amigos } from '../amigos.svelte';
  import { privado } from '../privados.svelte';

  let { grupo, soyDueno, sala, salasVoz = [], abrirSalas, volver }: { grupo: RecordModel; soyDueno: boolean; sala: string; salasVoz?: RecordModel[]; abrirSalas?: () => void; volver?: () => void } = $props();
  const miembros = $derived((grupo.expand?.members ?? []) as RecordModel[]);
  const miembro = (id: string) => miembros.find((m) => m.id === id);
  let error = $state('');
  // Lo que se le puede hacer a alguien de la llamada depende de mis permisos (permisos.ts); al admin, nada.
  const pp = (x: Permiso) => puedo(grupo, sesion.usuario?.id, x);
  const moderable = (id: string) => id !== grupo.owner && id !== sesion.usuario?.id;



  // "Pantalla + cámara": en la vista previa, la ventanita de la cámara se arrastra (mover) o desde la esquina (tamaño).
  let previaEl = $state<HTMLElement>();
  function acomodar(e: PointerEvent, que: 'mover' | 'tamano') {
    const c = voz.camEnPantalla, caja = previaEl?.getBoundingClientRect();
    if (!c || !caja) return;
    e.preventDefault(); e.stopPropagation();
    const desde = { x: e.clientX, y: e.clientY }, inicio = { ...c };
    const mover = (ev: PointerEvent) => {
      const dx = (ev.clientX - desde.x) / caja.width, dy = (ev.clientY - desde.y) / caja.height;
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
  // Celular: mantener apretada una tarjeta abre su menú; el toque que termina ese gesto no agranda la cámara.
  let mantuvo = 0;
  // Vista previa propia; se recalcula cuando cambian los participantes (llega o se va la pista).
  const propia = $derived((void voz.participantes, voz.transmitiendo && voz.vistaPrevia ? pistaPantallaPropia() : undefined));

  // Fondo de la tarjeta: el color del usuario, o un tono derivado del nombre.
  const fondo = (color: string | undefined, nombre: string) =>
    `color-mix(in srgb, ${color || `hsl(${[...nombre].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7)} 45% 40%)`} 35%, var(--panel))`;

  // Clic derecho en una tarjeta: el menú de esa persona (MenuPersona, el mismo de la lista de salas).
  let menuPersona = $state<ReturnType<typeof MenuPersona>>();
  function abrirMenu(e: MouseEvent, p: { id: string; nombre: string; local: boolean }) {
    e.preventDefault();
    if (!p.local) menuPersona?.abrir(e.clientX, e.clientY, p);
  }

  // Chat de la sala, plegable y recordado.
  let chatAbierto = $state((() => { try { return localStorage.getItem('dm.chatSala') !== '0'; } catch { return true; } })());
  $effect(() => { if (chatAbierto && voz.salaId) return mirarSala(voz.salaId); });
  // Celular: qué pasa con la pantalla y al cambiar de app (ver segundoPlano.ts y volverALaLlamada); se avisa una vez por sesión.
  const AVISO_ANDROID = 'Mientras estés en la llamada, la pantalla no se apaga sola.';
  const AVISO_IPHONE = 'En iPhone, si cambiás de app la llamada se corta, pero cuando volvés entra sola de nuevo.';
  const esIphone = typeof navigator !== 'undefined' && /iPhone|iPad|iPod/.test(navigator.userAgent);
  let avisoLlamada = $state(pantalla.movil && (() => { try { return !sessionStorage.getItem('dm.avisoLlamada'); } catch { return true; } })());
  function entendido() { avisoLlamada = false; try { sessionStorage.setItem('dm.avisoLlamada', '1'); } catch { /* sin almacenamiento: dura esta vista */ } }
  // Si la cámara agrandada se apaga (o esa persona se va), se sale de la pantalla completa.
  $effect(() => { const s = completa.sid; if (s?.startsWith('cam:') && !voz.participantes.some((x) => `cam:${x.id}` === s && x.camara)) void salirPantallaCompleta(); });
  let ocultarGente = $state(false); // mientras se mira una transmisión, las tarjetas de la gente se pueden esconder
  // transmisiones que se miran + el video de YouTube juntos + la vista grande de Música
  const enEscena = $derived(voz.viendo.length + (youtube.actual ? 1 : 0) + (musica.grande ? 1 : 0));
  // En el celular el chat de la sala se abre a pantalla completa desde el dock (navMovil.chatSala).
  const verChat = $derived(pantalla.movil ? navMovil.chatSala : chatAbierto);
  // Celular, como Discord: tocar una cámara la pone grande arriba (foco) y el resto queda en una tira; tocarla de nuevo
  // vuelve a la grilla. Si esa persona apaga la cámara o se va, se vuelve solo.
  let foco = $state<string | null>(null);
  const enfocado = $derived((void voz.participantes, pantalla.movil && foco ? voz.participantes.find((x) => x.id === foco && x.camara && pistaCamara(x.id)) : undefined));
  const miId = $derived(sesion.usuario?.id);
  function tocarCam(id: string) {
    if (Date.now() - mantuvo < 800) return;
    if (pantalla.movil) { foco = foco === id ? null : id; return; }
    void (completa.sid !== null ? salirPantallaCompleta() : entrarPantallaCompleta(`cam:${id}`));
  }
  // Mirando una transmisión con la cámara prendida: tu cámara en una ventanita que se arrastra; un toque la agranda.
  // Arranca abajo a la izquierda, sobre tu propia tarjeta: a la derecha tapaba los botones de la transmisión.
  const conVentanita = $derived((void voz.participantes, pantalla.movil && voz.camara && enEscena > 0 && completa.sid === null && !!miId && !!pistaCamara(miId)));
  let ventanita = $state({ x: 12, y: 12, grande: false });
  function moverVentanita(e: PointerEvent) {
    const el = e.currentTarget as HTMLElement, x0 = e.clientX, y0 = e.clientY, inicio = { ...ventanita };
    let movio = false;
    el.setPointerCapture(e.pointerId);
    const mover = (m: PointerEvent) => {
      const dx = m.clientX - x0, dy = m.clientY - y0;
      if (Math.hypot(dx, dy) > 6) movio = true;
      const r = el.getBoundingClientRect();
      ventanita.x = Math.min(innerWidth - r.width, Math.max(0, inicio.x + dx));
      ventanita.y = Math.min(innerHeight - r.height - 70, Math.max(0, inicio.y - dy));
    };
    el.addEventListener('pointermove', mover);
    el.addEventListener('lostpointercapture', () => { el.removeEventListener('pointermove', mover); if (!movio) ventanita.grande = !ventanita.grande; }, { once: true });
  }
  // Sin nada en escena (compu y celular): las tarjetas llenan el espacio centradas y sin scroll, como Discord. Se prueba cada
  // cantidad de columnas y queda la que da la tarjeta más ancha (16:9) que entra a lo ancho y a lo alto.
  let anchoF = $state(0), altoF = $state(0);
  const ajustada = $derived(!enEscena && !enfocado);
  const grilla = $derived.by(() => {
    const n = voz.participantes.length, gap = 8, w = anchoF - 12, h = altoF - 12; // 6px de margen: el brillo de quien habla no se corta
    let cols = 1, ancho = 0;
    for (let c = 1; c <= n; c++) {
      const filas = Math.ceil(n / c);
      const a = Math.min((w - gap * (c - 1)) / c, ((h - gap * (filas - 1)) / filas) * 16 / 9);
      if (a > ancho) { cols = c; ancho = a; }
    }
    return { cols, ancho: Math.floor(Math.min(ancho, 720)) };
  });
  function plegarChat(a: boolean) { chatAbierto = a; try { localStorage.setItem('dm.chatSala', a ? '1' : '0'); } catch { /* sin almacenamiento */ } }

  // Ancho del chat de la sala: se arrastra el borde izquierdo (o flechas con el foco), se guarda en esta PC; doble clic vuelve al de siempre.
  // El de siempre es también el mínimo: más angosto se rompe el chat (Jorge, 2026-11-08).
  const ANCHO = 296, MIN = ANCHO, MAX = 720;
  const limitar = (a: number) => Math.round(Math.min(MAX, Math.max(MIN, a)));
  let anchoChat = $state((() => { try { const a = Number(localStorage.getItem('dm.anchoChatSala')); return a ? limitar(a) : ANCHO; } catch { return ANCHO; } })());
  function fijarAncho(a: number) { anchoChat = limitar(a); try { localStorage.setItem('dm.anchoChatSala', String(anchoChat)); } catch { /* sin almacenamiento */ } }
  function arrastrar(e: PointerEvent) {
    e.preventDefault(); // sin seleccionar texto al arrastrar
    const borde = e.currentTarget as HTMLElement, x0 = e.clientX, a0 = anchoChat;
    borde.setPointerCapture(e.pointerId);
    const mover = (m: PointerEvent) => fijarAncho(a0 + x0 - m.clientX);
    borde.addEventListener('pointermove', mover);
    borde.addEventListener('lostpointercapture', () => borde.removeEventListener('pointermove', mover), { once: true });
  }
</script>

{#snippet espectadores(n: number)}
  <span class="espectadores num" title={`${n} ${n === 1 ? 'persona mirando' : 'personas mirando'}`}><Eye size={14} strokeWidth={1.75} />{n}</span>
{/snippet}

<section class="voz entra" class:conChat={chatAbierto && !pantalla.movil} class:movil={pantalla.movil} style:--ancho-chat="{anchoChat}px">
  <div class="centro">
    <header>
      {#if volver}<button class="icono" aria-label="Volver" title="Volver" onclick={volver}><ChevronLeft size={22} strokeWidth={1.75} /></button>{/if}
      {#if abrirSalas}<button class="icono" aria-label="Abrir salas" title="Salas" onclick={abrirSalas}><Menu size={20} strokeWidth={1.75} /></button>{/if}
      <Volume2 size={18} strokeWidth={1.75} color="var(--icono)" />
      <h2>{sala}</h2>
      <span class="en-voz num">{voz.participantes.length} en voz</span>
      {#if enEscena}<button class="plano" onclick={() => (ocultarGente = !ocultarGente)} aria-label={ocultarGente ? 'Mostrar participantes' : 'Ocultar participantes'} title={ocultarGente ? 'Mostrar participantes' : 'Ocultar participantes'}>{#if ocultarGente}<Eye size={16} strokeWidth={1.75} /><span class="rotulo">Mostrar participantes</span>{:else}<EyeOff size={16} strokeWidth={1.75} /><span class="rotulo">Ocultar participantes</span>{/if}</button>{/if}
      <!-- popovertarget: abre y cierra con el mismo botón (con onclick, el clic la cerraba y la volvía a abrir) -->
      <button class="plano" popovertarget="capa-participantes" aria-label={`Participantes · ${miembros.length}`} title="Participantes"><Users size={16} strokeWidth={1.75} /><span class="rotulo">Participantes ·</span> {miembros.length}</button>
      {#if !chatAbierto && !pantalla.movil}<button class="icono" onclick={() => plegarChat(true)} aria-label="Abrir chat de la sala" title="Chat de la sala"><MessageSquare size={16} strokeWidth={1.75} /></button>{/if}
    </header>
    {#if avisoLlamada}<p class="aviso-celular">{esIphone ? AVISO_IPHONE : AVISO_ANDROID}
      <button class="plano" onclick={entendido}>Entendido</button></p>{/if}
    {#if voz.conectando}<p role="status">Conectando…</p>{/if}
    {#if error}<p role="alert">{error}</p>{/if}

    {#if enfocado}{@const f = enfocado}{@const mf = miembro(f.id)}
      <div class="foco" class:completa={completa.sid === `cam:${f.id}`}>
        <button class="plano cam" data-giro={f.giro || undefined} aria-label="Volver a la grilla"
          onclick={() => (completa.sid !== null ? salirPantallaCompleta() : (foco = null))}>
          <Video pista={pistaCamara(f.id)!} clase="video-cam" etiqueta={`Cámara de ${mf?.name || f.nombre}`} /></button>
        <span class="etiqueta-nombre"><span class="mic"><EstadoVoz silenciado={f.silenciado} ensordecido={f.ensordecido} tam={16} /></span>
          <span class="nombre">{mf?.name || f.nombre}{f.local ? ' (vos)' : ''}</span></span>
        <div class="acciones-foco">
          {#if f.local && esCelular}<button class="icono" onclick={voltearCamara} aria-label={voz.camTrasera ? 'Usar la cámara frontal' : 'Usar la cámara trasera'} title="Dar vuelta la cámara"><SwitchCamera size={18} strokeWidth={1.75} /></button>{/if}
          <button class="icono" onclick={() => (completa.sid !== null ? salirPantallaCompleta() : entrarPantallaCompleta(`cam:${f.id}`))} aria-label="Pantalla completa" title="Pantalla completa"><Maximize size={18} strokeWidth={1.75} /></button>
        </div>
      </div>
    {/if}
    {#if enEscena}
      <!-- Una sola: grande. Varias: lado a lado si entran a un tamaño que se distinga, si no una abajo de la otra. -->
      <!-- Todas las que se miran entran en el espacio que hay, sin scroll: 1 = entera, 2 = mitad y mitad, 3-4 = de a dos. -->
      <div class="escenarios" class:completa={completa.sid === 'todas'} class:girada={completa.sid === 'todas' && completa.girada} data-n={Math.min(enEscena, 5)}>
        {#each voz.viendo as sid (sid)}<Pantalla {sid} />{/each}
        {#if youtube.actual}<EscenarioYoutube />{/if}
        {#if musica.grande}<EscenarioMusica />{/if}
      </div>
    {/if}
    <ul class="franja" class:oculta={ocultarGente && enEscena > 0} class:tira={!!enfocado || musica.grande} class:ajustada
      bind:clientWidth={anchoF} bind:clientHeight={altoF} style:--cols={grilla.cols} style:--ancho="{grilla.ancho}px">
      {#each voz.participantes as p, i (p.id)}
        {@const m = miembro(p.id)}
        <li style:--i={Math.min(i, 5)} class:enfocado={enfocado?.id === p.id} class:hablando={p.hablando} class:transmite={p.transmite} style="background:{fondo(m?.color, p.nombre)};--habla:{m?.color || 'var(--acento)'}" oncontextmenu={(e) => abrirMenu(e, p)} use:mantener={(x, y) => { mantuvo = Date.now(); abrirMenu({ clientX: x, clientY: y, preventDefault() {} } as MouseEvent, p); }}>
          {#if p.transmite}<span class="chips-vivo"><span class="vivo"><span class="punto-vivo"></span>EN VIVO</span>{@render espectadores(p.espectadores)}</span>{/if}
          {#if p.camara && pistaCamara(p.id)}<!-- Clic (o tocar) agranda la cámara a pantalla completa; de nuevo, vuelve. -->
            <button class="plano cam" data-giro={p.giro || undefined} class:completa={completa.sid === `cam:${p.id}`} aria-label={`Agrandar la cámara de ${m?.name || p.nombre}`}
              onclick={() => tocarCam(p.id)}>
              <Video pista={pistaCamara(p.id)!} clase="video-cam" etiqueta={`Cámara de ${m?.name || p.nombre}`} /></button>
            {#if p.local && esCelular}<button class="icono voltear" onclick={voltearCamara} aria-label={voz.camTrasera ? 'Usar la cámara frontal' : 'Usar la cámara trasera'} title="Dar vuelta la cámara"><SwitchCamera size={16} strokeWidth={1.75} /></button>{/if}
          {:else}<img class="avatar" alt="" src={foto(m, '256x256')} />{/if}
          {#if p.transmite && !p.local && p.pantalla}{@const sid = p.pantalla}{@const viendo = voz.viendo.includes(sid)}
            <button class="primario ver" aria-pressed={viendo} onclick={() => ver(sid, !viendo)}>{viendo ? 'Dejar de ver' : 'Ver'}</button>{/if}
          <span class="etiqueta-nombre">
            <span class="mic"><EstadoVoz silenciado={p.silenciado} ensordecido={p.ensordecido} tam={16} /></span>
            <span class="nombre">{m?.name || p.nombre}{p.local ? ' (vos)' : ''}</span><Insignia usuario={m} />
          </span>
        </li>
      {/each}
    </ul>
    {#if voz.transmitiendo}<div class="propia">
      {#if voz.vistaPrevia}
        <div class="previa-caja" bind:this={previaEl}>
          {#if propia}<Video pista={propia} clase="previa" etiqueta="Vista previa de tu transmisión" />{/if}
          {#if voz.camEnPantalla && voz.camara && sesion.usuario}{@const c = voz.camEnPantalla}
            <div class="cam-mover" role="slider" tabindex="0" aria-label="Mover la cámara sobre tu pantalla" aria-valuenow={Math.round(c.x * 100)}
              style:left="{c.x * 100}%" style:top="{c.y * 100}%" style:width="{c.w * 100}%" onpointerdown={(e) => acomodar(e, 'mover')} onkeydown={acomodarConTeclas}>
              {#if pistaCamara(sesion.usuario.id)}<Video pista={pistaCamara(sesion.usuario.id)!} clase="video-cam" etiqueta="Tu cámara" />{/if}
              <span class="tamano" aria-hidden="true" onpointerdown={(e) => acomodar(e, 'tamano')}></span>
            </div>
          {/if}
        </div>
        <button class="plano" onclick={() => vistaPrevia(false)}>Ocultar vista previa</button>
      {:else}<button class="plano" onclick={() => vistaPrevia(true)}>Mostrar vista previa</button>{/if}
    </div>{/if}

    {#if conVentanita && miId}
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div class="ventanita" class:grande={ventanita.grande} style:left="{ventanita.x}px" style:bottom="{ventanita.y + 70}px" onpointerdown={moverVentanita}
        title="Arrastrá para moverla · tocá para agrandarla">
        <Video pista={pistaCamara(miId)!} clase="video-cam" etiqueta="Tu cámara" />
      </div>
    {/if}
    <!-- En la compu va en el dock. -->
    {#if pantalla.movil}<div class="pie-musica"><AhoraSuena /></div>{/if}
  </div>

  {#if verChat && voz.salaId}
    {@const id = voz.salaId}
    <aside class="chatSala">
      {#if !pantalla.movil}<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
        <div class="borde-chat" role="separator" aria-orientation="vertical" aria-label="Ancho del chat" aria-valuenow={anchoChat} aria-valuemin={MIN} aria-valuemax={MAX} tabindex="0"
          title="Arrastrá para cambiar el ancho · doble clic: el de siempre" onpointerdown={arrastrar} ondblclick={() => fijarAncho(ANCHO)}
          onkeydown={(e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); fijarAncho(anchoChat + (e.key === 'ArrowLeft' ? 16 : -16)); } }}></div>
        <button class="icono plegar" onclick={() => plegarChat(false)} aria-label="Plegar chat de la sala" title="Plegar"><ChevronRight size={16} strokeWidth={1.75} /></button>{/if}
      {#key id}<Chat titulo="Chat de la sala" cerrar={pantalla.movil ? cerrarCapa : undefined} miembros={grupos.lista.find((g) => g.id === voz.grupoId)?.expand?.members ?? []} abrir={() => abrirChat(id)} enviar={(t, f, r) => enviar(id, t, f, r)} {borrar} silencio={id}
        puedeBorrar={(m) => m.author === sesion.usuario?.id || pp('mensajes')} />{/key}
    </aside>
  {/if}
</section>

<MenuPersona bind:this={menuPersona} {grupo} {salasVoz} alError={(m) => (error = m)} />

<style>
  .previa-caja { position: relative; display: inline-block; max-width: 100%; }
  .cam-mover { position: absolute; aspect-ratio: 16 / 9; border-radius: 6px; overflow: hidden; outline: 2px solid var(--acento); cursor: grab; touch-action: none; background: #000; }
  .cam-mover :global(.video-cam) { width: 100%; height: 100%; object-fit: cover; pointer-events: none; }
  .tamano { position: absolute; right: 0; bottom: 0; width: 14px; height: 14px; background: var(--acento); cursor: nwse-resize; border-top-left-radius: 4px; }
  .cam { position: absolute; inset: 0; padding: 0; border-radius: inherit; overflow: hidden; background: #000; }
  /* Con la cámara de fondo, el nombre, el EN VIVO y "Ver" van encima (son ítems de la grilla: z-index anda sin position). */
  .franja li > .etiqueta-nombre, .franja li > .chips-vivo, .franja li > .ver { z-index: 1; }
  .cam :global(.video-cam) { width: 100%; height: 100%; object-fit: cover; }
  /* Cámara girada (girarCamara): de costado, el video ocupa el alto de la tarjeta como ancho y viceversa (unidades cq). */
  .cam[data-giro] { container-type: size; }
  .cam[data-giro] :global(.video-cam) { position: absolute; left: 50%; top: 50%; translate: -50% -50%; rotate: calc(var(--g) * 1deg); }
  .cam[data-giro='90'] :global(.video-cam), .cam[data-giro='270'] :global(.video-cam) { width: 100cqh; height: 100cqw; }
  .cam[data-giro='90'] { --g: 90; } .cam[data-giro='180'] { --g: 180; } .cam[data-giro='270'] { --g: 270; }
  /* El fondo va también en :hover: el de button.plano:hover (translúcido) le ganaba y en pantalla completa se veía la app
     detrás de la cámara al mover el mouse. */
  .cam.completa, .cam.completa:hover:not(:disabled) { position: fixed; z-index: 100; border-radius: 0; background: #000; }
  .cam.completa :global(.video-cam) { object-fit: contain; }
  /* Celular: la cámara en foco, grande arriba; el resto de la gente pasa a una tira que se desliza de costado. */
  .foco { position: relative; flex: none; aspect-ratio: 3 / 4; max-height: 58dvh; width: 100%; border-radius: var(--radio-grande); overflow: hidden; background: #000; }
  .foco .etiqueta-nombre { position: absolute; left: 10px; bottom: 10px; z-index: 1; }
  .acciones-foco { position: absolute; top: 10px; right: 10px; z-index: 1; display: flex; gap: 6px; }
  /* También en :hover: en el celular el toque deja el hover pegado y el de .icono lo volvía transparente. */
  .acciones-foco .icono, .acciones-foco .icono:hover:not(:disabled), .voltear, .voltear:hover:not(:disabled) { background: rgb(8 9 13 / .7); color: #fff; }
  .foco.completa { position: fixed; inset: 0; z-index: 100; max-height: none; aspect-ratio: auto; border-radius: 0; }
  .foco.completa :global(.video-cam) { object-fit: contain; }
  .franja.tira { display: flex; overflow-x: auto; scrollbar-width: none; }
  .franja.tira li { flex: 0 0 132px; grid-template-rows: 0 minmax(0, 1fr) 22px; gap: 4px; padding: 4px; }
  .franja.tira li.enfocado, .franja.tira .chips-vivo, .franja.tira .ver, .franja.tira .voltear { display: none; }
  .franja.tira .etiqueta-nombre { height: 22px; padding: 0 8px; font-size: 11.5px; }
  .voltear { grid-column: 2; grid-row: 1; justify-self: end; z-index: 1; min-height: 32px; width: 32px; padding: 0; }
  .ventanita { position: fixed; z-index: 20; width: 96px; aspect-ratio: 3 / 4; border-radius: var(--radio-menu); overflow: hidden; background: #000;
    box-shadow: var(--sombra-2); border: 2px solid var(--borde-fuerte); touch-action: none; transition: width var(--dur-media); }
  .ventanita.grande { width: 168px; }
  .ventanita :global(.video-cam) { width: 100%; height: 100%; object-fit: cover; pointer-events: none; }
  .voz { display: grid; grid-template-columns: 1fr; min-height: 0; min-width: 0; }
  .voz.conChat { grid-template-columns: minmax(0, 1fr) clamp(296px, var(--ancho-chat), 60%); }
  .borde-chat { position: absolute; inset: 0 auto 0 -4px; width: 8px; z-index: 2; cursor: col-resize; touch-action: none; }
  .borde-chat:hover, .borde-chat:focus-visible, .borde-chat:active { background: linear-gradient(to right, transparent 3px, var(--acento) 3px 5px, transparent 5px); outline: none; }
  /* Celular: tarjetas de a 2 y el chat de la sala encima de todo, a pantalla completa. */
  .aviso-celular { display: flex; align-items: center; gap: 8px; margin: 0; padding: 10px 12px; font-size: 13px; border-radius: var(--radio-menu);
    background: color-mix(in srgb, var(--ausente) 12%, transparent); border: 1px solid color-mix(in srgb, var(--ausente) 35%, transparent); }
  .aviso-celular button { margin-left: auto; flex: none; color: var(--texto); }
  .voz.movil .franja { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .voz.movil header { height: calc(52px + env(safe-area-inset-top)); padding-top: env(safe-area-inset-top); }
  .voz.movil .chatSala { position: fixed; inset: 0; z-index: 15; padding-top: env(safe-area-inset-top); border: 0; }
  .centro { padding: 0 16px 16px; overflow-y: auto; display: flex; flex-direction: column; gap: 12px; min-width: 0; }
  /* Solo en la compu: container-type hace de contenedor de lo `position: fixed` de adentro, y en el celular la pantalla
     completa de una cámara o transmisión quedaba del alto de esta columna (asomaba el dock abajo). */
  .voz:not(.movil) .centro { container-type: inline-size; }
  .voz.movil header .rotulo { display: none; }
  /* Con la ventana angosta los textos de la cabecera no se parten en renglones: el nombre se corta con … y los botones
     quedan solo con el ícono. */
  header > :global(*) { flex: none; white-space: nowrap; }
  header h2 { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  @container (max-width: 520px) { header .rotulo { display: none; } }
  header { position: sticky; top: 0; z-index: 2; display: flex; align-items: center; gap: 8px; height: 52px; flex: none; margin: 0 -16px; padding: 0 12px 0 16px;
    background: var(--fondo); border-bottom: 1px solid var(--borde); }
  h2 { font-size: 15px; font-weight: 650; letter-spacing: 0; }
  .en-voz { margin-right: auto; padding: 2px 8px; border-radius: var(--radio-pildora); font-size: 12px; font-weight: 600; color: var(--ok); background: var(--ok-suave); }
  /* Una tarjeta por persona (como Discord); la pantalla que mirás va arriba, a todo el ancho. */
  .franja.oculta { display: none; }
  .franja { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 8px; }
  .voz .franja.ajustada { flex: 1 1 0; min-height: 0; overflow: hidden; padding: 6px; grid-template-columns: repeat(var(--cols), var(--ancho)); justify-content: center; align-content: center; }
  /* Tres filas fijas: chips (EN VIVO, espectadores) / foto / nombre y botón. La foto se achica con la tarjeta. */
  .franja li { position: relative; aspect-ratio: 16 / 9; display: grid; grid-template-columns: minmax(0, 1fr) auto; grid-template-rows: 24px minmax(0, 1fr) 28px;
    gap: 6px; padding: 8px; border: 2px solid var(--borde); border-radius: var(--radio-grande);
    overflow: hidden; transition: border-color var(--dur-media); }
  /* El borde de quien habla, con el color que eligió esa persona (sin color, el del tema). */
  .franja li.hablando { border-color: color-mix(in srgb, var(--habla) 85%, transparent); }
  :global([data-modo='moderno']) .franja li.hablando { box-shadow: 0 0 14px -2px color-mix(in srgb, var(--habla) 60%, transparent), 0 0 24px -4px color-mix(in srgb, var(--habla) 35%, transparent); }
  .franja li.transmite:not(.hablando) { border-color: color-mix(in srgb, var(--cian) 45%, transparent); }
  /* Modo moderno: al entrar a la llamada las tarjetas aparecen escalonadas (tope de 6). */
  :global([data-modo='moderno']) .franja li { animation: entra 240ms var(--curva-salida) backwards; animation-delay: calc(var(--i) * 40ms); }
  @keyframes entra { from { opacity: 0; transform: scale(.92); } }
  /* La foto se achica con la tarjeta (container query): nunca pisa los chips de arriba ni el nombre y el botón de abajo. */
  .franja .avatar { grid-column: 1 / -1; grid-row: 2; place-self: center; height: 100%; max-height: 80px; width: auto; aspect-ratio: 1; min-height: 28px; }
  .etiqueta-nombre { grid-column: 1; grid-row: 3; justify-self: start; align-self: end; max-width: 100%; min-width: 0; display: flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px;
    border-radius: var(--radio-pildora); font-size: 13px; background: rgb(8 9 13 / .75); }
  .nombre { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .mic { color: var(--tenue); display: grid; }
  .chips-vivo { grid-column: 1 / -1; grid-row: 1; display: flex; gap: 6px; }
  .vivo, .espectadores { display: inline-flex; align-items: center; gap: 5px; height: 24px; padding: 0 8px; border-radius: var(--radio); font-size: 11.5px; font-weight: 750; }
  .vivo { color: #07210F; background: var(--ok); letter-spacing: .03em; }
  .punto-vivo { width: 6px; height: 6px; border-radius: 50%; background: #07210F; }
  :global([data-modo='moderno']) .punto-vivo { animation: latido 2s ease-in-out infinite; }
  @keyframes latido { 50% { opacity: .35; } }
  .espectadores { color: #fff; background: rgb(8 9 13 / .75); font-weight: 650; }
  .ver { grid-column: 2; grid-row: 3; align-self: end; min-height: 28px; height: 28px; padding: 0 12px; font-size: 13px; }
  /* Cada pantalla mide al menos 520 px de ancho (se distingue lo que muestra); si no entran, bajan a otra fila. */
  /* Las transmisiones ocupan el espacio libre (el centro es una columna flex): nada de scroll para ver la segunda. */
  .escenarios { flex: 1 0 280px; min-height: 0; display: grid; gap: 8px; grid-template-columns: 1fr; grid-auto-rows: minmax(0, 1fr); }
  .escenarios[data-n='2'] { grid-template-columns: 1fr 1fr; }
  .escenarios[data-n='3'], .escenarios[data-n='4'] { grid-template-columns: 1fr 1fr; }
  .escenarios[data-n='5'] { grid-template-columns: repeat(3, 1fr); }
  .voz.movil .escenarios { grid-template-columns: 1fr; }
  .escenarios.completa { position: fixed; inset: 0; z-index: 100; padding: 4px; gap: 4px; background: #000; }
  /* Girada (celular): rotada 90° y del tamaño de la pantalla de costado. */
  .escenarios.completa.girada { inset: auto; top: 50%; left: 50%; width: 100dvh; height: 100dvw; transform: translate(-50%, -50%) rotate(90deg); }
  /* Pegada abajo, justo arriba del dock, aunque haya pocas tarjetas o muchas (sticky al scrollear). */
  .pie-musica { margin-top: auto; position: sticky; bottom: 0; }
  .pie-musica:empty { display: none; }
  .pie-musica :global(.titulo) { flex: 1; max-width: none; }
  .propia { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; }
  .propia :global(.previa) { width: 240px; max-width: 100%; aspect-ratio: 16 / 9; background: var(--hondo); border-radius: var(--radio); }
  .chatSala { position: relative; display: flex; flex-direction: column; min-height: 0; border-left: 1px solid var(--borde); background: var(--fondo); }
  .chatSala :global(.chat) { flex: 1; }
  .chatSala :global(.titulo) { padding-right: 52px; font-size: 12px; text-transform: uppercase; letter-spacing: .06em; color: var(--tenue); }
  /* Chat compacto: avatar de 28 y texto de 13,5. */
  .chatSala :global(.msg) { font-size: 13.5px; gap: 10px; padding: 4px 8px; margin-inline: 4px; }
  .chatSala :global(.msg > .avatar) { width: 28px; height: 28px; }
  .chatSala :global(.hora-lado) { width: 28px; }
  .chatSala :global(.composer) { margin: 8px; }
  .plegar { position: absolute; top: 8px; right: 8px; z-index: 1; }
</style>
