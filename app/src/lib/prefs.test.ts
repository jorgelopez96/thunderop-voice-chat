import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { leerPrefs, guardarPrefs, volumenPantallaDe, guardarVolumenPantalla } from './prefs';
import { volumen } from './voz.svelte';

const DEFAULTS = { conCamara: false, supresion: true, supresionFuerte: false, volumenes: {}, calidadCam: {}, calidad: '1080p60', previa: 'grande', volBotonera: 0.8, volMusica: 70, gananciaDb: 0, sonidoMensajes: true, notificaciones: true, avisoMensajes: true, avisoMenciones: true, hora24: true, fondoCam: 'no',
  espejoCam: true, tonoCam: 'natural', camEsquina: 'bd', camTamano: 'mediana', camAlEntrar: false, avisoCorte: true };

describe('prefs de voz', () => {
  // Vitest corre en Node (sin localStorage): uno en memoria por test.
  beforeEach(() => {
    const m = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('el volumen de la transmisión de cada uno se recuerda (1 si nunca se tocó)', () => {
    expect(volumenPantallaDe('beto')).toBe(1);
    guardarVolumenPantalla('beto', 0.4);
    expect(volumenPantallaDe('beto')).toBe(0.4);
    expect(volumenPantallaDe('caro')).toBe(1);
  });

  it('la calidad de cámara de cada uno se recuerda y se ignora lo que no es media o baja', () => {
    guardarPrefs({ calidadCam: { ana: 'baja' } });
    localStorage.setItem('dm.voz', JSON.stringify({ ...JSON.parse(localStorage.getItem('dm.voz')!), calidadCam: { ana: 'baja', beto: 'ultra' } }));
    expect(leerPrefs().calidadCam).toEqual({ ana: 'baja' });
  });

  it('sin nada guardado devuelve defaults', () => {
    expect(leerPrefs()).toEqual(DEFAULTS);
  });

  it('reenciende la supresión una vez', () => {
    localStorage.setItem('dm.voz', JSON.stringify({ supresion: false }));
    expect(leerPrefs().supresion).toBe(true);
    guardarPrefs({ supresion: false });
    expect(leerPrefs().supresion).toBe(false);
  });

  it('ganancia fuera de rango vuelve a 0', () => {
    for (const g of [50, -21, 'x']) {
      localStorage.setItem('dm.voz', JSON.stringify({ v: 2, gananciaDb: g }));
      expect(leerPrefs().gananciaDb).toBe(0);
    }
    guardarPrefs({ gananciaDb: -6 });
    expect(leerPrefs().gananciaDb).toBe(-6);
  });

  it('JSON roto devuelve defaults', () => {
    localStorage.setItem('dm.voz', '{roto');
    expect(leerPrefs()).toEqual(DEFAULTS);
  });

  it('guardarPrefs mezcla y conserva volúmenes previos', () => {
    guardarPrefs({ entrada: 'mic1', volumenes: { a: 0.5 } });
    guardarPrefs({ supresion: true, volumenes: { b: 2 } });
    expect(leerPrefs()).toEqual({ ...DEFAULTS, entrada: 'mic1', supresion: true, volumenes: { a: 0.5, b: 2 } });
  });

  it('calidad tiene default y no hay gpu', () => {
    expect(leerPrefs()).toMatchObject({ calidad: '1080p60' });
    expect(leerPrefs()).not.toHaveProperty('gpu');
  });

  it('calidad inválida cae al default', () => {
    localStorage.setItem('dm.voz', JSON.stringify({ calidad: '4k' }));
    expect(leerPrefs().calidad).toBe('1080p60');
  });

  it('gpu guardada se ignora', () => {
    localStorage.setItem('dm.voz', JSON.stringify({ gpu: false }));
    expect(leerPrefs()).not.toHaveProperty('gpu');
  });

  it('fondoCam: default no, guarda suave/fuerte y descarta basura', () => {
    expect(leerPrefs().fondoCam).toBe('no');
    guardarPrefs({ fondoCam: 'fuerte' });
    expect(leerPrefs().fondoCam).toBe('fuerte');
    localStorage.setItem('dm.voz', JSON.stringify({ fondoCam: 'arcoiris' }));
    expect(leerPrefs().fondoCam).toBe('no');
  });

  it('previa: grande por defecto; el sí/no viejo se respeta y lo inválido vuelve al default', () => {
    expect(leerPrefs().previa).toBe('grande');
    localStorage.setItem('dm.voz', JSON.stringify({ vistaPrevia: false }));
    expect(leerPrefs().previa).toBe('oculta');
    guardarPrefs({ previa: 'chica' });
    expect(leerPrefs().previa).toBe('chica');
    localStorage.setItem('dm.voz', JSON.stringify({ previa: 'gigante' }));
    expect(leerPrefs().previa).toBe('grande');
  });

  it('volBotonera (0-1) y volMusica (0-100): defaults, valores válidos e inválidos', () => {
    localStorage.setItem('dm.voz', JSON.stringify({ v: 4, volBotonera: 0.3, volMusica: 70 }));
    expect(leerPrefs()).toMatchObject({ volBotonera: 0.3, volMusica: 70 });
    // Antes de la curva (v < 4) el 25 lineal es el 50 de la barra nueva: suena igual.
    localStorage.setItem('dm.voz', JSON.stringify({ v: 3, volMusica: 25 }));
    expect(leerPrefs()).toMatchObject({ volMusica: 50 });
    for (const malo of [{ volBotonera: 2, volMusica: 101 }, { volBotonera: -1, volMusica: -5 }, { volBotonera: '1', volMusica: null }]) {
      localStorage.setItem('dm.voz', JSON.stringify(malo));
      expect(leerPrefs()).toMatchObject({ volBotonera: 0.8, volMusica: 70 });
    }
    localStorage.setItem('dm.voz', JSON.stringify({ volBotonera: 0, volMusica: 0 }));
    expect(leerPrefs()).toMatchObject({ volBotonera: 0, volMusica: 0 });
  });

  it('localStorage que tira error no rompe', () => {
    const roto = () => { throw new Error('bloqueado'); };
    vi.stubGlobal('localStorage', { getItem: roto, setItem: roto });
    expect(leerPrefs()).toEqual(DEFAULTS);
    expect(() => guardarPrefs({ supresion: true })).not.toThrow();
  });

  it('volumen se acota a 0..2 e ignora valores no finitos', () => {
    volumen('a', 5); volumen('b', -1); volumen('c', 1.5);
    volumen('a', NaN); volumen('d', Infinity);
    expect(leerPrefs().volumenes).toEqual({ a: 2, b: 0, c: 1.5 });
  });

  it('los volúmenes guardados antes de la versión 3 se pasan a la mitad (200% viejo = 100% nuevo)', () => {
    localStorage.setItem('dm.voz', JSON.stringify({ v: 2, supresion: false, volumenes: { a: 2, b: 1 } }));
    expect(leerPrefs()).toMatchObject({ supresion: false, volumenes: { a: 1, b: 0.5 } });
  });
});
