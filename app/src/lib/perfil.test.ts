import { describe, expect, it } from 'vitest';
import { cumpleTexto, usuarioDeRed, conEstilo } from './perfil';

describe('perfil', () => {
  it('saca el usuario de lo que pegan', () => {
    expect(usuarioDeRed('@osidis')).toBe('osidis');
    expect(usuarioDeRed(' https://www.instagram.com/osidis/ ')).toBe('osidis');
    expect(usuarioDeRed('youtube.com/@canal.de-jorge')).toBe('canal.de-jorge');
    expect(usuarioDeRed('ma la')).toBe('');
  });
  it('cumpleaños sin año', () => {
    expect(cumpleTexto('03-14')).toBe('14 de marzo');
    expect(cumpleTexto('')).toBe('');
  });
});

describe('estilo de letra del apodo', () => {
  it('cambia letras y números; tildes, ñ, espacios y emojis quedan', () => {
    expect(conEstilo('Osidis 7', 'negrita')).toBe('𝗢𝘀𝗶𝗱𝗶𝘀 𝟳');
    expect(conEstilo('Ñandú ⚡', 'negrita')).toBe('Ñ𝗮𝗻𝗱ú ⚡');
    expect(conEstilo('CHat', 'doble')).toBe('ℂℍ𝕒𝕥');
    expect(conEstilo('Osidis', 'versalitas')).toBe('ᴏꜱɪᴅɪꜱ');
    expect(conEstilo('ab', 'burbujas')).toBe('ⓐⓑ');
  });
  it('sin estilo o con uno desconocido, igual', () => {
    expect(conEstilo('Osidis', '')).toBe('Osidis');
    expect(conEstilo('Osidis', undefined)).toBe('Osidis');
    expect(conEstilo('Osidis', 'toString')).toBe('Osidis');
  });
});
