/** Browser controller for /book/. State stays in memory: no URL, storage or analytics. */
import { PRICING } from './config.ts';
import { DEFAULT_SELECTION, ROOF_LABEL, money, quote, roofPrice, hasRoof, hasGuards, type Quote, type Selection } from './pricing.ts';
import { dateBounds, pacificToday, validateContact, validateSchedule, type Contact, type Errors, type Schedule } from './validate.ts';
import { addressInServiceArea } from './areas.ts';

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
  let photos: File[] = [];
  let busy = false;
  let key = crypto.randomUUID();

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

  function renderPrice(q: Quote) {
    const total = q.manual ? 'Call us' : money(q.total);
    $$('[data-total]').forEach((el) => {
      if (el.textContent === total) return;
      el.textContent = total;
      el.classList.remove('bump');
      void el.offsetWidth; // restart the animation
      el.classList.add('bump');
    });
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
    if (commit) $(`[data-range-note="${name}"]`).classList.toggle('warn', t.type === 'number' && n !== state[name]);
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

  document.addEventListener('click', (e) => {
    const b = (e.target as Element).closest('[data-nudge]') as HTMLElement | null;
    if (!b) return;
    const name = b.dataset.nudge as 'roofSqft' | 'gutterFeet';
    const { min, max, step: by } = PRICING.limits[name];
    state[name] = Math.min(max, Math.max(min, state[name] + by * Number(b.dataset.dir)));
    $(`[data-range-note="${name}"]`).classList.remove('warn');
    key = crypto.randomUUID();
    render();
  });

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

  // Photos
  const photoInput = $<HTMLInputElement>('[data-photos]');
  const drop = $('[data-dropzone]');
  function addPhotos(list: FileList | null) {
    const { maxPhotos, maxPhotoBytes } = PRICING.booking;
    let error = '';
    for (const f of list ?? []) {
      if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(f.type)) error = 'Photos must be JPG, PNG, WEBP or HEIC images.';
      else if (f.size > maxPhotoBytes) error = 'Each photo must be 6 MB or smaller.';
      else if (photos.length >= maxPhotos) error = `Add up to ${maxPhotos} photos.`;
      else photos.push(f);
    }
    photoInput.value = '';
    $('[data-error="photos"]').textContent = error;
    renderThumbs();
  }
  function renderThumbs() {
    const ul = $('[data-thumbs]');
    $$<HTMLImageElement>('img', ul).forEach((i) => URL.revokeObjectURL(i.src));
    ul.replaceChildren(...photos.map((f, i) => {
      const li = el('li');
      const img = document.createElement('img');
      img.src = URL.createObjectURL(f);
      img.alt = `Photo ${i + 1}`;
      const b = el('button', '×') as HTMLButtonElement;
      b.type = 'button';
      b.setAttribute('aria-label', `Remove photo ${i + 1}`);
      b.addEventListener('click', () => { photos.splice(i, 1); renderThumbs(); });
      li.appendChild(img);
      li.appendChild(b);
      return li;
    }));
  }
  photoInput.addEventListener('change', () => addPhotos(photoInput.files));
  drop.addEventListener('dragover', (e) => e.preventDefault());
  drop.addEventListener('drop', (e) => { e.preventDefault(); addPhotos(e.dataTransfer?.files ?? null); });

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
    const data = new FormData();
    data.set('payload', JSON.stringify({ selection: state, contact: contact(), schedule: schedule(), clientTotal: q.manual ? null : q.total, idempotencyKey: key }));
    data.set('company_website', field('company_website').value);
    photos.forEach((f) => data.append('photos', f));
    try {
      const res = await fetch('/api/book', { method: 'POST', body: data, signal: AbortSignal.timeout(30000) });
      const out = (await res.json()) as { ok?: boolean; error?: string; reference: string; stored: boolean; kind: string; photoCount: number };
      if (!res.ok || out.ok !== true || !out.reference) throw new Error(out.error || '');
      done(out);
    } catch (err) {
      const message = err instanceof Error && err.name === 'Error' && err.message;
      errorBox.textContent = message || "Your request didn't go through. Check your connection and try again, or call (206) 474-5996.";
      errorBox.hidden = false;
    } finally {
      busy = false;
      button.disabled = false;
      button.removeAttribute('aria-busy');
      renderPrice(quote(state));
    }
  });

  function done(out: { reference: string; stored: boolean; kind: string; photoCount: number }) {
    const quoteKind = out.kind === 'quote_request';
    $('[data-done-title]').textContent = !out.stored ? 'Test request checked' : quoteKind ? 'Quote request received' : 'Booking request received';
    $('[data-done-text]').textContent = !out.stored
      ? 'This is a staging preview, so nothing was sent to JBA and no appointment was booked.'
      : 'Your appointment is not confirmed until JBA contacts you about the date and arrival window.';
    $('[data-done-ref]').textContent = out.reference;
    go(6);
  }

  mobileBar();
  carousel();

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

/** Native scroll-snap carousel with buttons, edge fades and optional gentle auto-advance. */
function carousel() {
  const root = $('[data-carousel]');
  const track = $('[data-track]', root);
  const play = $<HTMLButtonElement>('[data-car="play"]', root);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let playing = !reduced.matches;
  let direction = 1;
  let hovering = false;
  let focused = false;
  let onScreen = false;

  const columnStep = () => {
    const items = $$<HTMLElement>('.review', track);
    const next = items.find((i) => i.offsetLeft > items[0].offsetLeft + 1);
    return next ? next.offsetLeft - items[0].offsetLeft : track.clientWidth;
  };
  const edges = () => {
    track.classList.toggle('at-start', track.scrollLeft <= 2);
    track.classList.toggle('at-end', track.scrollLeft >= track.scrollWidth - track.clientWidth - 2);
    $<HTMLButtonElement>('[data-car="prev"]', root).disabled = track.classList.contains('at-start');
    $<HTMLButtonElement>('[data-car="next"]', root).disabled = track.classList.contains('at-end');
  };
  const go = (columns: number) =>
    track.scrollBy({ left: columns * columnStep(), behavior: reduced.matches ? 'auto' : 'smooth' });
  const stop = () => { playing = false; play.textContent = 'Play'; };

  root.addEventListener('click', (e) => {
    const action = (e.target as Element).closest<HTMLElement>('[data-car]')?.dataset.car;
    if (action === 'play') { playing = !playing; play.textContent = playing ? 'Pause' : 'Play'; focused = hovering = false; return; }
    if (!action) return;
    stop();
    const perView = Math.max(1, Math.round(track.clientWidth / columnStep()));
    go(action === 'next' ? perView : -perView);
  });
  // Once someone touches or scrolls it themselves, it stays where they put it.
  track.addEventListener('pointerdown', stop);
  track.addEventListener('wheel', (e) => { if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) stop(); }, { passive: true });
  track.addEventListener('mouseenter', () => (hovering = true));
  track.addEventListener('mouseleave', () => (hovering = false));
  track.addEventListener('focusin', () => (focused = true));
  track.addEventListener('focusout', () => (focused = false));
  track.addEventListener('scroll', edges, { passive: true });
  new ResizeObserver(edges).observe(track);
  new IntersectionObserver(([e]) => (onScreen = e.isIntersecting)).observe(track);
  if (!playing) play.textContent = 'Play';
  play.hidden = reduced.matches;
  edges();

  setInterval(() => {
    if (!playing || hovering || focused || !onScreen || document.hidden) return;
    if (track.classList.contains('at-end')) direction = -1;
    if (track.classList.contains('at-start')) direction = 1;
    go(direction);
  }, 5000);
}

function el(tag: string, text = '', cls = ''): HTMLElement {
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}
