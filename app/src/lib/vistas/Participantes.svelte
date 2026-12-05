<script lang="ts">
  import Apodo from './Apodo.svelte';
  import EstadoVoz from './EstadoVoz.svelte';
  import { puedo } from '../permisos';
  import { mantener } from '../mantener';
  import { lleno } from '../rango';
  import type { RecordModel } from 'pocketbase';
  import { MicOff, HeadphoneOff, Monitor } from '@lucide/svelte';
  import { sesion, mensajeError } from '../sesion.svelte';
  import { echar, banear, salirDe, enVoz } from '../grupos.svelte';
  import { voz, volumen, bloquearVoz } from '../voz.svelte';
  import { leerPrefs } from '../prefs';
  import { abrirEnPunto } from '../menu';
  import { enLinea } from '../presencia.svelte';
  import { amigos, solicitarA } from '../amigos.svelte';
  import { privado } from '../privados.svelte';
  import Avatar from './Avatar.svelte';
  import Insignia from './Insignia.svelte';
  import TarjetaPerfil from './TarjetaPerfil.svelte';
  import Confirmar from './Confirmar.svelte';

  let { grupo }: { grupo: RecordModel } = $props();
  const miembros = $derived((grupo.expand?.members ?? []) as RecordModel[]);
  // Conectados arriba; el orden de cada mitad es el del grupo.
  const secciones = $derived([miembros.filter((m) => enLinea(m)), miembros.filter((m) => !enLinea(m))].filter((l) => l.length));
  /** En mi sala de voz: si habla, si transmite. */
  const enMiSala = (id: string) => (voz.grupoId === grupo.id ? voz.participantes.find((p) => p.id === id) : undefined);
  let vol = $state(100);
  let perfil = $state<HTMLDialogElement>();
  let viendo = $state<RecordModel | null>(null);
  const soyDueno = $derived(grupo.owner === sesion.usuario?.id);
  let aEchar = $state<RecordModel | null>(null);
  let aBanear = $state<RecordModel | null>(null);
  let error = $state('');
  let menu = $state<HTMLElement>();
  let elegido = $state<RecordModel | null>(null);

  /** Cómo está en la voz quien está en este grupo: mi sala por LiveKit, las otras por la presencia del servidor. */
  function estadoVoz(id: string): { silenciado: boolean; ensordecido: boolean; camara: boolean } {
    const mia = voz.grupoId === grupo.id ? voz.participantes.find((p) => p.id === id) : undefined;
    if (mia) return { silenciado: mia.silenciado, ensordecido: mia.ensordecido, camara: !!mia.camara };
    const p = enVoz.grupo === grupo.id ? Object.values(enVoz.salas).flat().find((x) => x.id === id) : undefined;
    return { silenciado: !!p?.silenciado, ensordecido: !!p?.ensordecido, camara: !!p?.camara };
  }
  /** Agregar amigo: no a uno mismo, ni a un amigo, ni con una solicitud en cualquier sentido. */
  const puedoAgregar = (id: string) => id !== sesion.usuario?.id
    && ![...amigos.lista.map((a) => a.usuario), ...amigos.recibidas.map((s) => s.usuario), ...amigos.enviadas.map((s) => s.usuario)].some((u) => u.id === id);
  // Echar, banear y devolver la voz: con el permiso, nunca al admin ni a uno mismo.
  const puedoEchar = (id: string) => puedo(grupo, sesion.usuario?.id, 'banear') && id !== grupo.owner && id !== sesion.usuario?.id;
  const puedoVoz = (id: string) => puedo(grupo, sesion.usuario?.id, 'bloquearVoz') && id !== grupo.owner && id !== sesion.usuario?.id;

  // Mantener apretado (celular) abre el mismo menú que el clic derecho, donde está el dedo.
  const enPunto = (clientX: number, clientY: number) => ({ clientX, clientY, preventDefault() {} }) as MouseEvent;
  function abrirMenu(e: MouseEvent, m: RecordModel) {
    e.preventDefault();
    elegido = m;
    vol = Math.round((leerPrefs().volumenes[m.id] ?? 1) * 100);
    void abrirEnPunto(menu, e.clientX, e.clientY);
  }
  async function hacer(f: () => Promise<unknown>) {
    menu?.hidePopover();
    error = '';
    try { const r = await f(); if (typeof r === 'string') error = r; } catch (e) { error = mensajeError(e); }
  }
</script>

<aside class="participantes">
  <h3>Participantes — {miembros.length}</h3>
  {#each secciones as lista, i (i)}
  <ul class:separada={i > 0}>
    {#each lista as m (m.id)}
      {@const p = enMiSala(m.id)}
      <li class:apagado={!enLinea(m)} oncontextmenu={(e) => abrirMenu(e, m)} use:mantener={(x, y) => abrirMenu(enPunto(x, y), m)}>
        <Avatar usuario={m} hablando={p?.hablando} />
        <div class="quien">
          <strong><Apodo nombre={m.name} fuente={m.fuente} /><Insignia usuario={m} dueno={m.id === grupo.owner} /></strong>
          {#if m.actividad || m.status}<small>{m.actividad || m.status}</small>{/if}
        </div>
        <span class="estados">
          <EstadoVoz {...estadoVoz(m.id)} tam={16} />
          {#if p?.transmite}<span class="vivo" aria-label="Compartiendo pantalla" title="Compartiendo pantalla"><Monitor size={16} strokeWidth={1.75} /></span>{/if}
        </span>
      </li>
    {/each}
  </ul>
  {/each}
  {#if !soyDueno}<button class="plano" onclick={() => hacer(() => salirDe(grupo.id))}>Salir del grupo</button>{/if}
  {#if error}<p role="alert">{error}</p>{/if}
</aside>

<!-- Menú del clic derecho (popover nativo: se cierra con Esc o tocando afuera). -->
<div popover bind:this={menu}>
  {#if elegido}
    {@const m = elegido}
    <button class="plano" onclick={() => { menu?.hidePopover(); viendo = m; perfil?.showModal(); }}>Ver perfil</button>
    {#if amigos.lista.some((a) => a.usuario.id === m.id)}<button class="plano" onclick={() => { menu?.hidePopover(); privado.con = amigos.lista.find((a) => a.usuario.id === m.id)!.usuario; }}>Enviar mensaje</button>{/if}
    {#if puedoAgregar(m.id)}<button class="plano" onclick={() => hacer(() => solicitarA(m.id))}>Agregar amigo</button>{/if}
    {#if m.id !== sesion.usuario?.id}
      <label class="vol">Volumen · {vol} %
        <input type="range" min="0" max="200" step="5" bind:value={vol} style={lleno(vol, 0, 200)} aria-label={`Volumen de ${m.name}`} oninput={() => volumen(m.id, vol / 100)} /></label>
    {/if}
    {#if puedoVoz(m.id) && ((grupo.bloqueados ?? []) as string[]).includes(m.id)}
      <hr /><button class="plano" onclick={() => { menu?.hidePopover(); hacer(() => bloquearVoz(grupo.id, m.id, false)); }}>Permitir volver a la voz</button>
    {/if}
    {#if puedoEchar(m.id)}<hr /><button class="plano peligro" onclick={() => { menu?.hidePopover(); aEchar = m; }}>Expulsar del grupo</button>
      <button class="plano peligro" onclick={() => { menu?.hidePopover(); aBanear = m; }}>Banear del grupo</button>{/if}
  {/if}
</div>

<dialog class="perfil" bind:this={perfil} onclose={() => (viendo = null)}>
  {#if viendo}
    <TarjetaPerfil u={viendo} dueno={viendo.id === grupo.owner} />
    <div class="pie-perfil"><small>{enLinea(viendo) ? 'En línea' : 'Desconectado'}</small><button onclick={() => perfil?.close()}>Cerrar</button></div>
  {/if}
</dialog>

{#if aBanear}
  <Confirmar texto={`¿Banear a ${aBanear.name}? Sale del grupo y no puede volver hasta que lo desbanees.`} cancelar={() => (aBanear = null)}
    confirmar={() => { const m = aBanear!; aBanear = null; hacer(() => banear(grupo.id, m.id, true)); }} />
{/if}
{#if aEchar}
  <Confirmar texto={`¿Expulsar a ${aEchar.name} del grupo?`} cancelar={() => (aEchar = null)}
    confirmar={() => { const m = aEchar!; aEchar = null; hacer(() => echar(grupo.id, m.id)); }} />
{/if}

<style>
  .participantes { background: var(--panel); padding: 8px 8px 16px; overflow-y: auto; border-left: 1px solid var(--borde); --anillo: var(--panel); }
  .separada { border-top: 1px solid var(--borde); margin-top: 8px; padding-top: 8px; }
  li { display: flex; align-items: center; gap: 12px; min-height: 44px; padding: 4px 8px; border-radius: var(--radio-menu); }
  li:hover { background: var(--hover); }
  .apagado :global(.caja) { opacity: .55; }
  .apagado strong { color: var(--tenue); }
  .quien { flex: 1; min-width: 0; display: flex; flex-direction: column; }
  .quien > * { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .quien strong { font-weight: 600; }
  .quien small { font-size: 12px; }
  .estados { display: flex; gap: 4px; color: var(--apagado); }
  .estados span { display: grid; }
  .estados .vivo { color: var(--ok); }
  [popover] { position: fixed; inset: auto; margin: 0; padding: 8px; min-width: 220px; flex-direction: column; gap: 2px;
    background: var(--elevado); color: var(--texto); border: 1px solid var(--borde-fuerte); border-radius: var(--radio-menu); box-shadow: var(--sombra-2); }
  [popover]:popover-open { display: flex; }
  [popover] button { justify-content: flex-start; }
  [popover] button:not(.peligro) { color: var(--texto); }
  [popover] hr { border: 0; border-top: 1px solid var(--borde); margin: 4px 0; width: 100%; }
  .vol { padding: 4px 8px; }
  .vol input { padding: 0; background: none; border: 0; }
  .perfil { width: min(320px, 94vw); padding: 12px; }
  .perfil[open] { display: flex; flex-direction: column; gap: 10px; }
  .pie-perfil { display: flex; align-items: center; justify-content: space-between; }
</style>
