<script lang="ts">
  import CampoClave from './CampoClave.svelte';
  import { cerrarAfuera } from '../afuera';
  import { lleno } from '../rango';
  import { User, Mic, Monitor, Bell, Palette, Trash2, Check, X, Keyboard, Camera, MicOff, Headphones, Music, MessageSquare, AtSign, Volume2, Info, Play, Mouse, Plus, Radio } from '@lucide/svelte';
  import { atajos, guardarAtajo, capturar, ESC, BOTONES_MOUSE, type Accion } from '../atajos.svelte';
  import { voz, vistaPrevia, dispositivos, elegirEntrada, elegirSalida, cambiarSupresion, cambiarSupresionFuerte, cambiarGanancia, cambiarCalidad } from '../voz.svelte';
  import ConfigCamara from './ConfigCamara.svelte';
  import { probarNotificacion } from '../notificaciones.svelte';
  import { leerPrefs, guardarPrefs, CALIDADES, type Calidad, type ModoPrevia } from '../prefs';
  import { dbDePorcentaje, porcentajeDeDb } from '../ganancia';
  import MedidorMic from './MedidorMic.svelte';
  import Requisitos from './Requisitos.svelte';
  import Confirmar from './Confirmar.svelte';
  import { TEMAS, aplicarModo, aplicarTema, modoGuardado, temaGuardado, type Modo } from '../tema';
  import { formatoHora, cambiarFormatoHora } from '../hora.svelte';
  import { pb } from '../pb';
  import { bloquear, bloqueados } from '../amigos.svelte';
  import { pedirPermiso } from '../notifNavegador';
  import { esEscritorio, esWindows, esCelular } from '../plataforma.svelte';
  import { sesion, salir, mensajeError } from '../sesion.svelte';
  import { pedirCodigo, restablecer } from '../cuenta.svelte';
  import { errorClave, soloDigitos } from '../reglasCuenta';

  // Configuración de la app, por solapas como las del grupo.
  let { cerrar }: { cerrar: () => void } = $props();
  let d: HTMLDialogElement;
  let error = $state('');
  type Solapa = 'cuenta' | 'audio' | 'camara' | 'atajos' | 'transmision' | 'notificaciones' | 'apariencia';
  let solapa = $state<Solapa>('cuenta');
  let tema = $state(temaGuardado());
  let modo = $state<Modo>(modoGuardado());
  const MODOS = [['basico', 'Básico', 'Estático y liviano: sin animaciones ni brillos. Rinde más mientras jugás y transmitís.'],
    ['moderno', 'Moderno', 'Sombras, brillos en tu color y animaciones cortas. Para PCs con resto.']] as const;
  let lista = $state<Awaited<ReturnType<typeof dispositivos>>>({ entradas: [], salidas: [], camaras: [] });
  // El elegido puede no estar en la lista (es el mismo que el predeterminado, o no está conectado): se muestra Predeterminado.
  const visible = (l: { deviceId: string }[], id: string | undefined) => (id && l.some((x) => x.deviceId === id) ? id : 'default');
  const conPredeterminado = <T extends { deviceId: string }>(l: T[]) => (l.some((x) => x.deviceId === 'default') ? l : [{ deviceId: 'default', label: 'Predeterminado' }, ...l]);
  const prefs = $state(leerPrefs());
  let pctMic = $state(porcentajeDeDb(prefs.gananciaDb));
  let entrada = $state(prefs.entrada);
  $effect(() => { if (!d.open) d.showModal(); dispositivos().then((x) => (lista = x)).catch(() => (error = 'No se pudieron listar los dispositivos de audio.')); });
  // Atajos: solo en la app de escritorio (los ganchos de teclado y mouse son de Windows).
  const SOLAPAS = ([['cuenta', 'Cuenta', User], ['audio', 'Audio', Mic], ['camara', 'Cámara', Camera], ['atajos', 'Atajos', Keyboard], ['transmision', 'Transmisión', Monitor],
    ['notificaciones', 'Notificaciones', Bell], ['apariencia', 'Apariencia y rendimiento', Palette]] as const).filter(([id]) => id !== 'atajos' || esWindows);
  const ACCIONES = [['silenciar', 'Silenciarme', 'Prende o apaga tu micrófono.', MicOff], ['ensordecer', 'Ensordecerme', 'Deja de escuchar a la sala (y te silencia).', Headphones],
    ['hablar', 'Pulsar para hablar', 'Estando silenciado, te escuchan mientras la mantenés apretada.', Mic],
    ['musica', 'Pausar la música', 'Para toda la sala, si tenés permiso para manejar la cola.', Music]] as const satisfies readonly (readonly [Accion, string, string, unknown])[];
  // Asignando: la próxima tecla o botón del mouse que se apriete (Esc cancela). Otro clic en el mismo botón también.
  let asignando = $state<{ accion: Accion; cancelar: () => void } | null>(null);
  async function asignar(a: Accion, boton: HTMLButtonElement) {
    const antes = asignando;
    antes?.cancelar();
    if (antes?.accion === a) return;
    boton.blur(); // si no, un Espacio o Enter apretado para asignar vuelve a tocar el botón
    const c = capturar();
    asignando = { accion: a, cancelar: c.cancelar };
    const t = await c.tecla;
    if (asignando?.cancelar !== c.cancelar) return;
    asignando = null;
    if (t && t.codigo !== ESC) guardarAtajo(a, t);
  }
  $effect(() => () => asignando?.cancelar());

  const u = $derived(sesion.usuario);
  let ocupado = $state(false);
  async function hacer(f: () => Promise<unknown>) {
    error = ''; ocupado = true;
    try { await f(); } catch (e) { error = mensajeError(e); } finally { ocupado = false; }
  }

  // Cambiar la contraseña con un código por mail (sirve también para quien entró con Google y nunca puso una).
  let clave = $state<'nada' | 'codigo' | 'lista'>('nada');
  let codigo = $state('');
  let nueva = $state('');
  let repetida = $state('');
  const pedir = () => hacer(async () => { await pedirCodigo(u!.email, 'restablecer'); clave = 'codigo'; });
  function guardarClave(e: SubmitEvent) {
    e.preventDefault();
    error = errorClave(nueva) || (nueva !== repetida ? 'Las contraseñas no coinciden.' : '');
    if (error) return;
    const email = u!.email;
    hacer(async () => {
      await restablecer(email, codigo, nueva);
      await pb.collection('users').authWithPassword(email, nueva); // la contraseña nueva cierra las sesiones abiertas
      clave = 'lista'; codigo = nueva = repetida = '';
    });
  }

  // Web: el permiso del navegador se pide al prender el interruptor (con el toque del usuario).
  let permisoNotif = $state(!esEscritorio && typeof Notification !== 'undefined' ? Notification.permission : 'granted');
  async function cambiarNotificaciones(caja: HTMLInputElement) {
    guardarPrefs({ notificaciones: caja.checked });
    if (!caja.checked || esEscritorio) return;
    const r = await pedirPermiso();
    permisoNotif = r === 'sin-soporte' ? 'denied' : r;
  }
  // Transmisión: la calidad con la que arranca (y, transmitiendo, la cambia en vivo) y cómo se ve uno mismo.
  let calidad = $state(prefs.calidad);
  const CALIDADES_UI: [Calidad, string, string][] = [['720p30', 'Liviana', 'Internet lenta o PC justa.'], ['720p60', 'Fluida', 'Juegos con poca subida.'],
    ['1080p30', 'Nítida', 'Textos, código, películas.'], ['1080p60', 'Máxima', 'Juegos. Pide buena subida.']];
  function elegirCalidad(c: Calidad) {
    calidad = c;
    guardarPrefs({ calidad: c });
    if (voz.transmitiendo && voz.calidadEnVivo) void cambiarCalidad(c);
  }
  const PREVIAS: [ModoPrevia, string, string][] = [['grande', 'Grande, como las demás', 'Una transmisión más en la sala.'],
    ['chica', 'Chica, abajo', 'Un recuadro abajo de las tarjetas.'], ['oculta', 'Oculta', 'No te ves; los demás sí.']];
  let avisoCorte = $state(prefs.avisoCorte);
  let desactivar = $state(false);
  let listaBloqueados = $state(bloqueados());
  let borrar = $state<0 | 1 | 2>(0);
  let escrito = $state('');
</script>

<dialog class="config" bind:this={d} oncancel={(e) => { if (asignando) e.preventDefault(); else cerrar(); }} onclose={cerrar} use:cerrarAfuera>
  <div class="cabecera-modal"><h2>Configuración</h2><button class="icono cerrar-modal" aria-label="Cerrar" title="Cerrar (Esc)" onclick={() => d.close()}><X size={20} strokeWidth={1.75} /></button></div>
  <div class="solapas" role="tablist">
    {#each SOLAPAS as [id, texto, Icono] (id)}
      <button role="tab" class="plano" aria-selected={solapa === id} onclick={() => { solapa = id; error = ''; }}><Icono size={16} strokeWidth={1.75} />{texto}</button>
    {/each}
  </div>
  {#if error}<p role="alert">{error}</p>{/if}

  {#if solapa === 'cuenta' && u}
    <section>
      <h3>Información de la cuenta</h3>
      <dl>
        <dt>Usuario</dt><dd>@{u.username}</dd>
        <dt>Correo electrónico</dt><dd>{u.email}</dd>
        <dt>Teléfono</dt><dd class="pronto">Próximamente</dd>
      </dl>
    </section>
    <section>
      <h3>Contraseña y seguridad</h3>
      {#if clave === 'codigo'}
        <form onsubmit={guardarClave}>
          <label>Código que te llegó a {u.email}
            <input value={codigo} inputmode="numeric" autocomplete="one-time-code" required oninput={(e) => (codigo = e.currentTarget.value = soloDigitos(e.currentTarget.value))} /></label>
          <label>Contraseña nueva <CampoClave bind:value={nueva} autocomplete="new-password" /></label>
          <Requisitos clave={nueva} />
          <label>Repetí la contraseña <CampoClave bind:value={repetida} autocomplete="new-password" /></label>
          <div class="fila"><button type="submit" disabled={ocupado}>Guardar contraseña</button><button type="button" class="plano" onclick={() => (clave = 'nada')}>Cancelar</button></div>
        </form>
      {:else}
        <div class="fila"><button disabled={ocupado} onclick={pedir}>Cambiar contraseña</button>{#if clave === 'lista'}<span class="ok">Contraseña cambiada.</span>{/if}</div>
      {/if}
      <div class="item"><span>Dispositivos con la sesión iniciada</span><span class="pronto">Próximamente</span></div>
    </section>
    <section>
      <h3>Personas bloqueadas</h3>
      {#await listaBloqueados}<small>Cargando…</small>
      {:then lista}
        {#each lista as b (b.id)}
          <div class="item"><span>{b.name} <small>@{b.username}</small></span>
            <button onclick={() => hacer(async () => { await bloquear(b.id, false); listaBloqueados = bloqueados(); })}>Desbloquear</button></div>
        {:else}<small>No bloqueaste a nadie.</small>{/each}
      {:catch}<small>No se pudo cargar la lista.</small>{/await}
    </section>
    <section class="peligroso">
      <h3>Desactivar o borrar la cuenta</h3>
      <div class="item"><span>Desactivar la cuenta<small>Te ven desconectado y se cierra la sesión en todos lados. Volvés a activarla entrando de nuevo.</small></span>
        <button onclick={() => (desactivar = true)}>Desactivar</button></div>
      <div class="item"><span>Borrar la cuenta<small>Se borra para siempre, junto con los grupos que creaste.</small></span>
        {#if borrar === 0}<button class="peligro" onclick={() => (borrar = 1)}><Trash2 size={15} strokeWidth={1.75} />Borrar</button>{/if}</div>
      {#if borrar === 1}
        <p>¿Seguro? No se puede recuperar.</p>
        <div class="fila"><button class="peligro" onclick={() => (borrar = 2)}>Sí, quiero borrarla</button><button class="plano" onclick={() => (borrar = 0)}>No</button></div>
      {:else if borrar === 2}
        <label>Escribí <strong>{u.username}</strong> para confirmar <input bind:value={escrito} autocomplete="off" /></label>
        <div class="fila">
          <button class="peligro" disabled={escrito !== u.username || ocupado} onclick={() => hacer(async () => { await pb.collection('users').delete(u.id); salir(); })}>Borrar para siempre</button>
          <button class="plano" onclick={() => { borrar = 0; escrito = ''; }}>Cancelar</button>
        </div>
      {/if}
    </section>
    {#if desactivar}<Confirmar texto="¿Desactivar tu cuenta? Se cierra la sesión en todos tus dispositivos." cancelar={() => (desactivar = false)}
      confirmar={() => { desactivar = false; hacer(async () => { await pb.send('/api/cuenta/desactivar', { method: 'POST' }); salir(); }); }} />{/if}

  {:else if solapa === 'audio'}
    <section>
      <label>Entrada
        <select value={visible(lista.entradas, prefs.entrada)} onchange={(e) => { entrada = e.currentTarget.value; elegirEntrada(entrada); }}>
          {#each conPredeterminado(lista.entradas) as x (x.deviceId)}<option value={x.deviceId}>{x.label || 'Micrófono'}</option>{/each}
        </select>
      </label>
      <label>Salida
        <select value={visible(lista.salidas, prefs.salida)} onchange={(e) => elegirSalida(e.currentTarget.value)}>
          {#each conPredeterminado(lista.salidas) as x (x.deviceId)}<option value={x.deviceId}>{x.label || 'Altavoz'}</option>{/each}
        </select>
      </label>
      <label class="casilla"><input type="checkbox" class="switch" checked={voz.supresion} onchange={(e) => cambiarSupresion(e.currentTarget.checked)} /> Supresión de ruido</label>
      <!-- Normal = RNNoise (por defecto). Fuerte = DeepFilterNet: saca más ruido pero usa más el procesador. En el celular va
           el filtro del teléfono, así que no se ofrece. -->
      {#if voz.supresion && !esCelular}
        <div class="modo-ruido" role="radiogroup" aria-label="Intensidad de la supresión de ruido">
          <label title="Saca el ruido de fondo común y casi no usa el procesador."><input type="radio" name="ruido" checked={!voz.supresionFuerte} onchange={() => cambiarSupresionFuerte(false)} /> Normal</label>
          <label title="Saca mucho más ruido (teclado, ventilador, calle), pero usa bastante más el procesador. Si notás la PC más lenta o el juego se traba, volvé a Normal."><input type="radio" name="ruido" checked={voz.supresionFuerte} onchange={() => cambiarSupresionFuerte(true)} /> Fuerte <small>· usa más el procesador</small></label>
        </div>
      {/if}
      <!-- En el celular el micrófono va sin procesador (ver opcionesMic en voz.svelte.ts): no hay ganancia que ajustar. -->
      {#if !esCelular}
        <label>Volumen del micrófono: <span class="num">{pctMic}%</span>
          <input type="range" min="0" max="100" step="1" bind:value={pctMic} style={lleno(pctMic, 0, 100)} oninput={() => cambiarGanancia(dbDePorcentaje(pctMic))} />
        </label>
      {/if}
      <MedidorMic {entrada} gananciaDb={esCelular ? 0 : dbDePorcentaje(pctMic)} />
    </section>

  {:else if solapa === 'camara'}
    <ConfigCamara />

  {:else if solapa === 'atajos'}
    <section>
      <p class="aviso"><Info size={16} strokeWidth={1.75} /><span>Andan con la app atrás o en la bandeja, mientras estés en una sala de voz. Usá una tecla que no escribas
        (F13 a F24, Pausa, las del teclado numérico) o un botón del mouse. Con un juego abierto como administrador, Windows no los deja pasar.</span></p>
      <div class="filas">
        {#each ACCIONES as [id, texto, ayuda, Icono] (id)}
          {@const t = atajos[id]}
          <div class="fila-op"><span class="ic"><Icono size={18} strokeWidth={1.75} /></span><span class="txt">{texto}<small>{ayuda}</small></span>
            <span class="atajo">
              <button class="tecla" class:vacia={!t} class:esperando={asignando?.accion === id} onclick={(e) => asignar(id, e.currentTarget)}>
                {#if asignando?.accion === id}Apretá una tecla o botón…
                {:else if !t}<Plus size={14} strokeWidth={2} />Asignar atajo
                {:else if t.codigo >= BOTONES_MOUSE}<Mouse size={15} strokeWidth={1.75} />{t.nombre}
                {:else}<Keyboard size={15} strokeWidth={1.75} /><kbd>{t.nombre}</kbd>{/if}</button>
              <!-- La ✕ siempre ocupa su lugar (escondida si no hay atajo): si no, al asignar uno el botón se corría. -->
              <button class="icono" class:sin={!t || asignando?.accion === id} aria-label={`Quitar el atajo de ${texto}`} title="Quitar" onclick={() => guardarAtajo(id, null)}><X size={16} strokeWidth={1.75} /></button>
            </span></div>
        {/each}
      </div>
    </section>

  {:else if solapa === 'transmision'}
    <section>
      <h3>Calidad de la pantalla</h3>
      <div class="cartas cuatro" role="radiogroup" aria-label="Calidad de la pantalla">
        {#each CALIDADES_UI as [c, nombre, texto] (c)}
          <button class="plano modo calidad" role="radio" aria-checked={calidad === c} onclick={() => elegirCalidad(c)}>
            <strong>{CALIDADES[c].alto}p</strong><span class="fps num">{CALIDADES[c].fps} fps · {nombre}</span><small>{texto}</small>
            {#if calidad === c}<span class="tilde"><Check size={14} strokeWidth={2.5} /></span>{/if}
          </button>
        {/each}
      </div>
    </section>
    <section>
      <h3>Tu vista previa</h3>
      <div class="cartas tres" role="radiogroup" aria-label="Tu vista previa">
        {#each PREVIAS as [m, nombre, texto] (m)}
          <button class="plano modo" role="radio" aria-checked={voz.previa === m} onclick={() => vistaPrevia(m)}>
            <span class="mini-previa {m}" aria-hidden="true"><span></span><span></span></span>
            <strong>{nombre}</strong><small>{texto}</small>
            {#if voz.previa === m}<span class="tilde"><Check size={14} strokeWidth={2.5} /></span>{/if}
          </button>
        {/each}
      </div>
      <div class="filas">
        <label class="fila-op"><span class="ic"><Radio size={18} strokeWidth={1.75} /></span><span class="txt">Avisarme si se corta<small>Suenan dos notas que bajan si tu transmisión se cae sin que la cortes.</small></span>
          <input type="checkbox" class="switch" bind:checked={avisoCorte} onchange={() => guardarPrefs({ avisoCorte })} /></label>
      </div>
    </section>

  {:else if solapa === 'notificaciones'}
    <section class="notifs">
      <div class="col">
        <label class="fila-op permiso"><span class="ic"><Bell size={18} strokeWidth={1.75} /></span>
          <span class="txt">Notificaciones de escritorio {#if prefs.notificaciones}<span class="pill" class:mal={permisoNotif === 'denied'}>{permisoNotif === 'denied' ? 'Bloqueadas' : 'Permitidas'}</span>{/if}
            <small>{permisoNotif === 'denied' ? 'Bloqueadas en el navegador: habilitalas desde el candado de la barra de direcciones.' : 'Te avisan aunque Thunderop esté minimizada.'}</small></span>
          <input type="checkbox" class="switch" checked={prefs.notificaciones} onchange={(e) => { prefs.notificaciones = e.currentTarget.checked; void cambiarNotificaciones(e.currentTarget); }} /></label>
        <h3>Qué te avisa</h3>
        <div class="filas">
          <label class="fila-op"><span class="ic"><MessageSquare size={18} strokeWidth={1.75} /></span><span class="txt">Mensajes nuevos<small>En los chats de tus grupos y en los privados.</small></span>
            <input type="checkbox" class="switch" checked={prefs.avisoMensajes} onchange={(e) => guardarPrefs({ avisoMensajes: e.currentTarget.checked })} /></label>
          <label class="fila-op"><span class="ic"><AtSign size={18} strokeWidth={1.75} /></span><span class="txt">Cuando me mencionan con @<small>Aunque tengas silenciado ese chat.</small></span>
            <input type="checkbox" class="switch" checked={prefs.avisoMenciones} onchange={(e) => guardarPrefs({ avisoMenciones: e.currentTarget.checked })} /></label>
          <label class="fila-op"><span class="ic"><Volume2 size={18} strokeWidth={1.75} /></span><span class="txt">Con sonido<small>Un aviso cortito al llegar.</small></span>
            <input type="checkbox" class="switch" checked={prefs.sonidoMensajes} onchange={(e) => guardarPrefs({ sonidoMensajes: e.currentTarget.checked })} /></label>
        </div>
      </div>
      <div class="col">
        <h3>Así se ve</h3>
        <div class="ejemplo" aria-hidden="true"><span class="av"></span><span><strong>Lauta · #general</strong><span>@{u?.username ?? 'vos'} ¿te sumás a una?</span><small>Thunderop · ahora</small></span></div>
        <button onclick={() => void probarNotificacion()}><Play size={15} strokeWidth={1.75} />Probar una notificación</button>
      </div>
    </section>

  {:else if solapa === 'apariencia'}
    <section>
      <h3>Modo visual</h3>
      <div class="modos" role="radiogroup" aria-label="Modo visual">
        {#each MODOS as [id, nombre, texto] (id)}
          <button class="plano modo {id}" role="radio" aria-checked={modo === id} onclick={() => { modo = id; aplicarModo(id); }}>
            <span class="mini" aria-hidden="true"><span></span><span></span><span></span></span>
            <strong>{nombre}</strong><small>{texto}</small>
            {#if modo === id}<span class="tilde"><Check size={14} strokeWidth={2.5} /></span>{/if}
          </button>
        {/each}
      </div>
    </section>
    <section>
      <h3>Color de la app</h3>
      <div class="temas" role="radiogroup" aria-label="Color de la app">
        {#each TEMAS as t (t.id)}
          <button class="plano tema" role="radio" aria-checked={tema === t.id} onclick={() => { tema = t.id; aplicarTema(t.id); }}>
            <span class="muestra" style="--c:{t.color}"><span></span></span>{t.nombre}</button>
        {/each}
      </div>
    </section>
    <section>
      <div class="item"><span>Idioma</span><span class="pronto">Español · otros próximamente</span></div>
      <div class="item"><span>Formato de hora</span>
        <span class="opciones" role="radiogroup" aria-label="Formato de hora">
          <button class="plano" role="radio" aria-checked={formatoHora.h24} onclick={() => cambiarFormatoHora(true)}>24 h</button>
          <button class="plano" role="radio" aria-checked={!formatoHora.h24} onclick={() => cambiarFormatoHora(false)}>12 h</button>
        </span></div>
      <div class="item"><span>Movimiento</span><span class="pronto">Si en Windows desactivás «Efectos de animación», el modo Moderno deja de animar.</span></div>
    </section>
  {/if}
  <!-- Todo se guarda al cambiarlo; el botón confirma y cierra (lo pidieron para quedarse tranquilos). -->
  <div class="pie-modal"><button class="primario" onclick={() => d.close()}>Guardar</button></div>
</dialog>

<style>
  .modo-ruido { display: flex; gap: 16px; margin: -4px 0 4px 36px; font-size: 13px; }
  .modo-ruido label { display: inline-flex; flex-direction: row; align-items: center; gap: 6px; color: var(--texto); cursor: help; }
  .modo-ruido small { color: var(--tenue); }
  h3 { margin: 0; }
  .pie-modal { position: sticky; bottom: -24px; display: flex; justify-content: flex-end; margin: auto -24px -24px; padding: 10px 24px 12px;
    background: var(--panel); border-top: 1px solid var(--borde); }
  @media (max-width: 768px) { .pie-modal { bottom: calc(-16px - env(safe-area-inset-bottom)); margin: auto -16px calc(-16px - env(safe-area-inset-bottom)); padding: 12px 16px calc(12px + env(safe-area-inset-bottom)); } }
  section { display: flex; flex-direction: column; gap: 12px; }
  form { display: flex; flex-direction: column; gap: 10px; max-width: 360px; }
  .casilla { flex-direction: row; flex-wrap: wrap; align-items: center; gap: 8px; }
  small { display: block; color: var(--tenue); font-size: 12px; margin-top: 2px; }
  input[type='range'] { padding: 0; background: none; }
  dl { display: grid; grid-template-columns: max-content 1fr; gap: 8px 24px; margin: 0; }
  dt { color: var(--tenue); }
  dd { margin: 0; user-select: text; }
  .pronto { color: var(--apagado); font-size: 13px; }
  .ok { color: var(--ok); font-size: 13px; }
  .item { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
  .peligroso { border: 1px solid var(--peligro); border-radius: var(--radio-tarjeta); padding: 16px; }
  .peligroso h3 { color: var(--peligro); }
  .peligroso p { margin: 0; color: var(--tenue); font-size: 13px; }
  .temas { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: 12px; }
  .tema { flex-direction: column; gap: 6px; padding: 8px; color: var(--texto); font-size: 13px; }
  .tema:hover:not(:disabled) { background: none; }
  .muestra { position: relative; width: 100%; height: 52px; border-radius: var(--radio-menu);
    background: linear-gradient(135deg, color-mix(in srgb, var(--c) 85%, #fff), color-mix(in srgb, var(--c) 70%, #000)); }
  .muestra span { position: absolute; inset: auto 8px 8px 8px; height: 30%; border-radius: 4px; background: rgb(0 0 0 / .28); }
  .tema[aria-checked='true'] .muestra { outline: 2px solid var(--texto); outline-offset: 3px; }
  :global([data-modo='moderno']) .muestra { transition: transform 180ms var(--curva-salida); }
  :global([data-modo='moderno']) .tema:hover .muestra { transform: translateY(-2px); }
  .modos { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .modo { position: relative; flex-direction: column; align-items: stretch; gap: 4px; padding: 12px; text-align: left; white-space: normal;
    background: var(--superficie); border: 1px solid var(--borde); border-radius: var(--radio-tarjeta); }
  .modo:hover:not(:disabled) { background: var(--superficie); border-color: var(--borde-fuerte); }
  .modo[aria-checked='true'] { border-color: var(--acento); box-shadow: 0 0 0 1px var(--acento), var(--brillo); }
  .modo strong { font-size: 14.5px; font-weight: 650; color: var(--texto); margin-top: 8px; }
  .modo small { font-size: 12.5px; line-height: 1.4; }
  .mini { display: grid; grid-template-columns: 28% 1fr; grid-template-rows: 1fr 30%; gap: 6px; height: 80px; padding: 8px;
    background: var(--hondo); border-radius: var(--radio-menu); }
  .mini span { background: var(--panel); border-radius: 4px; }
  .mini span:first-child { grid-row: 1 / 3; }
  .mini span:last-child { background: var(--acento-medio); }
  .moderno .mini span { box-shadow: 0 4px 12px rgb(0 0 0 / .5); }
  .moderno .mini span:last-child { background: var(--acento); box-shadow: 0 0 14px -2px var(--acento-brillo); }
  .tilde { position: absolute; top: 8px; right: 8px; display: grid; place-items: center; width: 22px; height: 22px;
    border-radius: 50%; background: var(--acento); color: var(--sobre-acento); }
  :global([data-modo='moderno']) .tilde { animation: pop 260ms var(--curva-resorte); }
  @keyframes pop { from { transform: scale(.5); opacity: 0; } }
  .opciones { display: flex; gap: 4px; }
  /* Filas con ícono, texto y control (atajos, transmisión, notificaciones). */
  .filas { display: flex; flex-direction: column; background: var(--superficie); border: 1px solid var(--borde); border-radius: var(--radio-tarjeta); }
  .fila-op { display: flex; flex-direction: row; align-items: center; gap: 14px; padding: 12px 14px; color: var(--texto); font-weight: 600; }
  .filas > .fila-op + .fila-op { border-top: 1px solid var(--borde); }
  .fila-op .txt { flex: 1; min-width: 0; }
  .fila-op small { font-weight: 450; }
  .ic { display: grid; place-items: center; flex: none; width: 38px; height: 38px; border-radius: var(--radio-tarjeta); background: var(--acento-suave); color: var(--acento-texto); }
  .aviso { display: flex; gap: 10px; margin: 0; padding: 12px 14px; color: var(--tenue); font-size: 13px; line-height: 1.5; background: var(--hondo); border: 1px solid var(--borde); border-radius: var(--radio-tarjeta); }
  .aviso :global(svg) { flex: none; margin-top: 2px; color: var(--acento-texto); }
  .atajo { display: flex; align-items: center; gap: 4px; flex: none; }
  /* Como una tecla de verdad. Ancho fijo: con nombres largos ("Botón lateral de atrás") quedaban de distinto ancho. */
  .tecla { width: 230px; justify-content: center; gap: 8px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 650;
    background: linear-gradient(var(--elevado-2), var(--elevado)); border: 1px solid var(--borde-fuerte); box-shadow: inset 0 -3px 0 rgb(0 0 0 / .35); }
  .tecla kbd { font: inherit; font-size: 12px; padding: 1px 7px; border-radius: 5px; background: var(--hover-fuerte); border: 1px solid var(--borde-fuerte); }
  .tecla.vacia { background: none; box-shadow: none; border-style: dashed; color: var(--apagado); font-weight: 550; }
  .tecla.esperando { border-color: var(--acento); color: var(--acento-texto); box-shadow: 0 0 0 3px var(--acento-suave); }
  .atajo .sin { visibility: hidden; }
  .cartas { display: grid; gap: 10px; }
  .cuatro { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .tres { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  @media (max-width: 768px) { .cuatro { grid-template-columns: repeat(2, minmax(0, 1fr)); } .tres { grid-template-columns: minmax(0, 1fr); } }
  .calidad { justify-content: flex-start; }
  .modo.calidad strong { margin-top: 0; font-size: 17px; }
  .fps { font-size: 12px; font-weight: 600; color: var(--acento-texto); }
  .mini-previa { display: grid; gap: 4px; height: 64px; padding: 6px; background: var(--hondo); border-radius: var(--radio-menu); }
  .mini-previa span { background: var(--panel); border-radius: 3px; }
  .mini-previa span:last-child { background: var(--acento); }
  .mini-previa.grande { grid-template-columns: 1fr 1fr; }
  .mini-previa.chica { grid-template-rows: 1fr 30%; }
  .mini-previa.chica span:last-child { width: 40%; }
  .mini-previa.oculta span:last-child { display: none; }
  .notifs { display: grid; grid-template-columns: minmax(0, 1fr) 280px; gap: 20px; }
  @media (max-width: 768px) { .notifs { grid-template-columns: minmax(0, 1fr); } }
  .col { display: flex; flex-direction: column; gap: 12px; }
  .permiso { border: 1px solid color-mix(in srgb, var(--acento) 35%, transparent); border-radius: var(--radio-tarjeta);
    background: linear-gradient(120deg, color-mix(in srgb, var(--acento) 18%, var(--superficie)), var(--superficie)); }
  .pill { margin-left: 4px; padding: 1px 8px; border-radius: var(--radio-pildora); font-size: 11.5px; font-weight: 650; color: var(--ok); background: color-mix(in srgb, var(--ok) 16%, transparent); }
  .pill.mal { color: var(--ausente); background: color-mix(in srgb, var(--ausente) 16%, transparent); }
  .ejemplo { display: flex; gap: 10px; padding: 12px; border-radius: var(--radio-tarjeta); background: var(--elevado); border: 1px solid var(--borde-fuerte); box-shadow: var(--sombra-2); font-size: 13px; }
  .ejemplo .av { flex: none; width: 36px; height: 36px; border-radius: 50%; background: linear-gradient(135deg, #f59e0b, #ef4444); }
  .ejemplo > span:last-child { display: flex; flex-direction: column; min-width: 0; color: var(--tenue); }
  .ejemplo strong { color: var(--texto); }
  .ejemplo small { margin-top: 2px; color: var(--apagado); font-size: 11px; }
  .opciones button { padding: 4px 12px; border: 1px solid var(--borde); }
  .opciones [aria-checked='true'] { border-color: var(--acento); background: var(--acento-suave); }
</style>
