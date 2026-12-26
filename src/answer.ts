import { countriesIn, countryName } from "./geo.ts";
import { isSensitive, normLabel, ruleAnswer } from "./rules.ts";
import type { By, Field, Job, Profile, Saved, Value } from "./types.ts";

/** Finds the one option that means `value`, or null when none or several could. */
export function choose(options: string[], value: string): string | null {
  const v = value.trim().toLowerCase();
  if (!v) return null;
  const exact = options.find((o) => o.trim().toLowerCase() === v);
  if (exact) return exact;
  const starts = options.filter((o) => { const t = o.trim().toLowerCase(); return t.startsWith(v) && !/[\p{L}\p{N}]/u.test(t[v.length] ?? " "); });
  return starts.length === 1 ? starts[0] : null;
}

const LEGAL = /sponsor|visa|work permit|(authori[sz]ed|authori[sz]ation|eligible|eligibility|right|legally|permit\w*|entitled) .{0,40}\bwork|\bwork (authori[sz]ation|permit|eligibility)/i;
export const isLegal = (label: string) => LEGAL.test(label);
const PERSONAL = /\b(relative|family member|non-?compete|background check|drug|security clearance|criminal|export control|citizen\w*|previously (worked|employed|applied)|ever (worked|been employed|applied))\b/i;

/**
 * Where a saved answer may be reused. An answer about working in Canada must not reach a US form,
 * and an essay or a "have you worked here" answer must not reach another employer.
 */
export function savedKey(f: Pick<Field, "label" | "kind">, job: Job): string {
  const base = normLabel(f.label);
  if (f.kind === "long") return `${base}|job:${job.id}`;
  if (isLegal(f.label)) return `${base}|in:${[...job.countries].sort().join("+") || job.id}`;
  if (/\b(this|our|the) (company|organi[sz]ation|team|role|position|job|office)\b|\b(worked|work|applied|employed|interviewed) (here|for us|with us|at us)\b|hear about|find out about|learn about|referr/i.test(f.label)) return `${base}|co:${job.company}`;
  return base;
}

const fits = (f: Field, v: Value): Value | null => {
  if (f.kind === "choice") return typeof v === "string" ? choose(f.options, v) : null;
  if (f.kind === "multi") { const got = (Array.isArray(v) ? v : [String(v)]).map((x) => choose(f.options, x)); return got.length && got.every((x) => x !== null) ? got as string[] : null; }
  if (f.kind === "bool" || f.kind === "consent") return typeof v === "boolean" ? v : null;
  const s = String(v);
  return f.max > 0 && s.length > f.max ? null : s;
};

function known(f: Field, p: Profile, job: Job): Value | null {
  const l = f.label.toLowerCase();
  const name = [p.first, p.last].filter(Boolean).join(" ");
  if (isSensitive(f.label)) {
    if (!f.required || !p.declineDemographics) return null;
    const out = f.options.filter((o) => /(prefer|choose|wish|want|like) not to|not (wish|want) to|don.t (wish|want) to|decline/i.test(o));
    return out.length === 1 ? (f.kind === "multi" ? out : out[0]) : null;
  }
  if (/^if (yes|no|so|you|applicable|not)\b/.test(l) && (isLegal(l) || /what kind|which/.test(l))) return null; // depends on another answer
  const ends = p.graduation && Date.parse("1 " + p.graduation);
  const enrolled = /still (a )?student|currently (enrolled|a student|attending)/.test(l) && !/phd|doctora|master|graduate (program|degree)|\bin (canada|the u)/.test(l) && !!ends && ends > Date.now();
  if (f.kind === "consent") {
    if (enrolled) return true;
    if (/retention|retain|additional|own (work|words)|reflects my|demographic/i.test(l)) return null;
    if (/market|newsletter|future (job|role|opportunit|opening)|talent (pool|community)|sms|text message|record/i.test(l)) return null;
    return p.consent && /privacy|personal (data|information)|accura|true (and|,)|terms|candidate notice/i.test(l) ? true : null;
  }
  if (isLegal(l)) {
    if (/(require|need) .{0,20}authori[sz]ation/.test(l) && !/sponsor|visa/.test(l)) return null; // asks about needing it, not having it
    // Answer only for places the person actually declared.
    const named = countriesIn(f.label.replace(/\bus\b/g, " "));
    const where = named.length ? named : job.countries;
    if (!where.length || !where.every((c) => p.workCountries.includes(c))) return null;
    if (/without/.test(l) && /sponsor/.test(l)) return p.sponsorship ? yesNo(f, p.sponsorship === "no") : null;
    if (/sponsor|visa|require .{0,20}permit/.test(l)) return ruleAnswer({ ...f, label: "Will you require sponsorship?" }, rule(p, name));
    return /citizen|permanent resident/.test(l) ? null : yesNo(f, true);
  }
  if (aiRule(f.label)) return null; // a promise about AI use is the applicant's to make
  const once = (re: RegExp) => { const hit = f.options.filter((o) => re.test(o)); return hit.length === 1 ? hit[0] : null; };
  const text = (v: string) => (f.kind === "choice" || f.kind === "multi" ? choose(f.options, v) : f.kind === "text" || f.kind === "long" ? v || null : null);
  if (/^(legal |given )?first name|^given name/.test(l)) return text(p.first);
  if (/^(legal )?(last name|surname)|^family name/.test(l)) return text(p.last);
  if (/^preferred (first )?name/.test(l)) return text(p.first);
  if (/^(full |legal |your )*name$|^full legal name|^nom complet/.test(l)) return text(name);
  if (/^(e-?mail|adresse courriel)/.test(l)) return text(p.email);
  if (/^(mobile |cell )?(phone|telephone)|^num[eé]ro de t[eé]l/.test(l)) return text(p.phone);
  if (/pronounc|pronunc/.test(l)) return null;
  if (/\bfull legal name\b/.test(l) && f.kind === "text") return text(name);
  const heard = /(how|where) (did )?you (first )?(hear|heard|find|found|learn)\b/.test(l);
  if (heard) return f.options.length ? once(/\b(careers?|company|corporate|our) (web)?(site|page)\b/i) : f.kind === "text" ? "Company careers page" : null; // where JobPilot finds jobs
  // School dates come before the general "start date" rule, which means availability to work.
  const part = /^(start|end) date (month|year)$/.exec(l) ?? (/graduation (month|year)/.test(l) && !/high school|secondary/.test(l) ? ["", "end", /graduation month/.test(l) ? "month" : "year"] : null);
  if (part) {
    const v = (part[1] === "start" ? p.schoolStart : p.graduation).match(part[2] === "year" ? /\b(19|20)\d\d\b/ : /\p{L}{3,}/u)?.[0] ?? "";
    return f.kind === "number" ? v || null : text(v);
  }
  if (enrolled) return yesNo(f, true);
  if (p.neverWorked && !/government|relative|family|refer|appl(y|ied)|interview/.test(l) && /\b(ever|former|previously|in the past|before)\b/.test(l) && /\b(work\w*|employ\w*|engaged)\b/.test(l) && (l.includes(job.company.toLowerCase()) || /this company|for us\b|worked here/.test(l)))
    return f.kind === "bool" ? false : f.kind === "text" ? "No" : once(/^(no\b|never\b)/i);
  if (f.kind === "choice" && f.options.length === 1 && /^i (acknowledge|agree|have read|confirm)/i.test(f.options[0])) return p.consent && /privacy|candidate notice|personal data/.test(l) ? f.options[0] : null;
  if (/^country( \/ region)?$|^country (code|of residence)/.test(l)) return text(countryName(p.country));
  if (/^(current )?location( \(city\))?$|^(current )?city$/.test(l)) return text(f.kind === "choice" ? p.city : [p.city, p.region, countryName(p.country)].filter(Boolean).join(", "));
  if (/^(province|state)( ?\/ ?(province|state|region))?$/.test(l)) return text(p.region);
  if (/linked ?in/.test(l) && !/hear|find|found/.test(l)) return text(p.linkedin);
  if (/^git ?hub( (url|profile|link))*$/.test(l)) return text(p.github);
  if (/^(personal )?(website|portfolio)( (url|link))?$/.test(l)) return text(p.website || p.github);
  if (/^(current |most recent )?(school|university|college)( name)?$|(which|what) (school|university|college) .{0,20}(attend|enrolled)/.test(l)) return text(p.school);
  if (/^(degree|degree type|select your degree level.*)$/.test(l)) {
    if (!f.options.length) return text(p.degree);
    const level = /bachelor|master|ph\.?d|doctor|associate/i.exec(p.degree)?.[0];
    return choose(f.options, p.degree) ?? (level ? once(new RegExp(`\\b${/^(ph|doc)/i.test(level) ? "(ph\\.?d|doctor)" : level}`, "i")) : null);
  }
  if (/^(discipline|major|field of study)$/.test(l)) return text(p.discipline);
  if (/graduat/.test(l) && !/high school|secondary/.test(l) && /when|date|expected|year/.test(l) && !/have you|did you/.test(l) && f.kind === "text") return text(p.graduation);
  if (/^current (company|employer)$/.test(l)) return text(p.employer);
  return ruleAnswer(f, rule(p, name)) as Value | null;
}

const rule = (p: Profile, name: string) => ({ ...p, name, countryName: countryName(p.country), workCountryNames: p.workCountries.map(countryName) });
function yesNo(f: Field, v: boolean): Value | null {
  if (f.kind === "bool") return v;
  if (f.kind === "text") return v ? "Yes" : "No";
  const hits = f.options.filter((o) => (v ? /^\s*yes\b/i : /^\s*no\b/i).test(o));
  return f.kind === "choice" && hits.length === 1 ? hits[0] : null;
}

export function certain(f: Field, p: Profile, job: Job, saved: Saved): { value: Value; by: By } | null {
  const mine = saved[savedKey(f, job)];
  if (mine) { const v = fits(f, mine.value); if (v !== null) return { value: v, by: "saved" }; }
  const v = known(f, p, job);
  const ok = v === null ? null : fits(f, v);
  return ok === null || ok === "" ? null : { value: ok, by: "profile" };
}

/** Employers that set their own rules on using AI to apply. */
export const aiRule = (label: string) => /\b(AI|artificial intelligence|chatgpt|LLMs?)\b/i.test(label) && /attest|prohibit|not permitted|do not use|without (the )?(use|help|assistance)|usage (policy|attestation)|unauthori[sz]ed|(use|usage) of (AI|artificial|generative)|polic(y|ies)/i.test(label);

/** Questions only the applicant may answer are never sent to a model. */
export const aiMayAnswer = (f: Field) => f.kind !== "consent" && f.kind !== "file" && f.kind !== "date" && !isSensitive(f.label) && !isLegal(f.label) && !PERSONAL.test(f.label)
  && !/salary|compensation|pay (expect|range)|relocat|hear about|commut|hybrid|on-?site|in[- ]office|available|availab|(start|end) date|graduat|current (company|employer)|pronunc|pronounc|willing|comfortable/i.test(f.label);

export { fits };
