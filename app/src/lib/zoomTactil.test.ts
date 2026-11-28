import { describe, expect, it } from 'vitest';
import { enEjes, limitar } from './zoomTactil';

describe('zoom táctil', () => {
  it('no baja de 1x ni pasa de 5x', () => {
    expect(limitar({ s: 0.5, x: 30, y: 0 }, 100, 50)).toEqual({ s: 1, x: 0, y: 0 });
    expect(limitar({ s: 9, x: 0, y: 0 }, 100, 50).s).toBe(5);
  });

  it('la imagen agrandada no se sale de su caja', () => {
    // a 2x sobra medio ancho (50) y medio alto (25) para mover
    expect(limitar({ s: 2, x: 80, y: -40 }, 100, 50)).toEqual({ s: 2, x: 50, y: -25 });
    expect(limitar({ s: 2, x: 10, y: 5 }, 100, 50)).toEqual({ s: 2, x: 10, y: 5 });
  });

  it('girada 90°: el dedo hacia abajo mueve el video hacia su derecha', () => {
    expect(enEjes(0, 10, true)).toEqual({ dx: 10, dy: -0 });
    expect(enEjes(10, 0, true)).toEqual({ dx: 0, dy: -10 });
    expect(enEjes(3, 4, false)).toEqual({ dx: 3, dy: 4 });
  });
});
