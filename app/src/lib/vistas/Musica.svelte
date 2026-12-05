<script lang="ts">
  import { puedoEnLaLlamada, grupos } from '../grupos.svelte';
  import { tick } from 'svelte';
  import type { RecordModel } from 'pocketbase';
  import { ChevronDown, ChevronUp, X, Search, Play, Plus, Shuffle, GripVertical } from '@lucide/svelte';
  import { musica, agregar, agregarLista, ponerAhora, buscar, leerSpotify, emparejar, quitar, vaciar, ordenar, movible, progreso,
    type Tema, type Spotify } from '../musica/musica.svelte';
  import { resumen, reloj, largo } from '../musica/tiempos';
  import Confirmar from './Confirmar.svelte';
  import Letra from './Letra.svelte';
  import { idDeLista, videosDeLista, conTitulos, mezclar, mover, esSpotify, esYoutube } from '../musica/lista';
  import { voz } from '../voz.svelte';
  import { foto } from '../foto';
  import { pantalla } from '../plataforma.svelte';
  import { mensajeError } from '../sesion.svelte';

  // Columna de la vista grande de Música: pestañas Buscar (texto, o link de YouTube o Spotify), Cola y Letra.
  // Agregar pide "agregarMusica"; ordenar, quitar, vaciar y Poner ahora, "cola" (permisos.ts). Sin permiso, solo se ve.
  const puedoAgregar = $derived(puedoEnLaLlamada('agregarMusica'));
  const puedoCola = $derived(puedoEnLaLlamada('cola'));
  const listo = $derived(!!voz.salaId && !voz.conectando);

  let pestana = $state<'buscar' | 'cola' | 'letra'>('buscar');
  let texto = $state('');
  const t = $derived(texto.trim());
  const tipo = $derived(esSpotify(t) ? 'spotify' : esYoutube(t) ? 'youtube' : 'texto');
  let aviso = $state(''); // lo último que se agregó
  let leyendo = $state(''); // avance de una lista
  let fallo = $state('');

  // Buscar mientras se escribe (con una pausa, para no pedir por cada letra).
  let resultados = $state<Tema[]>([]);
  let buscando = $state(false);
  $effect(() => {
    const q = t, modo = tipo;
    if (modo !== 'texto' || q.length < 2) { resultados = []; buscando = false; return; }
    buscando = true;
    const espera = setTimeout(async () => {
      // Al volver, se compara con `texto` (estado) y no con `t` (derivado): la columna pudo cerrarse mientras tanto.
      const vigente = () => q === texto.trim();
      try { const r = await buscar(q); if (vigente()) { resultados = r; fallo = ''; } }
      catch (e) { if ((e as { isAbort?: boolean })?.isAbort) return; if (vigente()) { resultados = []; fallo = mensajeError(e); } }
      finally { if (vigente()) buscando = false; }
    }, 350);
    return () => clearTimeout(espera);
  });

  // Link de Spotify pegado: se lee y se muestra antes de agregar.
  let sp = $state<Spotify | null>(null);
  $effect(() => {
    const link = t;
    sp = null;
    if (tipo !== 'spotify') return;
    fallo = '';
    leyendo = 'Leyendo el link de Spotify…';
    const vigente = () => link === texto.trim();
    leerSpotify(link).then((r) => { if (vigente()) sp = r; }, (e) => { if (vigente()) fallo = mensajeError(e); })
      .finally(() => { if (vigente()) leyendo = ''; });
  });
  const durSp = $derived(sp ? sp.temas.reduce((a, x) => a + x.duracionS, 0) : 0);

  const ok = (msg: string) => { aviso = msg; fallo = ''; };
  async function agregarTema(c: Tema) { if (await agregarLista([c])) ok(`Agregado a la cola: ${c.titulo}`); }
  async function ponerYa(c: Tema) { if (await ponerAhora(c)) ok(`Suena ahora: ${c.titulo}`); }

  async function agregarSpotify(mezclados: boolean) {
    if (!sp) return;
    const temas = mezclados ? mezclar(sp.temas) : sp.temas;
    try {
      leyendo = `Buscando en YT Music… 0 de ${temas.length}`;
      const hallados = await emparejar(temas, (n) => (leyendo = `Buscando en YT Music… ${n} de ${temas.length}`));
      const faltan = temas.filter((_, i) => !hallados[i]).map((x) => x.titulo);
      const encontrados = hallados.filter((x): x is Tema => !!x);
      if (!encontrados.length) { fallo = 'No se encontró ningún tema en YT Music.'; return; }
      if (await agregarLista(encontrados)) {
        texto = '';
        ok(`Se ${encontrados.length === 1 ? 'agregó 1 tema' : `agregaron ${encontrados.length} temas`}.`
          + (faltan.length ? ` No están en YT Music: ${faltan.slice(0, 5).join(', ')}${faltan.length > 5 ? ` y ${faltan.length - 5} más` : ''}.` : ''));
      }
    } catch (e) { fallo = mensajeError(e); }
    finally { leyendo = ''; }
  }

  // Link de YouTube: un video va directo; una lista se lee acá (IFrame API) y cada video trae sus datos de YT Music.
  const lista = $derived(tipo === 'youtube' ? idDeLista(t) : null);
  let aleatorio = $state(false);
  async function agregarYoutube(e: SubmitEvent) {
    e.preventDefault();
    if (tipo !== 'youtube') return;
    if (!lista) { if (await agregar(t)) { texto = ''; ok('Agregado a la cola.'); } return; }
    try {
      leyendo = 'Leyendo la lista…';
      let ids = await videosDeLista(lista);
      if (aleatorio) ids = mezclar(ids);
      leyendo = `Buscando los datos de ${ids.length} temas…`;
      const datos = await emparejar(ids.map((videoId) => ({ videoId })), (n) => (leyendo = `Buscando los datos… ${n} de ${ids.length}`));
      const sinDatos = ids.filter((_, i) => !datos[i]);
      const porOembed = new Map((await conTitulos(sinDatos)).map((x) => [x.videoId, x]));
      if (await agregarLista(ids.map((id, i) => datos[i] ?? porOembed.get(id)!))) { texto = ''; ok(`Se agregaron ${ids.length} temas.`); }
    } catch (err) { fallo = err instanceof Error ? err.message : 'No se pudo leer la lista.'; }
    finally { leyendo = ''; }
  }

  // Cola: tiempos, quién puso cada uno y reordenar (arrastrando o con las flechitas).
  const enCola = $derived(musica.cola);
  let p = $state(progreso());
  $effect(() => { const i = setInterval(() => (p = progreso()), 1000); return () => clearInterval(i); });
  const r = $derived(resumen(enCola, p.t, p.dur));
  const termina = $derived(r.sinDuracion ? '' : new Date(Date.now() + r.quedaS * 1000).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }));
  const esperando = $derived(enCola.filter((c) => c.estado === 'cola').length);
  const miembros = $derived((grupos.lista.find((g) => g.id === voz.grupoId)?.expand?.members ?? []) as RecordModel[]);
  const quien = (id: string) => miembros.find((m) => m.id === id);
  let vaciando = $state(false);

  const movibles = $derived(enCola.filter(movible));
  const pos = (id: string | null) => movibles.findIndex((c) => c.id === id);
  let ul = $state<HTMLUListElement>();
  let arrastrada = $state<string | null>(null);
  let sobre = $state<string | null>(null);
  function llevar(id: string, a: number) {
    const de = pos(id);
    if (de >= 0 && a >= 0 && a < movibles.length && de !== a) void ordenar(mover(movibles, de, a));
  }
  /** Con las flechitas el foco sigue a la canción (si llegó a la punta, pasa a la otra flecha). */
  async function correr(id: string, paso: -1 | 1) {
    llevar(id, pos(id) + paso);
    await tick();
    const flecha = (n: number) => ul?.querySelector<HTMLButtonElement>(`[data-id="${id}"] [data-paso="${n}"]`);
    const f = flecha(paso);
    (f && !f.disabled ? f : flecha(-paso))?.focus();
  }
  function soltar(destino: string) {
    const x = arrastrada;
    arrastrada = sobre = null;
    if (x) llevar(x, pos(destino));
  }
  const tapa = (c: { tapa?: string; videoId: string }) => c.tapa || `https://i.ytimg.com/vi/${c.videoId}/mqdefault.jpg`;
</script>

<div class="musica">
  <div class="pestanas" role="tablist" aria-label="Música">
    <button role="tab" aria-selected={pestana === 'buscar'} class:on={pestana === 'buscar'} onclick={() => (pestana = 'buscar')}>Buscar</button>
    <button role="tab" aria-selected={pestana === 'cola'} class:on={pestana === 'cola'} onclick={() => (pestana = 'cola')}>Cola{r.temas ? ` · ${r.temas}` : ''}</button>
    <button role="tab" aria-selected={pestana === 'letra'} class:on={pestana === 'letra'} onclick={() => (pestana = 'letra')}>Letra</button>
  </div>

  {#if pestana === 'buscar'}
    {#if puedoAgregar}
      <form class="campo" onsubmit={agregarYoutube}>
        <Search size={16} strokeWidth={1.75} />
        <!-- svelte-ignore a11y_autofocus -->
        <input bind:value={texto} type="search" placeholder="Buscá un tema o pegá un link de YouTube o Spotify" aria-label="Buscar un tema o pegar un link"
          autofocus={!pantalla.movil} oninput={() => (aviso = '')} />
        {#if tipo === 'youtube'}<button type="submit" class="primario" disabled={!listo || !!leyendo}>Agregar</button>{/if}
      </form>
      {#if lista}<label class="casilla"><input type="checkbox" bind:checked={aleatorio} /> Es una lista: agregarla mezclada</label>{/if}
    {:else}<p class="tenue">Para agregar canciones hace falta un rol que lo permita.</p>{/if}
    {#if leyendo}<p class="tenue" role="status">{leyendo}</p>{/if}
    {#if fallo || musica.error}<p role="alert">{fallo || musica.error}</p>{/if}
    {#if aviso && !leyendo}<p class="aviso" role="status">{aviso}</p>{/if}

    {#if sp}
      <div class="sp-tarjeta">
        {#if sp.tapa}<img class="tapa g" src={sp.tapa} alt="" />{/if}
        <div class="txt"><span class="chip sp">{sp.tipo === 'playlist' ? 'Lista' : sp.tipo === 'album' ? 'Álbum' : 'Tema'} de Spotify</span>
          <strong>{sp.nombre}</strong>
          <small>{sp.autor ? `${sp.autor} · ` : ''}{sp.temas.length} {sp.temas.length === 1 ? 'tema' : 'temas'} · {largo(durSp)}{sp.temas.length === 100 ? ' · los primeros 100' : ''}</small></div>
      </div>
      <div class="botones">
        <button class="primario" disabled={!listo || !!leyendo} onclick={() => agregarSpotify(false)}><Plus size={16} strokeWidth={1.75} /> {sp.temas.length === 1 ? 'Agregar a la cola' : `Agregar los ${sp.temas.length}`}</button>
        {#if sp.temas.length > 1}<button disabled={!listo || !!leyendo} onclick={() => agregarSpotify(true)}><Shuffle size={16} strokeWidth={1.75} /> Mezclados</button>{/if}
      </div>
      <ul class="lista">
        {#each sp.temas as x, i (i)}
          <li class="fila"><div class="txt"><span class="t">{x.titulo}</span><span class="a">{x.artista}</span></div><span class="dur">{reloj(x.duracionS)}</span></li>
        {/each}
      </ul>
    {:else if tipo === 'texto' && t.length >= 2}
      {#if buscando && !resultados.length}<p class="tenue">Buscando…</p>
      {:else if !resultados.length && !fallo}<p class="tenue">No se encontraron canciones.</p>{/if}
      <ul class="lista" aria-busy={buscando}>
        {#each resultados as c (c.videoId)}
          <li class="fila">
            <img class="tapa" src={tapa(c)} alt="" loading="lazy" />
            <div class="txt"><span class="t" title={c.titulo}>{c.titulo}</span><span class="a">{[c.artista, c.album].filter(Boolean).join(' · ')}</span></div>
            {#if c.duracionS}<span class="dur">{reloj(c.duracionS)}</span>{/if}
            {#if puedoCola}<button class="icono" disabled={!listo} onclick={() => ponerYa(c)} aria-label={`Poner ahora ${c.titulo}`} title="Poner ahora (corta la que suena)"><Play size={16} strokeWidth={1.75} /></button>{/if}
            <button class="icono" disabled={!listo} onclick={() => agregarTema(c)} aria-label={`Agregar ${c.titulo} a la cola`} title="Agregar a la cola"><Plus size={16} strokeWidth={1.75} /></button>
          </li>
        {/each}
      </ul>
    {:else if puedoAgregar && !leyendo}
      <p class="tenue vacio">Escribí el nombre de un tema o de un artista. Solo aparecen canciones de YT Music, nada de videos sueltos.</p>
    {/if}

  {:else if pestana === 'letra'}
    <Letra />
  {:else}
    {#if r.temas}
      <div class="resumen">
        <div><strong class="num">{r.temas} {r.temas === 1 ? 'tema' : 'temas'} · {largo(r.totalS)}{r.sinDuracion ? '+' : ''}</strong>
          <small class="num">Quedan {largo(r.quedaS)}{r.sinDuracion ? '+' : ''}{termina ? ` · termina a las ${termina}` : ''}</small></div>
        {#if puedoCola}<button class="plano peligro chico" onclick={() => (vaciando = true)}>Quitar todas</button>{/if}
      </div>
    {/if}
    {#if musica.error}<p role="alert">{musica.error}</p>{/if}
    {#if enCola.length}
      <ul class="lista" bind:this={ul} aria-label="Canciones de la sala">
        {#each enCola as c (c.id)}
          {@const i = pos(c.id)}
          {@const m = quien(c.agregadoPor)}
          {@const en = r.en.get(c.id)}
          <li class="fila" data-id={c.id} class:sonando={c.estado === 'sonando'} class:error={c.estado === 'error'}
            draggable={puedoCola && i >= 0 && !pantalla.movil} class:arriba={sobre === c.id && pos(arrastrada) > i} class:abajo={sobre === c.id && pos(arrastrada) < i}
            ondragstart={(e) => { arrastrada = c.id; e.dataTransfer?.setData('text/plain', c.id); }}
            ondragover={(e) => { if (arrastrada && i >= 0) { e.preventDefault(); sobre = c.id; } }}
            ondragleave={() => sobre === c.id && (sobre = null)} ondrop={(e) => { e.preventDefault(); soltar(c.id); }} ondragend={() => (arrastrada = sobre = null)}>
            {#if puedoCola && !pantalla.movil}<span class="agarre" aria-hidden="true"><GripVertical size={14} strokeWidth={1.75} /></span>{/if}
            <img class="tapa" src={tapa(c)} alt="" loading="lazy" />
            <div class="txt"><span class="t" title={c.titulo}>{#if c.estado === 'sonando'}<span class="eq" aria-hidden="true"><i></i><i></i><i></i></span>{/if}{c.titulo}</span>
              <span class="a">{c.estado === 'error' ? 'No se puede reproducir acá' : c.artista || ''}</span></div>
            {#if m && !pantalla.movil}<img class="quien" src={foto(m)} alt="" title={`La puso ${m.name}`} />{/if}
            <span class="tiempos"><span class="dur">{c.duracionS ? reloj(c.duracionS) : '–'}</span>
              <small>{c.estado === 'sonando' ? 'sonando' : en != null ? `en ${reloj(en)}` : ''}</small></span>
            {#if puedoCola && i >= 0 && movibles.length > 1 && pantalla.movil}
              <span class="flechas"><button class="icono chica" data-paso="-1" disabled={i === 0} aria-label={`Subir ${c.titulo}`} title="Subir" onclick={() => correr(c.id, -1)}><ChevronUp size={14} strokeWidth={1.75} /></button>
              <button class="icono chica" data-paso="1" disabled={i === movibles.length - 1} aria-label={`Bajar ${c.titulo}`} title="Bajar" onclick={() => correr(c.id, 1)}><ChevronDown size={14} strokeWidth={1.75} /></button></span>
            {/if}
            {#if puedoCola && c.estado !== 'error'}<button class="icono chica" aria-label={`Quitar ${c.titulo}`} title="Quitar" onclick={() => quitar(c.id)}><X size={14} strokeWidth={1.75} /></button>{/if}
          </li>
        {/each}
      </ul>
      {#if !esperando}<p class="tenue">No hay más temas en la cola.</p>{/if}
    {:else}<p class="tenue vacio">No hay canciones en la cola. Buscá un tema en la pestaña Buscar.</p>{/if}
  {/if}
</div>
{#if vaciando}
  <Confirmar texto="¿Quitar todas las canciones? Se corta la que suena y se vacía la cola para todos." accion="Quitar todas"
    cancelar={() => (vaciando = false)} confirmar={() => { vaciando = false; void vaciar(); }} />
{/if}

<style>
  .musica { display: flex; flex-direction: column; gap: 10px; min-height: 0; height: 100%; }
  .pestanas { flex: none; display: flex; gap: 4px; padding: 3px; background: var(--hondo); border-radius: var(--radio-menu); }
  .pestanas button { flex: 1; min-height: 30px; border: 0; background: none; color: var(--tenue); font-size: 13px; }
  .pestanas button.on { background: var(--elevado-2); color: var(--texto); }
  .campo { flex: none; display: flex; align-items: center; gap: 8px; padding-left: 10px; background: var(--hondo); border: 1px solid var(--borde-fuerte); border-radius: var(--radio); color: var(--apagado); }
  .campo:focus-within { border-color: var(--acento); }
  .campo input { flex: 1; min-width: 0; border: 0; padding: 8px 4px; background: none; }
  .campo button { margin: 3px; min-height: 28px; }
  .casilla { display: flex; align-items: center; gap: 8px; font-size: 13px; }
  .tenue { margin: 0; color: var(--tenue); font-size: 13px; }
  .vacio { padding: 8px 2px; }
  .aviso { margin: 0; font-size: 13px; }
  p[role='alert'] { margin: 0; font-size: 13px; }
  .lista { flex: 1 1 auto; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; margin: 0 -4px; padding: 0 4px; }
  .fila { display: flex; align-items: center; gap: 10px; min-height: 52px; padding: 4px 6px; border-radius: var(--radio-menu); }
  .fila:hover { background: var(--hover); }
  .fila[draggable='true'] { cursor: grab; }
  .fila.arriba { box-shadow: inset 0 2px var(--acento); }
  .fila.abajo { box-shadow: inset 0 -2px var(--acento); }
  .tapa { flex: none; width: 40px; height: 40px; border-radius: var(--radio); object-fit: cover; background: var(--elevado-2); }
  .tapa.g { width: 56px; height: 56px; }
  .txt { flex: 1; min-width: 0; display: flex; flex-direction: column; }
  .t, .a { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .t { font-size: 13px; font-weight: 600; }
  .a { font-size: 12px; color: var(--tenue); }
  .sonando .t { color: var(--acento-texto); }
  .error .t, .error .a { color: var(--peligro); }
  .dur { font-size: 12px; color: var(--tenue); font-variant-numeric: tabular-nums; }
  .tiempos { flex: none; display: flex; flex-direction: column; align-items: flex-end; min-width: 52px; }
  .tiempos small { font-size: 11px; color: var(--apagado); font-variant-numeric: tabular-nums; }
  .quien { flex: none; width: 20px; height: 20px; border-radius: 50%; object-fit: cover; }
  .agarre { flex: none; display: grid; color: var(--apagado); }
  .icono { flex: none; min-width: 30px; min-height: 30px; }
  .icono.chica { min-width: 26px; min-height: 26px; }
  /* Celular: subir y bajar una arriba de la otra, para que el título no quede en tres letras. */
  .flechas { flex: none; display: flex; flex-direction: column; }
  .flechas .icono.chica { min-height: 24px; height: 24px; }
  .chico { padding: 4px 8px; font-size: 13px; white-space: nowrap; }
  .eq { display: inline-flex; gap: 2px; align-items: flex-end; height: 11px; margin-right: 6px; }
  .eq i { width: 3px; height: 100%; background: var(--acento); border-radius: 1px; transform-origin: bottom; }
  :global([data-modo='moderno']) .eq i { animation: eq 900ms ease-in-out infinite alternate; }
  .eq i:nth-child(2) { animation-delay: -300ms; } .eq i:nth-child(3) { animation-delay: -600ms; }
  @keyframes eq { from { transform: scaleY(.3); } }
  .resumen { flex: none; display: flex; align-items: flex-end; justify-content: space-between; gap: 8px; padding: 0 4px; }
  .resumen > div { display: flex; flex-direction: column; }
  .sp-tarjeta { flex: none; display: flex; gap: 12px; align-items: center; padding: 10px; background: var(--superficie);
    border: 1px solid color-mix(in srgb, #1DB954 40%, transparent); border-radius: var(--radio-tarjeta); }
  .sp-tarjeta strong { margin-top: 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .chip { align-self: flex-start; font-size: 11.5px; font-weight: 650; padding: 1px 8px; border-radius: var(--radio-pildora); }
  .chip.sp { background: color-mix(in srgb, #1DB954 16%, transparent); color: #5fd88a; }
  .botones { flex: none; display: flex; gap: 8px; flex-wrap: wrap; }
</style>
