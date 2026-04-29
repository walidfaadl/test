import Papa from "papaparse";

export interface RssRow {
  [key: string]: string;
}

export function buildCsvUrl(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return "";
  if (trimmed.includes("/export?")) return trimmed;
  const idMatch = trimmed.match(/\/d\/([a-zA-Z0-9-_]+)/);
  if (!idMatch) return trimmed;
  const id = idMatch[1];
  const gidMatch = trimmed.match(/[#&?]gid=(\d+)/);
  const gid = gidMatch ? gidMatch[1] : "0";
  return `https://docs.google.com/spreadsheets/d/${id}/export?format=csv&gid=${gid}`;
}

export async function fetchSheet(url: string): Promise<RssRow[]> {
  const csvUrl = buildCsvUrl(url);
  if (!csvUrl) throw new Error("رابط الشيت غير محدد");
  const res = await fetch(csvUrl, { cache: "no-store" });
  if (!res.ok) throw new Error(`تعذّر جلب الشيت: ${res.status}`);
  const text = await res.text();
  const parsed = Papa.parse<RssRow>(text, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim(),
  });
  return parsed.data.filter((r) => Object.values(r).some((v) => v && v.trim() !== ""));
}
