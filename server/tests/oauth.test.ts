import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startPocketBase, type Harness } from './harness';

let h: Harness;
beforeAll(async () => { h = await startPocketBase(); });
afterAll(async () => { await h.stop(); });

const volver = (q: string) => fetch(`${h.url}/api/oauth2-redirect?${q}`, { redirect: 'manual' });
const STATE = 'movil-' + 'a1'.repeat(16);

describe('oauth desde el celular', () => {
  it('state "movil-" vuelve a la app con el code', async () => {
    const r = await volver(`state=${STATE}&code=4%2F0Ab_x%26y&scope=email`);
    expect(r.status).toBe(302);
    expect(r.headers.get('location')).toBe(`thunderop://oauth?state=${STATE}&code=4%2F0Ab_x%26y`);
  });

  it('el error del proveedor también vuelve a la app', async () => {
    const r = await volver(`state=${STATE}&error=access_denied`);
    expect(r.headers.get('location')).toBe(`thunderop://oauth?state=${STATE}&error=access_denied`);
  });

  it('cualquier otro state sigue el flujo normal de PocketBase', async () => {
    for (const s of ['abc', 'movil-corto', `movil-${'a1'.repeat(16)}x`, `movil-${'%2F'.repeat(11)}`]) {
      const r = await volver(`state=${s}&code=x`);
      expect(r.headers.get('location') ?? '').not.toMatch(/^thunderop:/);
    }
  });
});
