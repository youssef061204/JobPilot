import type { Job, Profile } from "./types.ts";

const STOP = new Set("and the for with of in to a an or at on remote hybrid contract full time part intern internship senior junior staff lead principal head".split(" "));
const SAME: Record<string, string> = { developer: "engineer", dev: "engineer", engineering: "engineer", engineers: "engineer", swe: "software", ml: "machine", "front-end": "frontend", "back-end": "backend", designer: "design", analyst: "analytics", analysts: "analytics", marketer: "marketing", accountant: "accounting", recruiter: "recruiting", manager: "management" };
const tokens = (s: string) => (s.toLowerCase().match(/[\p{L}\p{N}+#.-]{2,}/gu) ?? []).map((t) => t.replace(/[.]$/, "")).filter((t) => !STOP.has(t)).map((t) => SAME[t] ?? t);

export type Ranked = { job: Job; score: number; why: string[]; fit: number };

export const SENIOR = /\b(senior|sr\.?|staff|principal|lead|head|director|vp|vice president|chief|manager|architect)\b/i;
export const ENTRY = /\b(intern(ship)?|co-?op|new grad|graduate|junior|jr\.?|entry|apprentice|associate|student)\b/i;

const EUROPE = new Set("GB IE FR DE NL BE ES PT IT CH AT SE NO DK FI PL CZ RO BG GR HU HR LT LV EE LU".split(" "));
export function inReach(job: Job, p: Profile) {
  if (job.remote && !job.countries.length) {
    const region = /\b(apac|asia|latam|africa|s\.amer)\b/i.test(job.location) ? "other" : /\b(emea|europe|eu)\b/i.test(job.location) ? "europe" : "";
    if (region && p.workCountries.length) return region === "europe" && p.workCountries.some((c) => EUROPE.has(c));
    return p.remoteOk;
  }
  if (!p.workCountries.length) return true;
  return job.countries.some((c) => p.workCountries.includes(c));
}

export function rank(jobs: Job[], p: Profile, now = Date.now()): Ranked[] {
  const roles = p.roles.split(",").map((r) => ({ name: r.trim(), t: tokens(r) })).filter((r) => r.t.length);
  const skills = p.skills.split(",").map((s) => s.trim()).filter(Boolean);
  const years = p.years === "" ? null : Number(p.years);
  const ranked = jobs.map((job) => {
    const title = new Set(tokens(job.title));
    const all = new Set([...title, ...tokens(job.dept)]);
    let score = 0; const why: string[] = [];
    let best = 0, bestName = "";
    for (const r of roles) {
      const hit = r.t.filter((t) => title.has(t)).length / r.t.length;
      if (hit > best) { best = hit; bestName = r.name; }
    }
    score += best * 60;
    if (best >= 0.5) why.push(best === 1 ? `Matches “${bestName}”` : `Close to “${bestName}”`);
    const sk = skills.filter((s) => tokens(s).some((t) => all.has(t)));
    score += Math.min(sk.length, 3) * 8;
    if (sk.length) why.push(`Mentions ${sk.slice(0, 2).join(", ")}`);
    if (years !== null && !Number.isNaN(years)) {
      if (years < 2) { if (ENTRY.test(job.title)) { score += 22; why.push("Early career"); } else if (SENIOR.test(job.title)) score -= 30; }
      else if (ENTRY.test(job.title) && !/associate/i.test(job.title)) score -= years > 3 ? 40 : 10;
      else if (years < 5 && /\b(staff|principal|director|vp|head|chief)\b/i.test(job.title)) score -= 25;
    }
    const days = (now - +new Date(job.posted)) / 864e5;
    score += Math.max(0, 12 - days / 3);
    if (days < 4) why.push("Just posted");
    if (job.countries.includes(p.country)) score += 5;
    return { job, score, why, fit: best };
  }).sort((a, b) => b.score - a.score);
  // Spread companies out so one big employer can't fill the deck.
  const seen: Record<string, number> = {};
  return ranked.map((r) => { const n = (seen[r.job.company] = (seen[r.job.company] ?? 0) + 1); return { ...r, score: r.score - Math.min(n - 1, 12) * 3 }; }).sort((a, b) => b.score - a.score);
}
