// Novedades de la última versión. Se completa en cada release (viaja dentro de la app).
// Solo se muestra la última versión: al sacar una nueva, la entrada vieja se borra.
export type Novedad = { version: string; fecha: string; cambios: { tipo: 'nuevo' | 'arreglo'; texto: string }[] };

export const NOVEDADES: Novedad[] = [
  {
    version: '0.18.2', fecha: '2026-12-07', cambios: [
      { tipo: 'nuevo', texto: 'La ventana se achica más: entra en media pantalla de un monitor vertical, con otra ventana abajo.' },
      { tipo: 'nuevo', texto: 'Imagen con imagen en las transmisiones: la sacás a una ventanita flotante y la seguís viendo mientras hacés otra cosa.' },
      { tipo: 'nuevo', texto: 'Con la ventana parada (monitor vertical), la música y la transmisión van una abajo de la otra.' },
      { tipo: 'nuevo', texto: 'Volumen de la música más fino: de 1 en 1, con el porcentaje, y suave en lo más bajo. El parlante de la barrita abre el volumen.' },
      { tipo: 'arreglo', texto: 'La barrita de la música ya no se corta con la ventana angosta.' },
      { tipo: 'arreglo', texto: 'Atajos: si Windows no le pasa el teclado a Thunderop, el atajo se asigna igual, la app vuelve a engancharse y te avisa qué revisar.' },
    ],
  },
];
