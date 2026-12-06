// Deterministically rasterize the app's simple geometric mark; no external assets.
import { deflateSync } from 'node:zlib';
import { writeFile } from 'node:fs/promises';
function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) { crc ^= byte; for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0); }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const name = Buffer.from(type); const length = Buffer.alloc(4); length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([length, name, data, crc]);
}
function distance(x, y, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
}
async function icon(size, name, maskable) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const segments = [[[105,166],[206,346]],[[206,346],[307,166]],[[247,166],[318,294]],[[318,294],[407,166]]];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let red = 0, green = 0, blue = 0;
    for (const sx of [.25,.75]) for (const sy of [.25,.75]) {
      let px = (x + sx) * 512 / size, py = (y + sy) * 512 / size;
      if (maskable) { px = (px - 256) / .72 + 256; py = (py - 256) / .72 + 256; }
      const stroke = segments.some(([a,b]) => distance(px, py, a, b) <= 18.5);
      const dot = Math.hypot(px - 363, py - 350) <= 17;
      const color = stroke ? [255,255,255] : dot ? [197,193,255] : [79,70,229];
      red += color[0]; green += color[1]; blue += color[2];
    }
    const index = y * (size * 4 + 1) + 1 + x * 4;
    raw[index] = Math.round(red/4); raw[index+1] = Math.round(green/4); raw[index+2] = Math.round(blue/4); raw[index+3] = 255;
  }
  const header = Buffer.alloc(13); header.writeUInt32BE(size, 0); header.writeUInt32BE(size, 4); header[8] = 8; header[9] = 6;
  const png = Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
  await writeFile(new URL(`../web/${name}`, import.meta.url), png);
}
await icon(192, 'icon-192.png', false);
await icon(512, 'icon-512.png', false);
await icon(512, 'icon-maskable.png', true);
