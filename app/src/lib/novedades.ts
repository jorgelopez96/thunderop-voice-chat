// Novedades de la última versión. Se completa en cada release (viaja dentro de la app).
// Solo se muestra la última versión: al sacar una nueva, la entrada vieja se borra.
export type Novedad = { version: string; fecha: string; cambios: { tipo: 'nuevo' | 'arreglo'; texto: string }[] };

export const NOVEDADES: Novedad[] = [
  {
    version: '0.16.0', fecha: '2026-12-05', cambios: [
      { tipo: 'nuevo', texto: 'Letras en la música: en la vista grande, la pestaña Letra muestra la letra del tema que suena y resalta la línea que se está cantando.' },
      { tipo: 'nuevo', texto: 'El botón Música te lleva directo a la sala de la llamada, estés en otro grupo, en un chat o en Inicio.' },
      { tipo: 'arreglo', texto: 'Los controles de la música quedan centrados: la pausa justo debajo de la tapa y el volumen aparte.' },
      { tipo: 'arreglo', texto: 'En la sala de voz las tarjetas de la gente llenan el espacio, centradas y sin tener que scrollear (también en el celular).' },
      { tipo: 'arreglo', texto: 'Celular: la música ya no se corre de costado al buscar, los títulos de la cola se leen mejor y el menú Más quedó acomodado.' },
    ],
  },
];
