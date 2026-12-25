// Inline a `vite build --mode vega` output into one index.html that boots from file://.
// Usage: node scripts/inline-html.mjs <distDir> <outFile>
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const [dist = 'dist-vega', out = join(dist, 'index.inline.html')] = process.argv.slice(2);
let html = readFileSync(join(dist, 'index.html'), 'utf8');
const read = (href) => readFileSync(join(dist, href.replace(/^\.\//, '')), 'utf8');
const scriptSafe = (js) => js.replace(/<\/script/gi, '<\\/script');

html = html.replace(/<script type="module" crossorigin src="([^"]+)"><\/script>/g,
  (_, src) => `<script type="module">${scriptSafe(read(src))}</script>`);
html = html.replace(/<link rel="stylesheet" crossorigin href="([^"]+)">/g,
  (_, href) => `<style>${read(href)}</style>`);
html = html.replace(/<link rel="icon"[^>]*>/g, '');

const left = [...html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)].map((m) => m[1]);
const wasmFiles = readdirSync(join(dist, 'assets')).filter((f) => f.endsWith('.wasm'));
if (left.length) throw new Error(`external assets remain: ${left.join(', ')}`);
if (wasmFiles.length) throw new Error(`wasm not inlined (raise assetsInlineLimit): ${wasmFiles.join(', ')}`);
writeFileSync(out, html);
console.log(`${out}: ${(html.length / 1024).toFixed(0)} KiB, single file`);
