const REGIONS: Record<string, string> = { ontario: "on", quebec: "qc", "british columbia": "bc", alberta: "ab", manitoba: "mb", saskatchewan: "sk", "nova scotia": "ns", "new brunswick": "nb", "newfoundland and labrador": "nl", "prince edward island": "pe",
  california: "ca", "new york": "ny", washington: "wa", texas: "tx", massachusetts: "ma", illinois: "il", pennsylvania: "pa", michigan: "mi", georgia: "ga", florida: "fl", "new jersey": "nj", virginia: "va", colorado: "co", ohio: "oh", oregon: "or", "north carolina": "nc" };
const COUNTRY: Record<string, string[]> = { canada: ["can", "ca"], "united states": ["usa", "us", "united states of america"], "united kingdom": ["gbr", "uk", "gb"] };
const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();

/** Index of the one option naming the same city, region and country as "City, Region, Country". -1 if none or unclear. */
export function matchPlace(options: string[], want: string): number {
  const [city, ...rest] = want.split(",").map(plain);
  const country = rest.at(-1) ?? "", region = rest.length > 1 ? rest[0] : "";
  const hits = options.flatMap((o, i) => {
    const [c, ...r] = o.split(",").map(plain);
    const last = r.at(-1) ?? "";
    if (c !== city || country && last !== country && !COUNTRY[country]?.includes(last)) return [];
    const middle = r.slice(0, -1);
    return !region || !middle.length || middle.some((m) => m === region || m === REGIONS[region]) ? [i] : [];
  });
  return hits.length === 1 || hits.length > 1 && hits.every((i) => plain(options[i]) === plain(options[hits[0]])) ? hits[0] : -1;
}
