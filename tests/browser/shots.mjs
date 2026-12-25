// Viewport captures at the same interaction states and scroll offsets as frames of the reference recording.
// Usage: node tests/browser/shots.mjs <outDir> [width] [height]
import { browser } from './cdp.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
const out = process.argv[2];
const W = Number(process.argv[3] || 1716);
const H = Number(process.argv[4] || 1224);
mkdirSync(out, { recursive: true });
await import('./server.mjs');
const b = await browser();
await b.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
const BASE = 'http://127.0.0.1:4399';
const pick = (n, v) => b.click(`input[name="${n}"][value="${v}"]`);
const next = () => b.click('[data-panel]:not([hidden]) [data-next]');
const at = async (name, sel, y = 0) => {
  await b.js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(e){window.scrollTo(0,e.getBoundingClientRect().top+scrollY-${y})}})()`);
  await b.sleep(250);
  const s = await b.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`${out}/${name}.png`, Buffer.from(s.data, 'base64'));
};
await b.size(W, H);
await b.goto(`${BASE}/book/`);
await at('t0-hero', 'body', 0);
await pick('primary', 'roof'); await b.sleep(150);
await at('t3-service', '.flow', 0);
await next(); await b.sleep(300);
await pick('roofType', 'flat'); await b.sleep(300);
await at('t6-roof-type', '.progress', 57);
await at('t10-measure', '.compare', 95);
await b.set('input[type=range][data-num="roofSqft"]', 2250, 'input'); await b.sleep(150);
await at('t14-size', '.compare', 82);
await pick('moss', 'heavy'); await b.sleep(150);
await at('t16-moss', '.size', 0);
await b.js(`document.querySelectorAll('.faq details').forEach((d,i)=>{if(i<3)d.open=true})`);
await at('t96-faq', '.faq', 150);
await at('t99-areas', '.areas', 40);
console.log('done');
process.exit(0);
