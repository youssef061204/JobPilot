// Command-line rehearsal: node src/cli.ts [count] [--no-ai] [--lanes=3] [--spread] [--company=a,b]
import { shortlist } from "./find.ts";
import { closeBrowser, refreshJobs, run } from "./runner.ts";
import { loadApps, loadProfile, missing } from "./store.ts";

const args = process.argv.slice(2), p = loadProfile(), need = missing(p);
if (need.length) { console.error(`Missing: ${need.join(", ")}. Run npm start to add them.`); process.exit(1); }
const count = Number(args.find((a) => /^\d+$/.test(a)) ?? 20);
let list = shortlist((await refreshJobs()).jobs, p).map((r) => r.job);
console.log(`${list.length} matches`);
// Take turns between form types, one job per company, to cover more kinds of form.
if (args.includes("--spread")) {
  const one = list.filter((j, i) => list.findIndex((x) => x.company === j.company) === i);
  const by = Object.values(Object.groupBy(one, (j) => j.source)) as (typeof one)[];
  list = one.flatMap((_, i) => by.flatMap((g) => (g[i] ? [g[i]] : [])));
}
const only = args.find((a) => a.startsWith("--company="))?.slice(10).toLowerCase().split(",");
if (only) list = list.filter((j, i) => only.includes(j.company.toLowerCase()) && list.findIndex((x) => x.company === j.company) === i);
const picked = list.slice(0, count), t = Date.now();
await run(picked, { mode: "rehearse", useAi: !args.includes("--no-ai") }, Number(args.find((a) => a.startsWith("--lanes="))?.slice(8) ?? 3));
await closeBrowser();
const apps = loadApps();
for (const j of picked) {
  const a = apps[j.id]; if (!a) continue;
  console.log(`\n${a.status.padEnd(9)} ${(a.ms / 1000).toFixed(0)}s ${j.source} | ${j.company} | ${j.title} | ${a.fields.filter((f) => f.ok).length}/${a.fields.length} ${a.note}`);
  for (const f of a.fields.filter((f) => !f.ok)) console.log(`   - [${f.kind}${f.required ? "*" : ""}] ${f.label.slice(0, 110)} ${f.value === null ? "" : "=> " + JSON.stringify(f.value)} (${f.why})`);
}
console.log(`\n${picked.length} in ${((Date.now() - t) / 1000).toFixed(0)}s`);
