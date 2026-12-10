import { spawn } from 'node:child_process';
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function browser(port = 9333) {
  const profile = mkdtempSync(join(tmpdir(), 'jba-e2e-'));
  const proc = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--hide-scrollbars', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
  let target;
  for (let i = 0; i < 60 && !target; i++) { await sleep(250); try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch {} }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0; const wait = new Map(); const logs = []; const requests = [];
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) wait.get(d.id)?.(d); else if (d.method === 'Runtime.exceptionThrown') logs.push(d.params.exceptionDetails.exception?.description); else if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') logs.push(d.params.entry.text + ' ' + d.params.entry.url); else if (d.method === 'Network.requestWillBeSent') requests.push(d.params.request.url); };
  const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; wait.set(i, (d) => (d.error ? rej(new Error(method + d.error.message)) : res(d.result))); ws.send(JSON.stringify({ id: i, method, params })); });
  for (const m of ['Page', 'Runtime', 'Log', 'Network', 'DOM']) await send(`${m}.enable`);
  await send('Network.setBlockedURLs', { urls: ['*google-analytics*', '*googletagmanager*', '*web3forms*', '*clarity.ms*'] });
  const js = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception.description + ' in ' + expression); return r.result.value; };
  return {
    send, js, logs, requests, sleep,
    size: (w, h = 900) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 600 }),
    async goto(url) { await send('Page.navigate', { url }); for (let i = 0; i < 80; i++) { await sleep(100); if (await js('document.readyState==="complete"').catch(() => false)) break; } await js('document.documentElement.style.scrollBehavior="auto"'); await sleep(200); },
    /** Real mouse click at the element's centre; fails if something else covers it. */
    async click(sel) {
      const p = await js(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(sel)})].find(x=>{const t=x.matches('input')?x.closest('label')||x:x;return t.getClientRects().length});if(!e)return null;const t=e.matches('input[type=radio],input[type=checkbox]')?e.closest('label'):e;t.scrollIntoView({block:'center',behavior:'instant'});const r=t.getBoundingClientRect();const x=r.x+r.width/2,y=r.y+r.height/2;const hit=document.elementFromPoint(x,y);return {x,y,ok:t===hit||t.contains(hit),hit:hit?.outerHTML.slice(0,80),dis:!!e.disabled}})()`);
      if (!p) throw new Error('not visible: ' + sel);
      if (!p.ok) throw new Error('covered: ' + sel + ' by ' + p.hit);
      if (p.dis) throw new Error('disabled: ' + sel);
      for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', clickCount: 1 });
      await sleep(120);
    },
    async type(sel, text) { await js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});e.focus();e.select?.()})()`); await send('Input.insertText', { text }); },
    async set(sel, value, ev = 'change') { await js(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(sel)})].find(x=>x.getClientRects().length);e.value=${JSON.stringify(String(value))};e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('${ev}',{bubbles:true}))})()`); await sleep(80); },
    async key(key, code = key, keyCode = 0) { const text = key === ' ' ? ' ' : key === 'Enter' ? '\r' : undefined; await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: keyCode, text }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: keyCode }); await sleep(100); },
    async shot(file, full = true) { const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: full }); writeFileSync(file, Buffer.from(r.data, 'base64')); },
    close() { ws.close(); proc.on('exit', () => rmSync(profile, { recursive: true, force: true, maxRetries: 5 })); proc.kill(); },
  };
}
