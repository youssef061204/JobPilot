import assert from "node:assert/strict";
import { test } from "node:test";
import { fillIn } from "../demo/demo.ts";
import { emptyProfile, type Job } from "../src/types.ts";

const job: Job = { id: "x", source: "lever", company: "Acme", title: "Intern", dept: "", location: "Toronto", countries: ["CA"], remote: false, posted: "", url: "" };
const p = { ...emptyProfile, first: "Sam", workCountries: ["CA"], sponsorship: "no" as const };

test("the demo fills known answers and leaves personal ones", () => {
  const out = fillIn(job, [["First name", "text", true], ["Do you have a relative who works here?", "choice", true, ["Yes", "No"]]], p, {});
  assert.equal(out.fields[0].value, "Sam");
  assert.equal(out.fields[1].value, null);
  assert.equal(out.status, "needs-you");
});
test("the demo drafts nothing when the employer has AI rules", () => {
  const label = "Describe a project you built with Python";
  assert.equal(fillIn(job, [[label, "long", true]], p, {}).status, "ready");
  const out = fillIn(job, [[label, "long", true], ["Our policy on AI: do not use it to apply", "consent", true]], p, {});
  assert.ok(out.fields.every((f) => f.value === null));
});
