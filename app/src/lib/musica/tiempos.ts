// Cuentas de la cola para la vista grande y la píldora: cuánto dura todo, cuánto falta y en cuánto suena cada tema.
// `duracionS` 0 = no se sabe (temas viejos): no suman, se cuentan aparte y cortan el "en cuánto" de los que siguen.

type Tema = { id: string; estado: string; duracionS?: number };

export type Resumen = {
  temas: number; // la que suena + las que esperan
  totalS: number; // lo que duran entre todas (las conocidas)
  quedaS: number; // lo que falta: el resto de la que suena + las que esperan
  sinDuracion: number;
  /** Segundos hasta que arranca cada tema que espera; null si antes hay uno de duración desconocida. */
  en: Map<string, number | null>;
};

/** `t`: por dónde va la que suena (s). `durActual`: la duración que da el reproductor, por si el tema no la tiene. */
export function resumen(cola: Tema[], t: number, durActual = 0): Resumen {
  const vivas = cola.filter((c) => c.estado === 'sonando' || c.estado === 'cola');
  const dur = (c: Tema) => (c.estado === 'sonando' ? c.duracionS || durActual : c.duracionS) || 0;
  const en = new Map<string, number | null>();
  let reloj: number | null = 0, totalS = 0, quedaS = 0, sinDuracion = 0;
  // La que suena va primero aunque en la cola esté más abajo (Poner ahora).
  const orden = [...vivas.filter((c) => c.estado === 'sonando'), ...vivas.filter((c) => c.estado === 'cola')];
  for (const c of orden) {
    const d = dur(c);
    if (!d) sinDuracion++;
    totalS += d;
    if (c.estado === 'sonando') {
      const resto = d ? Math.max(0, d - t) : 0;
      quedaS += resto;
      reloj = d ? resto : null;
    } else {
      en.set(c.id, reloj);
      quedaS += d;
      reloj = reloj === null || !d ? null : reloj + d;
    }
  }
  return { temas: orden.length, totalS, quedaS, sinDuracion, en };
}

/** 225 → "3:45"; 3725 → "1:02:05". */
export function reloj(s: number): string {
  s = Math.max(0, Math.floor(s));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`;
}

/** 1920 → "32 min"; 11520 → "3 h 12 min"; menos de un minuto → "1 min". */
export function largo(s: number): string {
  const min = Math.max(1, Math.round(s / 60));
  return min >= 60 ? `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}` : `${min} min`;
}
