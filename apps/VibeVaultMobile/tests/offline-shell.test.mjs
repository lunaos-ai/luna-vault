import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const root = new URL('../web/', import.meta.url);

test('every installed shell resource exists and the service-worker revision matches its contents', async () => {
  const sw = await readFile(new URL('sw.js', root), 'utf8');
  const assets = ['index.html', 'styles.css', 'app.mjs', 'vault-crypto.mjs', 'session.mjs', 'storage.mjs', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable.png'];
  const hash = createHash('sha256');
  for (const asset of assets) {
    const bytes = await readFile(new URL(asset, root));
    assert.ok(bytes.length > 0);
    assert.ok(sw.includes(`'./${asset}'`));
    hash.update(asset).update(bytes);
  }
  assert.ok(sw.includes(`vibevault-mobile-shell-${hash.digest('hex').slice(0,20)}`));
});

test('manifest is scoped locally and provides valid raster icons for both installation paths', async () => {
  const manifest = JSON.parse(await readFile(new URL('manifest.webmanifest', root), 'utf8'));
  assert.equal(manifest.scope, './');
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.display, 'standalone');
  for (const icon of manifest.icons) {
    const bytes = await readFile(new URL(icon.src, root));
    assert.equal(bytes.subarray(1,4).toString(), 'PNG');
    const [width,height] = icon.sizes.split('x').map(Number);
    assert.equal(bytes.readUInt32BE(16), width);
    assert.equal(bytes.readUInt32BE(20), height);
  }
});

test('document and hosting headers prohibit network connections and framing', async () => {
  const html = await readFile(new URL('index.html', root), 'utf8');
  const headers = await readFile(new URL('_headers', root), 'utf8');
  assert.ok(html.includes("connect-src 'none'"));
  assert.ok(html.includes("form-action 'none'"));
  assert.ok(headers.includes("frame-ancestors 'none'"));
  assert.ok(headers.includes('X-Content-Type-Options: nosniff'));
  assert.ok(headers.includes('! Cache-Control\n  Cache-Control: no-store'));
});
