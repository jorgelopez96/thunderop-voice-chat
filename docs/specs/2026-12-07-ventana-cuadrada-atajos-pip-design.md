# 0.18.2: ventana cuadrada, atajos que avisan, imagen con imagen

## Por qué
- Jorge usa la app en la mitad de arriba de su monitor vertical (1080×930 físicos, 125 % → ~864×744) con el navegador abajo.
  Hoy la ventana no baja de 960×640 y se sale al otro monitor (participantes y dock cortados). Más chico que eso no lo va a usar.
- A Exequia no le toma ninguna tecla al asignar un atajo (ni teclado ni mouse); a Jorge y a Axel sí. El gancho de Windows
  falla callado: la app no verifica si se puso ni avisa, y Windows lo saca sin avisar si alguna vez tarda en responder.
- Imagen con imagen en las transmisiones, como la de YouTube en el navegador: solo si sale con la tecnología de ahora.
  Si WebView2 no la deja, se descarta (no se arma una ventana propia).

## Enfoques considerados
- Ventana: (elegido) modo compacto de la vista de PC con la ventana angosta; descartado usar la vista de celular (táctil, otra navegación).
- Imagen con imagen: (elegido) la del sistema (`requestPictureInPicture`) si WebView2 la tiene; descartada la ventanita propia de Tauri
  (otro proceso, habría que reconectar a LiveKit) porque Jorge no quiere complicarla.

## Diseño
- Ventana: `minWidth`/`minHeight` a ~760×600. Por debajo de ~1000 px de ancho: participantes plegados en un botón (panel encima),
  columna de salas más angosta, dock sin el texto largo de estado y la píldora de música achicada. Nada se sale ni queda cortado
  a 864×744 (e2e con `cortados()`).
- Atajos: el gancho corre en su hilo y no emite desde adentro (un canal lo pasa a otro hilo, así responde rápido). Se guarda si se pudo
  poner y cuándo llegó el último evento. Si en Configuración → Atajos se aprieta una tecla con Thunderop adelante y el gancho no la vio,
  se asigna igual con la tecla de la página, se reengancha y se muestra un aviso con qué revisar (antivirus, anticheat, programa del
  teclado o mouse, abrir como administrador). Si el gancho no se pudo poner, el aviso aparece al abrir la solapa.
- Imagen con imagen: botón en los controles de cada transmisión, solo donde `document.pictureInPictureEnabled`.
