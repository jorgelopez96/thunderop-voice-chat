import { expect, type Browser, type Locator, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import PocketBase from 'pocketbase';

/** El nombre es único en el servidor: se le suma un sufijo al azar ("Ana3f2a"; un contador se reinicia si Playwright cambia de worker); los specs buscan "Ana" por subcadena. */
/** Lo de `nombre` en un registro por nombre de usuario (que lleva el sufijo de `crearCuenta`). */
export const de = <T>(r: Record<string, T>, nombre: string) => Object.entries(r).find(([k]) => k.startsWith(nombre))?.[1];

/** Textos cortados o que no entran en su caja dentro de `raiz` (lo que se ve tapado o con scroll de costado). Vacío = todo entra. */
export const cortados = (raiz: Locator) => raiz.evaluate((r) => [r, ...r.querySelectorAll<HTMLElement>('*')].filter((e) => {
  if (!(e as HTMLElement).checkVisibility?.()) return false;
  return e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible';
}).map((e) => `${e.tagName.toLowerCase()}.${e.className} «${(e.textContent ?? '').trim().slice(0, 40)}»`));

const PB = `http://127.0.0.1:${process.env.E2E_PB_PORT ?? 8091}`;
let admin: PocketBase | undefined;

/** Cuenta completa (confirmada, invitada, términos y perfil al día) creada como superusuario: la pública queda frenada por la guarda de cuentas. */
export async function crearCuenta(page: Page, nombre: string, inicio = '/') {
  if (!admin) {
    admin = new PocketBase(PB);
    admin.autoCancellation(false);
    await admin.collection('_superusers').authWithPassword('admin@test.local', 'admin-pass-1234');
  }
  const sufijo = randomUUID().slice(0, 4);
  const email = `${nombre}-${randomUUID()}@test.local`;
  await admin.collection('users').create({
    email, password: 'clave-segura-123', passwordConfirm: 'clave-segura-123', name: `${nombre}${sufijo}`,
    username: `${nombre.toLowerCase()}${sufijo}`, terminos: 1, perfilCompleto: true, nacimiento: '1996-01-01', verified: true, invitado: true,
  });
  await page.goto(inicio);
  await page.getByLabel('Usuario o email').fill(email);
  await page.getByLabel('Contraseña').fill('clave-segura-123');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByRole('heading', { name: /^¡Hola/ })).toBeVisible();
}

/** Crea el grupo desde la portada y deja el link de invitación a la vista; lo devuelve. */
export async function crearGrupo(page: Page, nombre: string) {
  await page.getByRole('button', { name: 'Crear mi grupo' }).click(); // cuentas nuevas: estado vacío
  await page.getByPlaceholder('Nombre del grupo nuevo').fill(nombre);
  await page.getByRole('button', { name: 'Crear grupo' }).click();
  await page.getByRole('button', { name: nombre, exact: true }).click(); // menú del nombre del grupo
  await page.getByRole('button', { name: 'Invitar al grupo' }).click();
  const campo = page.getByTestId('link-invitacion');
  await expect(campo).toHaveValue(/invite/);
  const link = await campo.inputValue();
  await page.getByRole('button', { name: 'Cerrar' }).click();
  return link;
}

export async function unirse(page: Page, link: string) {
  await page.getByRole('button', { name: 'Unirme con código' }).click(); // cuentas nuevas: estado vacío
  await page.getByPlaceholder('Código o link de invitación').fill(link);
  await page.getByRole('button', { name: 'Unirme', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Salas de voz' })).toBeVisible();
}

/** Ana crea el grupo `nombre`; Beto y Caro se unen. Cada uno en su contexto; `antes` corre en cada página antes de navegar. */
export async function grupoDeTres(browser: Browser, nombre: string, antes?: (p: Page) => Promise<void>) {
  const [a, b, c] = await Promise.all([0, 1, 2].map(async () => {
    const p = await (await browser.newContext()).newPage();
    await antes?.(p);
    return p;
  }));
  await crearCuenta(a, 'Ana');
  const link = await crearGrupo(a, nombre);
  await crearCuenta(b, 'Beto');
  await unirse(b, link);
  await crearCuenta(c, 'Caro');
  await unirse(c, link);
  return [a, b, c] as const;
}

/** Le da `permisos` al rol "Todos" del grupo `nombre` (por el superuser): para pruebas de antes de los roles. */
export async function permisosATodos(nombre: string, permisos: string[]) {
  const g = await admin!.collection('groups').getFirstListItem(`name = "${nombre}"`);
  await admin!.collection('groups').update(g.id, { roles: [{ id: 'todos', nombre: 'Todos', color: '', permisos }, ...(g.roles ?? []).slice(1)] });
}
