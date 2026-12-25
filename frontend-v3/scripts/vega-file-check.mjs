// Desktop-Chrome stand-in for the Vega WebView: open pages from file:// and report what boots.
// Usage: node scripts/vega-file-check.mjs <probe.html> <storefront index.html>
// Desktop Chrome is NOT the Vega engine; this only checks the file:// constraints we can see here.
import { chromium } from 'playwright';
import { resolve } from 'node:path';

const [probe, store] = process.argv.slice(2).map((p) => 'file://' + resolve(p));
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'chrome' });
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('requestfailed', (r) => errors.push(`${r.url().slice(0, 100)} ${r.failure()?.errorText}`));

await page.goto(probe);
await page.waitForFunction(() => document.getElementById('out')?.textContent !== 'running…');
console.log(await page.textContent('#out'));

let failed = false;
for (const hash of ['#/', '#/cart', '#/search']) {
  errors.length = 0;
  await page.goto(store + hash);
  await page.waitForTimeout(1500);
  const mounted = await page.evaluate(() => (document.querySelector('#app')?.children.length ?? 0) > 0);
  console.log(`storefront ${hash}: ${mounted ? 'mounted (wasm core loaded)' : 'NOT mounted'}${errors.length ? ` — ${errors[0]}` : ''}`);
  failed ||= !mounted;
}
await browser.close();
process.exit(failed ? 1 : 0);
