// Novedades de la última versión. Se completa en cada release (viaja dentro de la app).
// Solo se muestra la última versión: al sacar una nueva, la entrada vieja se borra.
export type Novedad = { version: string; fecha: string; cambios: { tipo: 'nuevo' | 'arreglo'; texto: string }[] };

export const NOVEDADES: Novedad[] = [
  {
    version: '0.18.0', fecha: '2026-12-05', cambios: [
      { tipo: 'nuevo', texto: 'Configuración nueva: las secciones van en un menú al costado, agrupadas y con buscador. Arriba está tu perfil para editarlo sin salir.' },
      { tipo: 'nuevo', texto: 'Fondo Negro en Apariencia: negro puro, y combina con cualquier color.' },
      { tipo: 'arreglo', texto: 'En Configuración ya no se cortan los nombres de las secciones. Apariencia y Rendimiento ahora son secciones separadas.' },
      { tipo: 'arreglo', texto: 'Celular: Configuración muestra primero la lista de secciones y, al tocar una, la abre a pantalla completa.' },
    ],
  },
];
