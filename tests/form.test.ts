import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { chromium, type Browser } from "playwright-core";
import { emptyProfile, type Job } from "../src/types.ts";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jobpilot-"));
process.env.JOBPILOT_DATA = dir;
fs.writeFileSync(path.join(dir, "resume.pdf"), "%PDF-1.4 test");
const { apply, lock } = await import("../src/apply.ts");

const PAGE = `<!doctype html><title>Apply</title><form method="post" action="/submit">
<div class="field-wrapper"><label for="first_name">First Name*</label><input id="first_name" aria-required="true"></div>
<div class="field-wrapper"><label for="email">Email*</label><input id="email" type="email" aria-required="true"></div>
<div class="field-wrapper"><label id="auth-label">Are you authorized to work in Canada?*</label><div class="select__control"><div class="select__single-value"></div><input id="auth" role="combobox" aria-labelledby="auth-label" aria-required="true"></div><div id="menu" hidden><div role="option">Yes</div><div role="option">No</div></div></div>
<li class="application-question"><div class="application-label">Do you need sponsorship to work in Canada?✱</div><ul><li><label><input type="radio" name="sp" value="Yes" required>Yes</label></li><li><label><input type="radio" name="sp" value="No" required>No</label></li></ul></li>
<div class="ashby-application-form-field-entry"><label class="ashby-application-form-question-title _required_x">Are you willing to relocate?</label><div class="_yesno_x"><button type="button" data-option="yes" aria-pressed="false">Yes</button><button type="button" data-option="no" aria-pressed="false">No</button><input type="checkbox" name="rel" tabindex="-1"></div></div>
<div id="later"></div>
<div class="file-upload" role="group" aria-labelledby="rl"><div id="rl">Resume/CV*</div><label for="resume">Attach</label><input type="file" id="resume" required></div>
<div class="field-wrapper"><label for="g">Gender</label><select id="g"><option value="">Select</option><option value="m">Male</option></select></div>
<div class="field-wrapper"><label for="crim">Do you have a criminal record?*</label><input id="crim" required></div>
<button>Submit</button></form><script>
auth.onclick=()=>menu.hidden=false; auth.onkeydown=e=>{if(e.key==="Escape")menu.hidden=true};
menu.onclick=e=>{document.querySelector(".select__single-value").textContent=e.target.textContent;menu.hidden=true};
document.querySelectorAll("[data-option]").forEach(b=>b.onclick=()=>{b.setAttribute("aria-pressed","true");later.innerHTML='<div class="field-wrapper"><label for="c">City*</label><input id="c" required></div>'});
first_name.oninput=()=>fetch("/autosave",{method:"POST",body:first_name.value});
</script>`;
let posts = 0, server: http.Server, chrome: Browser, base = "";
before(async () => {
  server = http.createServer((q, r) => { if (q.method === "POST") posts++; r.writeHead(q.url === "/gone" ? 404 : 200, { "Content-Type": "text/html; charset=utf-8" }); r.end(q.url === "/gone" ? "Not found" : PAGE); });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  base = `http://127.0.0.1:${(server.address() as any).port}`;
  chrome = await chromium.launch({ channel: "chrome", headless: true });
});
after(async () => { await chrome?.close(); server?.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const p = { ...emptyProfile, first: "Sam", last: "Rivers", email: "sam@example.com", city: "Toronto", country: "CA", workCountries: ["CA"], sponsorship: "no" as const, relocate: "yes" as const };
const job = (url: string): Job => ({ id: "greenhouse:x:1", source: "greenhouse", company: "Acme", title: "Intern", dept: "", location: "Toronto", countries: ["CA"], remote: false, posted: "", url });

test("fills every kind of control, finds revealed questions and sends nothing", async () => {
  const app = await apply(await chrome.newContext(), job(base + "/"), p, {}, { mode: "rehearse", useAi: false });
  const got = Object.fromEntries(app.fields.map((f) => [f.label, f.ok ? f.value : null]));
  assert.deepEqual(got, { "First Name": "Sam", Email: "sam@example.com", "Are you authorized to work in Canada?": "Yes", "Do you need sponsorship to work in Canada?": "No", "Are you willing to relocate?": true, "Resume/CV": "Sam_Rivers_Resume.pdf", "Do you have a criminal record?": null, City: "Toronto, Canada" });
  assert.equal(app.status, "needs-you", app.note);
  assert.equal(posts, 0);
});
test("the lock stops a pressed Submit button and beacons", async () => {
  const page = await (await chrome.newContext()).newPage(), guard = await lock(page);
  await page.goto(base + "/"); guard.armed = true;
  await page.evaluate(() => { navigator.sendBeacon("/beacon", "x"); });
  await page.evaluate(() => { document.querySelector("form")!.submit(); }).catch(() => {});
  await page.waitForTimeout(500);
  assert.equal(posts, 0);
  assert.ok(guard.stopped >= 1);
});
test("open mode fills the form but leaves submitting to the person", async () => {
  const ctx = await chrome.newContext();
  const app = await apply(ctx, job(base + "/"), p, {}, { mode: "open", useAi: false });
  assert.equal(app.status, "opened");
  assert.equal(ctx.pages().length, 1);
  assert.equal(await ctx.pages()[0].evaluate(() => location.pathname), "/");
});
test("a removed job is reported as closed", async () => {
  assert.equal((await apply(await chrome.newContext(), job(base + "/gone"), p, {}, { mode: "rehearse", useAi: false })).status, "closed");
});
