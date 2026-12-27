/**
 * The public demo: the real dashboard, matching and answer rules, running in the visitor's browser
 * against made-up employers. It replaces the local server, so nothing typed here leaves the page.
 */
import { aiMayAnswer, aiRule, certain, fits, savedKey } from "../src/answer.ts";
import { shortlist } from "../src/find.ts";
import { COUNTRIES, countriesIn } from "../src/geo.ts";
import { emptyProfile, type Application, type Field, type Filled, type Job, type Profile, type Saved, type Value } from "../src/types.ts";

const DAY = 864e5;
let profile: Profile = {
  ...emptyProfile, first: "Sam", last: "Rivers", email: "sam@example.com", phone: "+1 416 555 0100", city: "Toronto", region: "Ontario", country: "CA",
  linkedin: "https://www.linkedin.com/in/example", github: "https://github.com/example", school: "Example University", degree: "Bachelor of Science", discipline: "Computer Science",
  schoolStart: "September 2024", graduation: "April 2028", employer: "Example University", roles: "software engineer, data analyst, machine learning", skills: "Python, TypeScript, SQL", years: "0",
  workCountries: ["CA"], sponsorship: "no", relocate: "yes", consent: true, neverWorked: true,
};

const LIST: [company: string, title: string, dept: string, place: string, age: number][] = [
  ["Quillon Robotics", "Software Engineer Intern, Summer 2027", "Python Platform", "Toronto, ON", 1],
  ["Harbourlight Energy", "Data Analyst Co-op", "Grid SQL Analytics", "Vancouver, BC", 2],
  ["Tessera Maps", "Machine Learning Intern", "Python Perception", "Remote, Canada", 3],
  ["Ferncliff Health", "Software Engineering Intern (Backend)", "TypeScript Services", "Ottawa, ON", 5],
  ["Oriel Payments", "Software Developer Intern", "Payments", "Toronto, ON", 6],
  ["Juniper & Vale", "Data Analytics Intern", "Retail", "Montreal, QC", 8],
  ["Copperline Rail", "Software Engineer Co-op, Scheduling", "Operations", "Calgary, AB", 9],
  ["Quillon Robotics", "Machine Learning Engineer Intern", "Autonomy", "Toronto, ON", 12],
  ["Harbourlight Energy", "Software Engineer Intern", "Forecasting", "Houston, TX", 2],
  ["Tessera Maps", "Senior Software Engineer", "Rendering", "Toronto, ON", 1],
  ["Ferncliff Health", "PhD Machine Learning Intern", "Research", "Toronto, ON", 4],
  ["Oriel Payments", "Marketing Intern", "Brand", "Toronto, ON", 3],
  ["Juniper & Vale", "Data Analyst", "Finance", "London, England", 7],
  ["Copperline Rail", "Civil Engineering Intern", "Track", "Calgary, AB", 10],
];
const jobs: Job[] = LIST.map(([company, title, dept, location, age], i) => ({
  id: `demo-${i}`, source: "greenhouse", company, title, dept, location, countries: countriesIn(location), remote: /remote/i.test(location),
  posted: new Date(Date.now() - age * DAY).toISOString(), url: "posting.html",
}));

type Q = [label: string, kind: Field["kind"], required: boolean, options?: string[]];
const YN = ["Yes", "No"];
const CORE: Q[] = [["First name", "text", true], ["Last name", "text", true], ["Email", "text", true], ["Phone", "text", true], ["LinkedIn profile", "text", false]];
const legal = (where: string): Q[] => [[`Are you legally authorized to work in ${where}?`, "choice", true, YN], ["Will you now or in the future require visa sponsorship?", "choice", true, YN]];
const FORMS: Record<string, Q[]> = {
  "demo-0": [...CORE, ["School", "text", true], ["Expected graduation date", "text", true], ...legal("Canada"), ["Describe a project you built with Python", "long", true], ["Can you work on site three days a week?", "bool", true], ["I have read the privacy notice", "consent", true]],
  "demo-1": [...CORE, ...legal("Canada"), ["Are you willing to relocate?", "choice", true, YN], ["Which of these have you used?", "multi", true, ["Python", "SQL", "Excel", "Tableau"]], ["Gender", "choice", false, ["Woman", "Man", "Non-binary", "Prefer not to say"]]],
  "demo-2": [...CORE, ...legal("Canada"), ["I confirm I will follow our policy: do not use AI tools to write this application", "consent", true], ["Why do you want to work on maps?", "long", true]],
  "demo-3": [...CORE, ["Have you previously worked at Ferncliff Health?", "choice", true, YN], ["Do you have a relative who works here?", "choice", true, YN], ["What is your desired hourly pay?", "text", true], ["I have read the privacy notice", "consent", true]],
  "demo-4": [...CORE, ["Degree", "text", true], ["Discipline", "text", true], ...legal("Canada"), ["How did you hear about this job?", "text", true]],
  "demo-5": [...CORE, ...legal("Canada"), ["When can you start?", "text", true], ["GitHub", "text", false]],
  "demo-6": [], "demo-7": [],
};
const DRAFTS: Record<string, Value> = {
  "Describe a project you built with Python": "I built a bus-delay tracker in Python that reads a public feed every minute and stores it in SQL. It showed me which routes near campus run late most often.",
  "Which of these have you used?": ["Python", "SQL"],
};

const apps: Record<string, Application> = {};
const saved: Saved = {};
let found = 0, stop = false;
const progress = { running: false, total: 0, done: 0, steps: {} as Record<string, string>, error: "" };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function fillIn(job: Job, form: Q[], p: Profile, answers: Saved): Pick<Application, "fields" | "note" | "status"> {
  const fields = form.map(([label, kind, required, options = []], n): Field => ({ n, key: "", label, kind, widget: "input", required, options, max: 0 }));
  const noAi = fields.some((f) => aiRule(f.label));
  const filled = fields.flatMap((f): Filled[] => {
    const shape = { label: f.label, kind: f.kind, required: f.required, options: f.options };
    const sure = certain(f, p, job, answers);
    if (sure) return [{ ...shape, ...sure, ok: true }];
    if (!f.required) return [];
    const drafted = !noAi && aiMayAnswer(f) && Object.hasOwn(DRAFTS, f.label) ? fits(f, DRAFTS[f.label]) : null;
    return [drafted === null ? { ...shape, value: null, by: null, ok: false, why: "Only you know this" } : { ...shape, value: drafted, by: "ai", ok: true }];
  });
  return { fields: filled, status: filled.some((f) => !f.ok) ? "needs-you" : "ready", note: noAi ? "This employer has rules about using AI to apply, so nothing was drafted. Read them and write these yourself." : "" };
}

async function rehearse(list: Job[]) {
  stop = false;
  Object.assign(progress, { running: true, total: list.length, done: 0, steps: {} });
  let i = 0;
  await Promise.all([0, 1, 2].map(async () => {
    while (i < list.length && !stop) {
      const job = list[i++], began = Date.now();
      for (const step of ["opening the form", "filling it in", "checking the answers"]) { progress.steps[job.id] = `${job.company}: ${step}`; await wait(500 + Math.random() * 900); }
      const form = FORMS[job.id] ?? [];
      apps[job.id] = { job, at: Date.now(), ms: Date.now() - began, shot: "", ...(form.length ? fillIn(job, form, profile, saved)
        : job.id === "demo-6" ? { fields: [], status: "closed" as const, note: "The job is no longer open." }
        : { fields: [], status: "blocked" as const, note: "This form asks for an account or a bot check. JobPilot stops there." }) };
      delete progress.steps[job.id]; progress.done++;
    }
  }));
  progress.running = false;
}

const matches = () => (found ? shortlist(jobs, profile) : []).map((r) => ({ ...r.job, why: r.why, done: apps[r.job.id]?.status ?? "" }));
const missing = () => ([["first name", profile.first], ["last name", profile.last], ["email", profile.email], ["roles to search for", profile.roles], ["countries you can work in", profile.workCountries.length], ["sponsorship", profile.sponsorship]] as const).filter(([, v]) => !v).map(([k]) => k);

const actions: Record<string, (b: any) => unknown> = {
  profile: (b) => { profile = { ...profile, ...b }; return {}; },
  resume: () => { throw new Error("The demo doesn't read files. The real app reads your resume on your own computer."); },
  find: async () => { await wait(700); found = Date.now(); return { total: jobs.length, failed: 0 }; },
  rehearse: (b) => {
    const need = missing();
    if (need.length) throw new Error(`Add these first: ${need.join(", ")}.`);
    const list = Array.isArray(b.ids) ? jobs.filter((j) => b.ids.includes(j.id)) : matches().filter((m) => !m.done).slice(0, Math.min(50, Math.max(1, Number(b.count) || 20)));
    if (!list.length) throw new Error(found ? "Every match has been rehearsed. Run one again below." : "Refresh jobs first.");
    if (progress.running) throw new Error("A run is already going.");
    void rehearse(list);
    return { started: list.length };
  },
  open: () => { throw new Error("In the real app, this fills the form in Chrome and leaves it for you to check and submit."); },
  stop: () => { stop = true; return {}; },
  answer: (b) => {
    const app = apps[b.id], f = app?.fields[b.index];
    if (!f) throw new Error("That question is gone. Refresh the page.");
    const v = fits({ ...f, n: 0, key: "", widget: "input", max: 0 }, b.value);
    if (v === null || v === "" || Array.isArray(v) && !v.length) throw new Error("Pick or type an answer.");
    saved[savedKey(f, app.job)] = { label: f.label, value: v };
    Object.assign(f, { value: v, by: "saved", why: "Saved. Run it again to fill this in" });
    return {};
  },
};

if (typeof document !== "undefined") {
  window.fetch = async (input, init) => {
    const name = String(input).replace("/api/", "");
    const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });
    try {
      if (name === "state") return reply({ profile, missing: missing(), countries: COUNTRIES, resume: false, jobs: { at: found, total: jobs.length, failed: 0 }, matches: matches(), apps: Object.values(apps).sort((a, b) => b.at - a.at), progress });
      if (!Object.hasOwn(actions, name)) return reply({ error: "Not found" }, 404);
      return reply(await actions[name](typeof init?.body === "string" ? JSON.parse(init.body) : {}) ?? {});
    } catch (e) { return reply({ error: e instanceof Error ? e.message : "Something went wrong." }, 400); }
  };
  document.body.append(Object.assign(document.createElement("script"), { src: "ui.js" }));
}
