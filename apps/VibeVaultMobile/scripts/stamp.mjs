import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const assets = ['index.html', 'styles.css', 'app.mjs', 'vault-crypto.mjs', 'session.mjs', 'storage.mjs', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable.png'];
const hash = createHash('sha256');
for (const asset of assets) hash.update(asset).update(await readFile(new URL(`../web/${asset}`, import.meta.url)));
const revision = hash.digest('hex').slice(0, 20);
const url = new URL('../web/sw.js', import.meta.url);
const previous = await readFile(url, 'utf8');
const next = previous.replace(/const CACHE = '[^']+';/, `const CACHE = 'vibevault-mobile-shell-${revision}';`);
if (process.argv.includes('--check')) {
  if (previous !== next) throw new Error('Offline cache revision is stale. Run node scripts/stamp.mjs.');
} else await writeFile(url, next);
console.log(`Offline asset revision: ${revision}`);
