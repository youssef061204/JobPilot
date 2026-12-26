import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { execFile } from "node:child_process";
import { fits, savedKey } from "./answer.ts";
import { shortlist } from "./find.ts";
import { COUNTRIES } from "./geo.ts";
import { guess, pdfText } from "./resume.ts";
import { closeBrowser, progress, refreshJobs, run } from "./runner.ts";
import { DATA, at, loadApps, loadJobs, loadProfile, loadSaved, missing, saveApps, saveProfile, saveSaved } from "./store.ts";
import { emptyProfile, type Profile } from "./types.ts";

const PORT = Number(process.env.JOBPILOT_PORT ?? 4117);
const HOSTS = [`127.0.0.1:${PORT}`, `localhost:${PORT}`];
class Bad extends Error {}

async function body(req: http.IncomingMessage, cap = 10_000_000): Promise<Buffer> {
  const parts: Buffer[] = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > cap) throw new Bad("That file is too large."); parts.push(c); }
  return Buffer.concat(parts);
}

function cleanProfile(raw: any): Profile {
  const p = { ...emptyProfile } as Record<string, unknown>;
  for (const [k, d] of Object.entries(emptyProfile)) {
    const v = raw?.[k];
    if (Array.isArray(d)) p[k] = Array.isArray(v) ? v.filter((c) => COUNTRIES.some((x) => x.code === c)) : [];
    else if (typeof d === "boolean") p[k] = v === true;
    else p[k] = typeof v === "string" ? v.trim().slice(0, 1000) : d;
  }
  return p as unknown as Profile;
}

const matches = () => { const apps = loadApps(); return shortlist(loadJobs().jobs, loadProfile()).map((r) => ({ ...r.job, why: r.why, done: apps[r.job.id]?.status ?? "" })); };
function start(ids: string[], mode: "rehearse" | "open") {
  const need = missing(loadProfile());
  if (need.length) throw new Bad(`Add these first: ${need.join(", ")}.`);
  const jobs = [...loadJobs().jobs, ...Object.values(loadApps()).map((a) => a.job)].filter((j, i, a) => ids.includes(j.id) && a.findIndex((x) => x.id === j.id) === i);
  if (!jobs.length) throw new Bad("No matching jobs to run.");
  if (progress.running) throw new Bad("A run is already going.");
  run(jobs, { mode, useAi: true }).catch((e) => console.error(e));
  return { started: jobs.length };
}

const actions: Record<string, (b: any) => unknown> = {
  profile: (b) => { saveProfile(cleanProfile(b)); return {}; },
  find: async () => { const r = await refreshJobs(true); return { total: r.jobs.length, failed: r.failed.length }; },
  rehearse: (b) => {
    const ids = Array.isArray(b.ids) ? b.ids : matches().filter((m) => !m.done).slice(0, Math.min(50, Math.max(1, Number(b.count) || 20))).map((m) => m.id);
    return start(ids, "rehearse");
  },
  open: (b) => start([String(b.id)], "open"),
  stop: () => { progress.stop = true; return {}; },
  answer: (b) => {
    const apps = loadApps(), app = apps[b.id], f = app?.fields[b.index];
    if (!f) throw new Bad("That question is gone. Refresh the page.");
    const v = fits({ ...f, n: 0, key: "", widget: "input", max: 0 }, b.value);
    if (v === null || v === "" || Array.isArray(v) && !v.length) throw new Bad("Pick or type an answer.");
    const saved = loadSaved();
    saved[savedKey(f, app.job)] = { label: f.label, value: v };
    saveSaved(saved);
    f.value = v; f.by = "saved"; f.why = "Saved. Run it again to fill this in";
    saveApps(apps);
    return {};
  },
};

const server = http.createServer(async (req, res) => {
  const send = (code: number, data: unknown, type = "application/json") => { res.writeHead(code, { "Content-Type": type, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Content-Security-Policy": "default-src 'self'; style-src 'unsafe-inline'; script-src 'self'; img-src 'self'" }); res.end(type === "application/json" ? JSON.stringify(data) : data as Buffer); };
  try {
    // Only this computer, and only pages served from here, may read or change anything.
    if (!HOSTS.includes(req.headers.host ?? "")) return send(403, { error: "Forbidden" });
    const url = new URL(req.url ?? "/", `http://${HOSTS[0]}`);
    if (req.method === "GET") {
      if (url.pathname === "/") return send(200, fs.readFileSync(path.join(import.meta.dirname, "ui.html")), "text/html; charset=utf-8");
      if (url.pathname === "/ui.js") return send(200, fs.readFileSync(path.join(import.meta.dirname, "ui.js")), "text/javascript; charset=utf-8");
      if (url.pathname === "/api/state") {
        const jobs = loadJobs(), profile = loadProfile();
        return send(200, { profile, missing: missing(profile), countries: COUNTRIES, resume: fs.existsSync(at("resume.pdf")), jobs: { at: jobs.at, total: jobs.jobs.length, failed: jobs.failed.length }, matches: matches().slice(0, 200), apps: Object.values(loadApps()).sort((a, b) => b.at - a.at), progress });
      }
      const shot = /^\/shots\/([\w-]+\.png)$/.exec(url.pathname);
      if (shot && fs.existsSync(path.join(DATA, "shots", shot[1]))) return send(200, fs.readFileSync(path.join(DATA, "shots", shot[1])), "image/png");
      return send(404, { error: "Not found" });
    }
    if (req.method !== "POST" || !HOSTS.some((h) => req.headers.origin === `http://${h}`)) return send(403, { error: "Forbidden" });
    if (url.pathname === "/api/resume") {
      const bytes = await body(req);
      if (bytes.subarray(0, 5).toString() !== "%PDF-") throw new Bad("Choose a PDF.");
      const text = await pdfText(new Uint8Array(bytes));
      if (text.length < 100) throw new Bad("That PDF has no readable text. Export it from the original document instead of scanning it.");
      fs.writeFileSync(at("resume.pdf"), bytes); fs.writeFileSync(at("resume.txt"), text);
      return send(200, { guess: guess(text) });
    }
    const act = Object.hasOwn(actions, url.pathname.slice(5)) ? actions[url.pathname.slice(5)] : null;
    if (!act) return send(404, { error: "Not found" });
    send(200, await act(JSON.parse((await body(req)).toString() || "{}")) ?? {});
  } catch (e) {
    if (!(e instanceof Bad)) console.error(e);
    send(e instanceof Bad ? 400 : 500, { error: e instanceof Error ? e.message : "Something went wrong." });
  }
});
server.listen(PORT, "127.0.0.1", () => {
  const link = `http://127.0.0.1:${PORT}`;
  console.log(`JobPilot is at ${link}\nYour details stay in ${DATA}`);
  if (process.platform === "win32" && !process.env.JOBPILOT_QUIET) execFile("explorer.exe", [link], () => {});
});
process.on("SIGINT", () => { closeBrowser().finally(() => process.exit(0)); });
