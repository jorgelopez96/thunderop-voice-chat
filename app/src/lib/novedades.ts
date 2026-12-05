// Novedades de la última versión. Se completa en cada release (viaja dentro de la app).
// Solo se muestra la última versión: al sacar una nueva, la entrada vieja se borra.
export type Novedad = { version: string; fecha: string; cambios: { tipo: 'nuevo' | 'arreglo'; texto: string }[] };

export const NOVEDADES: Novedad[] = [
  {
    version: '0.17.0', fecha: '2026-12-05', cambios: [
      { tipo: 'nuevo', texto: 'Estilo de letra para tu apodo (negrita, manuscrita, gótica, burbujas y más) y un botón para sumarle un emoji. Te siguen mencionando con @ igual.' },
      { tipo: 'nuevo', texto: 'Configuración → Cámara: probá tu cámara sin que nadie la vea y dejá elegidos el fondo, el tono, el espejo y en qué esquina va cuando transmitís con cámara.' },
      { tipo: 'nuevo', texto: 'Tu transmisión se ve grande, como las de los demás. La podés achicar u ocultar, y queda recordado.' },
      { tipo: 'nuevo', texto: 'Atajo para pausar la música, aviso si tu transmisión se corta y botón para probar las notificaciones.' },
      { tipo: 'arreglo', texto: 'Transmisión, Notificaciones y Atajos de Configuración, renovadas.' },
      { tipo: 'arreglo', texto: 'Con la música en grande ya no aparecen las tarjetas de la gente, y en Novedades la ✕ no pisa la fecha.' },
    ],
  },
];
