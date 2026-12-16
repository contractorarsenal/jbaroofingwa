// Prints computed sizes of key elements at a given width, for comparison with reference-frame measurements.
import { browser } from './cdp.mjs';
await import('./server.mjs');
const W = Number(process.argv[2] || 1716);
const b = await browser();
await b.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await b.size(W);
await b.goto('http://127.0.0.1:4399/book/');
await b.click('input[name="primary"][value="roof"]'); await b.click('[data-panel="1"] [data-next]'); await b.sleep(300);
await b.click('input[name="roofType"][value="flat"]'); await b.sleep(300);
const out = await b.js(`(()=>{
 const m=(s)=>{const e=document.querySelector(s);if(!e)return s+': missing';const r=e.getBoundingClientRect(),c=getComputedStyle(e);return s+': '+Math.round(r.width)+'x'+Math.round(r.height)+' @'+Math.round(r.x)+','+Math.round(r.y+scrollY)+' font '+c.fontSize+'/'+c.fontWeight+' pad '+c.padding+' radius '+c.borderRadius};
 return ['.wrap','.flow','.price-card','.price-card .price','.price-card .muted','.included-box','.lines','.lines dt','.lines .total','.price-card .rating','.price-card .bundle','[data-panel="2"] h2','.tiles','.tile','.tile img','.compare-frame','.compare-handle','.callout','.sat','.eyebrow','.btn-gold','[data-panel="2"] .muted','.steps','.progress','.hero','.hero h1'].map(m).join('\\n')})()`);
console.log(out);
process.exit(0);
