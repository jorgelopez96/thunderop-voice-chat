window.selector.lista().then((fuentes) => {
  for (const f of fuentes) {
    const b = document.createElement('button');
    b.className = 'fuente';
    const img = document.createElement('img');
    img.src = f.imagen;
    img.alt = '';
    const nombre = document.createElement('span');
    nombre.textContent = f.nombre;
    b.append(img, nombre);
    b.addEventListener('click', () => window.selector.elegir(f.id));
    document.getElementById(f.pantalla ? 'pantallas' : 'ventanas').append(b);
  }
});
document.getElementById('cancelar').addEventListener('click', () => window.selector.elegir(null));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') window.selector.elegir(null); });
