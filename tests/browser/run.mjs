// End-to-end checks in headless Chrome. Run `npm run build` first, then `npm run test:booking:browser`.
// BASE_URL=https://<preview>/ runs the scenarios that need no local storage control.
import { browser } from './cdp.mjs';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SHOTS = `${ROOT}tests/browser/.shots/`;
mkdirSync(SHOTS, { recursive: true });
const local = !process.env.BASE_URL;
const app = local ? await import('./server.mjs') : null;
const BASE = process.env.BASE_URL?.replace(/\/$/, '') ?? 'http://127.0.0.1:4399';
const b = await browser();
await b.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
let pass = 0; const fails = [];
const ok = (c, m) => (c ? pass++ : fails.push(m));
const total = () => b.js(`document.querySelector('.price-card [data-total]').textContent`);
const step = () => b.js(`document.querySelector('.flow').dataset.step`);
const text = (s) => b.js(`document.querySelector(${JSON.stringify(s)})?.textContent.trim()`);
// Web3Forms is stubbed inside the page: the request body is recorded and a scripted response returned.
// Nothing here can reach the real service, even when run against a deployed preview.
const STUB = `(() => { const real = window.fetch.bind(window); window.__w3f = { calls: [], mode: 'ok' };
window.fetch = async (url, init) => { if (!String(url).startsWith('https://api.web3forms.com/')) return real(url, init);
const f = {}; for (const [k, v] of init.body.entries()) f[k] = v; window.__w3f.calls.push(f); await new Promise((r) => setTimeout(r, 150));
const m = window.__w3f.mode; if (m === 'net') throw new TypeError('Failed to fetch');
if (m === '429') return new Response(JSON.stringify({ success: false, message: 'Too may requests. Please try later!' }), { status: 429 });
if (m === 'fail') return new Response(JSON.stringify({ success: false, body: { message: 'Invalid key' } }), { status: 400 });
return new Response(JSON.stringify({ success: true, body: { message: 'Email sent successfully!' } }), { status: 200 }); }; })();`;
await b.send('Page.addScriptToEvaluateOnNewDocument', { source: STUB });
let w3mode = 'ok';
const mode = async (m) => { w3mode = m === 'fail' ? 'fail' : 'ok'; };
const calls = () => b.js(`window.__w3f.calls`);
const pick = (name, v) => b.click(`input[name="${name}"][value="${v}"]`);
const next = () => b.click('[data-panel]:not([hidden]) [data-next]');
const back = () => b.click('[data-panel]:not([hidden]) [data-back]');
const overflow = async (label) => {
  const r = await b.js(`(()=>{const W=document.documentElement.clientWidth;const bad=[...document.querySelectorAll('body *')].filter(e=>{if(!e.getClientRects().length||e.closest('.review-list,[hidden],.hp,.sr-only'))return false;const r=e.getBoundingClientRect();return r.width>0&&(r.right>W+1||r.left<-1)}).map(e=>e.tagName+'.'+e.className).slice(0,4);const clip=[...document.querySelectorAll('button,.btn,input:not([type=radio],[type=file],[type=checkbox]),select')].filter(e=>e.getClientRects().length&&e.scrollWidth>e.clientWidth+2).map(e=>e.outerHTML.slice(0,60));return {sw:document.documentElement.scrollWidth,W,bad,clip}})()`);
  ok(r.sw <= r.W && !r.bad.length && !r.clip.length, `overflow ${label}: ${JSON.stringify(r)}`);
};
const contact = async () => { for (const [n, v] of [['firstName', 'Test'], ['lastName', 'Person'], ['email', 'test@example.test'], ['phone', '2065550100']]) await b.type(`input[name="${n}"]`, v); await b.click('input[name="consent"]'); await next(); };
const date = (d = 3) => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10);
const schedule = async (address = '100 Test Ave, Everett, WA', d = date()) => { await b.set('input[name="date"]', d); await b.set('input[name="address"]', address); };
const submit = async () => { await b.click('[data-submit]'); await b.sleep(900); };
const fresh = async (w = 1440) => { await b.size(w); await b.goto(`${BASE}/book/`); await b.js(`window.__w3f.mode=${JSON.stringify(w3mode)}`); };
const only = process.argv[2];
const scenarios = {
async roofOnly() {
  await mode('test'); await fresh();
  ok(await b.js(`document.querySelector('[data-panel="1"] [data-next]').disabled`), 'next disabled before a service');
  await pick('primary', 'roof'); ok(await b.js(`!document.querySelector('[data-show="roofIncluded"]').hidden`), 'included box'); await next();
  ok(await b.js(`document.querySelector('[data-panel="2"] [data-next]').disabled`), 'next disabled before roof type');
  for (const [t, p] of [['flat', '$535'], ['asphalt', '$580'], ['tile', '$665']]) { await pick('roofType', t); ok((await total()) === p, `${t} ${await total()}`); ok(await b.js(`document.querySelector('[data-before]').getAttribute('src').includes('${t}')`), 'slider image ' + t); }
  await b.set('.compare-frame input', 80, 'input'); ok((await b.js(`document.querySelector('[data-compare]').style.getPropertyValue('--pos')`)) === '80%', 'slider moves');
  await b.js(`document.querySelector('.compare-frame input').focus()`); await b.key('ArrowLeft', 'ArrowLeft', 37); ok((await b.js(`document.querySelector('.compare-frame input').value`)) === '79', 'slider keyboard');
  ok(await b.js(`!!document.querySelector('[data-sat-go]') && document.querySelector('[data-sat-status]').textContent === ''`), 'satellite control ready');
  await pick('pitch', 'steep'); ok((await total()) !== '$665', 'pitch changes price'); await pick('pitch', 'walkable');
  await pick('moss3', 'heavy'); ok((await total()) === '$1,000', 'heavy tile ' + await total()); await pick('moss3', 'moderate');
  await pick('s-roof', '1'); ok((await total()) === '$580', '1 story tile ' + await total()); await pick('s-roof', '2');
  await pick('roofType', 'flat'); await b.set('input[type=range][data-num="roofSqft"]', 6000, 'input'); await pick('moss', 'heavy'); ok((await total()) === '$2,415', 'slider size ' + await total());
  await b.type('input#roofSqft', '3550'); await b.key('Tab', 'Tab', 9); await pick('moss', 'moderate'); await pick('s-roof', '1'); ok((await total()) === '$825', 'typed size ' + await total());
  await b.type('input#roofSqft', '99999'); await b.key('Tab', 'Tab', 9); ok((await b.js(`document.querySelector('input#roofSqft').value`)) === '6000', 'size clamped');
  await pick('programMode', 'program'); ok((await text('[data-lines]')).includes('Roof Program member rate'), 'program discount');
  await pick('program', 'springFall'); ok((await text('[data-notes]')).includes('twice a year'), 'spring fall note');
  await pick('programMode', 'once'); ok(!(await text('[data-lines]')).includes('member rate'), 'one-time removes discount');
  await next(); await pick('addGuards', 'no'); await next();
  await next(); ok((await step()) === '4' && (await text('[data-error="email"]')).length > 0, 'contact validation blocks');
  await contact(); ok((await step()) === '5', 'to schedule');
  await back(); ok((await b.js(`document.querySelector('input[name="email"]').value`)) === 'test@example.test', 'contact kept'); await next();
  await submit(); ok((await text('[data-error="date"]')).length > 0 && (await step()) === '5', 'date required');
  await schedule('100 Test Ave, Everett, WA', '2026-12-25'); await submit(); ok((await text('[data-error="date"]')).includes("can't take"), 'unavailable date');
  const shownTotal = await total(); await schedule(); await submit();
  ok((await step()) === '6' && (await text('[data-done-title]')) === 'Booking request received', 'success wording ' + await text('[data-done-title]') + await text('[data-form-error]'));
  ok((await text('[data-done-text]')) === 'Your booking request has been received. Our team will contact you to confirm availability.', 'exact success sentence');
  const sent = await calls(); ok(sent.length === 1 && sent[0].access_key && sent[0].Services === 'Roof cleaning & moss removal' && sent[0]['Estimated total'] === shownTotal && sent[0]['Roof details'].includes('6000 sq ft') && sent[0]['Preferred date'] && sent[0]['Service address'] === '100 Test Ave, Everett, WA' && sent[0].phone === '2065550100' && sent[0].email === 'test@example.test' && sent[0]['Pricing status'].includes('DEMONSTRATION') && /^JBA-\d{8}-[A-Z2-9]{6}$/.test(sent[0].Reference), 'email fields ' + JSON.stringify(sent[0]));
  ok(!(await b.js(`document.body.innerText.includes("You're booked")`)), 'no false confirmation');
  ok(!(await b.js(`location.href.includes('test@')`)), 'no PII in url');
},
async gutterOnly() {
  await mode('store'); await fresh(1024);
  await pick('primary', 'gutter'); await next(); ok((await total()) === '$230', 'gutter 160ft 2 story ' + await total());
  await pick('frequency', 'semiannual'); ok((await text('[data-lines]')).includes('15% off'), 'plan discount'); ok((await total()) === '$195', 'plan total ' + await total());
  await b.set('input[type=range][data-num="gutterFeet"]', 300, 'input'); ok((await total()) !== '$195', 'feet recalculates'); await pick('frequency', 'once');
  await next(); await pick('addRoof', 'no'); await pick('addGuards', 'no'); await next(); await contact(); await schedule(); await submit();
  ok((await text('[data-done-title]')) === 'Booking request received', 'stored wording ' + await text('[data-done-title]'));
  const rec = (await calls()).at(-1); ok(rec.email === 'test@example.test' && rec['Estimated total'] === '$435' && rec['Gutter details'].includes('300 ft') && rec['Request type'].includes('NOT confirmed'), 'record complete ' + JSON.stringify(rec));
},
async guardsOnly() {
  await mode('test'); await fresh(768);
  await pick('primary', 'guards'); await next(); ok((await total()) === '$1,750', 'mesh 2 story ' + await total());
  await pick('guardType', 'aluminum'); ok((await total()) === '$1,200', 'alu ' + await total()); await pick('s-guards', '1'); ok((await total()) === '$1,160', 'alu 1 story ' + await total());
  await next(); ok(await b.js(`document.querySelector('[data-guard-img]').src.includes('screen')`), 'guard image');
  await pick('addRoof', 'yes'); ok(await b.js(`document.querySelector('[data-panel="3"] [data-next]').disabled`), 'roof type needed for added roof');
  await pick('roofType', 'flat'); ok((await text('[data-lines]')).includes('10% off roof cleaning') && !(await text('[data-lines]')).includes('off gutter guards'), 'bundle on added roof only');
  await pick('addRoof', 'no'); ok((await total()) === '$1,160', 'removing add-on restores');
  await next(); await contact(); await schedule(); await submit(); ok((await step()) === '6', 'guards submitted');
},
async roofPlusGuards() {
  await mode('test'); await fresh(390);
  await pick('primary', 'roof'); await next(); await pick('roofType', 'flat'); await b.set('input[type=range][data-num="roofSqft"]', 6000, 'input'); await pick('moss', 'heavy'); await pick('programMode', 'program'); await next();
  await pick('addGuards', 'yes'); await pick('guardType', 'aluminum'); await b.set('input[type=range][data-num="gutterFeet"]', 280, 'input');
  ok((await total()) === '$3,820', 'reference total ' + await total());
  ok(!(await text('[data-lines]')).includes('Gutter & downspout cleaning'), 'no duplicate gutter charge');
  ok((await b.js(`document.querySelector('[data-mobile-bar]').innerText`)).includes('$3,820'), 'mobile bar total');
  await next(); await contact();
  await b.js(`history.back()`); await b.sleep(300); ok((await step()) === '4', 'browser back'); await b.js(`history.forward()`); await b.sleep(300); ok((await step()) === '5' && (await total()) === '$3,820', 'forward keeps total');
  await schedule();
  await submit(); ok((await step()) === '6', 'bundle submitted ' + await text('[data-form-error]'));
  const bundle = (await calls()).at(-1); ok(bundle['Estimated total'] === '$3,820' && bundle['Itemized price'].includes('TOTAL: $3,820') && bundle['Itemized price'].includes('Bundle: 10% off') && bundle['Services'].includes('Gutter guards (') && bundle['Add-ons'].includes('Gutter guards (added)'), 'bundle email ' + JSON.stringify(bundle));
},
async threeStory() {
  await mode('store'); await fresh(320);
  await pick('primary', 'roof'); await next(); await pick('roofType', 'asphalt'); await pick('s-roof', '3');
  ok((await total()) === 'Call us', 'call us'); ok(await b.js(`document.querySelector('[data-panel="2"] [data-next]').hidden`), 'no instant next'); await overflow('3story 320');
  await b.click('[data-panel="2"] [data-request-quote]'); await contact(); await schedule(); ok((await text('[data-submit]')) === 'Send quote request', 'quote button'); await submit();
  ok((await text('[data-done-title]')) === 'Quote request received', 'quote done ' + await text('[data-done-title]') + await text('[data-form-error]'));
},
async failuresAndArea() {
  await mode('fail'); await fresh();
  await pick('primary', 'gutter'); await next(); await next(); await next(); await contact();
  await schedule('500 Pike St, Tacoma, WA'); await b.js(`document.querySelector('[data-submit]').focus()`);
  ok(await b.js(`!document.querySelector('[data-area-note]').hidden`), 'out of area note');
  await submit(); ok((await step()) === '5' && (await text('[data-form-error]')).includes('nothing was sent') && !(await b.js(`document.body.innerText.includes('has been received')`)), 'delivery failure shown, no success ' + await text('[data-form-error]'));
  ok(await b.js(`!document.querySelector('[data-submit]').disabled`), 'retry enabled after failure');
  const first = (await calls()).at(-1).Reference;
  await b.js(`window.__w3f.mode='429'`); await submit(); ok((await step()) === '5' && (await text('[data-form-error]')).includes('Too many'), 'rate limit shown ' + await text('[data-form-error]'));
  await b.js(`window.__w3f.mode='net'`); await submit(); ok((await step()) === '5' && (await text('[data-form-error]')).includes('nothing was sent'), 'network failure ' + await text('[data-form-error]'));
  await b.send('Network.setBlockedURLs', { urls: ['*/api/book'] }); await submit(); ok((await step()) === '5' && (await text('[data-form-error]')).includes('nothing was sent'), 'prepare failure ' + await text('[data-form-error]'));
  await b.send('Network.setBlockedURLs', { urls: ['*nothing-blocked*'] });
  await b.js(`window.__w3f.mode='ok'`); const before = (await calls()).length;
  await b.js(`const s=document.querySelector('[data-submit]');s.click();s.click();document.querySelector('[data-form]').requestSubmit()`); await b.sleep(1200);
  const all = await calls(); ok(all.length === before + 1 && all.at(-1)['Address outside listed cities'].startsWith('YES') && all.at(-1).Reference === first, 'one delivery, flagged, same reference on retry ' + (all.length - before));
  ok((await step()) === '6', 'success after retry');
},
async keyboard() {
  await mode('test'); await fresh();
  await b.js(`document.querySelector('input[name="primary"]').focus()`); await b.key(' ', 'Space', 32); ok(await b.js(`document.querySelector('input[name="primary"][value="roof"]').checked`), 'space selects');
  await b.key('ArrowRight', 'ArrowRight', 39); ok(await b.js(`document.querySelector('input[name="primary"][value="gutter"]').checked`), 'arrow moves');
  await b.js(`document.querySelector('[data-panel="1"] [data-next]').focus()`); await b.key('Enter', 'Enter', 13); ok((await step()) === '2', 'enter advances');
  ok((await b.js(`document.activeElement.tagName`)) === 'H2', 'focus to heading');
},
async widths() {
  await mode('test');
  for (const w of [320, 360, 390, 430, 768, 1024, 1440]) {
    await fresh(w); await overflow(`landing ${w}`); await b.shot(`${SHOTS}${w}-1-landing.png`);
    await pick('primary', 'roof'); await overflow(`s1 ${w}`); await next(); await pick('roofType', 'asphalt'); await pick('programMode', 'program'); await overflow(`s2 ${w}`); await b.shot(`${SHOTS}${w}-2-roof.png`);
    await next(); await pick('addGuards', 'yes'); await overflow(`s3 ${w}`); await b.shot(`${SHOTS}${w}-3-guards.png`);
    await next(); await overflow(`s4 ${w}`); await b.shot(`${SHOTS}${w}-4-contact.png`); await contact(); await schedule(); await overflow(`s5 ${w}`); await b.shot(`${SHOTS}${w}-5-schedule.png`);
    await fresh(w); await pick('primary', 'gutter'); await next(); await overflow(`gutter ${w}`);
  }
},
async reviewsAndAreas() {
  await mode('test');
  const metrics = () => b.js(`(()=>{const l=document.querySelector('[data-reviews]');const r=l.getBoundingClientRect();const items=[...l.children].filter(i=>i.getClientRects().length);const inside=items.filter(i=>{const x=i.getBoundingClientRect();return x.left>=r.left-1&&x.right<=r.right+1});const cut=items.filter(i=>{const x=i.getBoundingClientRect();return x.left<r.right-1&&x.right>r.right+1});return {shown:items.length,inside:inside.length,cut:cut.length,widths:new Set(items.map(i=>i.offsetWidth)).size,heights:new Set(items.map(i=>i.offsetHeight)).size,clipped:items.filter(i=>i.scrollHeight>i.clientHeight+1||i.scrollWidth>i.clientWidth+1).length,left:l.scrollLeft}})()`);
  for (const w of [1440, 1024]) {
    await fresh(w);
    const strip = await b.js(`(()=>{const l=document.querySelector('[data-reviews]');const items=[...l.children];const hs=new Set(items.map(i=>Math.round(i.getBoundingClientRect().height)));const ws=new Set(items.map(i=>Math.round(i.getBoundingClientRect().width)));return {n:items.length,widths:ws.size,heights:hs.size,scrolls:l.scrollWidth>l.clientWidth,pageOverflow:document.documentElement.scrollWidth>document.documentElement.clientWidth,more:getComputedStyle(document.querySelector('[data-more-reviews]')).display}})()`);
    ok(strip.n === 11 && strip.widths === 1 && strip.heights === 1 && strip.scrolls && !strip.pageOverflow && strip.more === 'none', `review strip ${w}: ${JSON.stringify(strip)}`);
  }
  {
    await fresh(768);
    const m = await metrics();
    ok(m.shown === 6 && m.inside === 6 && !m.cut && m.widths === 1 && m.heights === 1 && !m.clipped, `review grid 768: ${JSON.stringify(m)}`);
    await b.click('[data-more-reviews]');
    const all = await metrics();
    ok(all.shown === 11 && !all.clipped && all.heights === 1, `all reviews 768: ${JSON.stringify(all)}`);
    await b.click('[data-more-reviews]');
    ok((await metrics()).shown === 6, 'fewer again 768');
  }
  for (const w of [390, 320]) {
    await fresh(w);
    await b.js(`document.querySelector('[data-reviews]').scrollIntoView({block:'center'})`);
    const m = await metrics();
    ok(m.shown === 11 && m.inside === 1 && !m.cut && m.widths === 1 && !m.clipped, `swipe row ${w}: ${JSON.stringify(m)}`);
    await b.js(`document.querySelector('[data-reviews]').scrollBy({left: 200})`);
    await b.sleep(700);
    const next = await metrics();
    ok(next.left > 0 && next.inside === 1 && !next.cut, `snaps ${w}: ${JSON.stringify(next)}`);
  }
  await fresh(1440);
  await b.sleep(1500);
  ok((await b.js(`document.querySelector('[data-reviews]').scrollLeft`)) === 0, 'nothing moves by itself');
  const body = await b.js(`document.body.innerText`);
  ok(!/Google Guaranteed|Top Pro|satisfaction guaranteed|verified customer|Contractor Arsenal/i.test(body), 'no unverified credential or agency text');
  ok(!(await b.js(`!!document.querySelector('a[href*="contractorarsenal"], img[src*="badge-google"], img[src*="badge-toppro"]')`)), 'no agency link or removed badge');
  ok((await b.js(`document.querySelectorAll('.review').length`)) === 11 && (await b.js(`[...document.querySelectorAll('.who')].every(w=>w.textContent.includes('Google review'))`)), '11 sourced reviews');
  ok(await b.js(`document.querySelector('.price-card .demo').textContent.includes('Demonstration')`), 'demo pricing label');
  const cities = await b.js(`[...document.querySelectorAll('[data-county] li')].map(li=>li.textContent)`);
  ok(cities.length === new Set(cities).size && !cities.some((c) => /La Conner|Concrete|Lyman|Hamilton/.test(c)), 'no duplicate or unconfirmed city');
  await b.type('[data-city-search]', 'ever');
  ok((await b.js(`[...document.querySelectorAll('[data-county] li')].filter(l=>l.getClientRects().length).map(l=>l.textContent).join()`)) === 'Everett', 'city search');
  await b.type('[data-city-search]', 'tacoma');
  ok(await b.js(`!document.querySelector('[data-no-city]').hidden`), 'unknown city message');
},
async touch() {
  await mode('test'); await b.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await fresh(390);
  const tap = async (sel) => { const p = await centre(sel); await touch('touchStart', p.x, p.y); await touch('touchEnd'); await b.sleep(250); };
  const centre = (sel) => b.js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});e.scrollIntoView({block:'center',behavior:'instant'});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,w:r.width}})()`);
  const touch = (type, x, y) => b.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x, y }] });
  const swipe = async (x, y, dx, dy) => { await touch('touchStart', x, y); for (let i = 1; i <= 10; i++) { await touch('touchMove', x + (dx * i) / 10, y + (dy * i) / 10); await b.sleep(16); } await touch('touchEnd'); await b.sleep(500); };
  await tap('label:has(input[value="roof"])'); ok(await b.js(`document.querySelector('input[value="roof"]').checked`), 'tap selects service');
  await tap('[data-panel="1"] [data-next]'); ok((await step()) === '2', 'tap next');
  await tap('label:has(input[name="roofType"][value="asphalt"])');
  await b.set('input[type=range][data-num="roofSqft"]', 3000, 'input');
  const pos = () => b.js(`document.querySelector('.compare-frame input').value`);
  let p = await centre('.compare-frame'); const y0 = await b.js('scrollY');
  await swipe(p.x, p.y, 0, -220);
  ok((await b.js('scrollY')) > y0 + 100 && (await pos()) === '50', `vertical swipe scrolls, divider stays (${await pos()})`);
  p = await centre('.compare-frame'); await swipe(p.x, p.y, p.w * 0.3, 4);
  ok(Number(await pos()) > 70, `horizontal drag moves divider (${await pos()})`);
  await tap('label:has(input[name="roofType"][value="tile"])');
  ok((await b.js(`document.querySelector('input#roofSqft').value`)) === '3000' && (await total()) !== '$0', 'changing roof type keeps size');
  ok((await b.js(`document.querySelector('input#roofSqft').inputMode`)) === 'numeric', 'numeric keyboard');
  await b.type('input#roofSqft', '20'); await b.key('Tab', 'Tab', 9); ok(await b.js(`!document.querySelector('[data-range-note="roofSqft"]').hidden`), 'range warning');
  const bar = () => b.js(`getComputedStyle(document.querySelector('[data-mobile-bar]')).display`);
  await b.js(`document.activeElement.blur()`); await centre('.compare-frame'); await b.sleep(300); ok((await bar()) === 'flex', 'bar visible mid-form');
  await b.js(`document.querySelector('input#roofSqft').focus()`); await b.sleep(100); ok((await bar()) === 'none', 'bar hidden while typing');
  await b.js(`document.activeElement.blur()`); await centre('.price-card [data-total]'); await b.sleep(400); ok((await bar()) === 'none', 'bar hidden at price card');
  // Every visible control is comfortably tappable.
  const small = await b.js(`[...document.querySelectorAll('#start button, #start .card, .yesno span, .consent, .more-reviews, summary, .rate-card a')].filter(e=>e.getClientRects().length).map(e=>[e.getBoundingClientRect(),e.textContent.trim().slice(0,20)]).filter(([r])=>r.height<44||r.width<44).map(([r,t])=>t+' '+Math.round(r.width)+'x'+Math.round(r.height))`);
  ok(!small.length, 'tap targets: ' + small.join(', '));
  await tap('[data-panel="2"] [data-next]'); await tap('[data-panel="3"] [data-next]'); await tap('[data-panel="4"] [data-next]');
  ok(await b.js(`(()=>{const e=document.querySelector('[data-error="firstName"]'),i=document.querySelector('[name=firstName]');const a=e.getBoundingClientRect(),c=i.getBoundingClientRect();return !!e.textContent&&a.top>=c.bottom-1&&a.top-c.bottom<24})()`), 'error sits under its field');
  await b.type('input[name="firstName"]', 'A'); ok((await text('[data-error="firstName"]')) === '', 'error clears on input');
  await b.send('Emulation.setTouchEmulationEnabled', { enabled: false });
},
};
const reducedMotion = [{ name: 'prefers-reduced-motion', value: 'reduce' }];
for (const [name, fn] of Object.entries(scenarios)) {
  if (only && name !== only) continue;
  const before = fails.length;
  try { await fn(); } catch (e) { fails.push(`${name}: ${e.message}`); await b.shot(`${SHOTS}fail-${name}.png`); }
  console.log(name, fails.length === before ? 'PASS' : 'FAIL');
}
console.log(`checks passed: ${pass}, failed: ${fails.length}`); fails.forEach((f) => console.log(' -', f));
console.log('page errors:', b.logs.filter(Boolean));
console.log('external requests:', [...new Set(b.requests.filter((u) => !u.startsWith(BASE) && !/^(data|blob|about):/.test(u)))]);
b.close();
app?.server.close();
process.exitCode = fails.length ? 1 : 0;
