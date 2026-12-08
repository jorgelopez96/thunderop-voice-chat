import { test, expect, type Page } from '@playwright/test';
import { cortados, crearCuenta, crearGrupo, unirse } from './cuentas';

// Media pantalla de un monitor vertical de 1080 px al 125 %: 864×744. La app tiene que entrar entera, sin nada cortado.
const MEDIA_VERTICAL = { width: 864, height: 744 };
const FOTOS = process.env.E2E_FOTOS; // carpeta para mirar cómo queda (opcional)

// El mínimo de la ventana en tauri.conf.json: más chica no se puede achicar.
const MINIMO = { width: 800, height: 600 }; // arriba de 768: la web no pasa a la vista de celular, como la app de PC

async function sinDesborde(p: Page, donde: string) {
  if (FOTOS) await p.screenshot({ path: `${FOTOS}/${donde}.png` });
  expect(await p.evaluate(() => document.documentElement.scrollWidth), `${donde}: ancho`).toBeLessThanOrEqual(p.viewportSize()!.width);
  // Los que terminan en "…" (text-overflow: ellipsis) están cortados a propósito.
  const cortes = await cortados(p.locator('body'));
  const conPuntos = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>('*')].filter((e) => getComputedStyle(e).textOverflow === 'ellipsis')
    .map((e) => (e.textContent ?? '').trim().slice(0, 40)));
  expect(cortes.filter((c) => !conPuntos.some((t) => c.endsWith(`«${t}»`))), donde).toEqual([]);
}

test('ventana de media pantalla vertical: el grupo y la sala de voz entran enteros', async ({ browser }) => {
  const [a, b] = await Promise.all([0, 1].map(async () => (await browser.newContext({ viewport: MEDIA_VERTICAL })).newPage()));
  await crearCuenta(a, 'Vertical');
  const link = await crearGrupo(a, 'Monitor');
  await crearCuenta(b, 'Amigo');
  await unirse(b, link);
  await sinDesborde(a, '1-grupo');

  for (const p of [a, b]) await p.getByRole('button', { name: 'Sala de voz General' }).click();
  await expect(a.locator('section.voz li')).toHaveCount(2, { timeout: 10_000 });
  await sinDesborde(a, '3-sala');
  for (const nombre of ['Silenciarme', 'Música', 'Desconectarse']) await expect(a.getByRole('button', { name: nombre, exact: true })).toBeInViewport({ ratio: 1 });

  await a.setViewportSize(MINIMO);
  await sinDesborde(a, '4-sala-minimo');
  for (const nombre of ['Silenciarme', 'Música', 'Desconectarse']) await expect(a.getByRole('button', { name: nombre, exact: true })).toBeInViewport({ ratio: 1 });
  await a.getByRole('button', { name: 'Chat General' }).click();
  await sinDesborde(a, '5-chat-minimo');
});

test('música en ventana chica y vertical: volumen en cartelito y escenarios apilados solo en vertical', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: MEDIA_VERTICAL });
  const a = await ctx.newPage();
  await a.addInitScript(() => {
    localStorage.setItem('dm.simularNativo', '1'); // transmisor simulado (como en pantalla.spec)
    (globalThis as unknown as { __ytFalso: object }).__ytFalso = { duracion: 600 }; // reproductor falso (como en musica.spec)
  });
  await crearCuenta(a, 'Parado');
  await crearGrupo(a, 'Torre');
  await a.getByRole('button', { name: 'Sala de voz General' }).click();
  await expect(a.locator('section.voz li')).toHaveCount(1, { timeout: 10_000 });

  // Transmite (la vista previa grande es un escenario) y abre la música grande (otro escenario).
  await a.getByRole('button', { name: 'Transmitir' }).click();
  await a.getByRole('button', { name: 'Pantalla 1 (principal)' }).click();
  await a.getByRole('button', { name: 'Empezar' }).click();
  await expect(a.locator('.escenarios').getByLabel('Vista previa de tu transmisión')).toBeVisible({ timeout: 10_000 });
  await a.getByRole('button', { name: 'Música', exact: true }).click();
  await a.getByLabel('Buscar un tema o pegar un link').fill('https://www.youtube.com/watch?v=aaaaaaaaaaa');
  await a.getByRole('button', { name: 'Agregar', exact: true }).click();
  await expect(a.getByRole('region', { name: 'Ahora suena' })).toBeVisible();
  const columnas = () => a.locator('.escenarios').evaluate((e) => getComputedStyle(e).gridTemplateColumns.split(' ').length);

  // Con el chat abierto, en la media pantalla el lugar queda más alto que ancho: una abajo de la otra.
  await expect.poll(columnas).toBe(1);
  await sinDesborde(a, '5-media-con-chat');
  // Sin el chat, la cuadrada (media pantalla) y la acostada: de costado. Vertical alargada: una abajo de la otra.
  await a.getByRole('button', { name: 'Plegar chat de la sala' }).click();
  await expect.poll(columnas).toBe(2);
  await sinDesborde(a, '6-media-sin-chat');
  await a.setViewportSize({ width: 848, height: 1480 });
  await expect.poll(columnas).toBe(1);
  await sinDesborde(a, '7-vertical');
  await a.setViewportSize({ width: 1600, height: 900 });
  await expect.poll(columnas).toBe(2);

  // Píldora en la media pantalla: sin título (no entra) y el volumen en un cartelito, de a 1 y con el número.
  await a.setViewportSize(MEDIA_VERTICAL);
  await a.getByRole('button', { name: 'Achicar', exact: true }).click();
  const pildora = a.locator('footer.dock').getByLabel('Ahora suena');
  await expect(pildora).toBeVisible();
  await expect(pildora.locator('.titulo')).toBeHidden();
  await pildora.getByRole('button', { name: 'Volumen de la música' }).click();
  const barra = a.getByRole('slider', { name: 'Volumen de la música' });
  await expect(barra).toBeInViewport({ ratio: 1 });
  await barra.fill('7');
  await expect(a.locator('.panel-vol')).toContainText('7%');
  expect(await a.evaluate(() => JSON.parse(localStorage.getItem('dm.voz') ?? '{}').volMusica)).toBe(7);
  await sinDesborde(a, '8-volumen');
  await a.keyboard.press('Escape');
  await expect(barra).toBeHidden();
});
