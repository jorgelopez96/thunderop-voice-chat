/// <reference path="../pb_data/types.d.ts" />
// Estilo de letra del apodo (app/src/lib/perfil.ts, ESTILOS_LETRA). Vacío = normal. El apodo sigue guardándose normal.
migrate((app) => {
  const users = app.findCollectionByNameOrId("users");
  users.fields.add(new SelectField({ name: "fuente", maxSelect: 1,
    values: ["negrita", "cursiva", "guion", "gotica", "doble", "maquina", "burbujas", "versalitas"] }));
  app.save(users);
}, (app) => {
  const users = app.findCollectionByNameOrId("users");
  users.fields.removeByName("fuente");
  app.save(users);
});
