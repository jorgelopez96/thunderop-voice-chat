import { describe, expect, it } from 'vitest';
import { idDeLista, mezclar, mover, esSpotify, esYoutube } from './lista';

describe('idDeLista', () => {
  it('saca la lista de YouTube y YouTube Music', () => {
    expect(idDeLista('https://www.youtube.com/playlist?list=PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG')).toBe('PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG');
    expect(idDeLista('music.youtube.com/playlist?list=OLAK5uy_kq4cWfpXvlD1Tg2OZKnZu7fxtJMcDvcAE')).toBe('OLAK5uy_kq4cWfpXvlD1Tg2OZKnZu7fxtJMcDvcAE');
    expect(idDeLista('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG')).toBe('PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG');
  });
  it('ignora mixes, listas privadas, otros sitios y links sin lista', () => {
    expect(idDeLista('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=RDdQw4w9WgXcQ')).toBeNull();
    expect(idDeLista('https://music.youtube.com/playlist?list=LM')).toBeNull();
    expect(idDeLista('https://youtube.com.evil.com/playlist?list=PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG')).toBeNull();
    expect(idDeLista('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBeNull();
  });
});

it('mezclar no pierde ni repite elementos', () => {
  const xs = Array.from({ length: 50 }, (_, i) => i);
  expect(mezclar(xs).sort((a, b) => a - b)).toEqual(xs);
});

it('mover lleva el elemento a la posición pedida, para arriba o para abajo, sin tocar el original', () => {
  const xs = ['a', 'b', 'c', 'd'];
  expect(mover(xs, 0, 3)).toEqual(['b', 'c', 'd', 'a']);
  expect(mover(xs, 3, 0)).toEqual(['d', 'a', 'b', 'c']);
  expect(mover(xs, 1, 2)).toEqual(['a', 'c', 'b', 'd']);
  expect(mover(xs, 2, 2)).toEqual(xs);
  expect(mover(xs, 0, 4)).toEqual(xs);
  expect(mover(xs, -1, 0)).toEqual(xs);
  expect(xs).toEqual(['a', 'b', 'c', 'd']);
});

describe('links de música', () => {
  it('reconoce Spotify y YouTube', () => {
    expect(esSpotify('https://open.spotify.com/intl-es/playlist/37i9dQZF1DXcBWIGoYBM5M?si=x')).toBe(true);
    expect(esSpotify('spotify:track:4uLU6hMCjMI75M1A2tKUQC')).toBe(true);
    expect(esSpotify('https://open.spotify.com/artist/4uLU6hMCjMI75M1A2tKUQC')).toBe(false);
    expect(esSpotify('lamento boliviano')).toBe(false);
    expect(esYoutube('https://music.youtube.com/watch?v=BRuHGchMrD8')).toBe(true);
    expect(esYoutube('youtu.be/dQw4w9WgXcQ')).toBe(true);
    expect(esYoutube('soda stereo')).toBe(false);
  });
});
