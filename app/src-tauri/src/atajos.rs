#![cfg_attr(not(windows), allow(dead_code))] // los ganchos de teclado y mouse son de Windows
//! Atajos globales (silenciar, ensordecer, pulsar para hablar): ganchos de bajo nivel de teclado y mouse de Windows,
//! así andan con la app atrás o en la bandeja. A la página solo le llegan las teclas asignadas (no es un registro de todo
//! lo que se escribe), salvo la próxima que se apriete mientras se asigna una. Las teclas siguen llegando a donde iban.
//! Windows no le pasa a una app común lo que se hace sobre una ventana de administrador (juegos que corren así).
//! Si el gancho tarda en volver, Windows lo saca sin avisar: por eso no emite desde adentro (lo hace otro hilo) y la página
//! puede preguntar si está puesto y cuándo vio la última tecla, y pedir que se vuelva a poner.

use std::collections::HashSet;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::mpsc::{channel, Sender};
use std::sync::{Mutex, OnceLock};
use tauri::{AppHandle, Emitter};

// Botones del mouse: códigos fuera del rango de las teclas (1 a 255).
const RUEDA: u32 = 0x1_0004;
const LATERAL_ATRAS: u32 = 0x1_0005;
const LATERAL_ADELANTE: u32 = 0x1_0006;

#[derive(Default)]
struct Estado { asignadas: HashSet<u32>, apretadas: HashSet<u32>, capturando: bool }

static ESTADO: OnceLock<Mutex<Estado>> = OnceLock::new();
static ENVIOS: OnceLock<Mutex<Sender<Envio>>> = OnceLock::new();
static PUESTO: AtomicBool = AtomicBool::new(false);
static ERROR: AtomicU32 = AtomicU32::new(0); // GetLastError de SetWindowsHookExW si no se pudo poner
static ULTIMO: AtomicU64 = AtomicU64::new(0); // ms (época Unix) de la última tecla o botón que vio el gancho
static HILO: AtomicU32 = AtomicU32::new(0);
fn estado() -> std::sync::MutexGuard<'static, Estado> { ESTADO.get_or_init(Default::default).lock().unwrap_or_else(|e| e.into_inner()) }

#[derive(Clone, serde::Serialize)]
struct Atajo { codigo: u32, abajo: bool }
#[derive(Clone, serde::Serialize)]
struct Capturado { codigo: u32, nombre: String }

enum Envio { Atajo(Atajo), Capturado(Capturado) }

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EstadoGancho { puesto: bool, error: u32, ultimo_ms: u64 }

pub fn iniciar(app: AppHandle) {
    let (tx, rx) = channel::<Envio>();
    if ENVIOS.set(Mutex::new(tx)).is_err() { return; }
    std::thread::spawn(move || {
        for envio in rx {
            let _ = match envio {
                Envio::Atajo(a) => app.emit("atajo", a),
                Envio::Capturado(c) => app.emit("atajo-capturado", c),
            };
        }
    });
    #[cfg(windows)]
    std::thread::spawn(|| unsafe { win::bucle() });
}

fn enviar(envio: Envio) {
    if let Some(tx) = ENVIOS.get() { let _ = tx.lock().unwrap_or_else(|e| e.into_inner()).send(envio); }
}

/// Lo llama el gancho con cada tecla o botón (sin las repeticiones de tener una tecla apretada).
fn llego(codigo: u32, abajo: bool, nombre: impl FnOnce() -> String) {
    let ahora = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0);
    ULTIMO.store(ahora, Ordering::Relaxed);
    let mut e = estado();
    if abajo && !e.apretadas.insert(codigo) { return; }
    if !abajo { e.apretadas.remove(&codigo); }
    if e.capturando && abajo {
        e.capturando = false;
        enviar(Envio::Capturado(Capturado { codigo, nombre: nombre() }));
    } else if e.asignadas.contains(&codigo) {
        enviar(Envio::Atajo(Atajo { codigo, abajo }));
    }
}

#[tauri::command]
pub fn atajos_asignar(codigos: Vec<u32>) { estado().asignadas = codigos.into_iter().collect(); }

/// `si`: la próxima tecla o botón que se apriete se manda como "atajo-capturado"; `false` cancela.
#[tauri::command]
pub fn atajos_capturar(si: bool) { estado().capturando = si; }

#[tauri::command]
pub fn atajos_estado() -> EstadoGancho {
    EstadoGancho { puesto: PUESTO.load(Ordering::Relaxed), error: ERROR.load(Ordering::Relaxed), ultimo_ms: ULTIMO.load(Ordering::Relaxed) }
}

/// Saca y vuelve a poner los ganchos (en su hilo, que es donde tienen que vivir). Para cuando Windows los sacó sin avisar.
#[tauri::command]
pub fn atajos_reenganchar() {
    #[cfg(windows)]
    unsafe { win::reenganchar() }
}

#[cfg(windows)]
mod win {
    use super::{llego, Ordering, ERROR, HILO, LATERAL_ADELANTE, LATERAL_ATRAS, PUESTO, RUEDA};
    const WM_APP: u32 = 0x8000; // al hilo del gancho: volver a poner los ganchos

    #[repr(C)]
    struct Teclado { vk: u32, scan: u32, flags: u32, time: u32, extra: usize }
    #[repr(C)]
    struct Raton { x: i32, y: i32, data: u32, flags: u32, time: u32, extra: usize }
    #[repr(C)]
    struct Mensaje { hwnd: isize, message: u32, wparam: usize, lparam: isize, time: u32, x: i32, y: i32, privado: u32 }
    type Gancho = unsafe extern "system" fn(i32, usize, isize) -> isize;

    #[link(name = "user32")]
    unsafe extern "system" {
        fn SetWindowsHookExW(id: i32, f: Gancho, modulo: isize, hilo: u32) -> isize;
        fn UnhookWindowsHookEx(h: isize) -> i32;
        fn PostThreadMessageW(hilo: u32, mensaje: u32, w: usize, l: isize) -> i32;
        fn CallNextHookEx(h: isize, codigo: i32, w: usize, l: isize) -> isize;
        fn GetMessageW(m: *mut Mensaje, hwnd: isize, min: u32, max: u32) -> i32;
        fn GetKeyNameTextW(l: i32, texto: *mut u16, tam: i32) -> i32;
    }
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn GetModuleHandleW(nombre: *const u16) -> isize;
        fn GetCurrentThreadId() -> u32;
        fn GetLastError() -> u32;
    }

    unsafe extern "system" fn teclado(codigo: i32, w: usize, l: isize) -> isize {
        if codigo >= 0 && matches!(w, 0x100 | 0x101 | 0x104 | 0x105) { // WM_(SYS)KEYDOWN / WM_(SYS)KEYUP
            let k = unsafe { &*(l as *const Teclado) };
            llego(k.vk, matches!(w, 0x100 | 0x104), || nombre_tecla(k));
        }
        unsafe { CallNextHookEx(0, codigo, w, l) }
    }

    unsafe extern "system" fn raton(codigo: i32, w: usize, l: isize) -> isize {
        if codigo >= 0 {
            let r = unsafe { &*(l as *const Raton) };
            let boton = match w {
                0x207 | 0x208 => Some(RUEDA), // WM_MBUTTONDOWN / UP
                0x20B | 0x20C => Some(if r.data >> 16 == 1 { LATERAL_ATRAS } else { LATERAL_ADELANTE }), // WM_XBUTTONDOWN / UP
                _ => None, // movimientos y los otros botones: nada (este gancho tiene que volver rápido)
            };
            if let Some(b) = boton {
                let nombre = match b { RUEDA => "Botón de la rueda", LATERAL_ATRAS => "Botón lateral de atrás", _ => "Botón lateral de adelante" };
                llego(b, matches!(w, 0x207 | 0x20B), || nombre.to_string());
            }
        }
        unsafe { CallNextHookEx(0, codigo, w, l) }
    }

    /// El nombre que le da Windows en el idioma del teclado ("F13", "PAUSA", "Num 5").
    fn nombre_tecla(k: &Teclado) -> String {
        let l = ((k.scan << 16) | if k.flags & 1 != 0 { 1 << 24 } else { 0 }) as i32; // bit 24: tecla extendida
        let mut texto = [0u16; 64];
        let n = unsafe { GetKeyNameTextW(l, texto.as_mut_ptr(), texto.len() as i32) };
        if n > 0 { String::from_utf16_lossy(&texto[..n as usize]) } else { format!("Tecla {}", k.vk) }
    }

    /// Pone los dos ganchos y anota si se pudo. Devuelve los que quedaron puestos (0 = no).
    unsafe fn poner() -> (isize, isize) {
        unsafe {
            let modulo = GetModuleHandleW(std::ptr::null());
            let t = SetWindowsHookExW(13, teclado, modulo, 0); // WH_KEYBOARD_LL
            let error_t = if t == 0 { GetLastError() } else { 0 };
            let r = SetWindowsHookExW(14, raton, modulo, 0); // WH_MOUSE_LL
            let error_r = if r == 0 { GetLastError() } else { 0 };
            PUESTO.store(t != 0 && r != 0, Ordering::Relaxed);
            ERROR.store(if error_t != 0 { error_t } else { error_r }, Ordering::Relaxed);
            (t, r)
        }
    }

    pub unsafe fn reenganchar() {
        let hilo = HILO.load(Ordering::Relaxed);
        if hilo != 0 { unsafe { PostThreadMessageW(hilo, WM_APP, 0, 0) }; }
    }

    pub unsafe fn bucle() {
        unsafe {
            HILO.store(GetCurrentThreadId(), Ordering::Relaxed);
            let (mut t, mut r) = poner();
            // Los ganchos de bajo nivel se atienden en el hilo que los puso: necesita su bucle de mensajes.
            let mut m = std::mem::zeroed::<Mensaje>();
            while GetMessageW(&mut m, 0, 0, 0) > 0 {
                if m.message == WM_APP {
                    if t != 0 { UnhookWindowsHookEx(t); }
                    if r != 0 { UnhookWindowsHookEx(r); }
                    (t, r) = poner();
                }
            }
        }
    }
}
