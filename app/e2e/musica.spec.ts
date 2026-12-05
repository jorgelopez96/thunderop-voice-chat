import { test, expect, type Page } from '@playwright/test';
import { permisosATodos, grupoDeTres } from './cuentas';

type M = { __musica: { reproductor: boolean; tiempo(): number; videoId: string | null } };
const tiempo = (p: Page) => p.evaluate(() => (globalThis as unknown as M).__musica.tiempo());
const videoId = (p: Page) => p.evaluate(() => (globalThis as unknown as M).__musica.videoId);
const reproductor = (p: Page) => p.evaluate(() => (globalThis as unknown as M).__musica.reproductor);
const entrar = (p: Page) => p.getByRole('button', { name: 'Sala de voz General' }).click();
const actual = (p: Page) => p.getByLabel('Ahora suena').locator('strong');

test('cola de música compartida', async ({ browser }) => {
  // Reproductor falso (no toca YouTube ni suena). Dura mucho hasta que el test lo acorte.
  const [a, b, c] = await grupoDeTres(browser, 'Musiqueros',
    (p) => p.addInitScript(() => { (globalThis as unknown as { __ytFalso: object }).__ytFalso = { duracion: 600 }; }));
  await permisosATodos('Musiqueros', ['agregarMusica', 'cola']); // con roles, la música pide permiso
  for (const p of [a, b]) await entrar(p);
  for (const p of [a, b]) await expect(p.locator('section.voz .franja li')).toHaveCount(2, { timeout: 10_000 });

  // Sin música no hay reproductor.
  await expect(a.getByLabel('Ahora suena')).toHaveCount(0);

  // Ana agrega dos links (el título viene del stub de oEmbed: no se salió a internet).
  const link = a.getByLabel('Buscar un tema o pegar un link');
  const agregar = a.getByRole('button', { name: 'Agregar', exact: true });
  const panel = (abrir: boolean) => (abrir ? a.getByRole('button', { name: 'Música', exact: true }).click() : a.getByRole('button', { name: 'Achicar' }).click());
  await panel(true);
  for (const url of ['https://www.youtube.com/watch?v=aaaaaaaaaaa', 'https://youtu.be/bbbbbbbbbbb']) {
    await link.fill(url);
    await expect(agregar).toBeEnabled({ timeout: 10_000 });
    await agregar.click();
    await expect(link).toHaveValue('');
  }
  await panel(false);

  // Beto ve la que suena en la píldora del dock; tocando el título se abre la vista grande, con la cola.
  await expect(actual(b)).toHaveText('Tema aaaaaaaaaaa', { timeout: 5000 });
  await expect(b.locator('footer.dock').getByLabel('Ahora suena')).toBeVisible();
  await expect(b.locator('section.voz').getByLabel('Ahora suena')).toHaveCount(0);
  await b.locator('footer.dock').getByRole('button', { name: /Tema aaaaaaaaaaa/ }).click();
  await expect(b.locator('footer.dock').getByLabel('Ahora suena')).toHaveCount(0); // con la grande abierta, la píldora no se ve
  await b.getByRole('tab', { name: /^Cola/ }).click();
  const colaB = b.getByRole('list', { name: 'Canciones de la sala' }).locator('.t');
  await expect(colaB).toHaveText(['Tema aaaaaaaaaaa', 'Tema bbbbbbbbbbb']);
  await b.screenshot({ path: 'test-results/z-musica-grande.png' });
  for (const p of [a, b]) await expect.poll(() => videoId(p), { timeout: 5000 }).toBe('aaaaaaaaaaa');
  await expect.poll(() => tiempo(a), { timeout: 5000 }).toBeGreaterThan(0.5);

  // Beto pausa: Ana ve "Reanudar" y su reproductor se queda quieto. Ana reanuda.
  await b.getByRole('button', { name: 'Pausar' }).click();
  await expect(a.getByRole('button', { name: 'Reanudar' })).toBeVisible({ timeout: 5000 });
  const quieto = await tiempo(a);
  await a.waitForTimeout(1000);
  expect(Math.abs((await tiempo(a)) - quieto)).toBeLessThan(0.3);
  await a.getByRole('button', { name: 'Reanudar' }).click();
  await expect(b.getByRole('button', { name: 'Pausar' })).toBeVisible({ timeout: 5000 });
  await expect.poll(() => tiempo(a), { timeout: 5000 }).toBeGreaterThan(quieto + 0.5);

  // Caro entra tarde y queda a ±2 s de Ana.
  await entrar(c);
  await expect.poll(() => videoId(c), { timeout: 10_000 }).toBe('aaaaaaaaaaa');
  await expect.poll(() => tiempo(c), { timeout: 5000 }).toBeGreaterThan(0);
  const [ta, tc] = await Promise.all([tiempo(a), tiempo(c)]);
  expect(Math.abs(ta - tc)).toBeLessThanOrEqual(2);

  // Beto salta: todos pasan a la segunda.
  await b.getByRole('button', { name: 'Saltar' }).click();
  for (const p of [a, b, c]) await expect.poll(() => videoId(p), { timeout: 5000 }).toBe('bbbbbbbbbbb');
  for (const p of [a, b, c]) await expect(actual(p)).toHaveText('Tema bbbbbbbbbbb');

  // La segunda dura 3 s: al terminar no queda reproductor en nadie.
  for (const p of [a, b, c]) await p.evaluate(() => { (globalThis as unknown as { __ytFalso: { duracion: number } }).__ytFalso.duracion = 3; });
  for (const p of [a, b, c]) await expect.poll(() => reproductor(p), { timeout: 15_000 }).toBe(false);
  for (const p of [a, b, c]) await expect(actual(p)).toHaveCount(0);

  // Un tema que YouTube no deja embeber (150 en el falso): queda marcado en la cola y sigue el siguiente.
  for (const p of [a, b, c]) await p.evaluate(() => { Object.assign((globalThis as unknown as { __ytFalso: object }).__ytFalso, { duracion: 600, errores: { ccccccccccc: 150 } }); });
  await panel(true);
  for (const id of ['ccccccccccc', 'ddddddddddd']) {
    await link.fill(`https://www.youtube.com/watch?v=${id}`);
    await agregar.click();
    await expect(link).toHaveValue('');
  }
  await panel(false);
  for (const p of [a, b, c]) await expect.poll(() => videoId(p), { timeout: 10_000 }).toBe('ddddddddddd');
  await expect(colaB).toHaveText(['Tema ccccccccccc', 'Tema ddddddddddd']);
  await expect(b.getByRole('list', { name: 'Canciones de la sala' }).locator('li.error .a')).toHaveText('No se puede reproducir acá');
  await expect(b.getByRole('button', { name: 'Quitar Tema ccccccccccc' })).toHaveCount(0);
  // Sin otra canción en la cola, "Saltar" queda en gris.
  await expect(b.getByRole('button', { name: 'Saltar' })).toBeDisabled();

  // Un link de YouTube sin video.
  await panel(true);
  await link.fill('https://www.youtube.com/watch?v=corto');
  await agregar.click();
  await expect(a.getByRole('alert')).toHaveText('Ese link no es de YouTube.');
});

test('buscador, Poner ahora, tiempos de la cola y link de Spotify', async ({ browser }) => {
  const [a, b] = await grupoDeTres(browser, 'Buscadores',
    (p) => p.addInitScript(() => { (globalThis as unknown as { __ytFalso: object }).__ytFalso = { duracion: 600 }; }));
  await permisosATodos('Buscadores', ['agregarMusica', 'cola']);
  for (const p of [a, b]) await p.route(/googleusercontent\.com|ytimg\.com|scdn\.co/, (r) => r.abort()); // las tapas tampoco salen a internet
  for (const p of [a, b]) await entrar(p);
  await expect(a.locator('section.voz .franja li')).toHaveCount(2, { timeout: 10_000 });
  await a.getByRole('button', { name: 'Música', exact: true }).click();
  await expect(a.getByText('No suena nada')).toBeVisible();
  // Con solo la música en grande, las tarjetas de la gente no van (ni el botón para ocultarlas).
  await expect(a.locator('section.voz .franja')).toBeHidden();
  await expect(a.getByRole('button', { name: 'Ocultar participantes' })).toHaveCount(0);

  // Buscar: aparecen las canciones de YT Music (el stub siempre da lo mismo) con artista, álbum y duración.
  const campo = a.getByLabel('Buscar un tema o pegar un link');
  await campo.fill('lamento boliviano');
  await expect(a.getByRole('button', { name: 'Agregar Lamento Boliviano a la cola' })).toBeVisible({ timeout: 10_000 });
  await expect(a.locator('.lista li').first()).toContainText('Los Enanitos Verdes · Big Bang');
  await expect(a.locator('.lista li').first()).toContainText('3:43');
  await a.getByRole('button', { name: 'Agregar Lamento Boliviano a la cola' }).click();
  await expect(a.getByText('Agregado a la cola: Lamento Boliviano')).toBeVisible();
  await a.getByRole('button', { name: 'Agregar Amigos a la cola' }).click();
  await expect(actual(b)).toHaveText('Lamento Boliviano', { timeout: 5000 });
  for (const p of [a, b]) await expect.poll(() => videoId(p), { timeout: 5000 }).toBe('BRuHGchMrD8');
  await expect(a.locator('.ahora')).toContainText('Los Enanitos Verdes');

  // Cola: total, lo que falta y en cuánto suena la segunda.
  await a.getByRole('tab', { name: 'Cola · 2' }).click();
  await expect(a.locator('.resumen')).toContainText('2 temas · 7 min'); // 3:43 + 2:55
  await expect(a.locator('.resumen')).toContainText(/Quedan \d+ min · termina a las \d\d:\d\d/);
  await expect(a.getByRole('list', { name: 'Canciones de la sala' }).locator('li').nth(1)).toContainText(/en 3:\d\d/);
  await a.screenshot({ path: 'test-results/z-musica-cola.png' });

  // Poner ahora corta la que suena para todos.
  await a.getByRole('tab', { name: 'Buscar' }).click();
  await a.getByRole('button', { name: 'Poner ahora Guitarras Blancas' }).click();
  for (const p of [a, b]) await expect.poll(() => videoId(p), { timeout: 5000 }).toBe('ualhXejakgA');
  await expect(actual(b)).toHaveText('Guitarras Blancas');

  // Letra: con tiempos, la línea que suena resaltada (el stub de LRCLIB arranca en 0:00).
  await a.getByRole('tab', { name: 'Letra' }).click();
  await expect(a.getByRole('region', { name: 'Letra' }).locator('li.ya')).toHaveText('Primera línea de prueba', { timeout: 10_000 });
  await a.screenshot({ path: 'test-results/z-musica-letra.png' });
  await a.getByRole('tab', { name: 'Buscar' }).click();

  // Un link de Spotify: muestra la lista antes de agregar. Ninguno de sus temas está en el stub de YT Music.
  await campo.fill('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M');
  await expect(a.getByText('Today’s Top Hits')).toBeVisible({ timeout: 10_000 });
  await expect(a.locator('.sp-tarjeta')).toContainText('Spotify · 3 temas · 11 min');
  await a.screenshot({ path: 'test-results/z-musica-spotify.png' });
  await a.getByRole('button', { name: 'Agregar los 3' }).click();
  await expect(a.getByRole('alert')).toHaveText('No se encontró ningún tema en YT Music.');

  // Achicar vuelve a la píldora, que dice cuánto queda.
  await a.getByRole('button', { name: 'Achicar' }).click();
  await expect(a.locator('footer.dock').getByLabel('Ahora suena')).toContainText(/1 en cola · quedan \d+ min/);
  await expect(a.locator('section.voz .franja li').first()).toBeVisible();

  // Desde Inicio, el botón de Música lleva a la sala con la vista grande.
  await a.getByRole('button', { name: 'Inicio' }).click();
  await expect(a.locator('section.voz')).toHaveCount(0);
  await a.getByRole('button', { name: 'Música', exact: true }).click();
  await expect(a.getByRole('region', { name: 'Ahora suena' })).toBeVisible();
  await expect(a.getByRole('button', { name: 'Música', exact: true })).toHaveAttribute('aria-pressed', 'true');
});
