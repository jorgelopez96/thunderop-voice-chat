import { describe, it, expect, vi, beforeEach } from 'vitest';

// Pulsar para hablar y los atajos de alternar, con la app y la voz de mentira.
const h = vi.hoisted(() => ({ voz: { salaId: 'sala' as string | null, muteado: true, ensordecido: false }, musica: { actual: {} as object | null, pausado: false }, puedeCola: true, oyente: null as null | ((e: { payload: { codigo: number; abajo: boolean } }) => void),
  capturado: null as null | ((e: { payload: { codigo: number; nombre: string } }) => void), ultimoMs: 0, llamados: [] as string[] }));
vi.mock('@tauri-apps/api/core', () => ({ isTauri: () => true, invoke: vi.fn(async (cmd: string) => {
  h.llamados.push(cmd);
  if (cmd === 'atajos_estado') return { puesto: true, error: 0, ultimoMs: h.ultimoMs };
}) }));
vi.mock('./plataforma.svelte', async (original) => ({ ...(await original<typeof import('./plataforma.svelte')>()), esWindows: true }));
vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn(async (_: string, f: typeof h.oyente) => { h.oyente = f; return () => {}; }),
  once: vi.fn(async (_: string, f: typeof h.capturado) => { h.capturado = f; return () => {}; }),
}));
vi.mock('./voz.svelte', () => ({
  voz: h.voz,
  alternarMute: vi.fn(async () => { h.voz.muteado = !h.voz.muteado; }),
  ensordecer: vi.fn(async (si: boolean) => { h.voz.ensordecido = si; }),
}));
vi.mock('./musica/musica.svelte', () => ({
  musica: h.musica, pausar: vi.fn(async () => { h.musica.pausado = true; }), reanudar: vi.fn(async () => { h.musica.pausado = false; }),
}));
vi.mock('./grupos.svelte', () => ({ puedoEnLaLlamada: () => h.puedeCola }));
const { iniciarAtajos, guardarAtajo, capturar, gancho } = await import('./atajos.svelte');

const LATERAL = 0x1_0005, RUEDA = 0x1_0004; // botones del mouse: no pasan por el chequeo de "estás escribiendo"
const apretar = (codigo: number, abajo: boolean) => h.oyente!({ payload: { codigo, abajo } });

describe('atajos', () => {
  beforeEach(async () => {
    Object.assign(h.voz, { salaId: 'sala', muteado: true, ensordecido: false });
    guardarAtajo('hablar', { codigo: LATERAL, nombre: 'Lateral' });
    guardarAtajo('silenciar', { codigo: RUEDA, nombre: 'Rueda' });
    iniciarAtajos();
    await vi.waitFor(() => expect(h.oyente).toBeTruthy());
  });
  it('pulsar para hablar: silenciado, prende el mic mientras se mantiene y lo apaga al soltar', () => {
    apretar(LATERAL, true);
    expect(h.voz.muteado).toBe(false);
    apretar(LATERAL, false);
    expect(h.voz.muteado).toBe(true);
  });
  it('pulsar para hablar sin estar silenciado no hace nada (ni al soltar)', () => {
    h.voz.muteado = false;
    apretar(LATERAL, true);
    apretar(LATERAL, false);
    expect(h.voz.muteado).toBe(false);
  });
  it('silenciar alterna solo al apretar, y fuera de una sala no hace nada', () => {
    apretar(RUEDA, true);
    apretar(RUEDA, false);
    expect(h.voz.muteado).toBe(false);
    h.voz.salaId = null;
    apretar(RUEDA, true);
    expect(h.voz.muteado).toBe(false);
  });
  it('la misma tecla no puede hacer dos cosas: asignarla a otra acción se la saca a la anterior', () => {
    guardarAtajo('ensordecer', { codigo: RUEDA, nombre: 'Rueda' });
    apretar(RUEDA, true);
    expect(h.voz.ensordecido).toBe(true);
    expect(h.voz.muteado).toBe(true);
  });
  it('pausar la música: alterna para la sala, solo con permiso de la cola y si suena algo', () => {
    const ATRAS = 0x1_0006;
    guardarAtajo('musica', { codigo: ATRAS, nombre: 'Atrás' });
    Object.assign(h.musica, { actual: {}, pausado: false });
    h.puedeCola = true;
    apretar(ATRAS, true);
    expect(h.musica.pausado).toBe(true);
    apretar(ATRAS, true);
    expect(h.musica.pausado).toBe(false);
    h.puedeCola = false;
    apretar(ATRAS, true);
    expect(h.musica.pausado).toBe(false);
    h.puedeCola = true;
    h.musica.actual = null;
    apretar(ATRAS, true);
    expect(h.musica.pausado).toBe(false);
  });
});

describe('asignar un atajo', () => {
  // Node no tiene window: la página es un EventTarget suelto.
  const pagina = new EventTarget();
  vi.stubGlobal('addEventListener', pagina.addEventListener.bind(pagina));
  vi.stubGlobal('removeEventListener', pagina.removeEventListener.bind(pagina));
  const teclaEnLaPagina = (keyCode: number, key: string, code: string) =>
    pagina.dispatchEvent(Object.assign(new Event('keydown'), { keyCode, key, code, repeat: false }));
  beforeEach(() => { gancho.falla = false; h.capturado = null; h.llamados = []; h.ultimoMs = 0; });

  it('con el gancho andando, la tecla viene del gancho y no hay aviso', async () => {
    const c = capturar();
    await vi.waitFor(() => expect(h.capturado).toBeTruthy());
    h.ultimoMs = Date.now();
    teclaEnLaPagina(0x7c, 'F13', 'F13');
    h.capturado!({ payload: { codigo: 0x7c, nombre: 'F13' } });
    expect(await c.tecla).toEqual({ codigo: 0x7c, nombre: 'F13' });
    await new Promise((r) => setTimeout(r, 500));
    expect(gancho.falla).toBe(false);
    expect(h.llamados).not.toContain('atajos_reenganchar');
  });

  it('si el gancho no vio la tecla, se asigna la de la página, se avisa y se vuelve a enganchar', async () => {
    const c = capturar();
    await vi.waitFor(() => expect(h.capturado).toBeTruthy());
    teclaEnLaPagina(0x13, 'Pause', 'Pause');
    expect(await c.tecla).toEqual({ codigo: 0x13, nombre: 'Pause' });
    expect(gancho.falla).toBe(true);
    expect(h.llamados).toContain('atajos_reenganchar');
  });

  it('el botón lateral del mouse también se toma de la página', async () => {
    const c = capturar();
    await vi.waitFor(() => expect(h.capturado).toBeTruthy());
    pagina.dispatchEvent(Object.assign(new Event('mousedown'), { button: 3 }));
    expect(await c.tecla).toEqual({ codigo: LATERAL, nombre: 'Botón lateral de atrás' });
  });
});
