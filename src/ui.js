const $ = (id) => document.getElementById(id);
/** Builds elements with textContent only: job boards supply this text. */
const h = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter((k) => k != null)); return e; };
const say = (text, bad) => { $("msg").textContent = text; $("msg").className = bad ? "err" : ""; };
async function post(name, data, raw) {
  const r = await fetch("/api/" + name, { method: "POST", body: raw ?? JSON.stringify(data ?? {}) });
  const out = await r.json();
  if (!r.ok) throw new Error(out.error);
  return out;
}
const guard = (fn) => async (ev) => { ev?.preventDefault?.(); const b = ev?.currentTarget; if (b?.tagName === "BUTTON") b.disabled = true; try { await fn(ev); } catch (e) { say(e.message, true); } finally { if (b?.tagName === "BUTTON") b.disabled = false; } };

const FIELDS = [
  ["first", "First name"], ["last", "Last name"], ["email", "Email"], ["phone", "Phone"], ["city", "City"], ["region", "Province or state"], ["country", "Country", "country"],
  ["linkedin", "LinkedIn URL"], ["github", "GitHub URL"], ["website", "Website"], ["school", "School"], ["degree", "Degree"], ["discipline", "Field of study"], ["schoolStart", "Started school (e.g. September 2024)"], ["graduation", "Graduation (e.g. April 2028)"], ["employer", "Current employer (students can enter their school)"],
  ["roles", "Roles to search, separated by commas"], ["skills", "Skills, separated by commas"], ["years", "Years of full-time experience"], ["exclude", "Skip titles containing (commas)"],
  ["level", "Level", [["internship", "Internships and co-ops"], ["entry", "Entry level"], ["any", "Any"]]],
  ["workCountries", "Countries you can legally work in (Ctrl-click for several)", "countries"],
  ["sponsorship", "Need visa sponsorship there?", [["", "Not answered"], ["no", "No"], ["yes", "Yes"]]], ["relocate", "Willing to relocate?", [["", "Ask me"], ["yes", "Yes"], ["no", "No"]]],
  ["salary", "Yearly pay expectation (digits)"], ["currency", "Currency"], ["notice", "Earliest start or notice"],
];
const CHECKS = [["remoteOk", "Include remote jobs"], ["consent", "Tick privacy notices and “my information is accurate” boxes for me"], ["neverWorked", "I have never worked for the companies I apply to, so answer No when they ask"], ["declineDemographics", "Choose “prefer not to say” when a demographic question is mandatory"]];
function form(p, countries) {
  const f = $("profile"), grid = h("div", { className: "grid" });
  for (const [k, label, type] of FIELDS) {
    const opts = type === "country" ? [["", "Choose"], ...countries.map((c) => [c.code, c.name])] : type === "countries" ? countries.map((c) => [c.code, c.name]) : type;
    let input;
    if (opts) { input = h("select", { name: k, multiple: type === "countries" }, ...opts.map(([v, t]) => h("option", { value: v, textContent: t, selected: Array.isArray(p[k]) ? p[k].includes(v) : p[k] === v }))); if (input.multiple) input.size = 5; }
    else input = h("input", { name: k, value: p[k] ?? "" });
    grid.append(h("label", {}, label, input));
  }
  f.replaceChildren(grid, ...CHECKS.map(([k, t]) => h("label", { className: "row", style: "margin-top:10px" }, h("input", { type: "checkbox", name: k, checked: p[k] }), t)), h("div", { className: "bar" }, h("button", { className: "main", textContent: "Save details" })));
}
$("profile").onsubmit = guard(async () => {
  const out = {};
  for (const [k] of FIELDS) { const e = $("profile").elements[k]; out[k] = e.multiple ? [...e.selectedOptions].map((o) => o.value) : e.value; }
  for (const [k] of CHECKS) out[k] = $("profile").elements[k].checked;
  await post("profile", out); say("Details saved."); await load();
});
$("resume").onchange = guard(async (ev) => {
  const file = ev.target.files[0]; if (!file) return;
  const { guess } = await post("resume", null, file);
  let n = 0;
  for (const [k, v] of Object.entries(guess)) { const e = $("profile").elements[k]; if (e && !e.value) { e.value = v; n++; } }
  $("hasresume").textContent = "Resume saved."; say(`Resume saved. Filled in ${n} details from it. Check them, complete the rest, then save.`);
});
$("find").onclick = guard(async () => { say("Reading company job boards…"); const r = await post("find"); say(`Read ${r.total} open jobs.${r.failed ? ` ${r.failed} boards did not answer.` : ""}`); await load(); });
$("go").onclick = guard(async () => { const r = await post("rehearse", { count: Number($("n").value) }); say(`Rehearsing ${r.started} applications.`); await load(); });
$("stop").onclick = guard(async () => { await post("stop"); say("Stopping after the current jobs."); });

const WORDS = { ready: "Ready", "needs-you": "Needs you", blocked: "Blocked", closed: "Closed", failed: "Failed", opened: "Open in Chrome" };
const BY = { profile: "your details", saved: "your saved answer", ai: "AI draft" };
const show = (v) => v === true ? "Yes" : v === false ? "No" : Array.isArray(v) ? v.join(", ") : v ?? "";
const again = (a) => h("button", { textContent: "Run again", onclick: guard(async () => { await post("rehearse", { ids: [a.job.id] }); say("Running it again."); await load(); }) });
const open = (a) => h("button", { textContent: "Open filled form", title: "Fills it in Chrome and leaves it for you to check and submit. This does send your details to the employer's site.", onclick: guard(async () => { await post("open", { id: a.job.id }); say("Filling it in Chrome. Check it, then submit it yourself."); await load(); }) });

function ask(a, f, index) {
  const save = (value) => guard(async () => { await post("answer", { id: a.job.id, index, value }); say("Answer saved."); await load(true); });
  const box = h("div", { style: "margin:10px 0" }, h("label", { textContent: f.label }));
  if (f.kind === "file") { box.append(h("p", { className: "soft", textContent: "Upload this yourself in the opened form." })); return box; }
  if (f.kind === "bool" || f.kind === "consent") { box.append(h("div", { className: "bar" }, h("button", { textContent: f.kind === "bool" ? "Yes" : "Tick it", onclick: save(true) }), f.kind === "bool" ? h("button", { textContent: "No", onclick: save(false) }) : null)); return box; }
  const multi = f.kind === "multi";
  const input = f.options.length ? h("select", { multiple: multi }, ...(multi ? [] : [h("option", { value: "", textContent: "Choose" })]), ...f.options.map((o) => h("option", { value: o, textContent: o }))) : h(f.kind === "long" ? "textarea" : "input");
  input.ariaLabel = f.label;
  box.append(input, h("button", { textContent: "Save answer", style: "margin-top:6px", onclick: (ev) => save(multi ? [...input.selectedOptions].map((o) => o.value) : input.value)(ev) }));
  return box;
}
let last = "";
async function load(force) {
  const s = await (await fetch("/api/state")).json();
  if (!$("profile").children.length) { form(s.profile, s.countries); $("setup").open = s.missing.length > 0; }
  $("missing").textContent = s.missing.length ? `Still needed: ${s.missing.join(", ")}` : "Complete";
  if (s.resume) $("hasresume").textContent = "A resume is saved. Choose a file to replace it.";
  const p = s.progress;
  $("stop").hidden = !p.running; $("go").disabled = p.running;
  $("steps").textContent = p.running ? `${p.done} of ${p.total} done. ${Object.values(p.steps).join(" · ")}` : p.error ? `The last run stopped: ${p.error}` : "";
  const fresh = JSON.stringify([s.jobs, s.matches, s.apps]);
  const typing = $("needs").contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
  if (fresh !== last && (force || !typing)) {
    last = fresh;
    $("count").textContent = s.jobs.at ? `${s.matches.length}${s.matches.length === 200 ? "+" : ""} matches from ${s.jobs.total} open jobs. Checked ${new Date(s.jobs.at).toLocaleString()}.` : "Refresh jobs to start.";
    $("matches").replaceChildren(...s.matches.map((m) => h("div", { className: "item" }, h("div", {}, h("h3", { textContent: m.title }), h("div", { className: "soft", textContent: [m.company, m.location, ...m.why].join(" · ") })), h("a", { href: m.url, target: "_blank", rel: "noreferrer", textContent: "View" }))));
    const need = s.apps.filter((a) => a.status === "needs-you");
    $("needs").replaceChildren(...(need.length ? need.map((a) => {
      const left = a.fields.map((f, i) => [f, i]).filter(([f]) => f.required && !f.ok && f.value === null);
      return h("div", { className: "item" }, h("div", {}, h("h3", { textContent: `${a.job.title} · ${a.job.company}` }), ...left.map(([f, i]) => ask(a, f, i)), left.length ? null : h("p", { className: "soft", textContent: "Answered, or the form rejected an answer. Run it again, or open it." })), h("div", { className: "bar", style: "margin:0" }, again(a), open(a)));
    }) : [h("p", { className: "soft", textContent: "Nothing right now." })]));
    const n = (x) => s.apps.filter((a) => a.status === x).length;
    $("tally").textContent = s.apps.length ? Object.keys(WORDS).filter(n).map((k) => `${n(k)} ${WORDS[k].toLowerCase()}`).join(" · ") : "No applications rehearsed yet.";
    $("apps").replaceChildren(...s.apps.map((a) => h("div", { className: "item" }, h("div", {},
      h("h3", { textContent: `${a.job.title} · ${a.job.company}` }), h("div", { className: "soft" }, h("strong", { className: a.status, textContent: WORDS[a.status] ?? a.status }), ` · ${Math.round(a.ms / 1000)} s${a.note ? " · " + a.note : ""}`),
      h("details", {}, h("summary", { className: "soft", textContent: `${a.fields.filter((f) => f.ok).length} answers` }), h("table", {}, ...a.fields.map((f) => h("tr", {}, h("td", { textContent: f.label + (f.required ? " *" : "") }), h("td", {}, show(f.value), h("div", { className: "soft", textContent: f.ok ? `From ${BY[f.by]}` : f.why ?? "" })))))),
      a.shot ? h("a", { href: `/shots/${a.shot}`, target: "_blank", textContent: "Screenshot", className: "soft" }) : null),
      h("div", { className: "bar", style: "margin:0" }, a.status === "ready" ? open(a) : a.status === "needs-you" ? null : again(a)))));
  }
}
load().catch((e) => say(e.message, true));
setInterval(() => load().catch(() => say("JobPilot has stopped. Start it again with npm start.", true)), 2000);
