import type { Profile } from "./types.ts";

export async function pdfText(bytes: Uint8Array): Promise<string> {
  const pdf = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdf.getDocument({ data: bytes, verbosity: 0 }).promise;
  if (doc.numPages > 20) throw new Error("Use a PDF with at most 20 pages.");
  let out = "";
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    for (const it of (await page.getTextContent()).items) if ("str" in it) out += it.str + (it.hasEOL ? "\n" : "");
    const links = (await page.getAnnotations()).map((a: { url?: string }) => a.url).filter(Boolean);
    out += "\n" + (links.length ? `Links: ${[...new Set(links)].join(" ")}\n` : "");
  }
  await doc.cleanup();
  return out.trim();
}

const SKILLS = "Python,JavaScript,TypeScript,React,Next.js,Node.js,Java,C++,C#,Go,Rust,SQL,PostgreSQL,MongoDB,AWS,Azure,GCP,Docker,Kubernetes,PyTorch,TensorFlow,Machine Learning,Computer Vision,OpenCV,Data Analysis,MATLAB,Linux,Git".split(",");
/** Only what patterns can find reliably; you check it before it is used. */
export function guess(text: string): Partial<Profile> {
  const link = (re: RegExp) => { const m = re.exec(text)?.[0]; return m ? (m.startsWith("http") ? m : `https://${m}`).replace(/[).,|]+$/, "") : ""; };
  const line = text.split("\n").map((l) => l.trim()).find((l) => /^[\p{L}'’.-]+( [\p{L}'’.-]+){1,3}$/u.test(l) && !/resume|curriculum|summary|experience|education/i.test(l)) ?? "";
  const name = (line === line.toUpperCase() ? line.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (c) => c.toUpperCase()) : line).split(" ");
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const found = {
    first: name[0] ?? "", last: name.slice(1).join(" "),
    email: /[\w.+-]+@[\w-]+(\.[\w-]+)+/.exec(text)?.[0] ?? "",
    phone: /(\+?\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/.exec(text)?.[0]?.trim() ?? "",
    linkedin: link(/(https?:\/\/)?([\w]+\.)?linkedin\.com\/in\/[^\s|,]+/i), github: link(/(https?:\/\/)?(www\.)?github\.com\/[\w-]+/i),
    skills: SKILLS.filter((s) => new RegExp(`(^|[^\\w+#])${esc(s)}($|[^\\w+#])`, s === "Go" ? "" : "i").test(text)).join(", "),
  };
  return Object.fromEntries(Object.entries(found).filter(([, v]) => v));
}
