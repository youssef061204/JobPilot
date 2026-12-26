import type { Job, Source } from "./types.ts";
import { countriesIn } from "./geo.ts";

// The curated list. Every board here is a company's own public careers feed.
export const BOARDS: Record<Source, Record<string, string>> = {
  greenhouse: {
    stripe: "Stripe", figma: "Figma", reddit: "Reddit", dropbox: "Dropbox", pinterest: "Pinterest", duolingo: "Duolingo", instacart: "Instacart",
    faire: "Faire", lyft: "Lyft", asana: "Asana", airbnb: "Airbnb", gitlab: "GitLab", tailscale: "Tailscale", geotab: "Geotab", stackadapt: "StackAdapt",
    later: "Later", hootsuite: "Hootsuite", cloudflare: "Cloudflare", affirm: "Affirm", elastic: "Elastic", okta: "Okta", datadog: "Datadog",
    mongodb: "MongoDB", monzo: "Monzo", gocardless: "GoCardless", databricks: "Databricks", twilio: "Twilio", discord: "Discord",
    robinhood: "Robinhood", anthropic: "Anthropic",
    roblox: "Roblox", brex: "Brex", coinbase: "Coinbase", waymo: "Waymo", scaleai: "Scale AI", gusto: "Gusto", epicgames: "Epic Games", d2l: "D2L", riotgames: "Riot Games", flipp: "Flipp", samsara: "Samsara", tenstorrent: "Tenstorrent", borealisai: "Borealis AI", verkada: "Verkada", jumptrading: "Jump Trading", rubrik: "Rubrik", imc: "IMC", virtu: "Virtu Financial", zscaler: "Zscaler", applovin: "AppLovin", towerresearchcapital: "Tower Research Capital", drweng: "DRW", neuralink: "Neuralink", point72: "Point72", carta: "Carta", purestorage: "Everpure", toast: "Toast", thetradedesk: "The Trade Desk", fivetran: "Fivetran", figureai: "Figure", sumup: "SumUp", gleanwork: "Glean", flexport: "Flexport", doordashusa: "DoorDash", unbounce: "Unbounce", ionq: "IonQ", celonis: "Celonis", formlabs: "Formlabs",
  },
  ashby: {
    koho: "KOHO", wealthsimple: "Wealthsimple", linear: "Linear", replit: "Replit", float: "Float", supabase: "Supabase", posthog: "PostHog",
    elevenlabs: "ElevenLabs", relayfi: "Relay", sentry: "Sentry", "1password": "1Password", ramp: "Ramp", notion: "Notion", cohere: "Cohere",
    benchling: "Benchling", synthesia: "Synthesia", zapier: "Zapier", plaid: "Plaid", deepl: "DeepL",
    vanta: "Vanta", perplexity: "Perplexity", baseten: "Baseten", render: "Render", temporal: "Temporal", ashby: "Ashby", harvey: "Harvey", sierra: "Sierra", clearco: "Clearco", kojo: "Kojo", jane: "Jane", neofinancial: "Neo Financial", jobber: "Jobber", ideogram: "Ideogram", hopper: "Hopper", crusoe: "Crusoe", quora: "Quora", snowflake: "Snowflake", airwallex: "Airwallex", lambda: "Lambda",
  },
  lever: { matchgroup: "Match Group", pigment: "Pigment", palantir: "Palantir", swile: "Swile", voltus: "Voltus", sait: "SAIT", promiserobotics: "Promise Robotics",
    waabi: "Waabi", zoox: "Zoox", pointclickcare: "PointClickCare", telesat: "Telesat", knix: "Knix", kepler: "Kepler Communications", wattpad: "Wattpad", achievers: "Achievers" },
};

const MAX_AGE_DAYS = 150;
export const sourceEndpoints: Record<Source, (b: string) => string> = {
  greenhouse: (b) => `https://boards-api.greenhouse.io/v1/boards/${b}/jobs`,
  ashby: (b) => `https://api.ashbyhq.com/posting-api/job-board/${b}?includeCompensation=true`,
  lever: (b) => `https://api.lever.co/v0/postings/${b}?mode=json`,
};

export const sourceEndpoint = (source: Source, board: string) => sourceEndpoints[source](board);

export function parseId(id: string): { source: Source; board: string; ext: string } | null {
  const m = /^(greenhouse|lever|ashby):([\w-]+):([\w-]+)$/.exec(id);
  if (!m) return null;
  const source = m[1] as Source;
  return Object.hasOwn(BOARDS[source], m[2]) ? { source, board: m[2], ext: m[3] } : null;
}

export async function getJson(url: string, timeout = 15_000): Promise<any> {
  const r = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(timeout) });
  if (!r.ok) throw new Error(`${r.status} from ${new URL(url).host}`);
  if (!r.body) throw new Error("Empty source response");
  const reader = r.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let output = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 40_000_000) throw new Error("Source response exceeds 40 MB");
      output += decoder.decode(value, { stream: true });
    }
    return JSON.parse(output + decoder.decode());
  } finally { await reader.cancel().catch(() => {}); }
}

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", ndash: "–", mdash: "—", bull: "•", hellip: "…", eacute: "é" };
const decode = (s: string) => s.replace(/&(#x?[\da-f]+|\w+);/gi, (m, e: string) => {
  if (e[0] !== "#") return ENT[e.toLowerCase()] ?? m;
  const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
});
export function htmlToText(html: string): string {
  let s = html ?? "";
  if (/&lt;\w/.test(s)) s = decode(s); // Greenhouse double-encodes
  s = s.replace(/<(script|style)[\s\S]*?<\/\1>/gi, "").replace(/<li[^>]*>/gi, "\n• ").replace(/<br\s*\/?>|<\/(p|div|h\d|ul|ol|li|tr)>/gi, "\n").replace(/<[^>]+>/g, "");
  return decode(s).replace(/[ \t\u00a0]+/g, " ").replace(/ *\n */g, "\n").replace(/•\n+/g, "• ").replace(/\n{3,}/g, "\n\n").replace(/\n+(?=• )/g, "\n").trim();
}

const iso = (v: unknown) => { const d = new Date(typeof v === "string" ? v.replace(/ UTC$/, "Z").replace(/^(\S+) (\S+Z)$/, "$1T$2") : (v as number)); return isNaN(+d) ? "" : d.toISOString(); };

export function normalise(source: Source, board: string, data: any): Job[] {
  const company = BOARDS[source][board];
  const base = { source, company };
  if (source === "greenhouse") return data.jobs.map((o: any): Job => {
    const location = o.location?.name ?? "";
    return { ...base, id: `greenhouse:${board}:${o.id}`, title: o.title.trim(), dept: "", location, countries: countriesIn(location), remote: /remote|anywhere|distributed/i.test(location),
      posted: iso(o.first_published ?? o.updated_at), url: `https://job-boards.greenhouse.io/embed/job_app?for=${board}&token=${o.id}` };
  });
  if (source === "ashby") return data.jobs.filter((o: any) => o.isListed !== false).map((o: any): Job => {
    const all = [o.location, ...(o.secondaryLocations ?? []).map((l: any) => l.location)].filter(Boolean);
    return { ...base, id: `ashby:${board}:${o.id}`, title: o.title.trim(), dept: o.department ?? "", location: all.slice(0, 3).join(" · "),
      countries: countriesIn([...all, o.address?.postalAddress?.addressCountry ?? ""].join(" ; ")), remote: !!o.isRemote, posted: iso(o.publishedAt), url: o.applyUrl };
  });
  return data.map((o: any): Job => {
    const all: string[] = o.categories?.allLocations ?? [o.categories?.location].filter(Boolean);
    return { ...base, id: `lever:${board}:${o.id}`, title: o.text.trim(), dept: o.categories?.department ?? "", location: all.slice(0, 3).join(" · "),
      countries: [...new Set([...countriesIn(all.join(" ; ")), ...(o.country ? [o.country] : [])])], remote: o.workplaceType === "remote", posted: iso(o.createdAt), url: o.applyUrl };
  });
}

export function curate(jobs: Job[], now = Date.now()): Job[] {
  const seen = new Set<string>();
  return jobs.sort((a, b) => b.posted.localeCompare(a.posted)).filter((j) => {
    const key = `${j.company}|${j.title}|${j.location}`.toLowerCase();
    if (seen.has(key) || !j.title || !j.url || now - +new Date(j.posted) > MAX_AGE_DAYS * 864e5) return false;
    if (/general application|open application|talent (pool|community)|\btest\b job/i.test(j.title)) return false;
    seen.add(key);
    return true;
  });
}

export async function fetchAllJobs(): Promise<{ jobs: Job[]; failed: string[] }> {
  const targets = (Object.keys(BOARDS) as Source[]).flatMap((s) => Object.keys(BOARDS[s]).map((b) => [s, b] as const));
  const out: Job[] = [], failed: string[] = [];
  let i = 0;
  await Promise.all(Array.from({ length: 10 }, async () => {
    while (i < targets.length) {
      const [s, b] = targets[i++];
      const once = async () => { out.push(...normalise(s, b, await getJson(sourceEndpoints[s](b)))); };
      try { await once().catch(once); } catch (e) { failed.push(`${s}:${b} (${e instanceof Error ? e.message : e})`); }
    }
  }));
  return { jobs: curate(out), failed };
}

export async function fetchDescription(id: string): Promise<string> {
  const p = parseId(id);
  if (!p) return "";
  if (p.source === "greenhouse") return htmlToText((await getJson(`https://boards-api.greenhouse.io/v1/boards/${p.board}/jobs/${p.ext}`)).content ?? "");
  if (p.source === "lever") {
    const o = await getJson(`https://api.lever.co/v0/postings/${p.board}/${p.ext}`);
    return [o.descriptionPlain, ...(o.lists ?? []).map((l: any) => `${l.text}\n${htmlToText(l.content)}`), o.additionalPlain].filter(Boolean).join("\n\n");
  }
  return htmlToText((await getJson(sourceEndpoints.ashby(p.board))).jobs.find((j: any) => j.id === p.ext)?.descriptionHtml ?? "");
}
