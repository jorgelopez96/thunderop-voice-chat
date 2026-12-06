// node scripts/firmar-linux.mjs <carpeta>: firma la app de Linux bajada de Actions (thunderop-<versión>.deb/.AppImage y
// latest-linux.json) y agrega las firmas a latest-linux.json. Corre en la PC de Jorge: la clave privada no va a GitHub.
// Clave: ~/.tauri/thunderop-linux.pem (Ed25519), o THUNDEROP_LINUX_KEY. La pública está en electron/main.cjs (CLAVE).
import { createHash, createPrivateKey, sign } from 'node:crypto';
import { createReadStream, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const carpeta = process.argv[2];
if (!carpeta) {
  console.error('Uso: node scripts/firmar-linux.mjs <carpeta con latest-linux.json>');
  process.exit(1);
}
const clave = createPrivateKey(readFileSync(process.env.THUNDEROP_LINUX_KEY ?? join(homedir(), '.tauri', 'thunderop-linux.pem')));
const json = join(carpeta, 'latest-linux.json');
const { version } = JSON.parse(readFileSync(json, 'utf8'));

const sha256 = (f) => new Promise((ok, mal) => {
  const h = createHash('sha256');
  createReadStream(f).on('data', (b) => h.update(b)).on('error', mal).on('end', () => ok(h.digest('hex')));
});

const firmas = {};
for (const [formato, ext] of [['thunderop.deb', '.deb'], ['thunderop.AppImage', '.AppImage']]) {
  const sha = await sha256(join(carpeta, `thunderop-${version}${ext}`));
  firmas[formato] = sign(null, Buffer.from(`${formato}\n${version}\n${sha}`), clave).toString('base64');
}
writeFileSync(json, JSON.stringify({ version, firmas }) + '\n');
console.log(`Firmado ${version}: ${json}`);
