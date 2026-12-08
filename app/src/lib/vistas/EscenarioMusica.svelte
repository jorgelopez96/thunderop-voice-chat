<script lang="ts">
  import { puedoEnLaLlamada, grupos } from '../grupos.svelte';
  import type { RecordModel } from 'pocketbase';
  import { Music, Pause, Play, SkipForward, Shuffle, Volume2, VolumeX, Minimize2 } from '@lucide/svelte';
  import { musica, pausar, reanudar, saltar, ordenar, movible, volumenMusica, progreso } from '../musica/musica.svelte';
  import { mezclar } from '../musica/lista';
  import { reloj } from '../musica/tiempos';
  import { lleno } from '../rango';
  import { leerPrefs } from '../prefs';
  import { voz } from '../voz.svelte';
  import Musica from './Musica.svelte';
  import { esCelular } from '../plataforma.svelte';

  // Vista grande de Música: un escenario más de la sala (como YouTube juntos). Lo que suena con la tapa grande y,
  // al lado, Buscar y Cola. Abrirla y achicarla es de cada uno; pausar, saltear y mezclar le pasan a toda la sala ("cola").
  const puedoCola = $derived(puedoEnLaLlamada('cola'));
  let p = $state(progreso());
  $effect(() => { const i = setInterval(() => (p = progreso()), 500); return () => clearInterval(i); });
  const pct = $derived(p.dur ? Math.min(100, (p.t / p.dur) * 100) : 0);
  const dur = $derived(musica.actual?.duracionS || p.dur);

  let vol = $state(leerPrefs().volMusica);
  let antes = leerPrefs().volMusica || 50;
  function mutear() {
    if (vol) antes = vol;
    vol = vol ? 0 : antes;
    volumenMusica(vol);
  }

  const miembros = $derived((grupos.lista.find((g) => g.id === voz.grupoId)?.expand?.members ?? []) as RecordModel[]);
  const quien = $derived(miembros.find((m) => m.id === musica.actual?.agregadoPor)?.name);
  const esperando = $derived(musica.cola.filter((c) => c.estado === 'cola'));
  /** Mezcla las que esperan; la que suena sigue sonando. */
  function mezclarCola() {
    const movibles = musica.cola.filter(movible);
    void ordenar([...movibles.filter((c) => c.estado === 'sonando'), ...mezclar(movibles.filter((c) => c.estado === 'cola'))]);
  }
  const tapa = $derived(musica.actual && (musica.actual.tapa || `https://i.ytimg.com/vi/${musica.actual.videoId}/hqdefault.jpg`));
</script>

<div class="escenario"><div class="cuerpo">
  <section class="ahora" aria-label={musica.actual ? 'Ahora suena' : 'Música'}>
    <button class="plano achicar" onclick={() => (musica.grande = false)} title="Achicar a la barrita de abajo"><Minimize2 size={16} strokeWidth={1.75} /> Achicar</button>
    {#if musica.actual}
      <img class="tapa" src={tapa} alt="" />
      <div class="info">
        <strong title={musica.actual.titulo}>{musica.actual.titulo}</strong>
        <span>{[musica.actual.artista, quien && `la puso ${quien}`].filter(Boolean).join(' · ')}</span>
      </div>
      <div class="progreso">
        <small class="num">{reloj(p.t)}</small>
        <div class="pista"><span style="transform:scaleX({pct / 100})"></span></div>
        <small class="num">{dur ? reloj(dur) : '–'}</small>
      </div>
      <!-- Pausa justo al centro (debajo de la tapa), mezclar y saltar a los costados; el volumen aparte, contra el borde derecho de la barra. -->
      <div class="controles">
        <span></span>
        <div class="medio">
          {#if puedoCola}
            <button class="icono" onclick={mezclarCola} disabled={esperando.length < 2} aria-label="Mezclar la cola" title="Mezclar la cola (para todos)"><Shuffle size={18} strokeWidth={1.75} /></button>
            <button class="redondo" onclick={() => (musica.pausado ? reanudar() : pausar())} aria-label={musica.pausado ? 'Reanudar' : 'Pausar'} title={musica.pausado ? 'Reanudar (para todos)' : 'Pausar (para todos)'}>
              {#if musica.pausado}<Play size={22} strokeWidth={1.75} />{:else}<Pause size={22} strokeWidth={1.75} />{/if}</button>
            <button class="icono" onclick={saltar} disabled={!esperando.length} aria-label="Saltar" title={esperando.length ? 'Pasar a la siguiente (para todos)' : 'No hay otra canción en la cola'}><SkipForward size={18} strokeWidth={1.75} /></button>
          {/if}
        </div>
        <div class="volumen">
          <button class="icono" onclick={mutear} aria-label={vol ? 'Silenciar música' : 'Activar música'} title={vol ? 'Silenciar música' : 'Activar música'}>
            {#if vol}<Volume2 size={18} strokeWidth={1.75} />{:else}<VolumeX size={18} strokeWidth={1.75} />{/if}</button>
          {#if !esCelular}<input type="range" min="0" max="100" step="1" bind:value={vol} style={lleno(vol, 0, 100)} aria-label="Volumen de la música" oninput={() => volumenMusica(vol)} />
            <span class="num pct">{vol}%</span>{/if}
        </div>
      </div>
    {:else}
      <div class="tapa vacia"><Music size={56} strokeWidth={1.25} /></div>
      <div class="info"><strong>No suena nada</strong><span>Buscá un tema o pegá un link de YouTube o Spotify.</span></div>
    {/if}
  </section>
  <aside class="columna"><Musica /></aside>
</div></div>

<style>
  .escenario { container-type: size; position: relative; min-width: 0; height: 100%; min-height: 0; overflow-y: auto;
    background: var(--panel); border: 1px solid var(--borde); border-radius: var(--radio-grande); box-shadow: var(--sombra-2); }
  .cuerpo { height: 100%; display: grid; grid-template-columns: minmax(0, 1fr) minmax(320px, 420px); gap: 12px; padding: 12px; }
  :global([data-modo='moderno']) .escenario { animation: aparece 280ms var(--curva-salida); }
  @keyframes aparece { from { opacity: 0; transform: scale(.985); } }
  .ahora { position: relative; min-height: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; padding: 16px; }
  .achicar { position: absolute; top: 0; right: 0; }
  .tapa { width: min(260px, 42cqh); aspect-ratio: 1; border-radius: var(--radio-tarjeta); object-fit: cover; background: var(--elevado-2); box-shadow: 0 20px 50px -10px rgb(0 0 0 / .7); }
  .tapa.vacia { display: grid; place-items: center; color: var(--apagado); box-shadow: none; }
  .info { display: flex; flex-direction: column; align-items: center; text-align: center; max-width: 100%; }
  .info strong { font-size: 20px; font-weight: 700; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .info span { color: var(--tenue); }
  .progreso { display: flex; align-items: center; gap: 10px; width: min(400px, 100%); }
  .pista { flex: 1; height: 4px; border-radius: 999px; background: var(--elevado-2); overflow: hidden; }
  .pista span { display: block; height: 100%; background: var(--acento); transform-origin: left; }
  :global([data-modo='moderno']) .pista span { transition: transform .5s linear; }
  .controles { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; width: min(400px, 100%); }
  .medio { display: flex; align-items: center; gap: 14px; }
  .volumen { justify-self: end; display: flex; align-items: center; gap: 4px; }
  .volumen input { width: 70px; padding: 0; background: none; border: 0; }
  .pct { min-width: 34px; color: var(--tenue); font-size: 12px; text-align: right; }
  .redondo { width: 48px; height: 48px; padding: 0; border-radius: 50%; background: var(--texto); color: var(--fondo); border: 0; }
  .redondo:hover:not(:disabled) { background: #fff; }
  .columna { min-height: 0; display: flex; flex-direction: column; padding: 12px; background: var(--fondo); border: 1px solid var(--borde); border-radius: var(--radio-tarjeta); }
  /* Angosto (celular, o con el chat abierto): lo que suena arriba en una fila y la columna abajo. */
  @container (max-width: 820px) {
    /* minmax(0, …): sin eso los títulos largos (nowrap) ensanchaban la columna y la pantalla se corría de costado. */
    .cuerpo { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); }
    .ahora { display: grid; grid-template-columns: 64px minmax(0, 1fr) auto; grid-template-areas: 'tapa info achicar' 'tapa progreso progreso' 'controles controles controles';
      gap: 4px 12px; padding: 0; justify-items: start; }
    .achicar { position: static; grid-area: achicar; }
    .tapa { grid-area: tapa; width: 64px; box-shadow: none; }
    .tapa.vacia :global(svg) { width: 28px; height: 28px; }
    .info { grid-area: info; align-items: flex-start; text-align: left; }
    .info strong { font-size: 15px; }
    .info span { font-size: 12.5px; }
    .progreso { grid-area: progreso; width: 100%; }
    .controles { grid-area: controles; width: 100%; }
    .redondo { width: 40px; height: 40px; }
  }
  /* Angosta: el volumen pasa a su propio renglón, abajo (al costado no entraba). En el celular queda solo silenciar (el del teléfono hace el resto). */
  @container (max-width: 480px) { .volumen { grid-column: 1 / -1; justify-self: center; } }
  /* Bajita (ventana chica con otra cosa al lado o abajo): Buscar/Cola/Letra se salían de la tarjeta; ahora la tarjeta scrollea. */
  @container (max-height: 380px) { .cuerpo { height: auto; grid-template-rows: auto 320px; } }
</style>
