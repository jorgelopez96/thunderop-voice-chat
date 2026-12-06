// Thunderop para Linux: la misma interfaz que la versión web (`npm run build:web`) dentro de Electron.
// El WebView de Tauri en Linux (WebKitGTK) viene sin WebRTC en las distros y no se podía entrar a la voz;
// Electron trae Chromium, con WebRTC, cámara y compartir pantalla.
const { app, BrowserWindow, Menu, Tray, desktopCapturer, ipcMain, net, protocol, session, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ORIGEN = 'app://thunderop';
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
