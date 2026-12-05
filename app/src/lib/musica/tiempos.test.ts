import { describe, expect, it } from 'vitest';
import { resumen, reloj, largo } from './tiempos';

describe('tiempos de la cola', () => {
  it('suma lo que falta y en cuánto suena cada tema; la que suena va primero aunque esté abajo', () => {
    const r = resumen([
      { id: 'a', estado: 'hecha', duracionS: 100 },
      { id: 'b', estado: 'cola', duracionS: 200 },
      { id: 'c', estado: 'cola', duracionS: 60 },
      { id: 'x', estado: 'sonando', duracionS: 222 },
      { id: 'e', estado: 'error', duracionS: 50 },
    ], 84);
    expect(r).toMatchObject({ temas: 3, totalS: 482, quedaS: 138 + 260, sinDuracion: 0 });
    expect([...r.en]).toEqual([['b', 138], ['c', 338]]);
  });

  it('un tema sin duración no suma y corta el "en cuánto" de los que siguen', () => {
    const r = resumen([
      { id: 'x', estado: 'sonando', duracionS: 0 },
      { id: 'b', estado: 'cola', duracionS: 200 },
    ], 10, 0);
    expect(r).toMatchObject({ totalS: 200, quedaS: 200, sinDuracion: 1 });
    expect(r.en.get('b')).toBeNull();
    // con la duración del reproductor sí se sabe
    expect(resumen([{ id: 'x', estado: 'sonando' }, { id: 'b', estado: 'cola', duracionS: 5 }], 10, 30).en.get('b')).toBe(20);
  });

  it('formatos', () => {
    expect([reloj(225), reloj(3725), reloj(-3)]).toEqual(['3:45', '1:02:05', '0:00']);
    expect([largo(1920), largo(11520), largo(10), largo(3600)]).toEqual(['32 min', '3 h 12 min', '1 min', '1 h']);
  });
});
