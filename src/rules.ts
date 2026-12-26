// Self-contained on purpose: scripts/pack-extension.mjs also bundles this file into the browser extension.
type RuleProfile = {
  name: string; email: string; phone: string; city: string; countryName: string;
  linkedin: string; github: string; website: string; years: string;
  workCountryNames: string[]; sponsorship: string; relocate: string;
  salary: string; currency: string; notice: string; consent: boolean;
};
type RuleQuestion = { label: string; kind: string; options: string[]; required?: boolean };

export const normLabel = (s: string) => s.toLowerCase().replace(/<[^>]+>/g, " ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Personal questions nobody but the applicant may answer. */
export const isSensitive = (label: string) =>
  /\b(gender|pronouns?|race|racial|ethnic\w*|disabilit\w*|veteran|sexual|orientation|religio\w*|transgender|lgbt\w*|date of birth|birth ?date|age range|how old|marital|pregnan\w*|criminal|convict\w*|indigenous|hispanic|latin[oax]|neurodiver\w*|health condition|social (insurance|security)|passport number)\b/i.test(label);

const yes = (o: string) => /^\s*(yes|yep|i am|i do\b(?! not)|i will\b(?! not)|true)\b/i.test(o);
const no = (o: string) => !/know|sure|wish|answer|say/i.test(o) && /^\s*(no\b|nope|i am not|i do not|i don.t|i will not|false)/i.test(o);

/** Returns an answer known for certain from the profile, or null. Never guesses. */
export function ruleAnswer(q: RuleQuestion, p: RuleProfile): string | string[] | boolean | null {
  const l = q.label.toLowerCase();
  if (isSensitive(l)) return null;
  if (q.kind === "consent") return p.consent ? true : null;

  const yn = (v: boolean): string | boolean | null => {
    if (q.kind === "bool") return v;
    if (q.kind === "choice") {
      const hits = q.options.filter((o) => (v ? yes(o) && !no(o) : no(o)));
      return hits.length === 1 ? hits[0] : null;
    }
    return q.kind === "text" || q.kind === "long" ? (v ? "Yes" : "No") : null;
  };
  const text = (v: string): string | null => {
    if (!v) return null;
    if (q.kind === "choice") return q.options.find((o) => o.trim().toLowerCase() === v.toLowerCase()) ?? null;
    if (q.kind === "number") return /\d/.test(v) ? v.replace(/[^\d.]/g, "") : null;
    return q.kind === "text" || q.kind === "long" ? v : null;
  };

  // Sponsorship: options are often phrased as statements instead of yes/no.
  if (/sponsor|require (a )?(work )?(visa|permit)/.test(l) && !/without/.test(l)) {
    if (!p.sponsorship) return null;
    // "no" was declared for the countries the person listed, so only trust it there.
    const named = /\b(in|for) (the )?(country|location)/.test(l) || !/\b(in|within) (the )?(us|u\.s\.|uk|eu|united|canada|netherlands|france|germany)/.test(l)
      || p.workCountryNames.some((c) => l.includes(c.toLowerCase()));
    if (p.sponsorship === "no" && !named) return null;
    if (q.kind === "choice" && !q.options.some((o) => yes(o) && !no(o))) {
      const neg = q.options.filter((o) => /not require|don.t (need|require)|no sponsor/i.test(o));
      const pos = q.options.filter((o) => /(^|\b)(i )?(require|need)/i.test(o) && !neg.includes(o));
      const pick = p.sponsorship === "no" ? neg : pos;
      if (pick.length === 1) return pick[0];
    }
    return yn(p.sponsorship === "yes");
  }
  if (/(authori[sz]ed|authori[sz]ation|eligible|right|legally|permit\w*) .{0,30}\bwork\b|\bwork (authori[sz]ation|permit|eligibility)\b/.test(l)) {
    const named = p.workCountryNames.find((c) => l.includes(c.toLowerCase()))
      ?? (/\b(us|u\.s\.a?\.?|usa)\b/.test(l) && !/\bus\b.{0,4}\?*$/.test(l) && p.workCountryNames.includes("United States") ? "United States" : undefined);
    return named ? yn(true) : null;
  }
  if (/relocat/.test(l) && !/\b(located|based|live|living|reside|currently|within|commut\w*)\b/.test(l)) return p.relocate ? yn(p.relocate === "yes") : null;

  if (/linked ?in/.test(l) && !/hear|find|found/.test(l)) return text(p.linkedin);
  if (/git ?hub/.test(l) && !/experience|describe/.test(l)) return text(p.github);
  if (/^(personal |your )?(website|portfolio)\b/.test(l)) return text(p.website || p.github);
  if (/(which|what) country .{0,30}(live|based|located|reside|working|work)|country of residence|^country\b|current country/.test(l)) return text(p.countryName);
  if (/^(what (city|is your city)|city\b|current city)/.test(l) && !/country/.test(l)) return text(p.city);
  if (/^(what (city|is your city)|city\b|current (city|location)|location\b)|where are you (currently )?(based|located)/.test(l)) return text(q.kind === "choice" ? p.city : [p.city, p.countryName].filter(Boolean).join(", "));
  if (/salary|compensation|pay expectation|desired pay/.test(l) && !/current|previous|comfortable|range .{0,30}(ok|align|work)/.test(l)) {
    if (!p.salary) return null;
    const asked = /\b(usd|eur|gbp|cad|aud|chf)\b/.exec(l)?.[1]?.toUpperCase() ?? (/\$/.test(l) ? "USD" : /€/.test(l) ? "EUR" : /£/.test(l) ? "GBP" : null);
    if (asked && asked !== p.currency) return null; // do not pass one currency off as another
    if (/month|hour|daily|per day/.test(l)) return null;
    return q.kind === "number" ? text(p.salary) : text(`${p.salary} ${p.currency} per year`);
  }
  if (/notice period|when (can|could) you (start|join)|(earliest|available|availability).{0,20}start|start date/.test(l) && q.kind !== "date") return text(p.notice);
  if (/^(full|legal|your)? ?(full )?name\b/.test(l)) return text(p.name);
  if (/^(your )?e-?mail/.test(l)) return text(p.email);
  if (/^(your )?(mobile |tele)?phone/.test(l)) return text(p.phone);
  if (/^(total )?(years of (professional |work )?experience|how many years of (professional |work )?experience do you have)\s*\??$/.test(l)) return text(p.years);
  return null;
}
