import path from "node:path";
import type { BrowserContext, Page } from "playwright-core";
import { aiMayAnswer, aiRule, certain } from "./answer.ts";
import { draft } from "./ai.ts";
import { attach, fill, scan } from "./form.ts";
import { fetchDescription } from "./sources.ts";
import { DATA, resumeFile, resumeText } from "./store.ts";
import type { Application, By, Field, Filled, Job, Profile, Saved, Value } from "./types.ts";

export const slug = (id: string) => id.replace(/[^\w-]+/g, "_");
const LOOKUP = /op=Api(Autocomplete|Search|JobPosting|Organization)\w*$/;

/**
 * Rehearsal lock. Once armed, the browser cannot send anything but page reads,
 * so neither the answers, the resume nor an accidental submit can leave this computer.
 */
export async function lock(page: Page) {
  const state = { armed: false, stopped: 0 };
  await page.route("**/*", (route) => {
    const r = route.request();
    if (!state.armed || /^(GET|HEAD|OPTIONS)$/.test(r.method()) && !r.isNavigationRequest() || LOOKUP.test(r.url())) return route.fallback();
    state.stopped++;
    return route.abort("blockedbyclient");
  });
  return state;
}

const blockedBy = (page: Page) => page.evaluate(() => {
  const big = [...document.querySelectorAll("iframe")].some((f) => /captcha|challenges\.cloudflare|turnstile/i.test(f.src + f.title) && f.getBoundingClientRect().height > 200 && f.getBoundingClientRect().top > -500 && getComputedStyle(f).visibility !== "hidden" && f.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
  if (big || /just a moment|attention required|verify you are human/i.test(document.title)) return "A bot check is in the way.";
  return document.querySelector("input[type=password]") ? "This employer needs an account." : "";
});

export type Options = { mode: "rehearse" | "open"; useAi: boolean; describe?: (id: string) => Promise<string>; onStep?: (s: string) => void };

/** Fills one application. There is deliberately no code here that presses Submit. */
export async function apply(ctx: BrowserContext, job: Job, p: Profile, saved: Saved, o: Options): Promise<Application> {
  const started = Date.now();
  const app: Application = { job, status: "working", at: started, ms: 0, note: "", fields: [], shot: "" };
  const page = await ctx.newPage();
  try {
    const guard = o.mode === "rehearse" ? await lock(page) : null;
    o.onStep?.("Opening the form");
    const res = await page.goto(job.url, { waitUntil: "domcontentloaded", timeout: 30_000 });
    if ([404, 410].includes(res?.status() ?? 200)) { app.status = "closed"; app.note = "The job is no longer open."; return app; }
    await page.locator("input[type=email], input#email, input[name=email], input[name=_systemfield_email]").first().waitFor({ timeout: 15_000 }).catch(() => {});
    await page.waitForLoadState("networkidle", { timeout: 4000 }).catch(() => {});
    if (guard) guard.armed = true;

    const wall = await blockedBy(page);
    if (wall) { app.status = "blocked"; app.note = wall; return app; }
    const seen = new Set<number>();
    let fields = await scan(page, seen);
    if (!fields.some((f) => /e-?mail|courriel/i.test(f.label))) {
      const gone = (res?.status() ?? 200) >= 400 || /no longer|not found|closed|isn.t available|doesn.t exist/i.test(await page.locator("body").innerText());
      app.status = gone ? "closed" : "failed"; app.note = gone ? "The job is no longer open." : "No application form was found.";
      return app;
    }

    let noAi = false;
    // Answering one question can reveal another, so look again until nothing new appears.
    for (let pass = 0; pass < 3 && fields.length; pass++) {
      fields.forEach((f) => seen.add(f.n));
      o.onStep?.(`Filling ${fields.length} fields`);
      const open: Field[] = [];
      for (const f of fields) {
        if (f.kind === "file") {
          if (/resume|résumé|\bcv\b/i.test(f.label + " " + f.key)) app.fields.push({ ...shape(f), value: resumeFile(p).name, by: "profile", ok: await attach(page, f, resumeFile(p)).catch(() => false) });
          else if (f.required) app.fields.push({ ...shape(f), value: null, by: null, ok: false, why: "Asks for a file only you can provide" });
          continue;
        }
        const a = certain(f, p, job, saved);
        if (a) app.fields.push(await put(page, f, a.value, a.by)); else open.push(f);
      }
      if (fields.some((f) => aiRule(f.label))) { noAi = true; app.note = "This employer has rules about using AI to apply, so nothing was drafted. Read them and write these yourself."; }
      const ask = noAi ? [] : open.filter((f) => f.required && aiMayAnswer(f));
      let drafts = new Map<number, Value>(), trouble = "";
      if (ask.length && o.useAi) {
        o.onStep?.(`Drafting ${ask.length} answers`);
        try { drafts = await draft(ask, job, await (o.describe ?? fetchDescription)(job.id), p, resumeText()); }
        catch (e) { trouble = e instanceof Error ? e.message : String(e); app.note = trouble; }
      }
      for (const f of open) {
        const v = drafts.get(f.n);
        if (v !== undefined) app.fields.push(await put(page, f, v, "ai"));
        else if (f.required) app.fields.push({ ...shape(f), value: null, by: null, ok: false, why: trouble && ask.includes(f) ? "Drafting failed" : "Only you know this" });
      }
      fields = await scan(page, seen);
    }

    const stuck = app.fields.filter((f) => !f.ok && (f.required || f.value !== null));
    app.status = stuck.some((f) => f.required) ? "needs-you" : "ready";
    const wallNow = await blockedBy(page);
    if (wallNow) { app.status = "blocked"; app.note = wallNow; }
    return app;
  } catch (e) {
    app.status = "failed"; app.note = (e instanceof Error ? e.message : String(e)).split("\n")[0].slice(0, 200);
    return app;
  } finally {
    app.shot = `${slug(job.id)}.png`;
    await page.screenshot({ path: path.join(DATA, "shots", app.shot), fullPage: true, timeout: 10_000 }).catch(() => { app.shot = ""; });
    if (o.mode === "rehearse") await page.close().catch(() => {}); else { if (app.status !== "failed") app.status = "opened"; await page.bringToFront().catch(() => {}); }
    app.ms = Date.now() - started;
  }
}

const shape = (f: Field): Pick<Filled, "label" | "kind" | "required" | "options"> => ({ label: f.label, kind: f.kind, required: f.required, options: f.options.slice(0, 80) });
async function put(page: Page, f: Field, value: Value, by: By): Promise<Filled> {
  let ok = false, why: string | undefined;
  try { ok = await fill(page, f, value) || await fill(page, f, value); if (!ok) why = "The form did not keep this answer"; } catch (e) { why = (e instanceof Error ? e.message : String(e)).split("\n")[0].slice(0, 120); }
  return { ...shape(f), value, by, ok, why };
}
