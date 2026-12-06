// Novedades de la última versión. Se completa en cada release (viaja dentro de la app).
// Solo se muestra la última versión: al sacar una nueva, la entrada vieja se borra.
export type Novedad = { version: string; fecha: string; cambios: { tipo: 'nuevo' | 'arreglo'; texto: string }[] };

export const NOVEDADES: Novedad[] = [
  {
    version: '0.18.1', fecha: '2026-12-06', cambios: [
      { tipo: 'nuevo', texto: 'App de Linux renovada: ahora entra a la voz, suena la música y se puede compartir pantalla o una ventana, igual que en Windows y en el celular.' },
      { tipo: 'nuevo', texto: 'Linux: cuando sale una versión nueva aparece el botón Actualizar, como en Windows.' },
      { tipo: 'arreglo', texto: 'Todas las plataformas quedan en la misma versión.' },
    ],
  },
];
