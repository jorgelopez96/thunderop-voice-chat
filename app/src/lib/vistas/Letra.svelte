<script lang="ts">
  import { untrack } from 'svelte';
  import { MicVocal } from '@lucide/svelte';
  import { musica, letra, progreso, type Letra } from '../musica/musica.svelte';
  import { mensajeError } from '../sesion.svelte';

  // Pestaña Letra de la vista grande: con tiempos, la línea que suena resaltada y la letra siguiéndola sola
  // (si uno scrollea, deja de seguirla unos segundos). Sin tiempos, entera para leer.
  const id = $derived(musica.actual?.videoId ?? '');
  let l = $state<Letra | null>(null);
  let fallo = $state('');
  $effect(() => {
    if (!id) return;
    l = null; fallo = '';
    let vale = true;
    letra(untrack(() => musica.actual!)).then((r) => { if (vale) l = r; }, (e) => { if (vale) fallo = mensajeError(e); });
    return () => { vale = false; };
  });

  let t = $state(progreso().t);
  $effect(() => { const i = setInterval(() => (t = progreso().t), 250); return () => clearInterval(i); });
  // Un cuarto de segundo antes: la línea se prende cuando empieza a cantarse, no un rato después.
  const actual = $derived(l?.lineas ? l.lineas.findLastIndex((x) => x.t <= t + 0.25) : -1);

  let caja = $state<HTMLElement>();
  let quieto = 0; // hasta cuándo no seguir la letra (scrolleó uno)
  const tocar = () => (quieto = Date.now() + 4000);
  $effect(() => {
    const li = caja?.querySelectorAll('li')[actual] as HTMLElement | undefined;
    if (!caja || !li || Date.now() < quieto) return;
    const suave = document.documentElement.dataset.modo === 'moderno';
    caja.scrollTo({ top: li.offsetTop - caja.clientHeight * 0.4 + li.offsetHeight / 2, behavior: suave ? 'smooth' : 'auto' });
  });
</script>

<div class="letra" class:sinc={!!l?.lineas} bind:this={caja} onwheel={tocar} ontouchmove={tocar} role="region" aria-label="Letra">
  {#if !musica.actual}<p class="tenue">No suena nada.</p>
  {:else if fallo}<p role="alert">No se pudo cargar la letra: {fallo}</p>
  {:else if !l}<p class="tenue">Buscando la letra…</p>
  {:else if l.lineas}
    <ol>
      {#each l.lineas as x, i (i)}<li class:ya={i === actual} class:paso={i < actual} class:nota={!x.l}>{x.l || '♪'}</li>{/each}
    </ol>
  {:else if l.texto}
    <p class="tenue chico">Esta letra no tiene tiempos: se ve entera.</p>
    <p class="plana">{l.texto}</p>
  {:else}
    <div class="vacio"><MicVocal size={36} strokeWidth={1.25} /><strong>Sin letra para este tema</strong><span>Pasa con temas poco conocidos, en vivo o instrumentales.</span></div>
  {/if}
</div>

<style>
  .letra { position: relative; flex: 1 1 auto; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; padding: 0 6px; scrollbar-width: none; }
  .sinc { mask-image: linear-gradient(transparent, #000 18%, #000 75%, transparent); }
  ol { list-style: none; margin: 0; padding: 30vh 0; }
  li { font-size: 19px; font-weight: 700; line-height: 1.3; padding: 5px 0; color: var(--tenue); opacity: .45; transition: opacity .3s, color .3s; }
  li.paso { opacity: .25; }
  li.ya { opacity: 1; color: var(--texto); }
  li.nota { letter-spacing: .3em; }
  .tenue { margin: 0; color: var(--tenue); font-size: 13px; }
  .chico { font-size: 12px; color: var(--apagado); margin-bottom: 8px; }
  .plana { margin: 0; white-space: pre-line; font-size: 15px; line-height: 1.65; padding-bottom: 16px; }
  p[role='alert'] { margin: 0; font-size: 13px; }
  .vacio { margin: auto; display: flex; flex-direction: column; align-items: center; gap: 6px; text-align: center; color: var(--tenue); font-size: 13px; padding: 16px; }
  .vacio :global(svg) { color: var(--apagado); }
  .vacio strong { color: var(--texto); font-size: 14px; }
</style>
