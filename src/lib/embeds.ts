/**
 * Custom embeds from the RDHQ Website Manager (booking calendars, videos, forms, maps).
 *
 * The URL comes from src/content/settings/global.yaml `embeds`, written only by an approved Website Manager change.
 * Only these providers are shown, only over https, only as a sandboxed iframe: no third-party script ever runs on
 * this site from here. Anything else (a widget that needs a script) is installed by Contractor Arsenal after a
 * technical review, not through this file. Keep the list in step with RDHQ's src/worker/modules/website/embeds.ts.
 */
export interface EmbedFrame {
  src: string;
  title: string;
  /** CSS aspect-ratio for players; a fixed height for calendars, forms and maps. */
  ratio?: string;
  height?: number;
  allow?: string;
}

const VIDEO = 'encrypted-media; picture-in-picture; fullscreen';
const PROVIDERS: { host: string; path: RegExp; title: string; ratio?: string; height?: number; allow?: string }[] = [
  { host: 'www.youtube-nocookie.com', path: /^\/embed\/[\w-]{11}$/, title: 'Video', ratio: '16 / 9', allow: VIDEO },
  { host: 'player.vimeo.com', path: /^\/video\/\d{1,12}$/, title: 'Video', ratio: '16 / 9', allow: VIDEO },
  { host: 'www.loom.com', path: /^\/embed\/[0-9a-f]{32}$/, title: 'Video', ratio: '16 / 9', allow: 'fullscreen' },
  { host: 'www.google.com', path: /^\/maps\/embed$/, title: 'Map', height: 450 },
  { host: 'docs.google.com', path: /^\/forms\/d\/e\/[\w-]{10,120}\/viewform$/, title: 'Form', height: 900 },
  { host: 'calendar.google.com', path: /^\/calendar\/appointments\/schedules\/[\w-]{10,120}$/, title: 'Book an appointment', height: 720 },
  { host: 'calendly.com', path: /^\/[\w-]{1,80}(\/[\w-]{1,80})?$/, title: 'Book an appointment', height: 720 },
  { host: 'form.typeform.com', path: /^\/to\/\w{4,40}$/, title: 'Form', height: 640 },
  { host: 'form.jotform.com', path: /^\/\d{6,20}$/, title: 'Form', height: 820 },
];

export function embedFrame(raw?: string | null): EmbedFrame | null {
  if (!raw) return null;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' || u.username || u.password || u.port || u.hash) return null;
  const p = PROVIDERS.find((x) => x.host === u.hostname && x.path.test(u.pathname));
  if (!p) return null;
  return { src: u.toString(), title: p.title, ratio: p.ratio, height: p.height, allow: p.allow };
}
