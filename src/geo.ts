const NAMES: Record<string, string> = {
  CA: "Canada", US: "United States", GB: "United Kingdom", IE: "Ireland", FR: "France", DE: "Germany", NL: "Netherlands",
  BE: "Belgium", ES: "Spain", PT: "Portugal", IT: "Italy", CH: "Switzerland", AT: "Austria", SE: "Sweden", NO: "Norway",
  DK: "Denmark", FI: "Finland", PL: "Poland", CZ: "Czechia", RO: "Romania", BG: "Bulgaria", GR: "Greece", HU: "Hungary",
  TR: "Türkiye", IL: "Israel", AE: "United Arab Emirates", SA: "Saudi Arabia", EG: "Egypt", ZA: "South Africa", NG: "Nigeria",
  KE: "Kenya", IN: "India", PK: "Pakistan", SG: "Singapore", MY: "Malaysia", PH: "Philippines", ID: "Indonesia", TH: "Thailand",
  VN: "Vietnam", JP: "Japan", KR: "South Korea", CN: "China", HK: "Hong Kong", TW: "Taiwan", AU: "Australia", NZ: "New Zealand",
  BR: "Brazil", MX: "Mexico", AR: "Argentina", CL: "Chile", CO: "Colombia", PE: "Peru", UY: "Uruguay", CR: "Costa Rica",
  UA: "Ukraine", RS: "Serbia", HR: "Croatia", LT: "Lithuania", LV: "Latvia", EE: "Estonia", LU: "Luxembourg", GE: "Georgia",
  AM: "Armenia", SV: "El Salvador", VE: "Venezuela", CI: "Côte d'Ivoire", QA: "Qatar", JO: "Jordan", LB: "Lebanon", MA: "Morocco",
};
export const COUNTRIES = Object.entries(NAMES).map(([code, name]) => ({ code, name })).sort((a, b) => a.name.localeCompare(b.name));
export const countryName = (code: string) => NAMES[code] ?? code;

const HINTS: [string, RegExp][] = [
  ["CA", /\b(canada|toronto|vancouver|montr[eé]al|ottawa|calgary|waterloo|kitchener|edmonton|winnipeg|halifax|qu[eé]bec|ontario|british columbia|alberta|oakville|kingston, on|(?<=, )(on|bc|ab|qc|ns|mb))\b/i],
  ["US", /\b(united states|usa|u\.s\.|us|new york|nyc|san francisco|sf|seattle|austin|boston|chicago|los angeles|denver|atlanta|miami|washington|palo alto|mountain view|san jose|san diego|dallas|houston|portland|philadelphia|california|texas|(?<=, )(al|ak|az|ar|ca|co|ct|dc|fl|ga|hi|ia|id|il|in|ks|ky|la|ma|md|me|mi|mn|mo|ms|mt|nc|nd|ne|nh|nj|nm|nv|ny|oh|ok|or|pa|ri|sc|sd|tn|tx|ut|va|vt|wa|wi|wv|wy))\b/i],
  ["GB", /\b(uk|england|scotland|wales|london|manchester|edinburgh|cardiff)\b/i],
  ["IE", /\bdublin\b/i], ["FR", /\bparis\b/i], ["DE", /\b(berlin|munich|hamburg|cologne)\b/i], ["NL", /\b(amsterdam|rotterdam|utrecht|nederland)\b/i],
  ["ES", /\b(madrid|barcelona)\b/i], ["PT", /\blisbon\b/i], ["IT", /\bmilan\b/i], ["CH", /\b(zurich|zürich|geneva)\b/i], ["SE", /\bstockholm\b/i],
  ["DK", /\bcopenhagen\b/i], ["PL", /\b(warsaw|krakow)\b/i], ["CZ", /\bprague\b/i], ["RO", /\bbucharest\b/i], ["TR", /\b(turkey|istanbul)\b/i],
  ["IL", /\btel aviv\b/i], ["AE", /\b(uae|dubai|abu dhabi)\b/i], ["IN", /\b(bangalore|bengaluru|hyderabad|gurugram|mumbai|delhi|pune|chennai)\b/i],
  ["JP", /\btokyo\b/i], ["KR", /\b(seoul|korea)\b/i], ["AU", /\b(sydney|melbourne)\b/i], ["BR", /\bs[aã]o paulo\b/i], ["MX", /\b(mexico city|ciudad de m[eé]xico)\b/i], ["CO", /\bbogot[aá]\b/i],
];

const NAMED = Object.entries(NAMES).map(([code, name]) => [code, new RegExp(`(^|[^\\p{L}])${name}($|[^\\p{L}])`, "iu")] as const);
// The same few thousand location lines are read on every search.
const known = new Map<string, string[]>();
export function countriesIn(text: string): string[] {
  const before = known.get(text);
  if (before) return before;
  const found = new Set<string>();
  for (const [code, name] of NAMED) if (name.test(text)) found.add(code);
  for (const [code, re] of HINTS) if (re.test(text)) found.add(code);
  if (/new mexico/i.test(text)) found.delete("MX");
  if (/atlanta|, ga\b/i.test(text) || /georgia, (us|united)/i.test(text)) found.delete("GE");
  if (known.size > 20_000) known.clear();
  known.set(text, [...found]);
  return [...found];
}
