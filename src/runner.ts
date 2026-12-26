import { chromium, type BrowserContext } from "playwright-core";
import { apply, type Options } from "./apply.ts";
import { fetchAllJobs } from "./sources.ts";
import { at, loadApps, loadJobs, loadProfile, loadSaved, saveApps, saveJobs } from "./store.ts";
import type { Job } from "./types.ts";

let ctx: BrowserContext | null = null;
/** A separate Chrome profile: your normal windows, tabs and sign-ins are not touched. */
export async function browser(): Promise<BrowserContext> {
  if (ctx) return ctx;
  const c = await chromium.launchPersistentContext(at("chrome"), { channel: "chrome", headless: process.env.JOBPILOT_HEADLESS === "1", viewport: { width: 1180, height: 860 }, serviceWorkers: "block" });
  c.on("close", () => { ctx = null; });
  return (ctx = c);
}
export const closeBrowser = async () => { await ctx?.close(); };

export async function refreshJobs(force = false) {
  const old = loadJobs();
  if (!force && Date.now() - old.at < 3600_000) return old;
  const got = await fetchAllJobs();
  if (!got.jobs.length) throw new Error("No job board could be reached.");
  const next = { at: Date.now(), ...got };
  saveJobs(next);
  return next;
}

export const progress = { running: false, stop: false, total: 0, done: 0, steps: {} as Record<string, string>, error: "" };

export async function run(jobs: Job[], o: Pick<Options, "mode" | "useAi">, lanes = 3) {
  if (progress.running) throw new Error("A run is already going.");
  Object.assign(progress, { running: true, stop: false, total: jobs.length, done: 0, steps: {}, error: "" });
  try {
    const c = await browser();
    let i = 0;
    await Promise.all(Array.from({ length: Math.min(lanes, jobs.length) }, async () => {
      while (i < jobs.length && !progress.stop) {
        const job = jobs[i++];
        const app = await apply(c, job, loadProfile(), loadSaved(), { ...o, onStep: (s) => { progress.steps[job.id] = s; } });
        delete progress.steps[job.id];
        progress.done++;
        const all = loadApps(); all[job.id] = app; saveApps(all);
      }
    }));
  } catch (e) { progress.error = e instanceof Error ? e.message.split("\n")[0] : String(e); throw e; }
  finally { progress.running = false; }
}
