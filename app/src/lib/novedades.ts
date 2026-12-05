// Novedades de la última versión. Se completa en cada release (viaja dentro de la app).
// Solo se muestra la última versión: al sacar una nueva, la entrada vieja se borra.
export type Novedad = { version: string; fecha: string; cambios: { tipo: 'nuevo' | 'arreglo'; texto: string }[] };

export const NOVEDADES: Novedad[] = [
  {
    version: '0.15.0', fecha: '2026-12-04', cambios: [
      { tipo: 'nuevo', texto: 'Música en grande: tocá el botón Música y ves la tapa del disco, los controles y la cola al lado. Con "Achicar" vuelve a la barrita de siempre.' },
      { tipo: 'nuevo', texto: 'Buscador de canciones: escribí un tema o un artista y aparecen solo canciones de YT Music, para agregarlas a la cola o ponerlas ahora.' },
      { tipo: 'nuevo', texto: 'Links de Spotify: pegá un tema, un álbum o una playlist y suena por YT Music (hasta 100 temas). Los que no encuentra te los avisa.' },
      { tipo: 'nuevo', texto: 'La cola muestra cuánto dura cada tema, en cuánto suena, cuánto queda en total y a qué hora termina.' },
      { tipo: 'nuevo', texto: 'Ojito para ver la contraseña mientras la escribís.' },
    ],
  },
];
