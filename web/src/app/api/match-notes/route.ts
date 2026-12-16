import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { careerOpsRoot } from "@/lib/career-ops";
import { readJsonObject } from "@/lib/json-body";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Local patch: "What I did to match better" notes on evaluated roles, one per
// CV Match requirement (plus one general note). Stored in data/match-notes.md (user layer),
// one block per (tracker row, requirement). Claude reads blocks with `Status: new` when
// asked to "improve my profile from match notes" (modes/_custom.md), proposes
// source-annotated edits, writes only after the user confirms, then marks them processed.

const HEADER = `# What I did to match better

Written from the UI: evaluated role → CV Match → "What I did" next to each requirement.
One block per role + requirement. Claude reads blocks with \`Status: new\` when you say
"improve my profile from match notes", proposes changes to cv.md / config/profile.yml /
modes/_profile.md, and writes nothing without your OK. Editing a note sets it back to \`new\`.
`;

const file = () => path.join(careerOpsRoot(), "data", "match-notes.md");
const read = () => (fs.existsSync(file()) ? fs.readFileSync(file(), "utf-8") : HEADER);
const one = (s: unknown, max: number) => String(s ?? "").replace(/[\r\n|]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
const validId = (id: string) => /^\d{1,6}$/.test(id);
/** Stable key for a requirement: its text, hashed. "general" for the whole-role note. */
const keyFor = (label: string) => (label ? createHash("sha1").update(label.toLowerCase()).digest("hex").slice(0, 10) : "general");
const anyBlockRe = (id: string) => new RegExp(`<!-- note:${id}(?::([a-z0-9]+))? -->\\n([\\s\\S]*?)<!-- /note:${id}(?::[a-z0-9]+)? -->`, "g");
const blockRe = (id: string, key: string) =>
  new RegExp(`\\n?<!-- note:${id}${key === "general" ? "(?::general)?" : `:${key}`} -->\\n[\\s\\S]*?<!-- /note:${id}${key === "general" ? "(?::general)?" : `:${key}`} -->\\n?`);

function parseBody(inner: string) {
  const lines = inner.split("\n");
  const status = lines[1]?.match(/_Status: ([^·_]+?)\s*·/)?.[1]?.trim() ?? "new";
  const updated = lines[1]?.match(/updated (\d{4}-\d{2}-\d{2})/)?.[1] ?? null;
  return { text: lines.slice(3).join("\n").trim(), status, updated };
}

export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!validId(id)) return NextResponse.json({ error: "id must be a tracker number" }, { status: 400 });
  const items: Record<string, { text: string; status: string; updated: string | null }> = {};
  for (const m of read().matchAll(anyBlockRe(id))) items[m[1] ?? "general"] = parseBody(m[2]);
  return NextResponse.json({ items });
}

export async function POST(req: Request) {
  const body = await readJsonObject<{ id?: unknown; label?: unknown; match?: unknown; company?: unknown; role?: unknown; score?: unknown; text?: unknown }>(req);
  if (!body) return NextResponse.json({ error: "bad json" }, { status: 400 });
  const id = String(body.id ?? "");
  if (!validId(id)) return NextResponse.json({ error: "id must be a tracker number" }, { status: 400 });
  const label = one(body.label, 240);
  const key = keyFor(label);
  const note = String(body.text ?? "").replace(/\r/g, "").replace(/<!--|-->/g, "").trim().slice(0, 4000);
  const today = new Date().toISOString().slice(0, 10);

  let text = read().replace(blockRe(id, key), "\n");
  if (note) {
    const score = one(body.score, 10);
    const match = one(body.match, 40);
    const role = `${one(body.company, 80) || "Unknown"} — ${one(body.role, 120) || "Unknown role"}${score ? ` (${score})` : ""}`;
    const block = [
      `<!-- note:${id}:${key} -->`,
      label ? `## #${id} · ${role} · CV Match: ${label}${match ? ` [${match}]` : ""}` : `## #${id} · ${role} · general`,
      `_Status: new · updated ${today}_`,
      "",
      note,
      `<!-- /note:${id}:${key} -->`,
    ].join("\n");
    text = `${text.trimEnd()}\n\n${block}\n`;
  } else {
    text = `${text.replace(/\n{3,}/g, "\n\n").trimEnd()}\n`;
  }
  const tmp = `${file()}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file());
  return NextResponse.json({ ok: true, key, saved: Boolean(note), status: note ? "new" : null, updated: note ? today : null });
}
