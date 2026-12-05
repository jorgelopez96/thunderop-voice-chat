import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { startLiveKit, startPocketBase } from '../../server/tests/harness';

// Stub de oEmbed: los E2E nunca le preguntan a YouTube. El título es "Tema <id>".
// En el mismo servidor, YT Music y Spotify con las respuestas recortadas de los tests del servidor:
// la búsqueda siempre da lo mismo y los datos de un video fallan (así los links siguen titulándose por oEmbed).
// LRCLIB devuelve siempre la misma letra con tiempos, a nombre del artista que se pidió.
const fixture = (f: string) => readFileSync(join(import.meta.dirname, '..', '..', 'server', 'tests', 'fixtures', 'musica', f), 'utf8');
function stubOembed(): Promise<{ url: string; stop(): Promise<void> }> {
  const srv = createServer((req, res) => {
    const ruta = new URL(req.url ?? '/', 'http://x').pathname;
    if (ruta === '/yt/search') return void res.writeHead(200, { 'content-type': 'application/json' }).end(fixture('ytm-buscar.json'));
    if (ruta.startsWith('/yt/')) return void res.writeHead(500).end();
    if (ruta === '/lrc/search') {
      const artistName = new URL(req.url ?? '/', 'http://x').searchParams.get('artist_name');
      return void res.writeHead(200, { 'content-type': 'application/json' })
        .end(JSON.stringify([{ artistName, instrumental: false, syncedLyrics: '[00:00.00]Primera línea de prueba\n[59:00.00]Última línea' }]));
    }
    if (ruta === '/embed/playlist/37i9dQZF1DXcBWIGoYBM5M') return void res.writeHead(200, { 'content-type': 'text/html' }).end(fixture('spotify-lista.html'));
    if (ruta.startsWith('/embed/')) return void res.writeHead(404).end();
    const watch = new URL(req.url ?? '/', 'http://x').searchParams.get('url') ?? '';
    const id = new URL(watch, 'http://x').searchParams.get('v') ?? '?';
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ title: `Tema ${id}` }));
  });
  return new Promise((ok) => srv.listen(0, '127.0.0.1', () => {
    const { port } = srv.address() as { port: number };
    ok({ url: `http://127.0.0.1:${port}/oembed`, stop: () => new Promise((r) => srv.close(() => r())) });
  }));
}

export default async function () {
  const oembed = await stubOembed();
  const lk = await startLiveKit().catch(async (e) => { await oembed.stop(); throw e; });
  try {
    const pb = await startPocketBase({
      port: Number(process.env.E2E_PB_PORT ?? 8091), // otro puerto si 8091 está ocupado (p. ej. una vista previa abierta)
      env: { LIVEKIT_URL: lk.wsUrl, LIVEKIT_API_URL: lk.apiUrl, LIVEKIT_API_KEY: lk.key, LIVEKIT_API_SECRET: lk.secret, YOUTUBE_OEMBED: oembed.url,
        YTMUSIC_API: oembed.url.replace('/oembed', '/yt'), SPOTIFY_EMBED: oembed.url.replace('/oembed', '/embed'),
        LRCLIB_API: oembed.url.replace('/oembed', '/lrc') },
    });
    return async () => { await pb.stop(); await lk.stop(); await oembed.stop(); };
  } catch (e) {
    await lk.stop();
    await oembed.stop();
    throw e;
  }
}
