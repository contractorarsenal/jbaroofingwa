/** Browser controller for /book/. State stays in memory: no URL, storage or analytics. */
import { PRICING } from './config.ts';
import { DEFAULT_SELECTION, ROOF_LABEL, money, quote, roofPrice, hasRoof, hasGuards, type Quote, type Selection } from './pricing.ts';
import { dateBounds, pacificToday, validateContact, validateSchedule, type Contact, type Errors, type Schedule } from './validate.ts';
import { addressInServiceArea } from './areas.ts';
import { aerialView, estimateRoofSqft, type Ring } from './measure.ts';
import { noaaView } from './noaa.ts';

const $ = <T extends Element = HTMLElement>(sel: string, root: Document | Element | HTMLElement = document) => root.querySelector(sel) as unknown as T;
const $$ = <T extends Element = HTMLElement>(sel: string, root: Document | Element | HTMLElement = document) => Array.from(root.querySelectorAll(sel)) as unknown as T[];

const form = document.querySelector<HTMLFormElement>('[data-form]');
if (form) init(form);

function init(form: HTMLFormElement) {
  const state: Selection = { ...DEFAULT_SELECTION };
  /** null until the visitor answers the upsell either way. */
  const answered = { addRoof: false, addGuards: false };
  let step = 1;
  let quoteRequest = false;
  let programChoice: 'annual' | 'springFall' = 'annual';
  let busy = false;
  let key = crypto.randomUUID();
  /** Set while the roof size comes from a building outline. `before` is what it replaced. */
  let outline: { footprint: number; address: string; before: number } | null = null;
  let lookup = 0;

  const flow = $('.flow');
  const parking = $('[data-parking]');
  const blocks = Object.fromEntries(['roof', 'guards', 'gutter', 'length'].map((b) => [b, $(`[data-block="${b}"]`)]));
  const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement;

  const bounds = dateBounds(pacificToday());
  Object.assign(field('date'), { min: bounds.min, max: bounds.max });

  const contact = (): Contact => ({
    firstName: field('firstName').value, lastName: field('lastName').value,
    email: field('email').value, phone: field('phone').value, consent: field('consent').checked,
  });
  const schedule = (): Schedule => ({
    date: field('date').value, window: field('window').value,
    address: field('address').value, notes: field('notes').value,
  });

  /** Puts each field block in the step that currently needs it. */
  function place() {
    const slot = (n: string) => $(`[data-slot="${n}"]`, form);
    const move = (el: HTMLElement, to: HTMLElement | null) => {
      const target = to ?? parking;
      if (el.parentElement !== target) target.appendChild(el);
    };
    const p = state.primary;
    move(blocks.roof, p === 'roof' ? slot('primary') : state.addRoof ? slot('addRoof') : null);
    move(blocks.guards, p === 'guards' ? slot('primary') : state.addGuards ? slot('addGuards') : null);
    move(blocks.gutter, p === 'gutter' ? slot('primary') : null);
    // One gutter-length control, shown with whichever block asked for it first.
    const host = p === 'gutter' ? blocks.gutter : hasGuards(state) ? blocks.guards : null;
    move(blocks.length, host ? $<HTMLElement>('[data-slot="length"]', host) : null);
  }

  const satStatus = $('[data-sat-status]', blocks.roof);
  const FAILED = ["We couldn't estimate this roof.", 'Enter your roof size manually to continue.'];
  /** A bold first line and an optional plain second line. */
  function tell(message: string | string[], bad = false) {
    const [head = '', detail] = Array.isArray(message) ? message : [message];
    satStatus.replaceChildren(...(head ? [el('strong', head)] : []), ...(detail ? [el('span', detail)] : []));
    satStatus.classList.toggle('bad', bad);
  }

  const satMap = $('[data-sat-map]', blocks.roof);
  const satImg = $<HTMLImageElement>('[data-sat-img]', satMap);
  const satOutline = $('[data-sat-outline]', satMap);
  // Shown only once the photo has actually loaded; hidden again if it fails.
  satImg.addEventListener('load', () => (satMap.hidden = !satImg.getAttribute('src')));
  satImg.addEventListener('error', () => (satMap.hidden = true));
  const credits = $$('[data-sat-photo-credit]', satMap);
  /** Sharper NOAA photos already made on this visit, by outline. */
  const sharp = new Map<string, { src: string; points: string } | null>();
  let aerial = 0;

  /** NOAA's 25 cm photo where it covers the house, else USGS. The outline is drawn on whichever is shown. */
  async function showAerial(ring?: Ring) {
    const mine = ++aerial;
    if (!ring) return hideAerial();
    satMap.hidden = true;
    const id = JSON.stringify(ring);
    if (!sharp.has(id)) {
      let made: { src: string; points: string } | null = null;
      try {
        const v = await noaaView(ring, AbortSignal.timeout(8000));
        if (v) {
          const canvas = document.createElement('canvas');
          Object.assign(canvas, { width: v.width, height: v.height });
          canvas.getContext('2d')!.putImageData(new ImageData(v.rgba, v.width, v.height), 0, 0);
          made = { src: canvas.toDataURL('image/jpeg', 0.9), points: v.points.map(([x, y]) => `${((x * 600) / v.width).toFixed(1)},${((y * 400) / v.height).toFixed(1)}`).join(' ') };
        }
      } catch {
        // Not covered, slow or blocked: the USGS photo is used.
      }
      sharp.set(id, made);
    }
    if (mine !== aerial) return; // a newer lookup took over
    const view = sharp.get(id) ?? aerialView(ring);
    credits.forEach((c, i) => (c.hidden = (i === 0) !== !!sharp.get(id)));
    satOutline.setAttribute('points', view.points);
    // Same photo: the browser reuses what it already has.
    if (satImg.getAttribute('src') !== view.src) satImg.src = view.src;
    else if (satImg.complete && satImg.naturalWidth) satMap.hidden = false;
  }
  function hideAerial() {
    aerial++;
    satMap.hidden = true;
  }

  /** Re-applies the outline estimate for the roof type and pitch now selected. */
  function applyOutline() {
    if (!outline || !state.roofType) return;
    const sqft = estimateRoofSqft(outline.footprint, state.roofType, state.pitch);
    state.roofSqft = sqft ?? outline.before;
    if (sqft === null) {
      hideAerial();
      return tell(FAILED, true);
    }
    tell([`Estimated roof size: ${sqft.toLocaleString('en-US')} sq ft`, 'Based on available building data. You can adjust this below.']);
  }

  function dropOutline(message: string | string[] = '') {
    if (outline) state.roofSqft = outline.before;
    outline = null;
    hideAerial();
    tell(message, !!message);
    key = crypto.randomUUID();
    render();
  }

  const satInput = $<HTMLInputElement>('[data-sat-address]', blocks.roof);
  const satButton = $<HTMLButtonElement>('[data-sat-go]', blocks.roof);
  type Answer = { ok?: boolean; reason?: string; footprintSqft?: number; address?: string; ring?: Ring };
  /** Answers for addresses already looked up on this visit, so a repeat costs no request. */
  const answers = new Map<string, Answer>();
  /** The visit address we copied in, so a changed lookup address can replace it. */
  let copied = '';

  async function measure() {
    const address = satInput.value.trim();
    const mine = ++lookup;
    if (!address) return dropOutline(["We couldn't estimate this roof.", 'Enter your street number, street name, city and ZIP code.']);
    // Keep the address for the visit, whether or not an estimate is found.
    const visit = field('address');
    if (!visit.value.trim() || visit.value === copied) {
      visit.value = copied = address;
      $('[data-area-note]').hidden = addressInServiceArea(address);
    }
    const memo = address.toLowerCase().replace(/[\s,.]+/g, ' ');
    let data: Answer = answers.get(memo) ?? {};
    if (!answers.has(memo)) {
      satButton.disabled = true;
      tell('Looking for your building…');
      try {
        const res = await fetch('/api/measure', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ address }),
          signal: AbortSignal.timeout(7000),
        });
        data = await res.json();
        // Remember answers about the property, not passing errors.
        if (data.ok || data.reason === 'not_found' || data.reason === 'multiple' || data.reason === 'not_residential') answers.set(memo, data);
      } catch {
        // Offline, timed out or not JSON: same as no coverage.
      }
      if (mine !== lookup) return; // the address changed while we were looking
      satButton.disabled = false;
    }
    if (data.reason === 'input') return dropOutline(["We couldn't estimate this roof.", 'Add your street number, street name, city and ZIP code (no unit number), or enter your roof size manually.']);
    if (!data.ok || !data.footprintSqft) return dropOutline(FAILED);
    outline = { footprint: data.footprintSqft, address: data.address ?? '', before: outline?.before ?? state.roofSqft };
    key = crypto.randomUUID();
    showAerial(data.ring);
    applyOutline();
    render();
  }

  satButton.addEventListener('click', measure);
  satInput.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault(); // Enter here must not submit the booking form.
    if (!satButton.disabled) measure();
  });
  satInput.addEventListener('input', () => {
    // A different address invalidates the earlier result and any lookup in flight.
    lookup++;
    satButton.disabled = false;
    dropOutline();
  });

  function renderPrice(q: Quote) {
    const total = q.manual ? 'Call us' : money(q.total);
    $$('[data-total]').forEach((el) => (el.textContent = total));
    const inc = $('[data-included]');
    inc.replaceChildren(el('h3', 'Included'));
    if (q.included.length) {
      const ul = el('ul');
      q.included.forEach((t) => ul.appendChild(el('li', t)));
      inc.appendChild(ul);
    } else inc.appendChild(el('p', q.manual ? 'We quote 3-story homes by phone.' : 'Pick a service to start your quote.'));

    const dl = $('[data-lines]');
    dl.replaceChildren();
    const row = (label: string, value: string, cls = '') => {
      const d = el('div', '', cls);
      d.appendChild(el('dt', label));
      d.appendChild(el('dd', value));
      dl.appendChild(d);
    };
    q.lines.forEach((l) => row(l.label, money(l.amount)));
    q.discounts.forEach((l) => row(l.label, `−${money(l.amount)}`, 'discount'));
    if (q.lines.length) row('Total', money(q.total), 'total');
    $('[data-notes]').replaceChildren(...q.notes.map((n) => el('p', n)));

    const saved = q.discounts.reduce((t, d) => t + d.amount, 0);
    const hero = $('[data-price-hero]');
    hero.replaceChildren();
    hero.hidden = q.manual;
    if (!q.manual) {
      hero.appendChild(el('p', 'Your price', 'muted'));
      hero.appendChild(el('p', money(q.total), 'price'));
      if (!PRICING.approved) hero.appendChild(el('p', 'Demonstration pricing, not yet approved by JBA', 'demo'));
      if (saved) hero.appendChild(el('p', `You save ${money(saved)}${q.lines.length > 1 ? ' with your bundle' : ' today'}`, 'save'));
      const copy = dl.cloneNode(true) as HTMLElement;
      copy.removeAttribute('data-lines');
      hero.appendChild(copy);
    }
    $('[data-submit]').textContent = busy ? 'Sending…' : q.manual ? 'Send quote request' : `Request this date · ${money(q.total)}`;
  }

  function renderRoof() {
    const type = state.roofType;
    if (!type) return;
    const figure = $('[data-compare]', blocks.roof);
    const before = $<HTMLImageElement>('[data-before]', figure);
    const src = `/images/book/ba-${type}-before.webp`;
    if (before.getAttribute('src') !== src) {
      before.src = src;
      $<HTMLImageElement>('[data-after]', figure).src = `/images/book/ba-${type}-after.webp`;
    }
    $('[data-compare-caption]', figure).textContent = `Drag to compare: ${ROOF_LABEL[type]} roof, before and after cleaning + treatment. Illustration.`;
    $('[data-pitch-legend]', blocks.roof).textContent = `How steep is your ${type === 'tile' ? 'slate or tile' : 'shingle'} roof?`;
    if (state.stories === 3) return;
    const once = roofPrice(state, type);
    const member = quote({ ...state, primary: 'roof', addRoof: false, addGuards: false, program: programChoice });
    const save = member.discounts[0]?.amount ?? 0;
    $('[data-once]', blocks.roof).textContent = money(once);
    $('[data-member]', blocks.roof).textContent = money(once - save);
    $('[data-save]', blocks.roof).textContent = `Save ${money(save)} today`;
    $('[data-save-amount]', blocks.roof).textContent = money(save);
    $('[data-pick="once"]', blocks.roof).textContent = state.program === 'once' ? 'Selected' : 'Choose';
    $('[data-pick="program"]', blocks.roof).textContent = state.program === 'once' ? 'Choose' : 'Selected';
    $('[data-visit-line]', blocks.roof).textContent = `${money(member.perVisit ?? 0)} per visit · ${programChoice === 'annual' ? 'Annual Care' : 'Spring + Fall'} member rate`;
    $('[data-visit-desc]', blocks.roof).textContent = `Roof cleaning, moss treatment and gutter clearing ${programChoice === 'annual' ? 'once' : 'twice'} each year.`;
    $('[data-warranties]', blocks.roof).classList.toggle('off', programChoice === 'annual');
  }

  function render() {
    place();
    // Reflect state in every control (several controls can share one value).
    $$<HTMLInputElement>('input[type="radio"]').forEach((r) => {
      const name = r.dataset.key ?? r.name;
      if (name === 'addRoof' || name === 'addGuards') r.checked = answered[name] && state[name] === (r.value === 'yes');
      else if (name === 'programMode') r.checked = (state.program === 'once') === (r.value === 'once');
      else if (name === 'program') r.checked = r.value === programChoice;
      else r.checked = String(state[name as keyof Selection]) === r.value;
    });
    $$<HTMLInputElement>('input[data-num]').forEach((i) => {
      if (i !== document.activeElement || i.type === 'range') i.value = String(state[i.dataset.num as 'roofSqft']);
    });

    const three = state.stories === 3 && !!state.primary;
    const flags: Record<string, boolean> = {
      roofIncluded: state.primary === 'roof',
      threeStory: three,
      roofChosen: !!state.roofType,
      flatRoof: state.roofType === 'flat',
      pitched: !!state.roofType && state.roofType !== 'flat',
      asphaltRoof: state.roofType === 'asphalt',
      tileRoof: state.roofType === 'tile',
      priced: !!state.roofType && !three,
      program: state.program !== 'once',
      guardFigure: hasGuards(state) || state.primary === 'roof',
    };
    $$('[data-show]').forEach((e) => (e.hidden = !flags[e.dataset.show!]));

    const img = $<HTMLImageElement>('[data-guard-img]');
    img.src = `/images/book/guards-${state.guardType === 'mesh' ? 'mesh' : 'screen'}.webp`;
    img.alt = state.guardType === 'mesh' ? 'Stainless micro-mesh gutter guard along a roof edge' : 'Aluminum screen gutter guard along a roof edge';
    $('[data-guard-caption]').textContent = state.guardType === 'mesh'
      ? 'Stainless micro-mesh installed: a fine screen that blocks leaves, fir needles and grit.'
      : 'Aluminum screen installed: water drains through the holes, leaves stay out.';

    $('[data-upsell="roof"]').hidden = state.primary === 'roof';
    $('[data-upsell="guards"]').hidden = state.primary === 'guards';
    $('[data-guard-pitch]').textContent = state.primary === 'roof'
      ? 'Add gutter guards and get 10% off the guards. Your gutters are already cleaned with your roof cleaning, so the guards go right on.'
      : state.addRoof ? 'Add gutter guards. Your gutters are already cleaned, so the guards go right on.'
      : 'Add gutter guards. A full gutter and downspout cleaning is part of the install.';

    renderRoof();
    const q = quote(state);
    renderPrice(q);

    const needsRoof = hasRoof(state) && !state.roofType;
    $$<HTMLButtonElement>('[data-next]').forEach((b) => {
      const n = Number(b.closest<HTMLElement>('[data-panel]')!.dataset.panel);
      b.disabled = (n === 1 && !state.primary) || ((n === 2 || n === 3) && needsRoof && (n === 3 || state.primary === 'roof'));
      if (b.hasAttribute('data-hide-three')) b.hidden = three;
    });
    $('[data-contact-title]').textContent = quoteRequest ? 'Where should we send your quote?' : 'Where should we send your price?';
    $('[data-contact-intro]').textContent = quoteRequest
      ? "Fill this in and we'll follow up about your 3-story home."
      : 'Fill this in so we can follow up about your quote. Your price shows up right after.';
    $('[data-contact-button]').textContent = quoteRequest ? 'Continue' : 'Show my price';
    $('[data-date-title]').textContent = q.manual ? 'When would you like the visit?' : 'Pick your date to book';
    $('[data-mobile-bar]').hidden = !state.primary || step === 1 || step === 6;
  }

  function go(next: number, push = true) {
    step = next;
    flow.setAttribute('data-step', String(step));
    $$('[data-panel]').forEach((p) => (p.hidden = Number(p.dataset.panel) !== step));
    $$('[data-bar]').forEach((b) => {
      b.classList.toggle('on', Number(b.dataset.bar) <= step);
      b.setAttribute('aria-current', Number(b.dataset.bar) === step ? 'step' : 'false');
    });
    $('.progress').classList.toggle('single', step === 1);
    if (push) history.pushState({ step }, '');
    render();
    const heading = $$<HTMLElement>(`[data-panel="${step}"] h2`).find((h) => h.offsetParent);
    $('[data-announce]').textContent = step <= 5 ? `Step ${step} of 5. ${heading?.textContent ?? ''}` : heading?.textContent ?? '';
    if (push) {
      heading?.focus({ preventScroll: true });
      $('.progress').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }
  }

  function showErrors(errors: Errors, names: string[]) {
    for (const name of names) {
      const out = document.querySelector<HTMLElement>(`[data-error="${name}"]`);
      if (out) out.textContent = errors[name] ?? '';
      const input = form.elements.namedItem(name) as HTMLInputElement | null;
      input?.setAttribute('aria-invalid', String(!!errors[name]));
    }
    const first = names.find((n) => errors[n]);
    if (first) (form.elements.namedItem(first) as HTMLInputElement | null)?.focus();
    return !first;
  }
  const CONTACT = ['firstName', 'lastName', 'email', 'phone', 'consent'];
  const SCHEDULE = ['date', 'address', 'window', 'notes'];

  form.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.type === 'radio') {
      const name = t.dataset.key ?? t.name;
      if (name === 'addRoof' || name === 'addGuards') {
        answered[name] = true;
        state[name] = t.value === 'yes';
        if (name === 'addRoof' && !state.addRoof) state.program = 'once';
      } else if (name === 'programMode') state.program = t.value === 'once' ? 'once' : programChoice;
      else if (name === 'program') state.program = programChoice = t.value as typeof programChoice;
      else if (name === 'stories') state.stories = Number(t.value) as Selection['stories'];
      else if (name === 'primary') {
        state.primary = t.value as Selection['primary'];
        state.addRoof = state.addGuards = answered.addRoof = answered.addGuards = false;
        state.program = 'once';
        state.frequency = 'once';
      } else (state as unknown as Record<string, string>)[name] = t.value;
      if (name === 'roofType' || name === 'pitch') applyOutline();
      if (state.stories !== 3) quoteRequest = false;
      key = crypto.randomUUID();
      render();
    }
    if (t.dataset.num) setNumber(t, true);
    if (t.name === 'address') $('[data-area-note]').hidden = !t.value.trim() || addressInServiceArea(t.value);
  });

  function setNumber(t: HTMLInputElement, commit: boolean) {
    const name = t.dataset.num as 'roofSqft' | 'gutterFeet';
    const { min, max } = PRICING.limits[name];
    const n = Math.round(Number(t.value));
    if (!commit && (n < min || n > max)) return; // still typing
    state[name] = Math.min(max, Math.max(min, n || PRICING.limits[name].default));
    if (name === 'roofSqft' && outline) {
      // The customer's own figure always wins over the estimate.
      outline = null;
      tell('Using the size you entered.');
    }
    if (commit) $(`[data-range-note="${name}"]`).hidden = t.type !== 'number' || n === state[name];
    key = crypto.randomUUID();
    if (commit) t.value = String(state[name]);
    render();
  }
  form.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.dataset.num) setNumber(t, false);
  });

  // Before/after: pointer events, so a vertical swipe scrolls the page without moving the divider.
  const compare = $('[data-compare]');
  const frame = $('.compare-frame', compare);
  const range = $<HTMLInputElement>('input', compare);
  const setPos = (pct: number) => {
    const v = Math.round(Math.min(100, Math.max(0, pct)));
    range.value = String(v);
    compare.style.setProperty('--pos', `${v}%`);
  };
  range.addEventListener('input', () => setPos(Number(range.value)));
  let drag: number | null = null;
  const move = (e: PointerEvent) => {
    const r = frame.getBoundingClientRect();
    setPos(((e.clientX - r.left) / r.width) * 100);
  };
  frame.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    drag = e.pointerId;
    try { frame.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    if (e.pointerType === 'mouse') move(e);
  });
  frame.addEventListener('pointermove', (e) => { if (drag === e.pointerId) move(e); });
  // A tap lands here; a scroll gesture ends in pointercancel instead.
  frame.addEventListener('pointerup', (e) => { if (drag === e.pointerId) move(e); drag = null; });
  frame.addEventListener('pointercancel', () => (drag = null));

  form.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    const out = t.name ? document.querySelector<HTMLElement>(`[data-error="${t.name}"]`) : null;
    if (out?.textContent) { out.textContent = ''; t.removeAttribute('aria-invalid'); }
  });

  document.addEventListener('click', (e) => {
    const t = (e.target as Element).closest('[data-next],[data-back],[data-request-quote]');
    if (!t) return;
    if (t.hasAttribute('data-back')) return go(quoteRequest && step === 4 ? 2 : step - 1);
    if (t.hasAttribute('data-request-quote')) {
      quoteRequest = true;
      return go(4);
    }
    if (step === 4 && !showErrors(validateContact(contact()), CONTACT)) return;
    go(step + 1);
  });

  window.addEventListener('popstate', (e) => {
    if (step === 6) return;
    let target = Number(e.state?.step ?? 1);
    if (target >= 5 && Object.keys(validateContact(contact())).length) target = 4;
    go(Math.min(target, 5), false);
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    // Enter pressed on an earlier step acts like that step's Next button.
    if (step !== 5) return void $$<HTMLButtonElement>(`[data-panel="${step}"] [data-next]`).find((b) => !b.disabled && !b.hidden)?.click();
    if (busy) return;
    if (!showErrors(validateSchedule(schedule()), SCHEDULE)) return;
    const q = quote(state);
    const errorBox = $('[data-form-error]');
    const button = $<HTMLButtonElement>('[data-submit]');
    errorBox.hidden = true;
    busy = true;
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    renderPrice(q);
    try {
      // 1. The server re-checks everything, prices the request itself and returns the email fields.
      const prep = await fetch('/api/book', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ selection: state, contact: contact(), schedule: schedule(), clientTotal: q.manual ? null : q.total, idempotencyKey: key, sizeFromOutline: !!outline && estimateRoofSqft(outline.footprint, state.roofType!, state.pitch) === state.roofSqft, company_website: field('company_website').value }),
        signal: AbortSignal.timeout(20000),
      });
      const ready = (await prep.json().catch(() => null)) as { ok?: boolean; error?: string; reference?: string; kind?: string; fields?: Record<string, string> } | null;
      if (!prep.ok || !ready?.ok || !ready.reference || !ready.fields) throw new BookingError(ready?.error || '');
      // 2. Web3Forms delivers it. Success is shown only if Web3Forms says it was sent.
      const data = new FormData();
      data.set('access_key', PRICING.delivery.accessKey);
      for (const [name, value] of Object.entries(ready.fields)) data.set(name, value);
      const sent = await fetch(PRICING.delivery.endpoint, { method: 'POST', headers: { Accept: 'application/json' }, body: data, signal: AbortSignal.timeout(30000) });
      const result = (await sent.json().catch(() => null)) as { success?: boolean; message?: string } | null;
      if (!sent.ok || result?.success !== true) {
        throw new BookingError(sent.status === 429 ? 'Too many requests right now. Please wait a minute and try again, or call (206) 474-5996.' : '');
      }
      done({ reference: ready.reference, kind: ready.kind ?? 'booking_request' });
    } catch (err) {
      errorBox.textContent = (err instanceof BookingError && err.message) || "Your request didn't go through, so nothing was sent. Check your connection and try again, or call (206) 474-5996.";
      errorBox.hidden = false;
    } finally {
      busy = false;
      button.disabled = false;
      button.removeAttribute('aria-busy');
      renderPrice(quote(state));
    }
  });

  function done(out: { reference: string; kind: string }) {
    const quoteKind = out.kind === 'quote_request';
    $('[data-done-title]').textContent = quoteKind ? 'Quote request received' : 'Booking request received';
    $('[data-done-text]').textContent = quoteKind
      ? 'Your quote request has been received. Our team will contact you to confirm details. Nothing is booked yet.'
      : 'Your booking request has been received. Our team will contact you to confirm availability.';
    $('[data-done-ref]').textContent = out.reference;
    go(6);
  }

  mobileBar();
  reviewList();
  citySearch();

  history.replaceState({ step: 1 }, '');
  go(1, false);
}

/** The bottom bar steps aside while typing, and when the full price card is already on screen. */
function mobileBar() {
  const bar = $('[data-mobile-bar]');
  let cardVisible = false;
  let typing = false;
  const sync = () => bar.classList.toggle('away', cardVisible || typing);
  new IntersectionObserver(([e]) => { cardVisible = e.isIntersecting; sync(); }, { threshold: 0.15 }).observe($('.price-card'));
  const isText = (t: EventTarget | null) => t instanceof HTMLElement && t.matches('input:not([type=radio],[type=checkbox],[type=range],[type=file]),textarea,select');
  document.addEventListener('focusin', (e) => { typing = isText(e.target); sync(); });
  document.addEventListener('focusout', () => { typing = false; sync(); });
}

/** Desktop shows six quotes until asked for the rest; phones swipe through all of them. */
function reviewList() {
  const button = $<HTMLButtonElement>('[data-more-reviews]');
  const list = $('[data-reviews]');
  const label = button.textContent;
  button.addEventListener('click', () => {
    const open = list.classList.toggle('all');
    button.setAttribute('aria-expanded', String(open));
    button.textContent = open ? 'Show fewer reviews' : label;
  });
}

function citySearch() {
  const input = $<HTMLInputElement>('[data-city-search]');
  input.addEventListener('input', () => {
    const term = input.value.trim().toLowerCase();
    let found = 0;
    $$('[data-county]').forEach((county) => {
      let here = 0;
      $$('li', county).forEach((li) => {
        const hit = (li.textContent ?? '').toLowerCase().includes(term);
        li.hidden = !hit;
        if (hit) here++;
      });
      county.hidden = !here;
      found += here;
    });
    $('[data-no-city]').hidden = found > 0;
  });
}

class BookingError extends Error {}

function el(tag: string, text = '', cls = ''): HTMLElement {
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}
