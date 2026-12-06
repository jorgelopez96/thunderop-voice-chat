// node scripts/linux.mjs: arma la app de Linux (AppImage y .deb) con Electron (ver app/electron/main.cjs).
// El WebView de Tauri en Linux (WebKitGTK) viene sin WebRTC en las distros: no había voz. Electron trae Chromium.
// La interfaz es la compilación web (`vite build --mode web`, servidor de producción en .env.web).
// Corre en Linux (lo usa .github/workflows/linux.yml); deja los archivos en app/release/linux/.
// Se actualiza sola: la app consulta latest-linux.json (ver electron/main.cjs).
import { copyFileSync, cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = fileURLToPath(new URL('../', import.meta.url));
const electron = join(app, 'electron');
const { version } = JSON.parse(readFileSync(join(app, 'src-tauri/tauri.conf.json'), 'utf8'));
const correr = (args, cwd) => execFileSync('npx', args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });

correr(['vite', 'build', '--mode', 'web'], app);
rmSync(join(electron, 'web'), { recursive: true, force: true });
cpSync(join(app, 'build'), join(electron, 'web'), { recursive: true });
copyFileSync(join(app, 'src-tauri/icons/icon.png'), join(electron, 'icono.png'));

rmSync(join(electron, 'dist'), { recursive: true, force: true });
correr(['electron-builder', '--linux', '--publish', 'never', `-c.extraMetadata.version=${version}`], electron);

const salida = join(app, 'release/linux');
mkdirSync(salida, { recursive: true });
for (const ext of ['.AppImage', '.deb']) {
  const f = readdirSync(join(electron, 'dist')).find((x) => x.endsWith(ext));
  copyFileSync(join(electron, 'dist', f), join(salida, `thunderop-${version}${ext}`));
}
// Va a /opt/thunderop/descargas junto con thunderop.deb/.AppImage en instaladores/: con eso la app avisa que hay versión nueva.
writeFileSync(join(salida, 'latest-linux.json'), JSON.stringify({ version }) + '\n');
console.log(`\nListo: ${salida}`);
