import { ENTRY, SENIOR, inReach, rank, type Ranked } from "./match.ts";
import type { Job, Profile } from "./types.ts";

const INTERN = /\b(intern|interns|internship|co-?op|stagiaire|stage)\b/i;
export function shortlist(jobs: Job[], p: Profile): Ranked[] {
  const no = p.exclude.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  const bachelor = /bachelor|undergrad|b\.?(a\.?)?sc?\b/i.test(p.degree);
  const pool = jobs.filter((j) => inReach(j, p) && !no.some((w) => ` ${j.title.toLowerCase()} `.includes(w))
    && !(bachelor && /\bph\.?d\b|doctora|\bmasters?\b|\bmba\b/i.test(j.title) && !/bachelor|undergrad|\bbs\b/i.test(j.title))
    && (p.level === "any" || (p.level === "internship" ? INTERN.test(j.title) : !INTERN.test(j.title) && (ENTRY.test(j.title) || !SENIOR.test(j.title)))));
  return rank(pool, p).filter((r) => r.fit >= 0.5);
}
