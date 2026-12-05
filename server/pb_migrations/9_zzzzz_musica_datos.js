/// <reference path="../pb_data/types.d.ts" />
// Datos de YT Music en cada canción (artista, duración y tapa) para la vista grande y el total de la cola.
// `duracionS` 0 = no se sabe (temas de listas de YouTube agregados antes).
// Límites del buscador y de los links de Spotify: cada pedido sale a YT Music o Spotify.
const LIMITES = [
  { label: "/api/musica/buscar", maxRequests: 30, duration: 10 },
  { label: "/api/musica/spotify", maxRequests: 10, duration: 10 },
  { label: "/api/musica/emparejar", maxRequests: 30, duration: 10 },
];
migrate((app) => {
  const canciones = app.findCollectionByNameOrId("canciones");
  canciones.fields.add(new TextField({ name: "artista", max: 200 }));
  canciones.fields.add(new NumberField({ name: "duracionS", onlyInt: true, min: 0 }));
  canciones.fields.add(new TextField({ name: "tapa", max: 500 }));
  app.save(canciones);
  const settings = app.settings();
  settings.rateLimits.rules = settings.rateLimits.rules.filter((r) => !LIMITES.some((l) => l.label === r.label)).concat(LIMITES);
  app.save(settings);
}, (app) => {
  const canciones = app.findCollectionByNameOrId("canciones");
  for (const n of ["artista", "duracionS", "tapa"]) canciones.fields.removeByName(n);
  app.save(canciones);
  const settings = app.settings();
  settings.rateLimits.rules = settings.rateLimits.rules.filter((r) => !LIMITES.some((l) => l.label === r.label));
  app.save(settings);
});
