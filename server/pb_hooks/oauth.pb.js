/// <reference path="../pb_data/types.d.ts" />
// Entrar con Google/Microsoft desde la app del celular. El flujo normal de PocketBase devuelve el resultado por
// realtime, pero Android congela la app mientras está el navegador adelante y esa conexión se corta. La app manda
// un `state` que empieza con "movil-" y acá, en vez de buscar la conexión realtime, se devuelve el navegador a la
// app con thunderop://oauth. El `code` solo sirve junto al code_verifier (PKCE), que nunca sale del celular.
routerUse((e) => {
  if (e.request.method !== "GET" || e.request.url.path !== "/api/oauth2-redirect") return e.next();
  const q = e.request.url.query();
  const state = q.get("state");
  if (!/^movil-[A-Za-z0-9]{32}$/.test(state)) return e.next();
  const datos = ["state", "code", "error"].filter((k) => q.get(k)).map((k) => `${k}=${encodeURIComponent(q.get(k))}`);
  return e.redirect(302, `thunderop://oauth?${datos.join("&")}`);
});
