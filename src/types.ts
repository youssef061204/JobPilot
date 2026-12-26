export type Source = "greenhouse" | "lever" | "ashby";
export type Job = { id: string; source: Source; company: string; title: string; dept: string; location: string; countries: string[]; remote: boolean; posted: string; url: string };

export type Profile = {
  first: string; last: string; email: string; phone: string; city: string; region: string; country: string;
  linkedin: string; github: string; website: string;
  school: string; degree: string; discipline: string; schoolStart: string; graduation: string; employer: string;
  roles: string; skills: string; years: string; exclude: string; level: "internship" | "entry" | "any";
  workCountries: string[]; remoteOk: boolean; sponsorship: "no" | "yes" | ""; relocate: "yes" | "no" | "";
  salary: string; currency: string; notice: string;
  /** Tick privacy notices and "this information is accurate" boxes. */
  consent: boolean;
  /** The person states they have never worked for the employers they apply to. */
  neverWorked: boolean;
  /** Choose "prefer not to say" when a demographic question is mandatory. */
  declineDemographics: boolean;
};
export const emptyProfile: Profile = {
  first: "", last: "", email: "", phone: "", city: "", region: "", country: "", linkedin: "", github: "", website: "",
  school: "", degree: "", discipline: "", schoolStart: "", graduation: "", employer: "", roles: "", skills: "", years: "", exclude: "", level: "internship",
  workCountries: [], remoteOk: true, sponsorship: "", relocate: "", salary: "", currency: "CAD", notice: "", consent: false, neverWorked: false, declineDemographics: false,
};

export type Kind = "text" | "long" | "number" | "choice" | "multi" | "bool" | "consent" | "date" | "file";
export type Widget = "input" | "select" | "combo" | "typeahead" | "group" | "yesno" | "check" | "file";
export type Field = { n: number; key: string; label: string; kind: Kind; widget: Widget; required: boolean; options: string[]; max: number };
export type Value = string | string[] | boolean;
export type By = "profile" | "saved" | "ai";
export type Filled = { label: string; kind: Kind; required: boolean; options: string[]; value: Value | null; by: By | null; ok: boolean; why?: string };

export type Status = "queued" | "working" | "ready" | "needs-you" | "blocked" | "closed" | "failed" | "opened";
export type Application = { job: Job; status: Status; at: number; ms: number; note: string; fields: Filled[]; shot: string };
export type Saved = Record<string, { label: string; value: Value }>;
