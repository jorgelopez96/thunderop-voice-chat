import { test, expect } from '@playwright/test';
import { cortados, crearCuenta, crearGrupo, unirse } from './cuentas';

test('foto de perfil: un GIF de 3 MB se sube y se muestra entero (animado, sin miniatura)', async ({ page }) => {
  await crearCuenta(page, 'Gifo');
  // GIF de 1×1 válido + relleno después del final: pesa 3 MB y sigue siendo image/gif.
  const gif = Buffer.concat([Buffer.from('R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==', 'base64'), Buffer.alloc(3 * 1024 * 1024)]);
  await page.getByRole('button', { name: /Gifo/ }).first().click();
  await page.getByRole('button', { name: 'Editar perfil' }).click();
  await page.getByLabel('Foto de perfil', { exact: true }).setInputFiles({ name: 'baile.gif', mimeType: 'image/gif', buffer: gif });
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByText('Perfil guardado.')).toBeVisible();
  // El avatar de la barra de arriba ya es el del servidor: el GIF entero, no la miniatura (que queda quieta).
  const delServidor = page.locator('img[src*="/api/files/"][src*=".gif"]').first();
  await expect(delServidor).toBeVisible();
  expect(await delServidor.getAttribute('src')).not.toContain('thumb=');
  await page.keyboard.press('Escape');

  // La foto del grupo, igual: 3 MB y el GIF entero.
  await crearGrupo(page, 'Gifs');
  await page.getByRole('button', { name: 'Gifs', exact: true }).click();
  await page.getByRole('button', { name: 'Configuraciones' }).click();
  await page.locator('dialog.config input[type="file"]').setInputFiles({ name: 'grupo.gif', mimeType: 'image/gif', buffer: gif });
  const delGrupo = page.locator('dialog.config .foto img');
  await expect(delGrupo).toHaveAttribute('src', /\.gif/);
  expect(await delGrupo.getAttribute('src')).not.toContain('thumb=');
});

test('en la sala: mensaje privado a un amigo, ancho del chat y configuración con Guardar', async ({ browser }) => {
  const [a, b] = await Promise.all([0, 1].map(async () => (await browser.newContext()).newPage()));
  await crearCuenta(a, 'Ana');
  const link = await crearGrupo(a, 'Interfaz');
  await crearCuenta(b, 'Beto');
  await unirse(b, link);

  // Ana le manda solicitud a Beto desde los participantes y Beto la acepta.
  await a.locator('aside.participantes li', { hasText: 'Beto' }).click({ button: 'right' });
  await a.getByRole('button', { name: 'Agregar amigo' }).click();
  await b.getByRole('button', { name: /^Notificaciones/ }).click();
  await b.getByRole('button', { name: 'Aceptar' }).click();

  for (const p of [a, b]) await p.getByRole('button', { name: 'Sala de voz General' }).click();
  await expect(a.locator('section.voz li')).toHaveCount(2, { timeout: 10_000 });

  // Clic derecho en la tarjeta de Beto → Enviar mensaje abre el privado encima de la sala.
  await a.locator('section.voz li', { hasText: 'Beto' }).click({ button: 'right' });
  await a.getByRole('button', { name: 'Enviar mensaje' }).click();
  const privado = a.locator('dialog.privado');
  await expect(privado).toBeVisible();
  await expect(privado.locator('.nombre-chat')).toContainText('Beto');
  await privado.getByLabel('Cerrar chat').click();
  await expect(privado).toBeHidden();
  await expect(a.locator('section.voz')).toBeVisible();

  // El chat de la sala se agranda arrastrando su borde y queda guardado.
  const chat = a.locator('aside.chatSala');
  const antes = (await chat.boundingBox())!.width;
  const borde = (await a.getByRole('separator', { name: 'Ancho del chat' }).boundingBox())!;
  await a.mouse.move(borde.x + 4, borde.y + 200);
  await a.mouse.down();
  await a.mouse.move(borde.x - 196, borde.y + 200, { steps: 5 });
  await a.mouse.up();
  await expect.poll(async () => (await chat.boundingBox())!.width).toBeGreaterThan(antes + 150);
  expect(Number(await a.evaluate(() => localStorage.getItem('dm.anchoChatSala')))).toBeGreaterThan(antes + 150);
  // Achicarlo de más no lo deja por debajo del ancho de siempre.
  const borde2 = (await a.getByRole('separator', { name: 'Ancho del chat' }).boundingBox())!;
  await a.mouse.move(borde2.x + 4, borde2.y + 200);
  await a.mouse.down();
  await a.mouse.move(borde2.x + 600, borde2.y + 200, { steps: 5 });
  await a.mouse.up();
  await expect.poll(async () => Math.round((await chat.boundingBox())!.width)).toBe(Math.round(antes));

  // El menú del micrófono marca con tilde el que está elegido.
  await a.getByRole('button', { name: 'Opciones del micrófono' }).first().click();
  const marcado = a.locator('.menu:popover-open button[aria-pressed="true"]');
  await expect(marcado).toHaveCount(1);
  await expect(marcado.locator('svg')).toBeVisible();
  await a.screenshot({ path: 'test-results/z-menu-mic.png' });
  await a.keyboard.press('Escape');

  // Configuración: cada sección entra sin scroll (en 1280×720), sin textos cortados, y Guardar la cierra. El nombre del Predeterminado lo prueba dispositivos.test.ts.
  await a.getByRole('button', { name: 'Configuración' }).click();
  const config = a.locator('dialog.config');
  const altos = new Set<number>(); // todas las secciones del mismo alto: el modal no salta al cambiar
  for (const seccion of ['Mi cuenta', 'Notificaciones', 'Audio', 'Transmisión', 'Apariencia', 'Rendimiento']) {
    await config.getByRole('tab', { name: seccion }).click();
    await expect(config.getByRole('heading', { level: 2 })).toHaveText(seccion);
    expect(await config.locator('.contenido').evaluate((d) => d.scrollHeight - d.clientHeight), seccion).toBeLessThanOrEqual(1);
    expect(await cortados(config), seccion).toEqual([]);
    altos.add(await config.evaluate((d) => Math.round(d.getBoundingClientRect().height)));
  }
  expect([...altos]).toHaveLength(1);
  // El buscador deja solo lo que coincide (también por palabras que no están en el nombre).
  await config.getByLabel('Buscar en la configuración').fill('microfono');
  await expect(config.getByRole('tab')).toHaveText(['Audio']);
  await config.getByLabel('Buscar en la configuración').fill('');
  // Fondo Negro: pisa el teñido del color y queda guardado.
  await config.getByRole('tab', { name: 'Apariencia' }).click();
  await config.getByRole('radio', { name: /^Negro/ }).click();
  expect(await a.evaluate(() => [document.documentElement.dataset.fondo, getComputedStyle(document.body).backgroundColor])).toEqual(['negro', 'rgb(0, 0, 0)']);
  await config.getByRole('radio', { name: /^Normal/ }).click();
  expect(await a.evaluate(() => document.documentElement.dataset.fondo)).toBeUndefined();
  await config.getByRole('button', { name: 'Guardar' }).click();
  await expect(config).toBeHidden();

  // Beto cambia la foto: Ana la ve al toque en la tarjeta de la llamada, sin recargar.
  const fotoDeBeto = a.locator('section.voz li', { hasText: 'Beto' }).locator('img.avatar');
  await expect(fotoDeBeto).toHaveAttribute('src', /^data:/); // todavía la inicial
  await b.getByRole('button', { name: /Beto/ }).first().click();
  await b.getByRole('button', { name: 'Editar perfil' }).click();
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await b.getByLabel('Foto de perfil', { exact: true }).setInputFiles({ name: 'nueva.png', mimeType: 'image/png', buffer: png });
  await b.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(b.getByText('Perfil guardado.')).toBeVisible();
  await expect(fotoDeBeto).toHaveAttribute('src', /\/api\/files\/.*nueva/, { timeout: 3000 });

  // Y el nombre: Ana lo ve cambiado en la tarjeta de la llamada y en los participantes, sin recargar.
  await b.getByLabel('Apodo').fill('Bertito');
  await b.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(a.locator('section.voz li', { hasText: 'Bertito' })).toBeVisible({ timeout: 3000 });
  await expect(a.locator('aside.participantes li', { hasText: 'Bertito' })).toHaveCount(1);
});

test('con una versión nueva bajada aparece el botón Actualizar al lado de la campanita', async ({ page }) => {
  await crearCuenta(page, 'Upda');
  await expect(page.getByRole('button', { name: 'Actualizar' })).toHaveCount(0);
  // En el navegador no hay actualizador: se simula que el chequeo de fondo ya la bajó.
  await page.evaluate(async () => { (await import('/src/lib/actualizacion.svelte.ts')).actualizacion.pendiente = '9.9.9'; });
  await page.getByRole('button', { name: 'Actualizar' }).click();
  await expect(page.getByText('con la versión 9.9.9')).toBeVisible();
  await page.screenshot({ path: 'test-results/z-actualizar.png' });
});

test('seleccionar texto en un modal y soltar afuera no lo cierra; un clic afuera sí', async ({ browser }) => {
  const p = await (await browser.newContext()).newPage();
  await crearCuenta(p, 'Ana');
  await crearGrupo(p, 'Modales');
  await p.getByRole('button', { name: 'Modales', exact: true }).click();
  await p.getByRole('button', { name: 'Configuraciones' }).click();
  const modal = p.locator('dialog.config');
  await expect(modal).toBeVisible();
  const campo = (await modal.getByLabel('Nombre del grupo').boundingBox())!;
  const caja = (await modal.boundingBox())!;
  // Arrastra desde adentro del campo hasta el fondo, como al seleccionar texto.
  await p.mouse.move(campo.x + 5, campo.y + campo.height / 2);
  await p.mouse.down();
  await p.mouse.move(caja.x + caja.width + 40, caja.y + 10, { steps: 6 });
  await p.mouse.up();
  await expect(modal).toBeVisible();
  // Clic de verdad en el fondo: se cierra.
  await p.mouse.click(caja.x + caja.width + 40, caja.y + 10);
  await expect(modal).toBeHidden();
});

test('modo moderno: el modal se cierra con animación y después no traba los clics', async ({ browser }) => {
  const p = await (await browser.newContext()).newPage();
  await p.addInitScript(() => { try { localStorage.setItem('dm.modo', 'moderno'); } catch { /* sin almacenamiento */ } });
  await crearCuenta(p, 'Ana');
  expect(await p.evaluate(() => document.documentElement.dataset.modo)).toBe('moderno');
  await p.getByRole('button', { name: 'Configuración' }).click();
  await expect(p.locator('dialog.config')).toBeVisible();
  await p.keyboard.press('Escape');
  await expect(p.locator('dialog.config')).toBeHidden();
  // Enseguida se puede usar lo de atrás (el modal que se va no se queda tapando).
  await p.getByRole('button', { name: 'Crear mi grupo' }).click({ timeout: 2000 });
  await expect(p.getByPlaceholder('Nombre del grupo nuevo')).toBeVisible();
});

test('el chat siempre vuelve al último mensaje: al cambiar de sala y volver, y aunque algo crezca después', async ({ browser }) => {
  const p = await (await browser.newContext()).newPage();
  await crearCuenta(p, 'Ana');
  const nombre = `Charla${Math.random().toString(36).slice(2, 6)}`;
  await crearGrupo(p, nombre);
  const admin = new (await import('pocketbase')).default(`http://127.0.0.1:${process.env.E2E_PB_PORT ?? 8091}`);
  await admin.collection('_superusers').authWithPassword('admin@test.local', 'admin-pass-1234');
  const g = await admin.collection('groups').getFirstListItem(`name = "${nombre}"`);
  const chatId = (await admin.collection('rooms').getFirstListItem(`group = "${g.id}" && kind = "chat"`)).id;
  for (let i = 1; i <= 40; i++) await admin.collection('messages').create({ room: chatId, author: g.owner, text: `mensaje ${i}` });
  const ultimo = p.getByTestId('mensaje').filter({ hasText: 'mensaje 40' }).last();
  const lista = p.getByTestId('mensajes');

  await p.getByRole('button', { name: 'Sala de chat General' }).click();
  await expect(ultimo).toBeInViewport({ timeout: 10_000 });
  // Subo a leer, me voy a la sala de voz y vuelvo: me deja abajo de todo.
  await lista.evaluate((e) => (e.scrollTop = 0));
  await p.getByRole('button', { name: 'Sala de voz General' }).click();
  await p.getByRole('button', { name: 'Sala de chat General' }).click();
  await expect(ultimo).toBeInViewport({ timeout: 10_000 });
  // Algo que crece después (una vista previa que llega tarde) no me deja a mitad de camino.
  await lista.evaluate((e) => { const d = document.createElement('div'); d.style.height = '600px'; e.lastElementChild?.append(d); });
  await expect.poll(() => lista.evaluate((e) => e.scrollHeight - e.scrollTop - e.clientHeight)).toBeLessThan(48);
  // Cambiar de pestaña del navegador y volver, también.
  await lista.evaluate((e) => (e.scrollTop = 0));
  await p.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); document.dispatchEvent(new Event('visibilitychange')); });
  await expect.poll(() => lista.evaluate((e) => e.scrollHeight - e.scrollTop - e.clientHeight)).toBeLessThan(48);
});

test('una invitación en el chat llega como tarjeta: Unirme te mete al grupo y después dice que ya sos parte', async ({ browser }) => {
  const nombre = `Tarjeta${Math.random().toString(36).slice(2, 6)}`;
  const [a, b] = await (await import('./cuentas')).grupoDeTres(browser, nombre);
  const admin = new (await import('pocketbase')).default(`http://127.0.0.1:${process.env.E2E_PB_PORT ?? 8091}`);
  await admin.collection('_superusers').authWithPassword('admin@test.local', 'admin-pass-1234');
  const g = await admin.collection('groups').getFirstListItem(`name = "${nombre}"`);
  const otro = await admin.collection('groups').create({ name: `${nombre}Dos`, owner: g.owner, members: [g.owner] });
  const inv = await admin.collection('invites').create({ group: otro.id, created_by: g.owner });

  await a.getByRole('button', { name: 'Sala de chat General' }).click();
  await a.getByPlaceholder('Escribí un mensaje').fill(`thunderop://invite/${inv.code}`);
  await a.getByRole('button', { name: 'Enviar' }).click();
  // Ana ya es del otro grupo; Beto no.
  await expect(a.locator('.tarjeta-invitacion').getByText('Ya sos parte')).toBeVisible({ timeout: 10_000 });
  await b.getByRole('button', { name: 'Sala de chat General' }).click();
  const tarjeta = b.locator('.tarjeta-invitacion');
  await expect(tarjeta.getByText(`Te invitaron a ${nombre}Dos`)).toBeVisible({ timeout: 10_000 });
  await expect(b.getByTestId('mensaje').getByText('thunderop://invite/')).toHaveCount(0); // no se ve el link crudo
  await tarjeta.getByRole('button', { name: 'Unirme' }).click();
  await expect(b.getByRole('button', { name: `${nombre}Dos`, exact: true })).toBeVisible({ timeout: 10_000 }); // lo llevó al grupo
});

test('el chat solo deja de seguir el final si subís vos; si se mueve solo, vuelve abajo', async ({ browser }) => {
  const p = await (await browser.newContext()).newPage();
  await crearCuenta(p, 'Ana');
  const nombre = `Gesto${Math.random().toString(36).slice(2, 6)}`;
  await crearGrupo(p, nombre);
  const admin = new (await import('pocketbase')).default(`http://127.0.0.1:${process.env.E2E_PB_PORT ?? 8091}`);
  await admin.collection('_superusers').authWithPassword('admin@test.local', 'admin-pass-1234');
  const g = await admin.collection('groups').getFirstListItem(`name = "${nombre}"`);
  const chatId = (await admin.collection('rooms').getFirstListItem(`group = "${g.id}" && kind = "chat"`)).id;
  for (let i = 1; i <= 40; i++) await admin.collection('messages').create({ room: chatId, author: g.owner, text: `mensaje ${i}` });
  await p.getByRole('button', { name: 'Sala de chat General' }).click();
  const lista = p.getByTestId('mensajes');
  const distancia = () => lista.evaluate((e) => e.scrollHeight - e.scrollTop - e.clientHeight);
  await expect.poll(distancia, { timeout: 10_000 }).toBeLessThan(48);
  // Se mueve solo (como cuando carga algo arriba): vuelve abajo.
  await lista.evaluate((e) => { e.scrollTop = 0; e.dispatchEvent(new Event('scroll')); });
  await expect.poll(distancia, { timeout: 5000 }).toBeLessThan(48);
  // Subo yo con la rueda: me deja donde estoy, aunque llegue algo.
  await lista.hover();
  await p.mouse.wheel(0, -2000);
  await expect.poll(distancia, { timeout: 5000 }).toBeGreaterThan(200);
  await lista.evaluate((e) => { const d = document.createElement('div'); d.style.height = '300px'; e.lastElementChild?.append(d); });
  await p.waitForTimeout(500);
  expect(await distancia()).toBeGreaterThan(200);
});

test('lo escrito sin mandar queda como borrador al ir a otra sala y volver', async ({ page: p }) => {
  await crearCuenta(p, 'Borra');
  await crearGrupo(p, 'Borradores');
  await p.getByRole('button', { name: 'Sala de chat General' }).click();
  const caja = p.locator('.compositor textarea, textarea:not(.edicion)').last();
  await caja.fill('a medio escribir');
  await p.getByRole('button', { name: 'Sala de voz General' }).click();
  await p.getByRole('button', { name: 'Sala de chat General' }).click();
  await expect(caja).toHaveValue('a medio escribir');
  await caja.press('Enter');
  await expect(p.getByTestId('mensaje').filter({ hasText: 'a medio escribir' })).toBeVisible();
  await p.getByRole('button', { name: 'Sala de voz General' }).click();
  await p.getByRole('button', { name: 'Sala de chat General' }).click();
  await expect(caja).toHaveValue('');
});

test('en la PC, las salas y los participantes se pliegan y queda recordado', async ({ page: p }) => {
  await crearCuenta(p, 'Plega');
  await crearGrupo(p, 'Plegables');
  await p.getByRole('button', { name: 'Sala de chat General' }).click();
  await p.getByRole('button', { name: 'Ocultar las salas' }).click();
  await expect(p.getByRole('button', { name: 'Sala de chat General' })).toHaveCount(0);
  await p.getByRole('button', { name: 'Ver participantes' }).click();
  await expect(p.locator('aside.participantes')).toHaveCount(0);
  expect(await p.evaluate(() => JSON.parse(localStorage.getItem('dm.paneles')!))).toEqual({ salas: true, gente: true });
  await p.getByRole('button', { name: 'Ver participantes' }).click();
  await expect(p.locator('aside.participantes')).toBeVisible();
  await p.getByRole('button', { name: 'Mostrar las salas' }).click();
  await expect(p.getByRole('button', { name: 'Sala de chat General' })).toBeVisible();
});

test('perfil: estado personalizado, No molestar y la tarjeta (color, juegos, redes, cumpleaños) que ven los demás', async ({ browser }) => {
  const a = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  await crearCuenta(a, 'Ana');
  const link = await crearGrupo(a, 'Tarjetas');
  const menu = a.locator('#menu-perfil');
  await a.locator('button.yo').click();
  await menu.getByRole('button', { name: '+ ¿Qué estás haciendo?' }).click();
  await menu.getByLabel('Estado personalizado').fill('Jugando Fortnite');
  await menu.getByLabel('Estado personalizado').press('Enter');
  await expect(menu.getByRole('button', { name: 'Jugando Fortnite' })).toBeVisible();
  await menu.getByRole('button', { name: /No molestar/ }).click();
  await menu.getByRole('button', { name: '1 h' }).click();
  await expect(menu.getByRole('button', { name: /No molestar\s*hasta \d/ })).toBeVisible();
  await expect(menu).not.toContainText('@test.local'); // sin mail en el menú: solo el @usuario
  await menu.getByRole('button', { name: /Novedades/ }).click();
  await expect(a.locator('dialog.novedades')).toBeVisible();
  await a.keyboard.press('Escape');

  await a.locator('button.yo').click();
  await menu.getByRole('button', { name: 'Editar perfil' }).click();
  const perfil = a.locator('dialog.editar');
  await perfil.getByRole('radio', { name: 'Color #e25c6f' }).click();
  await perfil.getByRole('tab', { name: 'Sobre mí' }).click();
  for (const j of ['Fortnite', 'GTA IV']) { await perfil.getByLabel('Agregar juego').fill(j); await perfil.getByLabel('Agregar juego').press('Enter'); }
  await perfil.getByLabel('Instagram').fill('https://www.instagram.com/osidis/');
  await perfil.getByRole('checkbox', { name: /Mostrar mi cumpleaños/ }).check();
  await perfil.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(perfil.getByText('Perfil guardado.')).toBeVisible();
  const previa = perfil.locator('.previa');
  for (const t of ['Jugando Fortnite', 'Fortnite', 'GTA IV', 'Instagram: osidis', '1 de enero']) await expect(previa).toContainText(t);
  await expect(perfil).not.toContainText('@test.local'); // el mail ya no está en Editar perfil

  // Beto entra al grupo: ve el estado en Participantes y la tarjeta completa en Ver perfil.
  const b = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  await crearCuenta(b, 'Beto');
  await unirse(b, link);
  const ana = b.locator('aside.participantes li', { hasText: 'Jugando Fortnite' });
  await expect(ana).toBeVisible();
  await ana.click({ button: 'right' });
  await b.getByRole('button', { name: 'Ver perfil' }).click();
  const tarjeta = b.locator('dialog.perfil');
  for (const t of ['Jugando Fortnite', 'Fortnite', 'GTA IV', 'Instagram: osidis', '1 de enero', 'En Thunderop desde']) await expect(tarjeta).toContainText(t);
  await expect(tarjeta.locator('.nombre')).toHaveCSS('color', 'rgb(226, 92, 111)');
});

test('el ojito muestra y oculta la contraseña escrita', async ({ page }) => {
  await page.goto('/');
  const clave = page.getByLabel('Contraseña');
  await clave.fill('mi-clave-123');
  await expect(clave).toHaveAttribute('type', 'password');
  await page.getByRole('button', { name: 'Mostrar la clave' }).click();
  await expect(clave).toHaveAttribute('type', 'text');
  await expect(clave).toHaveValue('mi-clave-123');
  await page.getByRole('button', { name: 'Ocultar la clave' }).click();
  await expect(clave).toHaveAttribute('type', 'password');
});
