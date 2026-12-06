import { test, expect, _electron } from '@playwright/test';
import { join } from 'node:path';
import { crearCuenta, crearGrupo, unirse } from './cuentas';

// App de Linux (Electron): la interfaz servida por app://thunderop, con permisos de micrófono y WebRTC de Chromium.
// Corre en Windows igual que en Linux. Necesita app/electron/web armado contra el PocketBase de los e2e:
//   VITE_PB_URL=http://127.0.0.1:8091 npx vite build && cp -r build electron/web   (después, `npm run build:web` deja el de producción)
// y E2E_ELECTRON=1. Ana entra desde Electron, Beto desde Edge: a Beto le tiene que llegar el audio de Ana.
test.skip(!process.env.E2E_ELECTRON, 'Solo con E2E_ELECTRON=1 (ver arriba)');

const electron = join(import.meta.dirname, '..', 'electron');
const tono = join(import.meta.dirname, '..', 'node_modules', '.cache', 'dm-tono.wav');

test('app de Linux (Electron): entra a la voz y el audio llega', async ({ page: b }) => {
  const app = await _electron.launch({
    executablePath: join(electron, 'node_modules', 'electron', 'dist', process.platform === 'win32' ? 'electron.exe' : 'electron'),
    args: [electron, '--mute-audio', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${tono}`],
  });
  try {
    const a = await app.firstWindow();
    await crearCuenta(b, 'Beto');
    const link = await crearGrupo(b, `Linux${Math.random().toString(36).slice(2, 6)}`);
    await crearCuenta(a, 'Ana', 'app://thunderop/');
    await unirse(a, link);
    for (const p of [a, b]) await p.getByRole('button', { name: 'Sala de voz General' }).click();
    for (const p of [a, b]) await expect(p.locator('section.voz .franja li')).toHaveCount(2, { timeout: 15_000 });
    await expect(a.getByRole('alert')).toHaveCount(0);
    const bytes = () => b.evaluate(() => (globalThis as unknown as { __voz: { stats(): Promise<{ remotos: Record<string, { bytes: number }> }> } }).__voz.stats())
      .then((s) => Object.entries(s.remotos).find(([n]) => n.startsWith('Ana'))?.[1].bytes ?? 0);
    const antes = await bytes();
    await expect.poll(bytes, { timeout: 10_000 }).toBeGreaterThan(antes + 5000);

    // Compartir pantalla: Electron no trae selector; el propio (selector.html) lista pantallas y ventanas.
    await a.getByRole('button', { name: 'Transmitir', exact: true }).click();
    await a.getByRole('combobox').selectOption('720p30');
    const selector = app.waitForEvent('window');
    await a.getByRole('button', { name: 'Empezar' }).click();
    const s = await selector;
    await s.locator('#pantallas button.fuente').first().click();
    const tarjeta = b.locator('section.voz li', { hasText: 'Ana' });
    await expect(tarjeta.getByText('EN VIVO')).toBeVisible({ timeout: 15_000 });
    await tarjeta.getByRole('button', { name: 'Ver' }).click();
    await expect(b.locator('.escenario video')).toBeVisible({ timeout: 15_000 });
  } finally {
    await app.close();
  }
});
