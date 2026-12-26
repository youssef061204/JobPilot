import type { Page } from "playwright-core";
import { choose } from "./answer.ts";
import { matchPlace } from "./place.ts";
import type { Field, Value } from "./types.ts";

/** Runs inside the page. Tags every question with data-jp and describes it. */
function scanPage(): Field[] {
  const BOX = ".ashby-application-form-field-entry, li.application-question, .file-upload, fieldset, .field-wrapper, .select";
  const TITLE = ".ashby-application-form-question-title, .application-label, .upload-label, legend, label, .label";
  const shown = (e: Element | null) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden" && !e.closest("[inert], [hidden]");
  const textOf = (e: Element | null | undefined) => ((e as HTMLElement | null | undefined)?.innerText ?? e?.textContent ?? "").replace(/\s+/g, " ").trim();
  const clean = (s: string) => s.replace(/[*✱]/g, "").replace(/\(required\)\s*$/i, "").replace(/\s+/g, " ").trim();
  const own = (e: Element) => {
    const ids = e.getAttribute("aria-labelledby");
    const by = ids ? ids.split(/\s+/).map((id) => textOf(document.getElementById(id))).join(" ").trim() : "";
    const mine = by || textOf((e as HTMLInputElement).labels?.[0]) || e.getAttribute("aria-label") || "";
    const entry = e.closest(".ashby-application-form-field-entry");
    if (mine || !entry) return mine;
    // Ashby's education block: the nearest wrapper holding exactly one label names the control.
    for (let up = e.parentElement; up && up !== entry; up = up.parentElement) {
      const labels = up.querySelectorAll("label");
      if (labels.length > 1) break;
      if (labels.length === 1) {
        const opts = e.tagName === "SELECT" ? textOf(e) : "";
        return textOf(labels[0]) + (/january|janvier/i.test(opts) ? " month" : /\b20\d\d\b/.test(opts) ? " year" : "");
      }
    }
    return "";
  };
  const boxTitle = (box: Element | null) => {
    if (!box) return "";
    const ids = box.getAttribute("aria-labelledby");
    return (ids && textOf(document.getElementById(ids.split(/\s+/)[0]))) || textOf(box.querySelector(TITLE));
  };
  const must = (e: Element, title: string, box: Element | null) => (e as HTMLInputElement).required || e.getAttribute("aria-required") === "true" || box?.getAttribute("aria-required") === "true" || /[*✱]/.test(title)
    || !!box?.querySelector("[class*=_required]") || !!box?.querySelector(".required-field");

  const out: Field[] = [], done = new Set<Element>();
  let n = Math.max(0, ...[...document.querySelectorAll("[data-jp]")].map((e) => Number(e.getAttribute("data-jp"))));
  const add = (els: Element[], f: Omit<Field, "n" | "key"> & { key: string }) => {
    els.forEach((e) => done.add(e));
    // Keep the number a question already has, so a later scan only reports what is new.
    const had = els[0].getAttribute("data-jp");
    const id = had ? Number(had) : ++n;
    els.forEach((e, i) => { e.setAttribute("data-jp", String(id)); e.setAttribute("data-jp-o", String(i)); });
    out.push({ ...f, n: id, label: clean(f.label) });
  };

  for (const e of document.querySelectorAll<HTMLInputElement>("input, textarea, select, button[data-option]")) {
    if (done.has(e) || e.disabled || e.closest(".ashby-application-form-autofill-input-root, [class*=autofillPane], .awli-application-row, .iti__dropdown-content, .grecaptcha-badge, .h-captcha")) continue;
    const type = e.tagName === "INPUT" ? e.type : e.tagName.toLowerCase();
    if (/^(hidden|submit|button|image|reset|search)$/.test(type) && e.tagName === "INPUT" || /captcha/i.test(e.name + e.id) || e.getAttribute("aria-hidden") === "true") continue;
    const box = e.closest(BOX);

    if (e.tagName === "BUTTON") {
      const pair = [...e.parentElement!.querySelectorAll("button[data-option]")];
      const hidden = [...e.parentElement!.querySelectorAll("input")];
      hidden.forEach((h) => done.add(h));
      if (!shown(e)) continue;
      const title = boxTitle(box);
      add(pair, { key: hidden[0]?.name || title, label: title, kind: "bool", widget: "yesno", required: must(e, title, box), options: pair.map(textOf), max: 0 });
    } else if (type === "file") {
      if (!shown(box ?? e.parentElement)) continue;
      const title = boxTitle(box) || own(e);
      add([e], { key: e.id || e.name, label: /^attach$/i.test(clean(title)) ? e.id.replace(/_/g, " ") : title, kind: "file", widget: "file", required: must(e, title, box), options: [], max: 0 });
    } else if (type === "radio" || type === "checkbox") {
      if (e.closest("[class*=_yesno]") || !shown((e.labels?.[0] as Element) ?? e.parentElement)) continue;
      // Lever wraps each option in its own label, so the question box is the outer one.
      const group = type === "radio" && e.name ? [...document.querySelectorAll<HTMLInputElement>("input[type=radio]")].filter((x) => x.name === e.name)
        : box ? [...box.querySelectorAll<HTMLInputElement>("input[type=checkbox]")] : [e];
      const channel = /consent$/i.test(e.name) ? textOf(e.closest("li")?.querySelector("p")) : "";
      const title = channel ? `Consent to ${channel} messages*` : boxTitle(box);
      if (type === "checkbox" && group.length === 1) {
        const label = [clean(title), clean(own(e))].filter((s, i, a) => s && a.indexOf(s) === i).join(": ");
        add([e], { key: e.name || e.id || label, label, kind: "consent", widget: "check", required: must(e, title + own(e), box), options: [], max: 0 });
      } else {
        add(group, { key: e.name || e.id, label: title, kind: type === "radio" ? "choice" : "multi", widget: "group", required: group.some((x) => must(x, title, box)), options: group.map((x) => clean(own(x)) || x.value), max: 0 });
      }
    } else {
      if (!shown(e) || e.readOnly) continue;
      const lever = box?.matches("li.application-question") ? textOf(box.querySelector(".application-label")) : "";
      const title = lever || own(e) || boxTitle(box) || e.placeholder;
      const base = { key: e.id || e.name || title, label: title, required: must(e, title, box), max: e.maxLength > 0 ? e.maxLength : 0 };
      if (type === "select") add([e], { ...base, kind: "choice", widget: "select", max: 0, options: [...(e as unknown as HTMLSelectElement).options].filter((o) => o.value && !/^(select|choose|--)/i.test(o.text.trim())).map((o) => o.text.trim()) });
      else if (e.getAttribute("role") === "combobox" || e.id === "location-input") add([e], { ...base, kind: "text", widget: "combo", max: 0, options: [] });
      else add([e], { ...base, kind: type === "textarea" ? "long" : type === "number" ? "number" : type === "date" || /date/i.test(e.placeholder) ? "date" : "text", widget: "input", options: [] });
    }
  }
  return out;
}

const el = (page: Page, f: Field, i = 0) => page.locator(`[data-jp="${f.n}"][data-jp-o="${i}"]`);
const listed = (page: Page) => page.locator("[role=option]:visible, .dropdown-results > div:visible, .dropdown-location:visible");
const texts = async (page: Page) => (await listed(page).allInnerTexts()).map((s) => s.trim().split("\n")[0].replace(/\s+/g, " ").trim()); // Ashby adds country and website lines

/** Reads the form. Drop-down options only exist while open, so each new one is opened briefly. */
export async function scan(page: Page, seen: Set<number> = new Set()): Promise<Field[]> {
  const fields = (await page.evaluate(scanPage)).filter((f) => !seen.has(f.n));
  for (const f of fields) {
    if (f.widget !== "combo") continue;
    await el(page, f).click({ timeout: 3000 }).catch(() => {});
    const ready = () => listed(page).first().waitFor({ timeout: 700 }).then(() => true, () => false);
    if (!await ready()) { await el(page, f).focus().catch(() => {}); await page.keyboard.press("ArrowDown"); await ready(); } // a busy page can miss the first click
    f.options = await texts(page);
    // Very long lists only show their first part, so those are searched by typing.
    if (f.options.length && f.options.length < 100) f.kind = "choice"; else { f.widget = "typeahead"; f.options = []; }
    await page.keyboard.press("Escape");
  }
  return fields;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Puts a value in and reads it back. False means the page did not keep it. */
export async function fill(page: Page, f: Field, v: Value): Promise<boolean> {
  const e = el(page, f);
  if (f.widget === "input") {
    await e.fill(String(v), { timeout: 4000 });
    await e.blur();
    const now = await e.inputValue();
    return now === String(v) || !!now && now.replace(/\D/g, "").endsWith(String(v).replace(/\D/g, "").slice(-10)) && /\d{7}/.test(String(v).replace(/\D/g, ""));
  }
  if (f.widget === "select") { await e.selectOption({ label: String(v) }); return (await e.evaluate((x) => (x as HTMLSelectElement).selectedOptions[0]?.text.trim())) === v; }
  if (f.widget === "yesno") {
    const i = f.options.findIndex((o) => (v ? /^(yes|oui)/i : /^(no|non)/i).test(o));
    if (i < 0) return false;
    await el(page, f, i).click();
    await wait(80);
    return (await el(page, f, i).getAttribute("aria-pressed")) === "true";
  }
  if (f.widget === "check") { await e.setChecked(!!v, { force: true, timeout: 3000 }); return (await e.isChecked()) === !!v; }
  if (f.widget === "group") {
    let ok = true;
    for (const x of Array.isArray(v) ? v : [String(v)]) {
      const i = f.options.indexOf(x);
      if (i < 0) return false;
      await el(page, f, i).check({ force: true, timeout: 3000 });
      ok &&= await el(page, f, i).isChecked();
    }
    return ok;
  }
  // Drop-downs and look-ups: click a real option, never leave typed text behind.
  // Something can sit on top of the control, and the keyboard still reaches it.
  await e.click({ timeout: 2000 }).catch(async () => { await e.focus(); if (f.widget === "combo") await page.keyboard.press("ArrowDown"); });
  const want = String(v);
  if (f.widget === "typeahead") {
    const place = /location|city|where/i.test(f.label) && want.includes(",");
    await e.pressSequentially(place ? want.split(",")[0] : want, { delay: 25 });
    let opts: string[] = [], hit = -1;
    for (let i = 0; i < 12 && hit < 0; i++) {
      await wait(400);
      opts = await texts(page);
      const one = place ? null : choose(opts, want);
      hit = place ? matchPlace(opts, want) : one === null ? -1 : opts.indexOf(one);
    }
    if (hit < 0) { await e.fill(""); await page.keyboard.press("Escape"); return false; }
    await listed(page).nth(hit).click();
    await wait(150);
    return chosen(page, f, opts[hit]);
  }
  await listed(page).first().waitFor({ timeout: 2000 });
  const i = (await texts(page)).indexOf(want);
  if (i < 0) { await page.keyboard.press("Escape"); return false; }
  await listed(page).nth(i).click();
  await wait(100);
  return chosen(page, f, want);
}
const chosen = (page: Page, f: Field, want: string) => el(page, f).evaluate((x, w) => {
  const box = x.closest(".select__control, .select-shell, .ashby-application-form-field-entry, li.application-question");
  const shown = [(x as HTMLInputElement).value, box?.querySelector(".select__single-value, .select__multi-value")?.textContent ?? ""].join(" ").replace(/\s+/g, " ").trim();
  return !!shown && (shown.includes(w) || w.includes(shown));
}, want);
export const attach = async (page: Page, f: Field, file: { name: string; mimeType: string; buffer: Buffer }) => { await el(page, f).setInputFiles(file, { timeout: 5000 }); await wait(300); return true; };
