import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { careerOpsRoot } from "@/lib/career-ops";
import { readJsonObject } from "@/lib/json-body";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Local patch: the reason typed after skipping a job in the Pipeline list.
// Writes it into data/feedback.md → "Waiting for your reason" with `why:` filled in.
// data/feedback-learn.mjs (09:30 run, or session start) turns it into a rule in
// data/learned-rules.md, which every later triage scoring run reads.
// An empty `why` removes the entry (used by Undo).

const TEMPLATE = `# Feedback for the job pipeline

How to use: type after \`why:\` on any job you skipped (or anything under "Notes for the pipeline")
and save. The 09:30 run (or the next time you talk to Claude in career-ops) turns it into scoring
rules in data/learned-rules.md, which every later scoring run follows. Leave \`why:\` empty to ignore a skip.

## Notes for the pipeline

## Waiting for your reason

## Done
`;

const clean = (s: unknown, max: number) =>
  String(s ?? "").replace(/[|\t\r\n]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

export async function POST(req: Request) {
  const body = await readJsonObject<{ url?: unknown; company?: unknown; role?: unknown; why?: unknown }>(req);
  if (!body) return NextResponse.json({ error: "bad json" }, { status: 400 });
  const url = typeof body.url === "string" ? body.url.trim() : "";
  if (!/^https?:\/\/\S+$/.test(url)) return NextResponse.json({ error: "url must be an http(s) posting URL" }, { status: 400 });
  const why = clean(body.why, 400);
  const label = `${clean(body.company, 80) || "Unknown"} — ${clean(body.role, 120) || "Unknown role"}`;

  const file = path.join(careerOpsRoot(), "data", "feedback.md");
  const text = fs.existsSync(file) ? fs.readFileSync(file, "utf-8") : TEMPLATE;
  const m = text.match(/## Waiting for your reason\n([\s\S]*?)(?=\n## |$)/);
  if (!m || m.index === undefined) return NextResponse.json({ error: "feedback.md has no 'Waiting for your reason' section" }, { status: 500 });

  // Drop any existing waiting entry for this URL (two lines: "- label why: …" + "  url").
  const lines = m[1].split("\n");
  const kept: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].startsWith("- ") && lines[i + 1]?.trim() === url) { i++; continue; }
    kept.push(lines[i]);
  }
  const entries = kept.join("\n").replace(/^\n+|\n+$/g, "");
  const add = why ? `- ${label} why: ${why}\n  ${url}` : "";
  const section = `\n\n${[entries, add].filter(Boolean).join("\n")}\n`;
  const start = m.index + "## Waiting for your reason\n".length;
  const out = text.slice(0, start) + section + text.slice(start + m[1].length);

  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, out);
  fs.renameSync(tmp, file);
  return NextResponse.json({ ok: true, saved: Boolean(why) });
}
