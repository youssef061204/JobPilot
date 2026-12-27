/** Writes the public demo to dist/. Node strips the types, so no bundler is needed. */
import fs from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import path from "node:path";

const root = path.join(import.meta.dirname, ".."), out = path.join(root, "dist");
const read = (f: string) => fs.readFileSync(path.join(root, f), "utf8");
const write = (f: string, s: string) => { fs.mkdirSync(path.dirname(path.join(out, f)), { recursive: true }); fs.writeFileSync(path.join(out, f), s); };
const swap = (s: string, from: string, to: string) => { if (s.split(from).length !== 2) throw new Error(`Expected once: ${from}`); return s.replace(from, () => to); };

for (const f of ["demo/demo.ts", ...["answer", "find", "geo", "match", "rules", "types"].map((n) => `src/${n}.ts`)])
  write(f.replace(/ts$/, "js"), stripTypeScriptTypes(read(f)).replace(/(from "\.[^"]+)\.ts"/g, '$1.js"'));
write("ui.js", read("src/ui.js"));

let page = swap(read("src/ui.html"), '<script src="/ui.js"></script>', '<script type="module" src="demo/demo.js"></script>');
page = swap(page, "<title>JobPilot</title>", '<title>JobPilot demo</title><meta name="description" content="Try JobPilot with made-up jobs. It finds jobs, fills applications and leaves submitting to you.">');
page = swap(page, "Saved only on this computer. Anything", "Made-up details, kept in this tab and gone when you close it. Anything");
page = swap(page, "A rehearsal fills real forms, takes a screenshot and closes them. Nothing you enter is sent, except your city or school if a form looks it up.", "In the real app, a rehearsal fills real forms, takes a screenshot and closes them. Here the forms are made up.");
page = swap(page, "</header>", `</header>
<section><strong>Demo.</strong> The employers, forms and applicant are made up, and the AI drafts were written in advance. The matching and answer rules are the real ones, running in your browser. The real app runs on your own computer: <a href="https://github.com/youssef061204/JobPilot">code and setup</a>.</section>`);
write("index.html", page);
write("posting.html", `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Made-up job</title><body style="font:16px/1.5 system-ui;max-width:40rem;margin:4rem auto;padding:0 1rem;color-scheme:light dark"><h1>This job is made up</h1><p>In the real app, this link opens the employer's own posting.</p>`);
