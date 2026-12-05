// Datos de la tarjeta de perfil: redes (se guarda el usuario, el link se arma acá) y cumpleaños (MM-DD, sin año).
export const REDES = [
  ['instagram', 'Instagram', (u: string) => `https://www.instagram.com/${encodeURIComponent(u)}`],
  ['youtube', 'YouTube', (u: string) => `https://www.youtube.com/@${encodeURIComponent(u)}`],
  ['twitch', 'Twitch', (u: string) => `https://www.twitch.tv/${encodeURIComponent(u)}`],
  ['steam', 'Steam', (u: string) => `https://steamcommunity.com/id/${encodeURIComponent(u)}`],
] as const;
export type Red = (typeof REDES)[number][0];
export type Redes = Partial<Record<Red, string>>;

/** Lo que pega la gente ("@osidis", "instagram.com/osidis/") → "osidis"; lo que no sirve se descarta. */
export function usuarioDeRed(texto: string) {
  const u = texto.trim().replace(/\/+$/, '').split('/').pop()!.replace(/^@/, '');
  return /^[A-Za-z0-9._-]{0,40}$/.test(u) ? u : '';
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
/** "03-14" → "14 de marzo". */
export function cumpleTexto(mmdd: string) {
  const [m, d] = mmdd.split('-').map(Number);
  return MESES[m - 1] && d ? `${d} de ${MESES[m - 1]}` : '';
}

/** "2026-10-19 12:00:00.000Z" → "oct. 2026". */
export const desdeCuando = (creado: string) =>
  creado ? new Date(creado.replace(' ', 'T')).toLocaleDateString('es', { month: 'short', year: 'numeric' }) : '';

/** Colores para el nombre (el primero es el de siempre: sin color). */
export const COLORES = ['', '#b9b0ff', '#4fb8d8', '#5bc77a', '#e5b84b', '#f0884f', '#e25c6f', '#c96fc9'];

// Estilo de letra del apodo (como los generadores de "fuentes para Discord"): letras Unicode de otro alfabeto. El apodo se
// guarda normal y el estilo aparte (`fuente`), así se sigue encontrando y mencionando igual; se dibuja al mostrarlo.
// Solo cambian A-Z, a-z y (en algunos) 0-9: las tildes, la ñ y los emojis quedan como están.
type Mapa = (c: string) => string;
const desde = (may: number | ((l: string) => number), min: number, dig?: number): Mapa => (c) => {
  const n = c.codePointAt(0)!;
  if (n >= 65 && n <= 90) return String.fromCodePoint(typeof may === 'number' ? may + n - 65 : may(c));
  if (n >= 97 && n <= 122) return String.fromCodePoint(min + n - 97);
  if (dig !== undefined && n >= 48 && n <= 57) return String.fromCodePoint(dig + n - 48);
  return c;
};
// Las mayúsculas "dobles" que ya existían antes en Unicode no están en el bloque matemático.
const DOBLE: Record<string, number> = { C: 0x2102, H: 0x210d, N: 0x2115, P: 0x2119, Q: 0x211a, R: 0x211d, Z: 0x2124 };
const VERSALITAS = 'ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡxʏᴢ';
export const ESTILOS_LETRA = {
  negrita: ['Negrita', desde(0x1d5d4, 0x1d5ee, 0x1d7ec)],
  cursiva: ['Cursiva', desde(0x1d608, 0x1d622)],
  guion: ['Manuscrita', desde(0x1d4d0, 0x1d4ea)],
  gotica: ['Gótica', desde(0x1d56c, 0x1d586)],
  doble: ['Contorno', desde((l) => DOBLE[l] ?? 0x1d538 + l.charCodeAt(0) - 65, 0x1d552, 0x1d7d8)],
  maquina: ['Máquina', desde(0x1d670, 0x1d68a, 0x1d7f6)],
  burbujas: ['Burbujas', desde(0x24b6, 0x24d0)],
  versalitas: ['Versalitas', (c) => (/^[a-z]$/i.test(c) ? VERSALITAS[c.toLowerCase().charCodeAt(0) - 97] : c)],
} as const satisfies Record<string, readonly [string, Mapa]>;
export type EstiloLetra = keyof typeof ESTILOS_LETRA;

/** El apodo con su estilo de letra (sin estilo o uno desconocido: tal cual). */
export function conEstilo(texto: string, estilo: string | undefined): string {
  if (!estilo || !Object.hasOwn(ESTILOS_LETRA, estilo)) return texto;
  const mapa: Mapa = ESTILOS_LETRA[estilo as EstiloLetra][1];
  return [...texto].map(mapa).join('');
}
