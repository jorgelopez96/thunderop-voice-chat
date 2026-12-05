/// <reference path="../pb_data/types.d.ts" />
// Límite de las letras: cada pedido sale a LRCLIB o YT Music.
const LIMITE = { label: "/api/musica/letra", maxRequests: 20, duration: 10 };
migrate((app) => {
  const settings = app.settings();
  settings.rateLimits.rules = settings.rateLimits.rules.filter((r) => r.label !== LIMITE.label).concat([LIMITE]);
  app.save(settings);
}, (app) => {
  const settings = app.settings();
  settings.rateLimits.rules = settings.rateLimits.rules.filter((r) => r.label !== LIMITE.label);
  app.save(settings);
});
