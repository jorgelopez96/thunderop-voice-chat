<script lang="ts">
  import { Check, FlipHorizontal2 } from '@lucide/svelte';
  import { voz, dispositivos, elegirCamara, cambiarFondo, cambiarTono, cambiarEspejo, pistaCamara, pistaPruebaCam, abrirPruebaCamara, cerrarPruebaCamara, type Dispositivo } from '../voz.svelte';
  import { leerPrefs, guardarPrefs, FILTRO_TONO, type TonoCam, type EsquinaCam, type TamanoCam } from '../prefs';
  import { sesion } from '../sesion.svelte';
  import { esCelular } from '../plataforma.svelte';
  import { FONDOS } from './CamaraPrevia.svelte';
  import Video from './Video.svelte';

  // Configuración → Cámara: probarla (sin que nadie la vea) y dejar elegidos fondo, tono, espejo y dónde va al transmitir.
  // Con la cámara ya compartida se ve esa; si no, se abre una de prueba que se apaga al salir de la solapa.
  let error = $state('');
  $effect(() => {
    if (voz.camara) return;
    void abrirPruebaCamara().then((e) => (error = e ?? ''));
    return cerrarPruebaCamara;
  });
  const pista = $derived(voz.camara && sesion.usuario ? (void voz.participantes, pistaCamara(sesion.usuario.id)) : pistaPruebaCam());

  let camaras = $state<Dispositivo[]>([]);
  const prefs = leerPrefs();
  let camara = $state(prefs.camara ?? '');
  $effect(() => { void dispositivos().then((x) => { camaras = x.camaras; if (!x.camaras.some((c) => c.deviceId === camara)) camara = x.camaras[0]?.deviceId ?? ''; }); });

  let alEntrar = $state(prefs.camAlEntrar);
  let esquina = $state(prefs.camEsquina);
  let tamano = $state(prefs.camTamano);
  const FONDO_TEXTO: Record<string, string> = { no: 'Sin efecto', suave: 'Desenfoque suave', fuerte: 'Desenfoque fuerte' };
  const TONOS: [TonoCam, string][] = [['natural', 'Natural'], ['calido', 'Cálido'], ['frio', 'Frío'], ['byn', 'Blanco y negro']];
  const ESQUINAS: [EsquinaCam, string][] = [['ai', 'Arriba a la izquierda'], ['ad', 'Arriba a la derecha'], ['bi', 'Abajo a la izquierda'], ['bd', 'Abajo a la derecha']];
  const TAMANOS: [TamanoCam, string][] = [['chica', 'Chica'], ['mediana', 'Mediana'], ['grande', 'Grande']];
  const espejada = $derived(voz.espejoCam && !voz.camTrasera);
</script>

<section class="camara">
  <div class="izq">
    <div class="marco" style:--filtro={FILTRO_TONO[voz.tonoCam]}>
      {#if pista}<Video {pista} clase={espejada ? 'prueba espejo' : 'prueba'} etiqueta="Prueba de tu cámara" />
      {:else}<span class="estado">{error || 'Abriendo la cámara…'}</span>{/if}
      <span class="solo">{voz.camara ? 'Tu cámara compartida' : 'Solo vos ves esto'}</span>
      <button class="icono espejo-boton" class:on={voz.espejoCam} onclick={() => cambiarEspejo(!voz.espejoCam)} aria-pressed={voz.espejoCam}
        aria-label="Verme en espejo" title="Verme en espejo"><FlipHorizontal2 size={18} strokeWidth={1.75} /></button>
    </div>
    {#if camaras.length > 1 && !esCelular}
      <select value={camara} aria-label="Cámara" onchange={(e) => { camara = e.currentTarget.value; void elegirCamara(camara); }}>
        {#each camaras as c, i (c.deviceId)}<option value={c.deviceId}>{c.label || `Cámara ${i + 1}`}</option>{/each}
      </select>
    {/if}
    <div class="filas">
      <label class="fila-op"><span class="txt">Verme en espejo<small>Como en un espejo. A los demás les llega derecha.</small></span>
        <input type="checkbox" class="switch" checked={voz.espejoCam} onchange={(e) => cambiarEspejo(e.currentTarget.checked)} /></label>
      <label class="fila-op"><span class="txt">Prender la cámara al entrar<small>Igual te muestra la vista previa antes de compartirla.</small></span>
        <input type="checkbox" class="switch" bind:checked={alEntrar} onchange={() => guardarPrefs({ camAlEntrar: alEntrar })} /></label>
    </div>
  </div>

  <div class="der">
    <h3>Fondo</h3>
    <div class="cartas tres" role="radiogroup" aria-label="Fondo">
      {#each FONDOS as f (f.valor)}
        <button class="plano carta" role="radio" aria-checked={voz.fondoCam === f.valor} disabled={!voz.fondoSoportado && f.valor !== 'no'} onclick={() => cambiarFondo(f.valor)}>
          {#if voz.fondoCam === f.valor}<span class="tilde"><Check size={12} strokeWidth={3} /></span>{/if}
          <span class="dibujo {f.valor}" aria-hidden="true"><span class="fondo"></span><span class="persona"></span></span>{FONDO_TEXTO[f.valor]}</button>
      {/each}
    </div>
    {#if !voz.fondoSoportado}<small class="nota">Tu equipo no permite difuminar el fondo.</small>{/if}

    <h3>Tono</h3>
    <div class="tonos" role="radiogroup" aria-label="Tono">
      {#each TONOS as [t, nombre] (t)}
        <button class="plano tono" role="radio" aria-checked={voz.tonoCam === t} onclick={() => cambiarTono(t)}><span class="bola {t}"></span>{nombre}</button>
      {/each}
    </div>

    {#if !esCelular}
      <h3>Cámara sobre tu pantalla</h3>
      <div class="sobre">
        <div class="esquinas" role="radiogroup" aria-label="Esquina de la cámara al transmitir">
          {#each ESQUINAS as [e, nombre] (e)}
            <button class="plano esquina {e}" role="radio" aria-checked={esquina === e} aria-label={nombre} title={nombre}
              onclick={() => { esquina = e; guardarPrefs({ camEsquina: e }); }}></button>
          {/each}
          <span aria-hidden="true">Tu pantalla</span>
        </div>
        <div>
          <small class="nota">Dónde arranca cuando transmitís la pantalla con cámara. Después la seguís moviendo con el mouse.</small>
          <div class="segmentos" role="radiogroup" aria-label="Tamaño de la cámara al transmitir">
            {#each TAMANOS as [t, nombre] (t)}
              <button class="plano" role="radio" aria-checked={tamano === t} onclick={() => { tamano = t; guardarPrefs({ camTamano: t }); }}>{nombre}</button>
            {/each}
          </div>
        </div>
      </div>
    {/if}
  </div>
</section>

<style>
  .camara { display: grid; grid-template-columns: minmax(0, 300px) minmax(0, 1fr); gap: 20px; }
  @media (max-width: 768px) { .camara { grid-template-columns: minmax(0, 1fr); } }
  .izq, .der { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
  h3 { margin: 4px 0 -2px; }
  .marco { position: relative; aspect-ratio: 16 / 9; border-radius: var(--radio-tarjeta); overflow: hidden; background: #000; }
  .marco :global(video.prueba) { width: 100%; height: 100%; object-fit: cover; display: block; filter: var(--filtro, none); }
  .marco :global(video.prueba.espejo) { scale: -1 1; }
  .estado { position: absolute; inset: 0; display: grid; place-items: center; padding: 12px; text-align: center; color: #fff; font-size: 13px; }
  .solo { position: absolute; left: 10px; top: 10px; padding: 2px 9px; border-radius: 999px; font-size: 11.5px; font-weight: 600; color: #fff; background: rgb(0 0 0 / .6); }
  .espejo-boton { position: absolute; right: 10px; bottom: 10px; width: 34px; height: 34px; min-height: 0; padding: 0; border-radius: 50%; color: #fff; background: rgb(0 0 0 / .6); }
  .espejo-boton.on { background: var(--acento); color: var(--sobre-acento); }
  .filas { display: flex; flex-direction: column; background: var(--superficie); border: 1px solid var(--borde); border-radius: var(--radio-tarjeta); }
  .fila-op { flex-direction: row; align-items: center; gap: 12px; padding: 12px 14px; color: var(--texto); font-weight: 600; }
  .fila-op + .fila-op { border-top: 1px solid var(--borde); }
  .txt { flex: 1; min-width: 0; }
  small { display: block; color: var(--tenue); font-size: 12.5px; font-weight: 450; margin-top: 2px; }
  .nota { margin: 0; }
  .cartas { display: grid; gap: 10px; }
  .tres { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .carta { position: relative; flex-direction: column; align-items: stretch; gap: 6px; padding: 8px; text-align: left; white-space: normal; font-size: 13px; font-weight: 600;
    color: var(--texto); background: var(--superficie); border: 1px solid var(--borde); border-radius: var(--radio-tarjeta); }
  .carta:hover:not(:disabled) { background: var(--superficie); border-color: var(--borde-fuerte); }
  .carta[aria-checked='true'] { border-color: var(--acento); box-shadow: 0 0 0 1px var(--acento), var(--brillo); }
  .tilde { position: absolute; top: 6px; right: 6px; z-index: 1; display: grid; place-items: center; width: 20px; height: 20px; border-radius: 50%;
    background: var(--acento); color: var(--sobre-acento); }
  /* Dibujito de cada fondo (no es la cámara: tres videos más serían mucho). */
  .dibujo { position: relative; aspect-ratio: 16 / 10; border-radius: var(--radio-menu); overflow: hidden; }
  .dibujo .fondo { position: absolute; inset: -8px; background: radial-gradient(circle at 80% 25%, #e9c46a 0 8%, transparent 9%),
    linear-gradient(90deg, transparent 12%, #7d6b9e 12% 30%, transparent 30%), linear-gradient(180deg, #3a4566 0 45%, #5a4b3e 45% 50%, #2b3048 50%); }
  .dibujo.suave .fondo { filter: blur(3px); }
  .dibujo.fuerte .fondo { filter: blur(7px); }
  .dibujo .persona { position: absolute; left: 50%; bottom: -6%; width: 44%; height: 80%; translate: -50% 0;
    background: radial-gradient(circle at 50% 22%, #e0b49a 0 19%, transparent 20%), radial-gradient(ellipse at 50% 100%, var(--acento) 0 48%, transparent 49%); }
  .tonos { display: flex; flex-wrap: wrap; gap: 8px; }
  .tono { gap: 8px; padding: 4px 12px 4px 4px; border-radius: var(--radio-pildora); color: var(--texto); background: var(--superficie); border: 1px solid var(--borde); font-size: 13px; }
  .tono[aria-checked='true'] { border-color: var(--acento); background: var(--acento-suave); }
  .bola { width: 22px; height: 22px; border-radius: 50%; }
  .bola.natural { background: linear-gradient(135deg, #e0b49a, #5b5fd6); }
  .bola.calido { background: linear-gradient(135deg, #f6c177, #c2410c); }
  .bola.frio { background: linear-gradient(135deg, #93c5fd, #1e40af); }
  .bola.byn { background: linear-gradient(135deg, #e5e7eb, #374151); }
  .sobre { display: grid; grid-template-columns: 190px minmax(0, 1fr); gap: 14px; align-items: center; }
  .sobre > div { display: flex; flex-direction: column; gap: 8px; }
  .esquinas { position: relative; aspect-ratio: 16 / 9; border-radius: var(--radio-tarjeta); background: var(--hondo); border: 1px solid var(--borde); }
  .esquinas > span { position: absolute; inset: 0; display: grid; place-items: center; color: var(--apagado); font-size: 12px; pointer-events: none; }
  .esquina { position: absolute; width: 27%; aspect-ratio: 16 / 9; min-height: 0; padding: 0; border-radius: 5px; border: 1.5px dashed var(--borde-fuerte); }
  .esquina[aria-checked='true'] { border: 2px solid var(--acento); background: var(--acento); box-shadow: var(--brillo); }
  .ai { left: 6px; top: 6px; } .ad { right: 6px; top: 6px; } .bi { left: 6px; bottom: 6px; } .bd { right: 6px; bottom: 6px; }
  .segmentos { display: inline-flex; align-self: flex-start; padding: 3px; gap: 2px; border-radius: var(--radio); background: var(--hondo); border: 1px solid var(--borde); }
  .segmentos button { min-height: 0; padding: 5px 12px; font-size: 13px; color: var(--tenue); }
  .segmentos [aria-checked='true'] { background: var(--elevado-2); color: var(--texto); }
</style>
