import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { startPocketBase, type Harness } from './harness';

// Stub de oEmbed: `modo` decide si responde con título o con 500.
// En el mismo servidor, YT Music (/yt/search, /yt/next) y el embed de Spotify con respuestas reales recortadas (fixtures/musica);
// YT Music arranca caído (`ytModo`) para que los tests de siempre sigan por oEmbed.
let modo: 'ok' | 'falla' = 'ok';
let ytModo: 'ok' | 'falla' = 'falla';
let lrcModo: 'ok' | 'falla' = 'falla'; // LRCLIB (/lrc/search) para las letras
const fixture = (f: string) => readFileSync(join(__dirname, 'fixtures', 'musica', f), 'utf8');
let oembed: Server;
let h: Harness;
beforeAll(async () => {
  oembed = createServer((req, res) => {
    const ruta = new URL(req.url!, 'http://x').pathname;
    if (ruta.startsWith('/yt/')) {
      if (ytModo === 'falla') { res.writeHead(500).end(); return; }
      if (ruta === '/yt/browse') {
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ contents: { musicDescriptionShelfRenderer: { description: { runs: [{ text: 'Letra de YT Music\nsin tiempos' }] } } } }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(fixture(ruta === '/yt/search' ? 'ytm-buscar.json' : 'ytm-video.json'));
      return;
    }
    if (ruta === '/lrc/search') {
      if (lrcModo === 'falla') { res.writeHead(500).end(); return; }
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(fixture('lrclib-buscar.json'));
      return;
    }
    if (ruta.startsWith('/embed/')) {
      if (ruta === '/embed/playlist/37i9dQZF1DXcBWIGoYBM5M') res.writeHead(200, { 'Content-Type': 'text/html' }).end(fixture('spotify-lista.html'));
      else res.writeHead(404).end();
      return;
    }
    if (modo === 'falla') { res.writeHead(500).end(); return; }
    const url = new URL(req.url!, 'http://x').searchParams.get('url') ?? '';
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ title: `Tema ${url.slice(-11)}` }));
  });
  await new Promise<void>((ok) => oembed.listen(0, '127.0.0.1', ok));
  const { port } = oembed.address() as { port: number };
  h = await startPocketBase({ env: { YOUTUBE_OEMBED: `http://127.0.0.1:${port}/oembed`, YTMUSIC_API: `http://127.0.0.1:${port}/yt`,
    SPOTIFY_EMBED: `http://127.0.0.1:${port}/embed`, LRCLIB_API: `http://127.0.0.1:${port}/lrc` } });
});
afterAll(async () => {
  await h.stop();
  await new Promise((ok) => oembed.close(ok));
});

const unirse = (pb: any, code: string) => pb.send('/api/invites/join', { method: 'POST', body: { code } });
const musica = (pb: any, room: string, body: object) => pb.send(`/api/rooms/${room}/musica`, { method: 'POST', body });
const yt = (id: string) => `https://www.youtube.com/watch?v=${id}`;

async function setup() {
  const a = await h.nuevoUsuario('ana');
  const b = await h.nuevoUsuario('beto');
  const c = await h.nuevoUsuario('carla');
  const g = await a.collection('groups').create({ name: 'g' });
  const inv = await a.collection('invites').create({ group: g.id });
  await unirse(b, inv.code);
  // Con roles, música/videos/sonidos piden permiso: acá el rol Todos los tiene, como antes de los roles.
  await a.collection('groups').update(g.id, { roles: [{ id: 'todos', nombre: 'Todos', color: '', permisos: ['agregarMusica', 'cola'] }] });
  const salas = await a.collection('rooms').getFullList({ filter: `group = "${g.id}"` });
  const voz = salas.find((r) => r.kind === 'voz')!.id;
  const chat = salas.find((r) => r.kind === 'chat')!.id;
  return { a, b, c, g, voz, chat };
}

const canciones = (pb: any, room: string) => pb.collection('canciones').getFullList({ filter: `room = "${room}"`, sort: 'created' });

describe('música', () => {
  it('agregar el primer link arranca a sonar con título del oEmbed', async () => {
    const { b, voz } = await setup();
    const r = await musica(b, voz, { accion: 'agregar', url: 'https://youtu.be/dQw4w9WgXcQ?t=42' });
    const [c] = await canciones(b, voz);
    expect(c).toMatchObject({ videoId: 'dQw4w9WgXcQ', titulo: 'Tema dQw4w9WgXcQ', estado: 'sonando', agregadoPor: b.authStore.record.id });
    expect(r.reproduccion).toMatchObject({ room: voz, actual: c.id, pausaS: null });
    expect(r.reproduccion.inicioMs - r.ahora).toBe(1500);
    // la reproducción también se lee por la colección
    expect((await b.collection('reproducciones').getFullList())[0].actual).toBe(c.id);
  });

  it('agregar con oEmbed caído usa el título genérico', async () => {
    const { b, voz } = await setup();
    modo = 'falla';
    try {
      await musica(b, voz, { accion: 'agregar', url: yt('aaaaaaaaaaa') });
    } finally { modo = 'ok'; }
    expect((await canciones(b, voz))[0].titulo).toBe('Video de YouTube');
  });

  it('link inválido da 400 con el mensaje', async () => {
    const { b, voz } = await setup();
    const validos = [
      'https://www.youtube.com/watch?v=AAAAAAAAAA1&list=x',
      'https://youtube.com/watch?feature=share&v=AAAAAAAAAA2',
      'https://youtu.be/AAAAAAAAAA3',
      'https://www.youtube.com/shorts/AAAAAAAAAA4',
      'https://music.youtube.com/watch?v=AAAAAAAAAA5',
      'https://m.youtube.com/watch?v=AAAAAAAAA_6',
      'youtube.com/watch?v=AAAAAAAAA-7',
    ];
    for (const url of validos) await musica(b, voz, { accion: 'agregar', url });
    expect((await canciones(b, voz)).map((c: any) => c.videoId)).toEqual(
      ['AAAAAAAAAA1', 'AAAAAAAAAA2', 'AAAAAAAAAA3', 'AAAAAAAAAA4', 'AAAAAAAAAA5', 'AAAAAAAAA_6', 'AAAAAAAAA-7']);

    const invalidos = [
      'https://youtube.com.evil.com/watch?v=AAAAAAAAAAA',
      'https://evil.com/watch?v=AAAAAAAAAAA',
      'https://youtube.com@evil.com/watch?v=AAAAAAAAAAA',
      'https://www.youtube.com/watch?v=corto',
      'https://www.youtube.com/watch?v=AAAAAAAAAAAB',
      'https://www.youtube.com/watch',
      'https://vimeo.com/123',
      'cualquier cosa',
      '',
    ];
    for (const url of invalidos) {
      await expect(musica(b, voz, { accion: 'agregar', url }), url).rejects.toMatchObject({
        status: 400, response: { message: 'Ese link no es de YouTube.' },
      });
    }
  });

  it('agregarLista suma la tanda en orden y arranca la primera; rechaza ids inválidos', async () => {
    const { b, voz } = await setup();
    const canciones = ['LLLLLLLLLL1', 'LLLLLLLLLL2', 'LLLLLLLLLL3'].map((videoId) => ({ videoId, titulo: `T ${videoId}` }));
    const r = await musica(b, voz, { accion: 'agregarLista', canciones });
    const cola = await b.collection('canciones').getFullList({ filter: `room = "${voz}"`, sort: 'created,orden' });
    expect(cola.map((c: any) => c.videoId)).toEqual(['LLLLLLLLLL1', 'LLLLLLLLLL2', 'LLLLLLLLLL3']);
    expect(r.reproduccion.actual).toBe(cola[0].id);
    await expect(musica(b, voz, { accion: 'agregarLista', canciones: [{ videoId: 'x', titulo: 'y' }] })).rejects.toMatchObject({ status: 400 });
    await expect(musica(b, voz, { accion: 'agregarLista', canciones: [] })).rejects.toMatchObject({ status: 400 });
  });

  it('pausar y reanudar conservan la posición', async () => {
    const { b, voz } = await setup();
    const r0 = await musica(b, voz, { accion: 'agregar', url: yt('BBBBBBBBBBB') });
    // la corremos 10 s hacia atrás para tener una posición no trivial
    await h.admin.collection('reproducciones').update(r0.reproduccion.id, { inicioMs: r0.ahora - 10000 });
    const p = await musica(b, voz, { accion: 'pausar' });
    expect(p.reproduccion.pausaS).toBeGreaterThan(10 - 1.5);
    expect(p.reproduccion.pausaS).toBeLessThan(10 + 1.5);
    await new Promise((r) => setTimeout(r, 700));
    const s = await musica(b, voz, { accion: 'reanudar' });
    expect(s.reproduccion.pausaS).toBeNull();
    expect(Math.abs((s.ahora - s.reproduccion.inicioMs) / 1000 - p.reproduccion.pausaS)).toBeLessThan(1.5);
  });

  it('terminó duplicado avanza una sola vez', async () => {
    const { a, b, voz } = await setup();
    await musica(b, voz, { accion: 'agregar', url: yt('CCCCCCCCCC1') });
    await musica(b, voz, { accion: 'agregar', url: yt('CCCCCCCCCC2') });
    await musica(b, voz, { accion: 'agregar', url: yt('CCCCCCCCCC3') });
    const [c1, c2] = await canciones(b, voz);
    await Promise.all([a, b, a, b].map((pb) => musica(pb, voz, { accion: 'termino', cancionId: c1.id })));
    const despues = await canciones(b, voz);
    expect(despues.map((c: any) => c.estado)).toEqual(['hecha', 'sonando', 'cola']);
    expect((await b.collection('reproducciones').getFullList())[0].actual).toBe(c2.id);
  });

  it('saltar con id viejo no hace nada', async () => {
    const { b, voz } = await setup();
    await musica(b, voz, { accion: 'agregar', url: yt('DDDDDDDDDD1') });
    await musica(b, voz, { accion: 'agregar', url: yt('DDDDDDDDDD2') });
    const [c1, c2] = await canciones(b, voz);
    await musica(b, voz, { accion: 'saltar', cancionId: c1.id });
    const r = await musica(b, voz, { accion: 'saltar', cancionId: c1.id });
    expect(r.reproduccion.actual).toBe(c2.id);
    expect((await canciones(b, voz)).map((c: any) => c.estado)).toEqual(['hecha', 'sonando']);
  });

  it('error marca la canción y salta', async () => {
    const { b, voz } = await setup();
    await musica(b, voz, { accion: 'agregar', url: yt('EEEEEEEEEE1') });
    await musica(b, voz, { accion: 'agregar', url: yt('EEEEEEEEEE2') });
    const [c1, c2] = await canciones(b, voz);
    const r = await musica(b, voz, { accion: 'error', cancionId: c1.id });
    expect(r.reproduccion.actual).toBe(c2.id);
    expect((await canciones(b, voz)).map((c: any) => c.estado)).toEqual(['error', 'sonando']);
  });

  it('quitar una de la cola la borra', async () => {
    const { a, b, voz } = await setup();
    await musica(b, voz, { accion: 'agregar', url: yt('FFFFFFFFFF1') });
    await musica(b, voz, { accion: 'agregar', url: yt('FFFFFFFFFF2') });
    const [c1, c2] = await canciones(b, voz);
    const r = await musica(a, voz, { accion: 'quitar', cancionId: c2.id });
    expect(r.reproduccion.actual).toBe(c1.id);
    expect((await canciones(b, voz)).map((c: any) => c.id)).toEqual([c1.id]);
  });

  it('ordenar mueve la cola (también la que suena, sin cortarla) y la siguiente es la primera en espera', async () => {
    const { a, b, c, voz } = await setup();
    const canciones = ['OOOOOOOOOO1', 'OOOOOOOOOO2', 'OOOOOOOOOO3'].map((videoId) => ({ videoId, titulo: videoId }));
    await musica(b, voz, { accion: 'agregarLista', canciones });
    await musica(b, voz, { accion: 'agregar', url: yt('OOOOOOOOOO4') });
    const cola = () => b.collection('canciones').getFullList({ filter: `room = "${voz}"`, sort: 'orden,created' });
    const [c1, c2, c3, c4] = await cola();
    const r0 = (await b.collection('reproducciones').getFullList())[0];

    const r = await musica(a, voz, { accion: 'ordenar', ids: [c3.id, c1.id, c4.id, c2.id] });
    expect((await cola()).map((x: any) => x.id)).toEqual([c3.id, c1.id, c4.id, c2.id]);
    expect(r.reproduccion).toMatchObject({ actual: c1.id, inicioMs: r0.inicioMs });

    // termina la que suena: sigue la primera en espera de la lista
    const t = await musica(b, voz, { accion: 'termino', cancionId: c1.id });
    expect(t.reproduccion.actual).toBe(c3.id);
    // lo nuevo va al final
    await musica(b, voz, { accion: 'agregar', url: yt('OOOOOOOOOO5') });
    expect((await cola()).at(-1).videoId).toBe('OOOOOOOOOO5');

    const rechazo = { status: 400, response: { message: 'La cola cambió mientras la ordenabas. Probá de nuevo.' } };
    const vigentes = (await cola()).filter((x: any) => x.estado !== 'hecha').map((x: any) => x.id);
    for (const ids of [vigentes.slice(1), [...vigentes, c1.id], [vigentes[0], ...vigentes.slice(0, -1)], 'x', [...vigentes.slice(0, -1), '__proto__']]) {
      await expect(musica(b, voz, { accion: 'ordenar', ids }), String(ids)).rejects.toMatchObject(rechazo);
    }
    await expect(musica(c, voz, { accion: 'ordenar', ids: vigentes })).rejects.toMatchObject({ status: 403 });
  });

  it('la última que termina deja actual vacío', async () => {
    const { b, voz } = await setup();
    await musica(b, voz, { accion: 'agregar', url: yt('GGGGGGGGGG1') });
    const [c1] = await canciones(b, voz);
    const r = await musica(b, voz, { accion: 'termino', cancionId: c1.id });
    expect(r.reproduccion.actual).toBe('');
    // la siguiente que se agrega arranca sola
    const r2 = await musica(b, voz, { accion: 'agregar', url: yt('GGGGGGGGGG2') });
    expect(r2.reproduccion.actual).not.toBe('');
  });

  it('GET devuelve el estado y la hora del servidor sin tocar nada', async () => {
    const { b, voz } = await setup();
    const leer = () => b.send(`/api/rooms/${voz}/musica`, { method: 'GET' });
    const t0 = Date.now();
    const vacia = await leer();
    expect(vacia.reproduccion).toBeNull();
    expect(Math.abs(vacia.ahora - t0)).toBeLessThan(2000);
    const r = await musica(b, voz, { accion: 'agregar', url: yt('LLLLLLLLLLL') });
    const g = await leer();
    expect(g.reproduccion).toMatchObject({ id: r.reproduccion.id, actual: r.reproduccion.actual, inicioMs: r.reproduccion.inicioMs, pausaS: null });
  });

  it('GET de alguien de afuera da 403 y en chat 400', async () => {
    const { b, c, voz, chat } = await setup();
    await expect(c.send(`/api/rooms/${voz}/musica`, { method: 'GET' })).rejects.toMatchObject({ status: 403 });
    await expect(b.send(`/api/rooms/${chat}/musica`, { method: 'GET' })).rejects.toMatchObject({ status: 400, response: { message: 'No es una sala de voz.' } });
  });

  it('alguien de afuera recibe 403', async () => {
    const { c, voz } = await setup();
    await expect(musica(c, voz, { accion: 'agregar', url: yt('HHHHHHHHHHH') })).rejects.toMatchObject({ status: 403 });
    await expect(c.collection('canciones').getFullList()).resolves.toHaveLength(0);
  });

  it('en una sala de chat da 400', async () => {
    const { b, chat } = await setup();
    await expect(musica(b, chat, { accion: 'agregar', url: yt('IIIIIIIIIII') })).rejects.toMatchObject({ status: 400, response: { message: 'No es una sala de voz.' } });
  });

  it('los clientes no escriben las colecciones directo', async () => {
    const { b, voz } = await setup();
    await expect(b.collection('canciones').create({ room: voz, videoId: 'JJJJJJJJJJJ', titulo: 'x', estado: 'sonando' }))
      .rejects.toMatchObject({ status: 403 });
  });

  it('borrar la sala de voz con música sonando no falla y limpia todo', async () => {
    const { a, b, voz } = await setup();
    await musica(b, voz, { accion: 'agregar', url: yt('KKKKKKKKKK1') });
    await musica(b, voz, { accion: 'agregar', url: yt('KKKKKKKKKK2') });
    await a.collection('rooms').delete(voz);
    const filtro = { filter: `room = "${voz}"` };
    await expect(h.admin.collection('canciones').getFullList(filtro)).resolves.toHaveLength(0);
    await expect(h.admin.collection('reproducciones').getFullList(filtro)).resolves.toHaveLength(0);
  });

  it('vaciar borra la cola y corta la que suena', async () => {
    const { b, voz } = await setup();
    await musica(b, voz, { accion: 'agregar', url: yt('aaaaaaaaaaa') });
    await musica(b, voz, { accion: 'agregar', url: yt('bbbbbbbbbbb') });
    await musica(b, voz, { accion: 'agregar', url: yt('ccccccccccc') });
    const r = await musica(b, voz, { accion: 'vaciar' });
    expect(r.reproduccion.actual).toBe('');
    expect((await canciones(b, voz)).map((c) => c.estado)).toEqual(['hecha']);
  });

  describe('YT Music y Spotify', () => {
    const conYt = async (f: () => Promise<void>) => { ytModo = 'ok'; try { await f(); } finally { ytModo = 'falla'; } };

    describe('letras', () => {
      const tema = { titulo: 'Never Gonna Give You Up (Remastered 2022)', artista: 'Rick Astley', duracionS: '214', videoId: 'dQw4w9WgXcQ' };
      const letra = (b: any, q: object = tema) => b.send('/api/musica/letra', { query: q });

      it('con tiempos de LRCLIB: mismo artista entero y duración a ±5 s', async () => {
        const { b } = await setup();
        lrcModo = 'ok';
        try {
          expect(await letra(b)).toEqual({ lineas: [
            { t: 1, l: 'Primera línea' }, { t: 4.5, l: 'Segunda línea' }, { t: 8, l: '' }, { t: 9.25, l: 'Coro' }, { t: 20, l: 'Coro' },
          ] });
          // la versión en vivo (250 s) no sirve para un tema de 300 s y el tributo nunca: sin tiempos y sin YT Music, nada
          expect(await letra(b, { ...tema, duracionS: '300', videoId: '' })).toEqual({});
        } finally { lrcModo = 'falla'; }
      });

      it('sin LRCLIB, la de YT Music sin tiempos; sin ninguna, vacía', async () => {
        const { b } = await setup();
        expect(await letra(b)).toEqual({});
        await conYt(async () => { expect(await letra(b)).toEqual({ texto: 'Letra de YT Music\nsin tiempos' }); });
      });

      it('pide título y sesión', async () => {
        const { b } = await setup();
        await expect(letra(b, { artista: 'x' })).rejects.toMatchObject({ status: 400 });
        await expect(fetch(`${h.url}/api/musica/letra?titulo=x`).then((r) => r.status)).resolves.toBe(401);
      });
    });

    it('buscar devuelve canciones con artista, álbum, duración y tapa grande', () => conYt(async () => {
      const { b } = await setup();
      const r = await b.send('/api/musica/buscar', { query: { q: 'lamento boliviano' } });
      expect(r.canciones[0]).toMatchObject({ videoId: 'BRuHGchMrD8', titulo: 'Lamento Boliviano', artista: 'Los Enanitos Verdes', album: 'Big Bang', duracionS: 223 });
      expect(r.canciones[0].tapa).toMatch(/^https:\/\/yt3\.googleusercontent\.com\/.*=w544-h544-l90-rj$/);
      expect((await b.send('/api/musica/buscar', { query: { q: ' ' } })).canciones).toEqual([]);
    }));

    it('buscar con YT Music caído da 502', async () => {
      const { b } = await setup();
      await expect(b.send('/api/musica/buscar', { query: { q: 'x' } })).rejects.toMatchObject({ status: 502 });
    });

    it('buscar sin sesión da 401', async () => {
      await expect(fetch(`${h.url}/api/musica/buscar?q=x`).then((r) => r.status)).resolves.toBe(401);
    });

    it('un link de Spotify trae la lista con nombre, artista y duración de cada tema', async () => {
      const { b } = await setup();
      const r = await b.send('/api/musica/spotify', { method: 'POST', body: { url: 'https://open.spotify.com/intl-es/playlist/37i9dQZF1DXcBWIGoYBM5M?si=abc' } });
      expect(r).toMatchObject({ tipo: 'playlist', nombre: 'Today’s Top Hits', autor: 'Spotify' });
      expect(r.tapa).toMatch(/^https:\/\/[a-z0-9.-]+\.scdn\.co\//);
      expect(r.temas[0]).toEqual({ titulo: 'DtMF', artista: 'Bad Bunny', duracionS: 237 });
      expect(r.temas).toHaveLength(3);
    });

    it('links que no son de Spotify o que no existen dan 400', async () => {
      const { b } = await setup();
      for (const url of ['https://open.spotify.com.evil.com/playlist/37i9dQZF1DXcBWIGoYBM5M', 'https://youtu.be/dQw4w9WgXcQ', 'https://open.spotify.com/artist/37i9dQZF1DXcBWIGoYBM5M']) {
        await expect(b.send('/api/musica/spotify', { method: 'POST', body: { url } })).rejects.toMatchObject({ status: 400 });
      }
      await expect(b.send('/api/musica/spotify', { method: 'POST', body: { url: 'spotify:album:0000000000000000000000' } })).rejects.toMatchObject({ status: 400 });
    });

    it('emparejar elige el tema del mismo artista y duración, y null si no cierra', () => conYt(async () => {
      const { b } = await setup();
      const r = await b.send('/api/musica/emparejar', { method: 'POST', body: { temas: [
        { titulo: 'Lamento Boliviano', artista: 'Enanitos Verdes', duracionS: 222 },
        { titulo: 'Lamento Boliviano', artista: 'Enanitos Verdes', duracionS: 300 },
        { titulo: 'Lamento Boliviano', artista: 'Otro Artista', duracionS: 223 },
        { titulo: 'Lamento Boliviano', artista: 'Enanitos', duracionS: 223 }, // parte del nombre no alcanza (tributos, covers)
        { titulo: 'Lamento Boliviano - Remaster', artista: 'Enanitos Verdes, Otro', duracionS: 235 }, // mismo título a ±15 s
      ] } });
      expect(r.canciones.map((c: any) => c?.videoId ?? null)).toEqual(['BRuHGchMrD8', null, null, null, 'BRuHGchMrD8']);
      const v = await b.send('/api/musica/emparejar', { method: 'POST', body: { temas: [{ videoId: 'dQw4w9WgXcQ' }, { videoId: 'malo' }] } });
      expect(v.canciones[0]).toMatchObject({ videoId: 'dQw4w9WgXcQ', titulo: 'Never Gonna Give You Up', duracionS: 214 });
      expect(v.canciones[1]).toBeNull();
      await expect(b.send('/api/musica/emparejar', { method: 'POST', body: { temas: Array(11).fill({ titulo: 'x' }) } })).rejects.toMatchObject({ status: 400 });
    }));

    it('agregar un link con YT Music guarda artista, duración y tapa', () => conYt(async () => {
      const { b, voz } = await setup();
      await musica(b, voz, { accion: 'agregar', url: yt('dQw4w9WgXcQ') });
      const [c] = await canciones(b, voz);
      expect(c).toMatchObject({ videoId: 'dQw4w9WgXcQ', titulo: 'Never Gonna Give You Up', artista: 'Rick Astley', duracionS: 214 });
      expect(c.tapa).toMatch(/^https:\/\/i\.ytimg\.com\//);
    }));

    it('agregarLista guarda los datos y descarta tapas de otros hosts', async () => {
      const { b, voz } = await setup();
      await musica(b, voz, { accion: 'agregarLista', canciones: [
        { videoId: 'aaaaaaaaaaa', titulo: 'Uno', artista: 'A', duracionS: 61.4, tapa: 'https://lh3.googleusercontent.com/x=w60-h60-l90-rj' },
        { videoId: 'bbbbbbbbbbb', titulo: 'Dos', artista: 'B', duracionS: -5, tapa: 'https://evil.com/x.jpg' },
      ] });
      const [u, d] = await canciones(b, voz);
      expect(u).toMatchObject({ artista: 'A', duracionS: 61, tapa: 'https://lh3.googleusercontent.com/x=w544-h544-l90-rj' });
      expect(d).toMatchObject({ artista: 'B', duracionS: 0, tapa: '' });
    });

    it('poner ahora corta la que suena, toma su lugar y después sigue la cola', async () => {
      const { b, voz } = await setup();
      await musica(b, voz, { accion: 'agregarLista', canciones: [{ videoId: 'aaaaaaaaaaa', titulo: 'Uno' }, { videoId: 'bbbbbbbbbbb', titulo: 'Dos' }] });
      const r = await musica(b, voz, { accion: 'ponerAhora', canciones: [{ videoId: 'ccccccccccc', titulo: 'Ya' }] });
      const cs = await canciones(b, voz);
      const ya = cs.find((c: any) => c.titulo === 'Ya');
      expect(r.reproduccion.actual).toBe(ya.id);
      expect(cs.map((c: any) => [c.titulo, c.estado])).toEqual([['Uno', 'hecha'], ['Dos', 'cola'], ['Ya', 'sonando']]);
      expect(ya.orden).toBe(cs[0].orden);
      await musica(b, voz, { accion: 'termino', cancionId: ya.id });
      expect((await canciones(b, voz)).find((c: any) => c.titulo === 'Dos').estado).toBe('sonando');
      await expect(musica(b, voz, { accion: 'ponerAhora', canciones: [{ videoId: 'ccccccccccc' }, { videoId: 'ddddddddddd' }] })).rejects.toMatchObject({ status: 400 });
    });

    it('poner ahora pide también el permiso de manejar la cola', async () => {
      const { a, b, g, voz } = await setup();
      await a.collection('groups').update(g.id, { roles: [{ id: 'todos', nombre: 'Todos', color: '', permisos: ['agregarMusica'] }] });
      await expect(musica(b, voz, { accion: 'ponerAhora', canciones: [{ videoId: 'ccccccccccc' }] })).rejects.toMatchObject({ status: 403 });
    });
  });
});
