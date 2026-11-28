// Zoom con dos dedos dentro de una transmisión (la página no tiene zoom en el celular): pellizcar agranda hasta 5x,
// un dedo arrastra la imagen agrandada y doble toque vuelve a 1x. `girada`: la transmisión está rotada 90° con CSS,
// así que lo que el dedo mueve en la pantalla se pasa a los ejes del video.

export type Zoom = { s: number; x: number; y: number };
const MAX = 5;

/** Que la imagen agrandada no se salga de su caja (`w` x `h`, en los ejes del video). */
export function limitar(z: Zoom, w: number, h: number): Zoom {
  const s = Math.min(MAX, Math.max(1, z.s));
  const mx = ((s - 1) * w) / 2, my = ((s - 1) * h) / 2;
  return { s, x: Math.min(mx, Math.max(-mx, z.x)), y: Math.min(my, Math.max(-my, z.y)) };
}

/** Lo que se movió en la pantalla, en los ejes del video (rotado 90° a la derecha si `girada`). */
export const enEjes = (dx: number, dy: number, girada: boolean) => (girada ? { dx: dy, dy: -dx } : { dx, dy });

type Opciones = { activo: boolean; girada: boolean; alCambiar: (z: Zoom) => void };

/** Acción de Svelte sobre la caja de la transmisión. */
export function zoomTactil(nodo: HTMLElement, op: Opciones) {
  let o = op;
  let z: Zoom = { s: 1, x: 0, y: 0 };
  const dedos = new Map<number, { x: number; y: number }>();
  let ultimoToque = 0;

  const caja = () => {
    const r = nodo.getBoundingClientRect(); // ya rotada: ancho y alto se dan vuelta
    return o.girada ? { w: r.height, h: r.width } : { w: r.width, h: r.height };
  };
  const poner = (n: Zoom) => { const { w, h } = caja(); z = limitar(n, w, h); o.alCambiar(z); };
  const medio = () => { const [a, b] = [...dedos.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) }; };

  function abajo(e: PointerEvent) {
    if (!o.activo || e.pointerType !== 'touch' || (e.target as Element).closest('button, input')) return;
    dedos.set(e.pointerId, { x: e.clientX, y: e.clientY });
    nodo.setPointerCapture(e.pointerId);
    if (dedos.size === 1) {
      if (e.timeStamp - ultimoToque < 300) poner({ s: 1, x: 0, y: 0 });
      ultimoToque = e.timeStamp;
    }
  }
  function mueve(e: PointerEvent) {
    const antes = dedos.get(e.pointerId);
    if (!antes) return;
    if (dedos.size === 2) {
      const m0 = medio();
      dedos.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const m1 = medio();
      const { dx, dy } = enEjes(m1.x - m0.x, m1.y - m0.y, o.girada);
      poner({ s: m0.d ? (z.s * m1.d) / m0.d : z.s, x: z.x + dx, y: z.y + dy });
    } else if (dedos.size === 1 && z.s > 1) {
      dedos.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const { dx, dy } = enEjes(e.clientX - antes.x, e.clientY - antes.y, o.girada);
      poner({ ...z, x: z.x + dx, y: z.y + dy });
    } else dedos.set(e.pointerId, { x: e.clientX, y: e.clientY });
  }
  const suelta = (e: PointerEvent) => { dedos.delete(e.pointerId); };

  nodo.addEventListener('pointerdown', abajo);
  nodo.addEventListener('pointermove', mueve);
  nodo.addEventListener('pointerup', suelta);
  nodo.addEventListener('pointercancel', suelta);
  return {
    update(n: Opciones) {
      // Al salir de la pantalla completa o al girar, vuelve a 1x.
      if (n.activo !== o.activo || n.girada !== o.girada) { o = n; dedos.clear(); poner({ s: 1, x: 0, y: 0 }); }
      else o = n;
    },
    destroy() {
      nodo.removeEventListener('pointerdown', abajo);
      nodo.removeEventListener('pointermove', mueve);
      nodo.removeEventListener('pointerup', suelta);
      nodo.removeEventListener('pointercancel', suelta);
    },
  };
}
