import fs from "node:fs";
import path from "node:path";
import { emptyProfile, type Application, type Job, type Profile, type Saved } from "./types.ts";

export const DATA = path.resolve(process.env.JOBPILOT_DATA ?? path.join(import.meta.dirname, "..", "data"));
fs.mkdirSync(path.join(DATA, "shots"), { recursive: true });
export const at = (name: string) => path.join(DATA, name);

function read<T>(name: string, fallback: T): T {
  if (!fs.existsSync(at(name))) return fallback;
  return JSON.parse(fs.readFileSync(at(name), "utf8")) as T; // a damaged file should stop the app, not silently reset it
}
function write(name: string, value: unknown) {
  fs.writeFileSync(at(name + ".tmp"), JSON.stringify(value, null, 1));
  fs.renameSync(at(name + ".tmp"), at(name));
}

export const loadProfile = (): Profile => ({ ...emptyProfile, ...read<Partial<Profile>>("profile.json", {}) });
export const saveProfile = (p: Profile) => write("profile.json", p);
export const loadSaved = () => read<Saved>("answers.json", {});
export const saveSaved = (s: Saved) => write("answers.json", s);
export const loadApps = () => read<Record<string, Application>>("applications.json", {});
export const saveApps = (a: Record<string, Application>) => write("applications.json", a);
export type JobCache = { at: number; jobs: Job[]; failed: string[] };
export const loadJobs = () => read<JobCache>("jobs.json", { at: 0, jobs: [], failed: [] });
export const saveJobs = (j: JobCache) => write("jobs.json", j);
export const resumeText = () => (fs.existsSync(at("resume.txt")) ? fs.readFileSync(at("resume.txt"), "utf8") : "");
/** The name employers see on the uploaded file. */
export const resumeFile = (p: Profile) => ({ name: `${[p.first, p.last, "Resume"].filter(Boolean).join("_").replace(/[^\p{L}\p{N}_-]/gu, "")}.pdf`, mimeType: "application/pdf", buffer: fs.readFileSync(at("resume.pdf")) });

/** What has to be known before any form is touched. */
export function missing(p: Profile): string[] {
  const need: [string, unknown][] = [["first name", p.first], ["last name", p.last], ["email", p.email], ["phone", p.phone], ["city", p.city], ["country", p.country],
    ["roles to search for", p.roles], ["countries you can work in", p.workCountries.length], ["sponsorship", p.sponsorship], ["resume PDF", fs.existsSync(at("resume.pdf"))]];
  return need.filter(([, v]) => !v).map(([k]) => k);
}
