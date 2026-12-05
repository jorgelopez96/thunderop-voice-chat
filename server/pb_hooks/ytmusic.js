/// <reference path="../pb_data/types.d.ts" />
// YT Music y Spotify sin claves.
// YT Music: la API interna de music.youtube.com (la que usa su web). No es oficial: si Google la cambia, se arregla acá
// sin sacar versión de la app. YTMUSIC_VERSION pisa la versión de cliente si un día la rechazan.
// Spotify: la página del reproductor embebido trae nombre, artista y duración de cada tema (hasta 100 por lista).

const YT = () => $os.getenv("YTMUSIC_API") || "https://music.youtube.com/youtubei/v1";
const EMBED = () => $os.getenv("SPOTIFY_EMBED") || "https://open.spotify.com/embed";
const SOLO_CANCIONES = "EgWKAQIIAWoKEAkQBRAKEAMQBA==";

function yt(ruta, cuerpo) {
  const res = $http.send({
    url: `${YT()}/${ruta}?prettyPrint=false`,
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "https://music.youtube.com" },
    body: JSON.stringify(Object.assign({
      context: { client: { clientName: "WEB_REMIX", clientVersion: $os.getenv("YTMUSIC_VERSION") || "1.20251201.01.00", hl: "es", gl: "AR" } },
    }, cuerpo)),
    timeout: 8,
  });
  if (res.statusCode !== 200 || !res.json) throw new Error(`YT Music respondió ${res.statusCode}`);
  return res.json;
}

/** Todos los objetos `clave` que haya en `o`, a cualquier profundidad. */
function juntar(o, clave, out) {
  out = out || [];
  if (o && typeof o === "object") {
    if (o[clave]) out.push(o[clave]);
    for (const k in o) juntar(o[k], clave, out);
  }
  return out;
}

/** "3:43" o "1:02:03" → segundos; 0 si no es una duración. */
function segundos(t) {
  if (!/^\d+(:\d{2}){1,2}$/.test(t || "")) return 0;
  return t.split(":").reduce((a, x) => a * 60 + Number(x), 0);
}

/** Tapas de YT Music en 544 px (vienen en 60 o 120); las de i.ytimg.com quedan como vienen. */
function tapaGrande(url) {
  url = String(url || "");
  if (/^https:\/\/(lh3|yt3)\.googleusercontent\.com\//.test(url)) return url.replace(/=w\d+-h\d+(-[^/?#]*)?$/, "=w544-h544-l90-rj");
  return /^https:\/\/i\.ytimg\.com\//.test(url) ? url : "";
}

const texto = (runs) => (runs || []).map((r) => r.text).join("");

/** Canciones de YT Music para `q` (solo la sección Canciones: nada de videos sueltos ni covers subidos por gente). */
function buscar(q) {
  return juntar(yt("search", { query: q, params: SOLO_CANCIONES }), "musicResponsiveListItemRenderer").map((it) => {
    const cols = (it.flexColumns || []).map((c) => (c.musicResponsiveListItemFlexColumnRenderer || {}).text || {});
    const partes = texto((cols[1] || {}).runs).split(" • ");
    const duracionS = segundos(partes[partes.length - 1]);
    const thumbs = (((it.thumbnail || {}).musicThumbnailRenderer || {}).thumbnail || {}).thumbnails || [];
    return {
      videoId: (it.playlistItemData || {}).videoId || "",
      titulo: texto((cols[0] || {}).runs).slice(0, 200),
      artista: (partes[0] || "").slice(0, 200),
      album: duracionS && partes.length >= 3 ? partes[partes.length - 2].slice(0, 200) : "",
      duracionS,
      tapa: tapaGrande((thumbs[thumbs.length - 1] || {}).url),
    };
  }).filter((c) => /^[A-Za-z0-9_-]{11}$/.test(c.videoId) && c.titulo).slice(0, 20);
}

/** Título, artista, duración y tapa de un video cualquiera (para los links). null si YT Music no lo da. */
function video(videoId) {
  const p = juntar(yt("next", { videoId, isAudioOnly: true }), "playlistPanelVideoRenderer").filter((x) => x.videoId === videoId)[0];
  if (!p) return null;
  const thumbs = (p.thumbnail || {}).thumbnails || [];
  return {
    videoId,
    titulo: texto((p.title || {}).runs).slice(0, 200),
    artista: texto((p.longBylineText || p.shortBylineText || {}).runs).split(" • ")[0].slice(0, 200),
    duracionS: segundos(texto((p.lengthText || {}).runs)),
    tapa: tapaGrande((thumbs[thumbs.length - 1] || {}).url),
  };
}

/** Minúsculas, sin tildes, sin lo que va entre paréntesis ni "- Remaster…", sin artículo adelante. */
function normal(s) {
  return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/\(.*?\)|\[.*?\]/g, " ").replace(/\s-\s.*$/, " ").replace(/[^a-z0-9ñ ]+/g, " ")
    .replace(/^\s*(los|las|la|el|the)\s+/, "").replace(/\s+/g, " ").trim();
}

/** Los nombres de "A, B & C feat. D" (Spotify separa con coma; YT Music con "y" o "&"), normalizados. */
const nombres = (s) => String(s || "").split(/,|&|\s(?:y|and|x|feat\.?|ft\.?|con)\s/i).map(normal).filter(Boolean);

/** El tema de YT Music que corresponde a uno de Spotify. El artista tiene que coincidir entero (nada de "Pink Floyd Tribute Band").
 *  Primero la duración a ±5 s; si no hay, el mismo título a ±15 s (versiones con unos segundos de más). null si ninguno cierra. */
function emparejar(t) {
  const artistas = nombres(t.artista);
  const titulo = normal(t.titulo);
  const mismoArtista = (c) => !artistas.length || nombres(c.artista).some((x) => artistas.indexOf(x) >= 0);
  const cerca = (c, s) => !t.duracionS || !c.duracionS || Math.abs(c.duracionS - t.duracionS) <= s;
  const candidatos = buscar(`${t.titulo} ${artistas[0] || ""}`).filter(mismoArtista);
  return candidatos.filter((c) => cerca(c, 5))[0] || candidatos.filter((c) => cerca(c, 15) && normal(c.titulo) === titulo)[0] || null;
}

/** Tipo e id de un link (o URI) de Spotify; null si no es uno. */
function idSpotify(link) {
  const m = /^(?:https?:\/\/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(track|album|playlist)\/|spotify:(track|album|playlist):)([A-Za-z0-9]{22})(?:[?#/].*)?$/i
    .exec(String(link || "").trim());
  return m ? { tipo: (m[1] || m[2]).toLowerCase(), id: m[3] } : null;
}

/** Tema, álbum o lista de Spotify: { tipo, nombre, autor, tapa, temas: [{ titulo, artista, duracionS }] } (hasta 100). */
function spotify(link) {
  const sp = idSpotify(link);
  if (!sp) throw new BadRequestError("Ese link no es de un tema, álbum o lista de Spotify.");
  let res;
  try {
    res = $http.send({ url: `${EMBED()}/${sp.tipo}/${sp.id}`, method: "GET", headers: { "User-Agent": "Mozilla/5.0" }, timeout: 8 });
  } catch (_) { throw new ApiError(502, "Spotify no responde."); }
  if (res.statusCode === 404) throw new BadRequestError("No se encontró en Spotify. ¿Es pública?");
  const m = res.statusCode === 200 && /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/.exec(toString(res.body));
  let e = null;
  try { e = m && JSON.parse(m[1]).props.pageProps.state.data.entity; } catch (_) { /* sin datos */ }
  if (!e) throw new ApiError(502, "No se pudo leer el link de Spotify.");
  const fuentes = ((e.coverArt || {}).sources || []).concat(((e.visualIdentity || {}).image || []));
  const tapa = (fuentes.map((f) => f.url).filter((u) => /^https:\/\/[a-z0-9.-]+\.scdn\.co\//.test(u || ""))[0]) || "";
  const tema = (titulo, artista, ms) => ({ titulo: String(titulo || "").slice(0, 200), artista: String(artista || "").slice(0, 200), duracionS: Math.round((ms || 0) / 1000) });
  const temas = sp.tipo === "track"
    ? [tema(e.name || e.title, (e.artists || []).map((a) => a.name).join(", "), e.duration)]
    : (e.trackList || []).map((t) => tema(t.title, t.subtitle, t.duration));
  return {
    tipo: sp.tipo,
    nombre: String(e.name || e.title || "").slice(0, 200),
    autor: String(e.subtitle || (e.artists || []).map((a) => a.name).join(", ") || "").slice(0, 200),
    tapa,
    temas: temas.filter((t) => t.titulo).slice(0, 100),
  };
}

module.exports = { buscar, video, emparejar, spotify, idSpotify, segundos, tapaGrande, normal };
