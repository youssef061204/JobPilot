import test from "node:test";
import assert from "node:assert/strict";
import { aiMayAnswer, aiRule, certain, choose, savedKey } from "../src/answer.ts";
import { draft, supported } from "../src/ai.ts";
import { shortlist } from "../src/find.ts";
import { matchPlace } from "../src/place.ts";
import { emptyProfile, type Field, type Job } from "../src/types.ts";

const p = { ...emptyProfile, first: "Sam", last: "Rivers", email: "sam@example.com", phone: "+1 416 555 0100", city: "Toronto", region: "Ontario", country: "CA", workCountries: ["CA"], sponsorship: "no" as const, consent: true, roles: "Software Engineer", years: "0" };
const job = (countries = ["CA"], over = {}): Job => ({ id: "lever:x:1", source: "lever", company: "Acme", title: "Software Engineer Intern", dept: "", location: "", countries, remote: false, posted: new Date().toISOString(), url: "", ...over });
const f = (label: string, kind: Field["kind"] = "bool", options: string[] = [], over = {}): Field => ({ n: 1, key: "k", label, kind, widget: "input", required: true, options, max: 0, ...over });
const val = (x: Field, j = job(), saved = {}, who: typeof p = p) => certain(x, who, j, saved)?.value ?? null;

test("work authorization is answered only for declared countries", () => {
  const q = "Are you legally authorized to work in the country where this job is located?";
  assert.equal(val(f(q)), true);
  assert.equal(val(f(q), job(["US"])), null);
  assert.equal(val(f(q), job(["CA", "US"])), null);
  assert.equal(val(f(q), job([])), null);
  assert.equal(val(f("Are you authorized to work in the United States?")), null);
  assert.equal(val(f("Are you authorized to work in the US or Canada?")), null);
  assert.equal(val(f("Are you authorized to work in Canada?"), job(["US"])), true);
});
test("sponsorship wording in both directions", () => {
  assert.equal(val(f("Will you now or in the future require visa sponsorship to work in Canada?")), false);
  assert.equal(val(f("Will you require sponsorship?"), job(["US"])), null);
  assert.equal(val(f("Can you work in Canada without sponsorship?")), true);
  assert.equal(val(f("Do you require sponsorship?", "choice", ["Yes", "No"])), "No");
});
test("sensitive questions stay blank, or decline when allowed and mandatory", () => {
  const g = f("Gender", "choice", ["Male", "Female", "I don't wish to answer"]);
  assert.equal(val(g), null);
  assert.equal(val(g, job(), {}, { ...p, declineDemographics: true }), "I don't wish to answer");
  assert.equal(aiMayAnswer(g), false);
  assert.equal(aiMayAnswer(f("Are you eligible to work in Canada?")), false);
});
test("consent covers privacy and accuracy, not marketing or recording", () => {
  assert.equal(val(f("I have read the Privacy Policy", "consent")), true);
  assert.equal(val(f("Contact me about future job opportunities per the privacy policy", "consent")), null);
  assert.equal(val(f("I consent to be recorded", "consent")), null);
});
test("saved answers do not leak across countries, companies or jobs", () => {
  const legal = f("Are you authorized to work here?");
  const saved = { [savedKey(legal, job(["US"]))]: { label: "", value: false } };
  assert.equal(val(legal, job(["US"]), saved), false);
  assert.equal(val(legal, job(["GB"]), saved), null);
  const been = f("Have you worked for this company before?");
  assert.notEqual(savedKey(been, job()), savedKey(been, job(["CA"], { company: "Other" })));
  const why = f("Why do you want this?", "long");
  assert.notEqual(savedKey(why, job()), savedKey(why, job(["CA"], { id: "lever:x:2" })));
});
test("options are matched exactly or by a unique prefix", () => {
  assert.equal(choose(["Canada +1", "Cameroon +237"], "Canada"), "Canada +1");
  assert.equal(choose(["Yes, now", "Yes, later"], "Yes"), null);
  assert.equal(choose(["Nova Scotia"], "No"), null);
});
test("answers that exceed a limit are not used", () => assert.equal(val(f("Email", "text", [], { max: 5 })), null));
test("AI drafts need evidence that is really in the resume", async () => {
  assert.equal(supported(["built a robot"], "I Built a robot, in 2025"), true);
  assert.equal(supported(["led 40 people"], "I built a robot"), false);
  const reply = async () => ({ answers: [{ id: 1, known: true, values: ["yes"], evidence: ["five years of Rust"] }, { id: 2, known: true, values: ["I built a robot."], evidence: ["Built a robot"] }, { id: 3, known: true, values: ["Maybe"], evidence: ["Built a robot"] }] });
  const got = await draft([f("Know Rust?"), f("Tell us", "long", [], { n: 2 }), f("Pick", "choice", ["A", "B"], { n: 3 })], job(), "", p, "Built a robot in 2025", reply);
  assert.deepEqual([...got], [[2, "I built a robot."]]);
});
test("shortlist keeps reachable internships in the right role", () => {
  const jobs = [job(), job(["US"], { id: "b" }), job(["CA"], { id: "c", title: "Senior Software Engineer" }), job(["CA"], { id: "d", title: "Payroll Intern" }), job(["CA"], { id: "e", title: "Software Engineer Internal Tools" })];
  assert.deepEqual(shortlist(jobs, p).map((r) => r.job.id), ["lever:x:1"]);
});
test("places match on city, region and country", () => {
  const o = ["Toronto, ON, CAN", "Toronto, OH, USA", "Toronto, Durham, England, GBR"];
  assert.equal(matchPlace(o, "Toronto, Ontario, Canada"), 0);
  assert.equal(matchPlace(["Toronto, Ontario, Canada"], "Toronto, Ontario, Canada"), 0);
  assert.equal(matchPlace(["London, ON, CAN", "London, England, GBR"], "London, Ontario, Canada"), 0);
  assert.equal(matchPlace(o, "Ottawa, Ontario, Canada"), -1);
});
test("school dates, prior employment and AI promises", () => {
  const s = { ...p, schoolStart: "September 2024", graduation: "April 2099", notice: "May 2027", neverWorked: true, degree: "Bachelor's Degree" };
  assert.equal(val(f("Start date year", "number"), job(), {}, s), "2024");
  assert.equal(val(f("Start date year", "number"), job(), {}, { ...s, schoolStart: "" }), null);
  assert.equal(val(f("When is your anticipated Graduation Month?", "choice", ["March", "April"]), job(), {}, s), "April");
  assert.equal(val(f("Year of High School Graduation", "choice", ["2099"]), job(), {}, s), null);
  assert.equal(val(f("Are you currently enrolled in a university?", "choice", ["Yes", "No"]), job(), {}, s), "Yes");
  assert.equal(val(f("Have you ever worked for Acme?"), job(), {}, s), false);
  assert.equal(val(f("Have you ever worked for a U.S. government entity?"), job(), {}, s), null);
  assert.equal(val(f("Select your degree level you are pursuing.", "choice", ["Bachelors", "Masters"]), job(), {}, s), "Bachelors");
  assert.equal(val(f("Candidate AI Usage Attestation:", "choice", ["I agree"]), job(), {}, s), null);
  assert.equal(aiRule("To ensure fairness, Acme prohibits the use of unauthorized AI tools"), true);
  assert.equal(aiRule("Please describe your AI experience."), false);
});
test("mistakes found on live forms stay fixed", () => {
  const s = { ...p, graduation: "April 2099", school: "University of Toronto" };
  assert.equal(val(f("Do you require work authorization?", "choice", ["Yes", "No"])), null);
  assert.equal(val(f("If yes, what kind? (If you do not require work authorization sponsorship please select Not Applicable.)", "choice", ["H-1B", "I don't know", "Not Applicable"])), null);
  assert.equal(val(f("Do you require sponsorship?", "choice", ["Yes", "I don't know"])), null);
  assert.equal(val(f("I consent to the retention of my personal data for an additional 2 years", "consent")), null);
  assert.equal(val(f("Name Pronunciation", "text"), job(), {}, s), null);
  assert.equal(val(f("Current company", "text"), job(), {}, s), null);
  assert.equal(val(f("Education History: Still Student?", "consent"), job(), {}, s), true);
  assert.equal(aiMayAnswer(f("End Date year", "choice", ["2027", "2026"])), false);
  assert.equal(aiMayAnswer(f("Expected Graduation Date", "choice", ["Summer 2028"])), false);
  assert.equal(shortlist([job(["CA"], { title: "Software Engineer Intern, PhD" })], { ...p, degree: "Bachelor's Degree" }).length, 0);
});
