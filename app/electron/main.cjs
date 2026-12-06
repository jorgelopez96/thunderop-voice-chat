// Thunderop para Linux: la misma interfaz que la versión web (`npm run build:web`) dentro de Electron.
// El WebView de Tauri en Linux (WebKitGTK) viene sin WebRTC en las distros y no se podía entrar a la voz;
// Electron trae Chromium, con WebRTC, cámara y compartir pantalla.
const { app, BrowserWindow, Menu, Tray, desktopCapturer, ipcMain, net, protocol, session, shell } = require('electron');
const { execFile } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { pathToFileURL } = require('node:url');

const ORIGEN = 'app://thunderop';
const SERVIDOR = 'https://thunderop.duckdns.org';
// Clave pública de las actualizaciones de Linux. La privada no sale de la PC de Jorge (scripts/firmar-linux.mjs):
// aunque alguien tomara el servidor, no puede hacer instalar (como root, en el .deb) un archivo que no firmamos.
const CLAVE = crypto.createPublicKey({ key: Buffer.from('MCowBQYDK2VwAyEAFC/CvwCqGV7lGBAWsNGu2wNG+jX3oZ97MERvrVY9Xek=', 'base64'), format: 'der', type: 'spki' });
const WEB = path.join(__dirname, 'web');
const ICONO = path.join(__dirname, 'icono.png');

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } },
]);

if (!app.requestSingleInstanceLock()) app.quit();

let ventana = null;
let bandeja = null;
let saliendo = false;

const deLaApp = (url) => typeof url === 'string' && (url === ORIGEN || url.startsWith(ORIGEN + '/'));
const esWeb = (url) => /^https?:\/\//i.test(url);
const PERMISOS = new Set(['media', 'notifications', 'fullscreen', 'display-capture', 'clipboard-read', 'clipboard-sanitized-write', 'speaker-selection']);

function mostrar() {
  if (!ventana) return;
  if (ventana.isMinimized()) ventana.restore();
  ventana.show();
  ventana.focus();
}

/** Los archivos del build web; cualquier ruta que no sea un archivo cae en index.html (la app es una SPA). */
function servirWeb(pedido) {
  const ruta = decodeURIComponent(new URL(pedido.url).pathname);
  let archivo = path.normalize(path.join(WEB, ruta));
  if (!archivo.startsWith(WEB + path.sep) || !fs.existsSync(archivo) || fs.statSync(archivo).isDirectory()) {
    archivo = path.join(WEB, 'index.html');
  }
  return net.fetch(pathToFileURL(archivo).toString());
}

// Selector de qué compartir (pantalla o ventana): Chromium no trae uno propio dentro de Electron.
let pedido = null;
ipcMain.handle('selector:lista', () => pedido?.fuentes ?? []);
ipcMain.on('selector:elegir', (_e, id) => pedido?.fin(id));

function elegirFuente(fuentes) {
  if (fuentes.length <= 1) return Promise.resolve(fuentes[0] ?? null); // Wayland: el portal del sistema ya eligió
  if (pedido) return Promise.resolve(null);
  return new Promise((resolve) => {
    const w = new BrowserWindow({
      parent: ventana ?? undefined, modal: true, width: 760, height: 540, title: 'Elegí qué compartir',
      backgroundColor: '#161821', autoHideMenuBar: true, icon: ICONO,
      webPreferences: { preload: path.join(__dirname, 'selector-preload.cjs'), contextIsolation: true, sandbox: true },
    });
    pedido = {
      fuentes: fuentes.map((f) => ({ id: f.id, nombre: f.name, imagen: f.thumbnail.toDataURL(), pantalla: f.id.startsWith('screen:') })),
      fin: (id) => {
        pedido = null;
        resolve(fuentes.find((f) => f.id === id) ?? null);
        if (!w.isDestroyed()) w.close();
      },
    };
    const este = pedido;
    w.on('closed', () => { if (pedido === este) este.fin(null); });
    w.loadFile(path.join(__dirname, 'selector.html'));
  });
}

// Actualizaciones: la interfaz pasa la sesión (el servidor solo las da a cuentas). Se baja el mismo formato con el
// que se instaló: AppImage (corre con $APPIMAGE) o .deb. Queda en temp hasta que se toque "Actualizar".
const formato = () => (process.env.APPIMAGE ? 'thunderop.AppImage' : 'thunderop.deb');
let bajada = null; // { version, archivo }
let bajando = null;

function esMayor(a, b) {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

async function buscarActualizacion(token) {
  const r = await net.fetch(`${SERVIDOR}/api/actualizacion/latest-linux.json`, { headers: { Authorization: token } });
  if (!r.ok) return null;
  const { version, firmas } = await r.json();
  if (typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version) || !esMayor(version, app.getVersion())) return null;
  if (bajada?.version === version) return version;
  // En la carpeta del usuario (no en /tmp, compartida): nadie más puede cambiar el archivo antes de que apt lo instale como root.
  const carpeta = path.join(app.getPath('userData'), 'actualizacion');
  await fs.promises.rm(carpeta, { recursive: true, force: true });
  await fs.promises.mkdir(carpeta, { recursive: true, mode: 0o700 });
  const archivo = path.join(carpeta, formato());
  const d = await net.fetch(`${SERVIDOR}/api/actualizacion/${formato()}`, { headers: { Authorization: token } });
  if (!d.ok || !d.body) throw new Error(`No se pudo bajar la actualización (${d.status})`);
  const parcial = archivo + '.parcial';
  await pipeline(Readable.fromWeb(d.body), fs.createWriteStream(parcial));
  // La firma cubre formato, versión y sha256: tampoco sirve servir un archivo firmado de otra versión.
  const sha = await new Promise((ok, mal) => {
    const h = crypto.createHash('sha256');
    fs.createReadStream(parcial).on('data', (b) => h.update(b)).on('error', mal).on('end', () => ok(h.digest('hex')));
  });
  const firma = typeof firmas?.[formato()] === 'string' ? Buffer.from(firmas[formato()], 'base64') : null;
  if (!firma || !crypto.verify(null, Buffer.from(`${formato()}\n${version}\n${sha}`), CLAVE, firma)) {
    await fs.promises.rm(parcial, { force: true });
    throw new Error('La actualización no tiene una firma válida');
  }
  await fs.promises.rename(parcial, archivo);
  bajada = { version, archivo };
  return version;
}

ipcMain.handle('actualizar:buscar', (_e, token) => {
  if (process.platform !== 'linux' || typeof token !== 'string' || !token) return null;
  bajando ??= buscarActualizacion(token).finally(() => { bajando = null; });
  return bajando;
});

// AppImage: se reemplaza el archivo y se vuelve a abrir. .deb: apt lo instala con la contraseña (ventanita de pkexec).
ipcMain.handle('actualizar:instalar', async () => {
  if (!bajada) return;
  if (process.env.APPIMAGE) {
    const destino = process.env.APPIMAGE;
    await fs.promises.copyFile(bajada.archivo, destino + '.nuevo');
    await fs.promises.chmod(destino + '.nuevo', 0o755);
    await fs.promises.rename(destino + '.nuevo', destino);
    app.relaunch({ execPath: destino, args: [] });
  } else {
    await new Promise((ok, mal) => execFile('pkexec', ['apt-get', 'install', '-y', bajada.archivo], (err) => (err ? mal(err) : ok())));
    app.relaunch();
  }
  saliendo = true;
  app.exit(0);
});

function crearVentana() {
  ventana = new BrowserWindow({
    width: 1200, height: 760, minWidth: 960, minHeight: 640, title: 'Thunderop', icon: ICONO,
    backgroundColor: '#161821', autoHideMenuBar: true, show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false,
      // La voz sigue con la ventana en la bandeja: sin frenar timers (presencia, chequeos de la llamada).
      backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required', spellcheck: false,
    },
  });
  ventana.once('ready-to-show', () => ventana.show());
  // Afuera de la app, todo se abre en el navegador del sistema (links, login con Google/Microsoft).
  ventana.webContents.setWindowOpenHandler(({ url }) => {
    if (esWeb(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  ventana.webContents.on('will-navigate', (e, url) => {
    if (deLaApp(url)) return;
    e.preventDefault();
    if (esWeb(url)) void shell.openExternal(url);
  });
  // La X la manda a la bandeja (la voz sigue); se sale desde el menú del ícono.
  ventana.on('close', (e) => {
    if (saliendo || !bandeja) return;
    e.preventDefault();
    ventana.hide();
  });
  ventana.loadURL(ORIGEN + '/');
}

function crearBandeja() {
  try {
    bandeja = new Tray(ICONO);
  } catch {
    bandeja = null; // escritorio sin bandeja: la X cierra la app
    return;
  }
  bandeja.setToolTip('Thunderop');
  bandeja.setContextMenu(Menu.buildFromTemplate([
    { label: 'Abrir Thunderop', click: mostrar },
    { label: 'Salir', click: () => { saliendo = true; app.quit(); } },
  ]));
  bandeja.on('click', mostrar);
}

app.on('second-instance', mostrar);
app.on('before-quit', () => { saliendo = true; });

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  protocol.handle('app', servirWeb);
  const ses = session.defaultSession;
  // El reproductor de música es el de YouTube embebido: sin Referer (app:// no lo manda) responde el error 153 y no suena.
  ses.webRequest.onBeforeSendHeaders({ urls: ['https://www.youtube.com/*', 'https://www.youtube-nocookie.com/*'] }, (d, seguir) => {
    if (!d.requestHeaders.Referer) d.requestHeaders.Referer = 'https://www.thunderop.com/';
    seguir({ requestHeaders: d.requestHeaders });
  });
  ses.setPermissionRequestHandler((_wc, permiso, responder, datos) => responder(PERMISOS.has(permiso) && deLaApp(datos.requestingUrl)));
  ses.setPermissionCheckHandler((_wc, permiso, origen) => PERMISOS.has(permiso) && deLaApp(origen));
  ses.setDisplayMediaRequestHandler(async (_pedido, responder) => {
    try {
      const fuentes = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 320, height: 180 } });
      const elegida = await elegirFuente(fuentes);
      responder(elegida ? { video: elegida } : {});
    } catch {
      responder({});
    }
  });
  crearVentana();
  crearBandeja();
});

app.on('window-all-closed', () => app.quit());
